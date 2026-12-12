"""Turns one raw engagement event into stored records.

An event is one engagement (like / reply / retweet) by an actor on a tweet.
Expected fields are listed in `EVENT_FIELDS` and match the CSV from the
ingestion step.
"""

from __future__ import annotations

import hashlib
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import datetime

from .coordination import (CO_ENGAGEMENT_TYPES, COORDINATION_THRESHOLD, CoEngagementTracker,
                           coordination_score)
from .scoring import SUSPICIOUS_THRESHOLD, Account, bot_score
from .geo import infer_country
from .sentiment import sentiment_score
from .topics import extract_topics


@dataclass
class DuplicateTracker:
    """Counts how many distinct accounts posted the same text.

    Kept in memory per consumer process. A restart resets the counts, so the
    duplicate signal is weaker after a restart (documented in the README).
    """

    actors_by_text: dict[str, set[str]] = field(default_factory=lambda: defaultdict(set))

    def observe(self, text: str, actor_id: str) -> int:
        """Record that `actor_id` used `text`; return how many accounts used it so far."""
        digest = hashlib.sha256(" ".join(text.lower().split()).encode()).hexdigest()
        self.actors_by_text[digest].add(actor_id)
        return len(self.actors_by_text[digest]) - 1  # other accounts, not counting this one


def parse_time(value: str) -> datetime:
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def observe_event(event: dict, duplicates: DuplicateTracker,
                  coengagement: CoEngagementTracker | None = None) -> int:
    """Feed one event to the in-memory trackers; write nothing.

    Used by `process_event`, and on its own to rebuild the trackers after a
    restart by replaying Kafka. Both trackers use sets, so seeing an event
    twice changes nothing. Returns how many other accounts used the same text.
    """
    actor_id = str(event["actor_id"])
    other_accounts = duplicates.observe(event.get("tweet_text", ""), actor_id)
    if coengagement is not None and event.get("event_type") in CO_ENGAGEMENT_TYPES:
        coengagement.observe(str(event["tweet_id"]), actor_id)
    return other_accounts


def process_event(event: dict, store, duplicates: DuplicateTracker,
                  coengagement: CoEngagementTracker | None = None) -> dict:
    """Score the actor, store the records, update topic counters.

    An engagement is suspicious when its account has a high profile bot score
    OR a high coordination score (many co-engagement partners). Without a
    `coengagement` tracker only the profile score is used.

    Returns a summary dict (used by the consumer for metrics and by tests).
    """
    ts = parse_time(event["timestamp"])
    account = Account(
        user_id=str(event["actor_id"]),
        username=event.get("actor_username", ""),
        created_at=parse_time(event["actor_created_at"]),
        followers=int(event["actor_followers"]),
        following=int(event["actor_following"]),
        statuses=int(event["actor_statuses"]),
        default_avatar=str(event["actor_default_avatar"]).lower() in ("1", "true", "yes"),
    )
    latency = event.get("reply_latency_seconds")
    latency = float(latency) if latency not in (None, "") else None

    other_accounts = observe_event(event, duplicates, coengagement)
    score = bot_score(account, ts, duplicate_count=other_accounts, reply_latency_seconds=latency)
    coordination = 0.0
    if coengagement is not None:
        coordination = coordination_score(coengagement.partners_of(account.user_id))
    suspicious = score >= SUSPICIOUS_THRESHOLD or coordination >= COORDINATION_THRESHOLD

    text = event.get("tweet_text", "")
    topics = extract_topics(text)
    country = infer_country(event.get("actor_location"), event.get("place_country"))
    sentiment = sentiment_score(text)
    store.upsert_account(account, score, coordination)
    store.upsert_tweet(str(event["tweet_id"]), text,
                       str(event.get("author_id", "")), ts, topics, sentiment)
    counted_topics = []
    for topic in topics:
        # Only new engagement rows move the counters, so replays are not double-counted.
        if store.add_engagement(topic, ts, str(event["event_id"]), event["event_type"],
                                account.user_id, score):
            store.count_engagement(topic, ts, suspicious, sentiment, country)
            counted_topics.append(topic)

    return {"actor_id": account.user_id, "bot_score": score, "coordination": coordination,
            "country": country,
            "suspicious": suspicious,
            "topics": topics, "sentiment": sentiment, "counted": len(counted_topics),
            "counted_topics": counted_topics}
