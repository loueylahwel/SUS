from sus.export import LOW_DATA, build


def _t(total, suspicious):
    return {"total": total, "suspicious": suspicious, "sentiment_sum": 0.0}


def test_export_covers_every_country_and_ranks_agendas():
    country_totals = {
        "US": {"crypto": _t(100, 90), "bitcoin": _t(50, 45), "maga": _t(20, 2)},
        "TN": {"football": _t(10, 0)},
        "ZZ": {"crypto": _t(30, 30)},
    }
    world = {"crypto": _t(130, 120), "bitcoin": _t(50, 45), "maga": _t(20, 2), "football": _t(10, 0)}
    r = build(country_totals, world, "test")

    assert len(r["countries"]) >= 249                    # every country, with or without data
    us = next(c for c in r["countries"] if c["code"] == "US")
    assert us["total"] == 170 and us["ratio"] == round(137 / 170, 4)
    assert us["agendas"][0]["agenda"] == "Crypto & finance"
    assert us["hashtags"][0]["tag"] == "crypto"
    tn = next(c for c in r["countries"] if c["code"] == "TN")
    assert tn["low_data"] is (10 < LOW_DATA)
    fr = next(c for c in r["countries"] if c["code"] == "FR")
    assert fr["total"] == 0 and "agendas" not in fr      # no data, still listed
    assert r["world"]["unknown_location"] == 30


def test_export_lists_regions_and_short_names():
    from sus.export import build

    out = build({}, {}, "test")
    assert "SA" in out["regions"]["arab"]["codes"]
    names = {c["code"]: c["name"] for c in out["countries"]}
    assert names["PS"] == "Palestine"
