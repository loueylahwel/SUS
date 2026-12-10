"""Analysis: consume events from Kafka, score them, store them in HBase,
and expose Prometheus metrics.

Usage:
    python -m sus.consumer [--skip-rebuild]
"""

from __future__ import annotations

import argparse
import os

from prometheus_client import Gauge, start_http_server

from .config import (HBASE_HOST, HBASE_PORT, KAFKA_BOOTSTRAP, KAFKA_GROUP,
                     KAFKA_TOPIC, METRICS_PORT)
from .coordination import CoEngagementTracker
from .pipeline import DuplicateTracker, observe_event, process_event
from .serde import JsonDeserializer
from .geo import country_name
from .ranking import rank_countries, rank_topics
from .store import HBaseStore

SUSPICIOUS_RATIO = Gauge(
    "sus_topic_suspicious_ratio", "Share of engagements from suspicious accounts", ["topic"])
TOPIC_TOTAL = Gauge(
    "sus_topic_engagements_total", "Engagements seen per topic", ["topic"])
AVG_SENTIMENT = Gauge(
    "sus_topic_avg_sentiment", "Average sentiment of engaged tweets, -1 to 1", ["topic"])

# Per country: where the engaging accounts say they are (see sus/geo.py).
COUNTRY_RATIO = Gauge(
    "sus_country_suspicious_ratio", "Share of a country's engagement from suspicious accounts",
    ["country", "country_name"])
COUNTRY_TOTAL = Gauge(
    "sus_country_engagements_total", "Engagements seen per country", ["country", "country_name"])
COUNTRY_TOPIC_RATIO = Gauge(
    "sus_country_topic_suspicious_ratio", "Suspicious share of a topic within one country",
    ["country", "topic"])
COUNTRY_TOPIC_SUSPICIOUS = Gauge(
    "sus_country_topic_suspicious_engagements", "Suspicious engagements on a topic within one country",
    ["country", "topic"])

# A full HBase scan is expensive, so the gauges are refreshed every
# REFRESH_EVERY events, and also whenever the topic goes quiet.
REFRESH_EVERY = 50
POLL_TIMEOUT_MS = 1000
MIN_TOPIC_ENGAGEMENTS = int(os.getenv("SUS_MIN_TOPIC_ENGAGEMENTS", "20"))
MIN_COUNTRY_ENGAGEMENTS = int(os.getenv("SUS_MIN_COUNTRY_ENGAGEMENTS", "20"))
MIN_COUNTRY_TOPIC_ENGAGEMENTS = int(os.getenv("SUS_MIN_COUNTRY_TOPIC_ENGAGEMENTS", "10"))


def refresh_metrics(store) -> None:
    # Same minimum as the report, so a topic with one engagement cannot show 100%.
    for row in rank_topics(store.topic_totals(), min_engagements=MIN_TOPIC_ENGAGEMENTS):
        SUSPICIOUS_RATIO.labels(topic=row["topic"]).set(row["suspicious_ratio"])
        TOPIC_TOTAL.labels(topic=row["topic"]).set(row["total"])
        AVG_SENTIMENT.labels(topic=row["topic"]).set(row["avg_sentiment"])

    by_country = store.country_totals()
    for row in rank_countries(by_country, min_engagements=MIN_COUNTRY_ENGAGEMENTS):
        code, name = row["country"], country_name(row["country"])
        COUNTRY_RATIO.labels(country=code, country_name=name).set(row["suspicious_ratio"])
        COUNTRY_TOTAL.labels(country=code, country_name=name).set(row["total"])
        for trow in rank_topics(by_country[code], min_engagements=MIN_COUNTRY_TOPIC_ENGAGEMENTS):
            COUNTRY_TOPIC_RATIO.labels(country=code, topic=trow["topic"]).set(trow["suspicious_ratio"])
            COUNTRY_TOPIC_SUSPICIOUS.labels(country=code, topic=trow["topic"]).set(trow["suspicious"])


def rebuild_state(duplicates: DuplicateTracker, coengagement: CoEngagementTracker) -> int:
    """Replay the Kafka topic from the start into the in-memory trackers.

    Writes nothing to HBase. Without this, a restarted consumer forgets every
    coordination partner and duplicate text it had seen. Returns the number of
    past events replayed.
    """
    from kafka import KafkaConsumer, TopicPartition

    reader = KafkaConsumer(bootstrap_servers=KAFKA_BOOTSTRAP, group_id=None,
                           enable_auto_commit=False, value_deserializer=JsonDeserializer())
    try:
        if KAFKA_TOPIC not in reader.topics():
            return 0
        partitions = [TopicPartition(KAFKA_TOPIC, p)
                      for p in reader.partitions_for_topic(KAFKA_TOPIC) or []]
        reader.assign(partitions)
        end = reader.end_offsets(partitions)
        reader.seek_to_beginning(*partitions)
        replayed = 0
        while any(reader.position(tp) < end[tp] for tp in partitions):
            for tp, records in reader.poll(timeout_ms=POLL_TIMEOUT_MS).items():
                for record in records:
                    if record.offset < end[tp]:
                        observe_event(record.value, duplicates, coengagement)
                        replayed += 1
        return replayed
    finally:
        reader.close()


def run(rebuild: bool = True) -> None:
    from kafka import KafkaConsumer

    store = HBaseStore(HBASE_HOST, HBASE_PORT)
    store.create_tables()  # idempotent: only creates what is missing

    duplicates = DuplicateTracker()
    coengagement = CoEngagementTracker()
    if rebuild:
        replayed = rebuild_state(duplicates, coengagement)
        print(f"Rebuilt detection state from {replayed} past events", flush=True)
    start_http_server(METRICS_PORT)
    consumer = KafkaConsumer(
        KAFKA_TOPIC,
        bootstrap_servers=KAFKA_BOOTSTRAP,
        group_id=KAFKA_GROUP,
        auto_offset_reset="earliest",
        value_deserializer=JsonDeserializer(),
    )
    print(f"Consuming '{KAFKA_TOPIC}', metrics on :{METRICS_PORT}", flush=True)
    refresh_metrics(store)  # show what is already in HBase right away

    since_refresh = 0
    processed = 0
    while True:
        batches = consumer.poll(timeout_ms=POLL_TIMEOUT_MS)
        for records in batches.values():
            for record in records:
                process_event(record.value, store, duplicates, coengagement)
                processed += 1
                since_refresh += 1
                if since_refresh >= REFRESH_EVERY:
                    refresh_metrics(store)
                    since_refresh = 0
        if not batches and since_refresh:
            refresh_metrics(store)  # stream went quiet: publish the last partial batch
            since_refresh = 0
            print(f"Processed {processed} events so far", flush=True)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    # Kept so older commands still work; tables are now always created when missing.
    parser.add_argument("--create-tables", action="store_true", help=argparse.SUPPRESS)
    parser.add_argument("--skip-rebuild", action="store_true",
                        help="do not replay Kafka to rebuild the coordination state on start")
    args = parser.parse_args()
    run(rebuild=not args.skip_rebuild)


if __name__ == "__main__":
    main()
