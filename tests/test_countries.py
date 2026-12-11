from datetime import datetime, timezone

import pytest

from sus import keys
from sus.geo import UNKNOWN, country_from_text, infer_country
from sus.pipeline import DuplicateTracker, process_event
from sus.ranking import rank_countries
from sus.store import MemoryStore


@pytest.mark.parametrize("location, expected", [
    ("Los Angeles, CA", "US"),
    ("Texas", "US"),
    ("Georgia", "US"),           # the US state wins over the country on English Twitter
    ("Sfax, Tunisia", "TN"),
    ("Tunis", "TN"),
    ("São Paulo, Brasil", "BR"),
    ("Berlin | Germany", "DE"),
    ("UK", "GB"),
    ("NY", "US"),
    ("ny", UNKNOWN),             # lower-case two letters are too ambiguous
    ("Worldwide", UNKNOWN),
    ("somewhere nice", UNKNOWN),
    ("", UNKNOWN),
    (None, UNKNOWN),
])
def test_country_from_profile_text(location, expected):
    assert country_from_text(location) == expected


def test_tweet_place_beats_profile_text():
    assert infer_country("Texas", "br") == "BR"
    assert infer_country("Texas", "") == "US"


def test_country_key_groups_one_country_together():
    ts = datetime(2026, 12, 11, 9, tzinfo=timezone.utc)
    assert keys.country_stats_key("TN", "crypto", ts) == b"TN|crypto|2026121109"


def _event(i, actor, location, text="#crypto moon", etype="like"):
    return {"event_id": f"e{i}", "timestamp": "2026-12-11T09:00:00Z", "event_type": etype,
            "tweet_id": f"t{i}", "tweet_text": text, "author_id": "a",
            "actor_id": actor, "actor_username": "plain_name", "actor_created_at": "2015-01-01T00:00:00Z",
            "actor_followers": "500", "actor_following": "300", "actor_statuses": "2000",
            "actor_default_avatar": "0", "reply_latency_seconds": "", "actor_location": location}


def test_engagements_are_counted_per_country():
    store, dups = MemoryStore(), DuplicateTracker()
    r = process_event(_event(1, "u1", "Sfax, Tunisia"), store, dups)
    process_event(_event(2, "u2", "Paris, France"), store, dups)
    process_event(_event(3, "u3", "Tunis"), store, dups)
    assert r["country"] == "TN"
    by_country = store.country_totals()
    assert by_country["TN"]["crypto"]["total"] == 2
    assert by_country["FR"]["crypto"]["total"] == 1
    assert store.country_totals("TN").keys() == {"TN"}
    # The worldwide totals still count everything once.
    assert store.topic_totals()["crypto"]["total"] == 3


def test_events_without_location_go_to_unknown():
    store = MemoryStore()
    ev = _event(1, "u1", "")
    del ev["actor_location"]
    assert process_event(ev, store, DuplicateTracker())["country"] == UNKNOWN


def test_rank_countries_orders_by_share_and_skips_unknown():
    totals = {
        "US": {"crypto": {"total": 80, "suspicious": 40, "sentiment_sum": 0.0},
               "nft": {"total": 20, "suspicious": 10, "sentiment_sum": 0.0}},
        "TN": {"football": {"total": 50, "suspicious": 5, "sentiment_sum": 0.0}},
        "ZZ": {"crypto": {"total": 500, "suspicious": 400, "sentiment_sum": 0.0}},
        "FR": {"food": {"total": 3, "suspicious": 3, "sentiment_sum": 0.0}},
    }
    rows = rank_countries(totals, min_engagements=20)
    assert [r["country"] for r in rows] == ["US", "TN"]
    assert rows[0]["suspicious_ratio"] == 0.5
    assert rows[0]["most_pushed"] == "crypto"


def test_arab_world_and_maghreb_locations():
    from sus.geo import country_from_text

    assert country_from_text("saudia arabia") == "SA"
    assert country_from_text("KSA") == "SA"
    assert country_from_text("الرياض، السعودية") == "SA"
    assert country_from_text("Sousse, Tunisie") == "TN"
    assert country_from_text("تونس") == "TN"
    assert country_from_text("Casablanca") == "MA"
    assert country_from_text("Oran") == "DZ"
    assert country_from_text("القاهرة") == "EG"
    assert country_from_text("Medina, OH") == "US"  # the US state still wins
