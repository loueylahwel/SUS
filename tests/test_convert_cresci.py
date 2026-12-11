import csv

from scripts.convert_cresci import convert, tweet_to_event

USER = {"id": "42", "screen_name": "acct42", "created_at": "Tue Jun 11 11:20:35 +0000 2013",
        "followers_count": "98", "friends_count": "118", "statuses_count": "125",
        "default_profile_image": "1", "location": "Roma, Italia "}


def tweet(**extra):
    base = {"id": "1000", "user_id": "42", "text": "hello #world",
            "created_at": "Fri May 01 00:18:11 +0000 2015",
            "retweeted_status_id": "0", "in_reply_to_status_id": "0", "in_reply_to_user_id": "0"}
    base.update(extra)
    return base


def test_retweet_points_at_original():
    event = tweet_to_event(tweet(retweeted_status_id="900", text="RT @x: big news"),
                           USER, "social_spambots_1")
    assert (event["event_type"], event["tweet_id"], event["author_id"]) == ("retweet", "900", "")
    assert event["reply_latency_seconds"] == ""
    assert event["is_bot_truth"] == 1
    assert event["source_dataset"] == "cresci-2017/social_spambots_1"


def test_reply_points_at_parent():
    event = tweet_to_event(tweet(in_reply_to_status_id="555", in_reply_to_user_id="9"),
                           USER, "genuine_accounts")
    assert (event["event_type"], event["tweet_id"], event["author_id"]) == ("reply", "555", "9")
    assert event["is_bot_truth"] == 0


def test_post_maps_profile_fields():
    event = tweet_to_event(tweet(), USER, "genuine_accounts")
    assert event["event_type"] == "post" and event["tweet_id"] == "1000"
    assert event["timestamp"] == "2015-05-01T00:18:11Z"
    assert event["actor_created_at"] == "2013-06-11T11:20:35Z"
    assert (event["actor_followers"], event["actor_following"], event["actor_statuses"]) == (98, 118, 125)
    assert event["actor_default_avatar"] == 1
    assert event["actor_location"] == "Roma, Italia"


def _write(path, rows):
    with open(path, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)


def test_convert_walks_groups_caps_per_user_and_skips_groups_without_tweets(tmp_path):
    genuine = tmp_path / "genuine_accounts.csv"
    genuine.mkdir()
    _write(genuine / "users.csv", [USER])
    _write(genuine / "tweets.csv", [tweet(id=str(i)) for i in range(5)] + [tweet(id="99", user_id="7")])
    no_tweets = tmp_path / "traditional_spambots_2.csv"
    no_tweets.mkdir()
    _write(no_tweets / "users.csv", [USER])

    out = tmp_path / "events.csv"
    counts = convert(str(tmp_path), str(out), max_per_user=3)
    assert counts["events"] == 3 and counts["accounts"] == 1
    assert counts["skipped"] == 1  # tweet by an account missing from users.csv
    assert list(counts["groups"]) == ["genuine_accounts"]
    with open(out, encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    assert [r["event_id"] for r in rows] == ["0", "1", "2"]


def test_epoch_millisecond_dates_are_read():
    event = tweet_to_event(tweet(created_at="1283282654000L"), USER, "traditional_spambots_1")
    assert event["timestamp"] == "2010-08-31T19:24:14Z"
