"""Group hashtags into agendas a normal reader understands.

A hashtag like #binanceblockchainweek means little on its own; "Crypto &
finance" does. Each topic is put in the first agenda whose exact words or
word fragments match; anything else is "Other".

The lists are hand-written from the hashtags seen in our data. They describe
subject areas, not political sides: "Politics" holds #maga and #blacklivesmatter
alike.
"""

from __future__ import annotations

OTHER = "Other"

# (agenda, exact hashtags, fragments that may appear anywhere in the hashtag)
AGENDAS: list[tuple[str, set[str], tuple[str, ...]]] = [
    ("Crypto & finance",
     {"btc", "eth", "bnb", "sbf", "fud", "fomo", "hodl", "defi", "nft", "nfts", "web3", "doge",
      "solana", "ripple", "xrp", "crofam", "airdrop", "algorand", "lightning", "stocks", "forex"},
     ("crypto", "bitcoin", "ethereum", "coin", "nft", "blockchain", "binance", "kucoin",
      "altcoin", "bearmarket", "bullmarket", "leverage", "decentraliz", "token", "trading",
      "invest")),
    ("News & media",
     {"breaking", "latest", "update", "news", "ottnews", "factsmatter", "factcheck"},
     ("news", "breaking", "headline", "journalis")),
    ("Politics",
     {"maga", "kag", "qanon", "potus", "tcot", "trump", "brexit", "uktostay", "politics",
      "blacklivesmatter", "netneutrality", "marchforourlives", "resist", "election", "vote"},
     ("trump", "biden", "brexit", "election", "politic", "maga", "democrat", "republican",
      "congress", "parliament", "president", "govern", "protest", "liberal", "conservative")),
    ("Health",
     {"covid19", "coronavirus", "health", "vegan", "fitness", "cardioglow", "autismacceptancemonth"},
     ("covid", "corona", "vaccin", "health", "fitness", "medic", "pandemic", "mentalhealth",
      "autism", "cancer", "diet")),
    ("Tech & AI",
     {"ai", "ux", "startup", "datascience", "machinelearning", "bigdata", "isocell",
      "galaxys23", "tech"},
     ("tech", "data", "machinelearning", "galaxy", "iphone", "android", "software", "gaming",
      "nintendo", "cyber", "startup", "chatgpt")),
    ("Sports",
     {"f1", "ausgp", "abudhabigp", "mufc", "superbowl", "run", "runner", "nfl", "nba"},
     ("football", "soccer", "f1", "gp", "league", "cup", "olympic", "sport", "tennis",
      "basketball", "cricket")),
    ("Entertainment",
     {"tvtime", "emmerdale", "modernfamily", "survivor", "music", "bts", "btsarmy",
      "gameofthrones", "starwars", "nefariousmovie", "redvelvet", "rhonj", "thebachelor",
      "iheartawards", "htgawm", "criticalrole", "animalcrossing", "acnh", "mersal", "art",
      "photography", "kpop", "dwts", "askdirectioner", "bestboyband", "hearties",
      "posefx", "secondact"},
     ("movie", "film", "music", "award", "series", "netflix", "anime", "fanarmy", "concert",
      "bbb", "bachelor", "show")),
    ("Marketing & giveaways",
     {"giveaway", "contest", "ad", "marketing", "leadgeneration", "jobs", "repost", "promo"},
     ("giveaway", "contest", "marketing", "promo", "discount", "sale", "followback", "job")),
    ("Lifestyle & mood",
     {"sarcasm", "sarcasmalert", "blessed", "gorgeous", "love", "positivevibes",
      "positivevibesonly", "weekendvibes", "sorrynotsorry", "notimpressed", "nothanks",
      "mondaymotivation", "tbt", "newprofilepic", "spreadlove", "cooking", "grateful", "life"},
     ("vibes", "motivation", "love", "mood", "sarcas", "blessed", "selfie", "food", "travel")),
]

AGENDA_NAMES = [name for name, _, _ in AGENDAS] + [OTHER]


def agenda_of(topic: str) -> str:
    """The agenda a hashtag belongs to (topic given without '#')."""
    t = topic.lower().lstrip("#")
    for name, exact, _ in AGENDAS:
        if t in exact:
            return name
    for name, _, fragments in AGENDAS:
        if any(f in t for f in fragments):
            return name
    return OTHER


def by_agenda(topics: dict[str, dict]) -> dict[str, dict]:
    """Add per-topic totals up into per-agenda totals."""
    out: dict[str, dict] = {}
    for topic, t in topics.items():
        a = out.setdefault(agenda_of(topic), {"total": 0, "suspicious": 0, "known": 0, "topics": 0})
        a["total"] += t["total"]
        a["suspicious"] += t["suspicious"]
        a["known"] += t.get("known", 0)
        a["topics"] += 1
    return out
