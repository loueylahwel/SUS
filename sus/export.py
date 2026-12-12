"""Export our results for the public dashboard in site/.

Runs the detection over a CSV of engagement events (in memory, no Docker
needed), or reads what the live pipeline stored in HBase, and writes
site/data/results.js: every country in the world, each with its
fake-engagement share, its most fake-pushed agendas and its top hashtags.

Two measures of "fake":
- suspicious: engagements by accounts SUS's detector flags;
- known: engagements by accounts the dataset itself labels as bots
  (`is_bot_truth` column; only when reading labelled CSVs).

Usage:
    python -m sus.export data/fox8_events.csv
    python -m sus.export data/fox8_events.csv data/cresci_events.csv \
        --dataset "fox8-23 (Yang & Menczer, 2023) + cresci-2017 (Cresci et al., 2017)"
    python -m sus.export --from-hbase
"""

from __future__ import annotations

import argparse
import json
import pathlib
from datetime import datetime, timezone

from .agenda import agenda_of, by_agenda
from .geo import REGIONS, UNKNOWN, country_name

OUT = pathlib.Path(__file__).resolve().parent.parent / "site" / "data" / "results.js"
LOW_DATA = 50  # below this many engagements a country's numbers are shaky


def _ratio(suspicious: int, total: int) -> float:
    return round(suspicious / total, 4) if total else 0.0


def _known(known: int, total: int, labelled: bool) -> dict:
    return {"known": known, "known_ratio": _ratio(known, total)} if labelled else {}


def _agendas(topics: dict[str, dict], labelled: bool = False) -> list[dict]:
    rows = [{"agenda": name, "total": a["total"], "suspicious": a["suspicious"],
             "ratio": _ratio(a["suspicious"], a["total"]), "hashtags": a["topics"],
             **_known(a["known"], a["total"], labelled)}
            for name, a in by_agenda(topics).items()]
    # Most fake-pushed first: by number of suspicious engagements.
    rows.sort(key=lambda r: (r["suspicious"], r["total"]), reverse=True)
    return rows


def _hashtags(topics: dict[str, dict], limit: int = 12, labelled: bool = False) -> list[dict]:
    def rows(field):
        out = [{"tag": t, "agenda": agenda_of(t), "total": v["total"], "suspicious": v["suspicious"],
                "ratio": _ratio(v["suspicious"], v["total"]),
                **_known(v.get("known", 0), v["total"], labelled)}
               for t, v in topics.items() if v.get(field)]
        out.sort(key=lambda r: (r.get(field, 0), r["total"]), reverse=True)
        return out[:limit]
    # The top hashtags by detected fakes, plus (with labels) the top ones by known fakes.
    result = rows("suspicious")
    if labelled:
        have = {r["tag"] for r in result}
        result += [r for r in rows("known") if r["tag"] not in have]
    return result


def build(country_totals: dict[str, dict[str, dict]], world_topics: dict[str, dict],
          dataset: str) -> dict:
    """`known` counts in the topic dicts (labelled bots) are optional."""
    import pycountry

    labelled = any("known" in t for t in world_topics.values())
    world_total = sum(t["total"] for t in world_topics.values())
    world_susp = sum(t["suspicious"] for t in world_topics.values())
    world_known = sum(t.get("known", 0) for t in world_topics.values())
    countries = []
    for c in sorted(pycountry.countries, key=lambda c: country_name(c.alpha_2)):
        topics = country_totals.get(c.alpha_2, {})
        total = sum(t["total"] for t in topics.values())
        susp = sum(t["suspicious"] for t in topics.values())
        known = sum(t.get("known", 0) for t in topics.values())
        entry = {"code": c.alpha_2, "numeric": c.numeric,
                 "name": country_name(c.alpha_2),
                 "total": total, "suspicious": susp, "ratio": _ratio(susp, total),
                 **_known(known, total, labelled),
                 "low_data": 0 < total < LOW_DATA}
        if total:
            entry["agendas"] = _agendas(topics, labelled)
            entry["hashtags"] = _hashtags(topics, labelled=labelled)
        countries.append(entry)
    unknown = country_totals.get(UNKNOWN, {})
    return {
        "generated": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
        "dataset": dataset,
        "labelled": labelled,
        "world": {"total": world_total, "suspicious": world_susp,
                  "ratio": _ratio(world_susp, world_total),
                  **_known(world_known, world_total, labelled),
                  "unknown_location": sum(t["total"] for t in unknown.values()),
                  "agendas": _agendas(world_topics, labelled),
                  "hashtags": _hashtags(world_topics, labelled=labelled)},
        "countries": countries,
        "regions": REGIONS,
    }


def _from_csv(*paths: str):
    from .coordination import CoEngagementTracker
    from .ingest import iter_csv
    from .pipeline import DuplicateTracker, process_event
    from .store import MemoryStore

    store, dups, co = MemoryStore(), DuplicateTracker(), CoEngagementTracker()
    # Engagements by accounts the dataset labels as bots, per country and topic.
    known: dict[str, dict[str, int]] = {}
    labelled = False
    for path in paths:  # several datasets add up in one store
        for event in iter_csv(path):
            summary = process_event(event, store, dups, co)
            truth = event.get("is_bot_truth")
            if truth in (None, ""):
                continue
            labelled = True
            if str(truth).strip() in ("1", "true", "True"):
                per_topic = known.setdefault(summary["country"], {})
                for topic in summary["counted_topics"]:
                    per_topic[topic] = per_topic.get(topic, 0) + 1
    countries, world = store.country_totals(), store.topic_totals()
    if labelled:
        for country, topics in countries.items():
            for topic, t in topics.items():
                t["known"] = known.get(country, {}).get(topic, 0)
        for t in world.values():
            t["known"] = 0
        for topics in known.values():
            for topic, n in topics.items():
                world[topic]["known"] += n
    return countries, world


def _from_hbase():
    from .config import HBASE_HOST, HBASE_PORT
    from .store import HBaseStore

    store = HBaseStore(HBASE_HOST, HBASE_PORT)
    return store.country_totals(), store.topic_totals()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    src = parser.add_mutually_exclusive_group(required=True)
    src.add_argument("csv_paths", nargs="*", default=[], metavar="csv_path",
                     help="engagement CSV(s) to analyse, added together")
    src.add_argument("--from-hbase", action="store_true", help="read the live pipeline's results")
    parser.add_argument("--dataset", default="fox8-23 (Yang & Menczer, 2023)",
                        help="name shown on the dashboard")
    parser.add_argument("--out", default=str(OUT))
    args = parser.parse_args()

    if not args.from_hbase and not args.csv_paths:
        parser.error("give one or more CSV files, or --from-hbase")
    country_totals, world_topics = _from_hbase() if args.from_hbase else _from_csv(*args.csv_paths)
    results = build(country_totals, world_topics, args.dataset)
    out = pathlib.Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    # A .js file, not .json, so the page also works when opened straight from disk.
    out.write_text("window.SUS_RESULTS = " + json.dumps(results, ensure_ascii=False) + ";\n",
                   encoding="utf-8")
    with_data = sum(1 for c in results["countries"] if c["total"])
    print(f"Wrote {out} ({len(results['countries'])} countries, {with_data} with data)")


if __name__ == "__main__":
    main()
