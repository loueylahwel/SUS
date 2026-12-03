"""A restarted consumer must reach the same detection state as one that never stopped."""

from cib_rank.coordination import CoEngagementTracker
from cib_rank.pipeline import DuplicateTracker, observe_event, process_event
from cib_rank.serde import JsonDeserializer, JsonSerializer
from cib_rank.store import MemoryStore


def _event(i, actor, tweet, etype="retweet", text=None):
    return {"event_id": f"{actor}-{i}", "timestamp": "2026-11-14T12:00:00Z", "event_type": etype,
            "tweet_id": tweet, "tweet_text": text or f"#crypto news {tweet}", "author_id": "x",
            "actor_id": actor, "actor_username": "plain_name", "actor_created_at": "2015-01-01T00:00:00Z",
            "actor_followers": "500", "actor_following": "300", "actor_statuses": "2000",
            "actor_default_avatar": "0", "reply_latency_seconds": ""}


def _ring_events():
    return [_event(t, f"ring{a}", f"tweet{t}") for t in range(3) for a in range(4)]


def test_rebuilt_trackers_match_an_uninterrupted_run():
    events = _ring_events()

    # Consumer that never stopped.
    live_co, live_dups = CoEngagementTracker(), DuplicateTracker()
    for ev in events:
        process_event(ev, MemoryStore(), live_dups, live_co)

    # Consumer that restarted with empty memory, then replayed the topic.
    rebuilt_co, rebuilt_dups = CoEngagementTracker(), DuplicateTracker()
    for ev in events:
        observe_event(ev, rebuilt_dups, rebuilt_co)

    for actor in {ev["actor_id"] for ev in events}:
        assert rebuilt_co.partners_of(actor) == live_co.partners_of(actor) == 3


def test_replaying_an_event_twice_changes_nothing():
    co, dups = CoEngagementTracker(), DuplicateTracker()
    events = _ring_events()
    for ev in events + events:
        observe_event(ev, dups, co)
    assert co.partners_of("ring0") == 3
    assert observe_event(events[0], dups, co) == 3  # 3 other accounts used that text


def test_restart_without_rebuild_forgets_partners():
    # Documents why the rebuild exists: a fresh tracker sees no partners.
    co = CoEngagementTracker()
    process_event(_event(9, "ring0", "tweet9"), MemoryStore(), DuplicateTracker(), co)
    assert co.partners_of("ring0") == 0


def test_json_serde_round_trip():
    payload = {"event_id": "e1", "tweet_text": "café #crypto", "n": 3}
    raw = JsonSerializer().serialize("engagements", [], payload)
    assert isinstance(raw, bytes)
    assert JsonDeserializer().deserialize("engagements", [], raw) == payload
