"""Print the topic ranking from HBase: worldwide, per country, or for one country.

Usage:
    python -m sus.report                       # worldwide topic ranking
    python -m sus.report --countries           # countries by suspicious share
    python -m sus.report --country US          # topic ranking inside one country
"""

from __future__ import annotations

import argparse

from .config import HBASE_HOST, HBASE_PORT
from .geo import country_name
from .ranking import rank_countries, rank_topics
from .store import HBaseStore


def _print_topics(rows: list[dict]) -> None:
    print(f"{'topic':<24}{'engagements':>12}{'suspicious':>12}{'ratio':>8}{'sentiment':>11}")
    for row in rows:
        print(f"#{row['topic']:<23}{row['total']:>12}{row['suspicious']:>12}"
              f"{row['suspicious_ratio']:>8.3f}{row['avg_sentiment']:>11.3f}")


def _print_countries(rows: list[dict]) -> None:
    print(f"{'country':<26}{'engagements':>12}{'suspicious':>12}{'ratio':>8}  most pushed topic")
    for row in rows:
        name = f"{country_name(row['country'])} ({row['country']})"
        pushed = f"#{row['most_pushed']}" if row["most_pushed"] else "-"
        print(f"{name:<26}{row['total']:>12}{row['suspicious']:>12}"
              f"{row['suspicious_ratio']:>8.3f}  {pushed}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--min-engagements", type=int, default=20)
    parser.add_argument("--top", type=int, default=10)
    view = parser.add_mutually_exclusive_group()
    view.add_argument("--countries", action="store_true", help="rank countries")
    view.add_argument("--country", metavar="CODE", help="topics in one country (ISO code, e.g. US, TN)")
    args = parser.parse_args()

    store = HBaseStore(HBASE_HOST, HBASE_PORT)
    if b"topic_stats" not in store.connection.tables():
        raise SystemExit("No data yet: start the consumer and ingest some events first.")

    if args.countries:
        rows = rank_countries(store.country_totals(), args.min_engagements)[: args.top]
        if not rows:
            print(f"No country has {args.min_engagements}+ engagements yet.")
            return
        _print_countries(rows)
        return

    if args.country:
        code = args.country.upper()
        topics = store.country_totals(code).get(code, {})
        rows = rank_topics(topics, args.min_engagements)[: args.top]
        print(f"{country_name(code)} ({code})")
        if not rows:
            print(f"No topic has {args.min_engagements}+ engagements here yet "
                  f"(try --min-engagements 5).")
            return
        _print_topics(rows)
        return

    rows = rank_topics(store.topic_totals(), args.min_engagements)[: args.top]
    if not rows:
        print(f"No topic has {args.min_engagements}+ engagements yet.")
        return
    _print_topics(rows)


if __name__ == "__main__":
    main()
