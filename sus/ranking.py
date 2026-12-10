"""Ranking of topics by suspicious-engagement ratio."""

from __future__ import annotations


def rank_topics(totals: dict[str, dict], min_engagements: int = 20) -> list[dict]:
    """Sort topics by suspicious ratio (highest first).

    Topics with fewer than `min_engagements` events are left out, so one bot
    on a tiny topic cannot top the list.
    """
    rows = []
    for topic, counts in totals.items():
        total = counts["total"]
        if total < min_engagements or total == 0:
            continue
        suspicious = counts["suspicious"]
        rows.append({
            "topic": topic,
            "total": total,
            "suspicious": suspicious,
            "suspicious_ratio": round(suspicious / total, 3),
            "avg_sentiment": round(counts.get("sentiment_sum", 0.0) / total, 3),
        })
    rows.sort(key=lambda r: (r["suspicious_ratio"], r["total"]), reverse=True)
    return rows


def rank_countries(country_totals: dict[str, dict[str, dict]],
                   min_engagements: int = 20) -> list[dict]:
    """Countries by suspicious share of all their engagement (highest first).

    The "unknown country" bucket is left out: it is not a place.
    """
    from .geo import UNKNOWN

    rows = []
    for country, topics in country_totals.items():
        if country == UNKNOWN:
            continue
        total = sum(t["total"] for t in topics.values())
        if total < min_engagements:
            continue
        suspicious = sum(t["suspicious"] for t in topics.values())
        pushed = max(topics.items(), key=lambda kv: (kv[1]["suspicious"], kv[1]["total"]))
        rows.append({
            "country": country,
            "total": total,
            "suspicious": suspicious,
            "suspicious_ratio": round(suspicious / total, 3),
            "topics": len(topics),
            # The topic with the most suspicious engagements in this country.
            "most_pushed": pushed[0] if pushed[1]["suspicious"] else "",
        })
    rows.sort(key=lambda r: (r["suspicious_ratio"], r["total"]), reverse=True)
    return rows
