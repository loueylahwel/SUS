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


def test_export_adds_several_csvs_together(tmp_path):
    import csv

    from scripts.convert_cresci import EXTRA_FIELDS, tweet_to_event
    from sus.export import _from_csv
    from sus.ingest import EVENT_FIELDS, OPTIONAL_FIELDS

    def write(name, uid, location):
        user = {"id": uid, "screen_name": "u" + uid, "created_at": "Tue Jun 11 11:20:35 +0000 2013",
                "followers_count": "50", "friends_count": "60", "statuses_count": "70",
                "location": location}
        tweet = {"id": "1" + uid, "text": "match day #football", "created_at": "Fri May 01 00:18:11 +0000 2015"}
        path = tmp_path / name
        with open(path, "w", newline="", encoding="utf-8") as f:
            writer = csv.DictWriter(f, fieldnames=EVENT_FIELDS + OPTIONAL_FIELDS + EXTRA_FIELDS)
            writer.writeheader()
            writer.writerow(tweet_to_event(tweet, user, "genuine_accounts"))
        return str(path)

    countries, world = _from_csv(write("a.csv", "1", "Roma, Italia"), write("b.csv", "2", "Tokyo, Japan"))
    assert {"IT", "JP"} <= set(countries)
    assert world["football"]["total"] == 2
    assert world["football"]["known"] == 0  # both accounts are labelled genuine


def test_export_adds_known_fakes_from_dataset_labels():
    country_totals = {"IT": {"calcio": {**_t(10, 1), "known": 8}}}
    world = {"calcio": {**_t(10, 1), "known": 8}}
    r = build(country_totals, world, "test")
    assert r["labelled"] is True
    it = next(c for c in r["countries"] if c["code"] == "IT")
    assert (it["known"], it["known_ratio"]) == (8, 0.8)
    assert it["agendas"][0]["known"] == 8
    assert r["world"]["known_ratio"] == 0.8
    fr = next(c for c in r["countries"] if c["code"] == "FR")
    assert fr["known"] == 0
    unlabelled = build({"IT": {"calcio": _t(10, 1)}}, {"calcio": _t(10, 1)}, "test")
    assert unlabelled["labelled"] is False and "known" not in unlabelled["world"]
