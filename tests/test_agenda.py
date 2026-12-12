import pytest

from sus.agenda import AGENDA_NAMES, OTHER, agenda_of, by_agenda


@pytest.mark.parametrize("topic, agenda", [
    ("crypto", "Crypto & finance"),
    ("binanceblockchainweek", "Crypto & finance"),   # fragment match
    ("#Bitcoin", "Crypto & finance"),                # '#' and case are ignored
    ("breaking", "News & media"),
    ("maga", "Politics"),
    ("blacklivesmatter", "Politics"),
    ("covid19", "Health"),
    ("machinelearning", "Tech & AI"),
    ("superbowl", "Sports"),
    ("gameofthrones", "Entertainment"),
    ("giveaway", "Marketing & giveaways"),
    ("positivevibesonly", "Lifestyle & mood"),
    ("da27", OTHER),
])
def test_agenda_of(topic, agenda):
    assert agenda_of(topic) == agenda


def test_every_agenda_has_a_name_in_the_list():
    assert OTHER in AGENDA_NAMES and len(AGENDA_NAMES) == len(set(AGENDA_NAMES))


def test_by_agenda_adds_up_topics():
    totals = {"crypto": {"total": 10, "suspicious": 8}, "bitcoin": {"total": 5, "suspicious": 5},
              "maga": {"total": 4, "suspicious": 1}}
    out = by_agenda(totals)
    assert out["Crypto & finance"] == {"total": 15, "suspicious": 13, "known": 0, "topics": 2}
    assert out["Politics"]["total"] == 4
