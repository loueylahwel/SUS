"""Convert the cresci-2017 dataset into SUS's engagement CSV.

cresci-2017 (Cresci, Di Pietro, Petrocchi, Spognardi, Tesconi, WWW 2017,
"The paradigm-shift of social spambots"): genuine accounts, social spambots,
traditional spambots and bought fake followers, each group a folder with
users.csv and (for most groups) tweets.csv. Released for research purposes
only. Download (OSoMe Bot Repository):
https://botometer.osome.iu.edu/bot-repository/datasets/cresci-2017/cresci-2017.csv.zip

The archive holds one zip per group; unzip them so the folder looks like
    datasets_full.csv/genuine_accounts.csv/{users,tweets}.csv
    datasets_full.csv/social_spambots_1.csv/{users,tweets}.csv  ...

Each tweet becomes one engagement event, as in convert_fox8:
- retweet -> event_type "retweet"; engaged tweet = the original
             (its author and time are not in the data, so no latency)
- reply   -> event_type "reply"; engaged tweet = the tweet replied to
- other   -> event_type "post"; engaged tweet = the account's own tweet

Usage:
    python -m scripts.convert_cresci data/raw/cresci-2017/x/datasets_full.csv \
        --out data/cresci_events.csv [--max-tweets-per-user 200]

Caveat: groups were collected for a bot-detection benchmark, not as a random
sample of any country, and the tweets are from 2009-2016.
"""

from __future__ import annotations

import argparse
import csv
import pathlib
import sys
from datetime import datetime, timezone

from sus.ingest import EVENT_FIELDS, OPTIONAL_FIELDS

EXTRA_FIELDS = ["is_bot_truth", "source_dataset"]
GENUINE = "genuine_accounts"
_TWITTER_TIME = "%a %b %d %H:%M:%S %z %Y"

csv.field_size_limit(sys.maxsize)


def _iso(value: str) -> str:
    """Twitter's 'Tue Jun 11 11:20:35 +0000 2013' -> '2013-06-11T11:20:35Z'.

    traditional_spambots_1 stores epoch milliseconds instead ('1283282654000L').
    """
    value = value.strip()
    if value.rstrip("L").isdigit():
        return datetime.fromtimestamp(int(value.rstrip("L")) / 1000, timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    dt = datetime.strptime(value, _TWITTER_TIME)
    return dt.strftime("%Y-%m-%dT%H:%M:%SZ") if dt.utcoffset().total_seconds() == 0 \
        else dt.isoformat()


def _id(value: str | None) -> str:
    """Tweet/user ids; '0', 'NULL' and blanks mean none."""
    value = (value or "").strip()
    return "" if value in ("", "0", "NULL") else value


def _int(value: str | None) -> int:
    try:
        return int(float(value or 0))
    except ValueError:
        return 0


def group_label(group: str) -> str:
    return "human" if group == GENUINE else "bot"


def tweet_to_event(tweet: dict, user: dict, group: str) -> dict:
    retweeted = _id(tweet.get("retweeted_status_id"))
    replied = _id(tweet.get("in_reply_to_status_id"))
    if retweeted:
        event_type, engaged_id, author_id = "retweet", retweeted, ""
    elif replied:
        event_type, engaged_id = "reply", replied
        author_id = _id(tweet.get("in_reply_to_user_id"))
    else:
        event_type, engaged_id, author_id = "post", tweet["id"], user["id"]

    return {
        "event_id": tweet["id"],
        "timestamp": _iso(tweet["created_at"]),
        "event_type": event_type,
        "tweet_id": engaged_id,
        "tweet_text": tweet.get("text") or "",
        "author_id": author_id,
        "actor_id": user["id"],
        "actor_username": user.get("screen_name", ""),
        "actor_created_at": _iso(user["created_at"]),
        "actor_followers": _int(user.get("followers_count")),
        "actor_following": _int(user.get("friends_count")),
        "actor_statuses": _int(user.get("statuses_count")),
        "actor_default_avatar": 1 if (user.get("default_profile_image") or "").strip() == "1" else 0,
        "reply_latency_seconds": "",
        "actor_location": (user.get("location") or "").strip(),
        "place_country": "",
        "is_bot_truth": 1 if group_label(group) == "bot" else 0,
        "source_dataset": f"cresci-2017/{group}",
    }


def _rows(path: pathlib.Path):
    # Some files contain NUL bytes, which the csv module refuses.
    with open(path, newline="", encoding="utf-8", errors="replace") as handle:
        yield from csv.DictReader(line.replace("\0", "") for line in handle)


def convert(root: str, out: str, max_per_user: int | None = None) -> dict:
    counts = {"accounts": 0, "events": 0, "skipped": 0, "groups": {}}
    with open(out, "w", newline="", encoding="utf-8") as dest:
        writer = csv.DictWriter(dest, fieldnames=EVENT_FIELDS + OPTIONAL_FIELDS + EXTRA_FIELDS)
        writer.writeheader()
        for folder in sorted(pathlib.Path(root).glob("*.csv")):
            tweets_file = folder / "tweets.csv"
            if not folder.is_dir() or not tweets_file.exists():
                continue  # some spambot groups come without tweets
            group = folder.name.removesuffix(".csv")
            users = {u["id"]: u for u in _rows(folder / "users.csv") if u.get("id")}
            seen: dict[str, int] = {}
            written = 0
            for tweet in _rows(tweets_file):
                user = users.get((tweet.get("user_id") or "").strip())
                if not user or not tweet.get("id"):
                    counts["skipped"] += 1
                    continue
                n = seen.get(user["id"], 0)
                if max_per_user and n >= max_per_user:
                    continue
                try:
                    event = tweet_to_event(tweet, user, group)
                except (ValueError, KeyError):
                    counts["skipped"] += 1
                    continue
                seen[user["id"]] = n + 1
                writer.writerow(event)
                written += 1
            counts["accounts"] += len(seen)
            counts["events"] += written
            counts["groups"][group] = {"accounts": len(seen), "events": written}
    return counts


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("src", help="the unzipped datasets_full.csv folder")
    parser.add_argument("--out", default="data/cresci_events.csv")
    parser.add_argument("--max-tweets-per-user", type=int, default=200,
                        help="keep only the first N tweets per account (default 200, like fox8-23)")
    args = parser.parse_args()
    counts = convert(args.src, args.out, args.max_tweets_per_user or None)
    for group, c in counts["groups"].items():
        print(f"  {group}: {c['accounts']} accounts, {c['events']} events")
    print(f"Wrote {counts['events']} events from {counts['accounts']} accounts to {args.out} "
          f"({counts['skipped']} rows skipped)")


if __name__ == "__main__":
    main()
