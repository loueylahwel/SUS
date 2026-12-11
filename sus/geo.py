"""Country detection for an engaging account.

Twitter gives two location signals:

1. ``place.country_code`` on a tweet: set when the tweet was tagged with a
   place. Reliable, but rare (about 2% of tweets in fox8-23).
2. The free-text profile location ("Los Angeles, CA", "Texas", "Brasil"):
   common, but self-declared. A fake account can claim any country, so the
   result is "where the account says it is", not where it really is.

``infer_country`` uses the place code when there is one, else reads the
profile text, and returns an ISO 3166 alpha-2 code, or ``UNKNOWN`` ("ZZ").
"""

from __future__ import annotations

import re
from functools import lru_cache

UNKNOWN = "ZZ"  # ISO 3166 user-assigned code, used here for "no country found"

# Regions the public dashboard can focus on. Arab League members plus Western Sahara.
REGIONS = {
    "arab": {
        "name": "Arab world & North Africa",
        "codes": ["DZ", "BH", "KM", "DJ", "EG", "IQ", "JO", "KW", "LB", "LY", "MR", "MA",
                  "OM", "PS", "QA", "SA", "SO", "SD", "SY", "TN", "AE", "YE", "EH"],
    },
}

# Common spellings that pycountry does not list.
_ALIASES = {
    "usa": "US", "u.s.a": "US", "u.s.a.": "US", "u.s": "US", "u.s.": "US", "us": "US",
    "united states": "US", "united states of america": "US", "america": "US",
    "uk": "GB", "u.k.": "GB", "england": "GB", "scotland": "GB", "wales": "GB",
    "great britain": "GB", "britain": "GB", "northern ireland": "GB",
    "brasil": "BR", "méxico": "MX", "españa": "ES", "deutschland": "DE",
    "türkiye": "TR", "turkey": "TR", "russia": "RU", "south korea": "KR", "korea": "KR",
    "uae": "AE", "dubai": "AE", "iran": "IR", "vietnam": "VN", "tunisie": "TN",
    "algérie": "DZ", "maroc": "MA", "italia": "IT", "nederland": "NL", "holland": "NL",
    "the netherlands": "NL", "česko": "CZ", "czech republic": "CZ", "ivory coast": "CI",
    "taiwan": "TW", "hong kong": "HK", "palestine": "PS", "syria": "SY", "venezuela": "VE",
    "bolivia": "BO", "tanzania": "TZ", "laos": "LA", "moldova": "MD",
}

# Big cities that often appear alone in profiles.
_CITIES = {
    "new york": "US", "nyc": "US", "los angeles": "US", "chicago": "US", "houston": "US",
    "san francisco": "US", "seattle": "US", "boston": "US", "miami": "US", "atlanta": "US",
    "dallas": "US", "washington dc": "US", "washington, dc": "US", "las vegas": "US",
    "london": "GB", "manchester": "GB", "paris": "FR", "berlin": "DE", "madrid": "ES",
    "barcelona": "ES", "rome": "IT", "milan": "IT", "amsterdam": "NL", "toronto": "CA",
    "vancouver": "CA", "montreal": "CA", "sydney": "AU", "melbourne": "AU",
    "são paulo": "BR", "sao paulo": "BR", "rio de janeiro": "BR", "mexico city": "MX",
    "buenos aires": "AR", "lagos": "NG", "nairobi": "KE", "johannesburg": "ZA",
    "cairo": "EG", "tunis": "TN", "sfax": "TN", "casablanca": "MA", "algiers": "DZ",
    "istanbul": "TR", "moscow": "RU", "mumbai": "IN", "delhi": "IN", "new delhi": "IN",
    "bangalore": "IN", "karachi": "PK", "lahore": "PK", "dhaka": "BD", "jakarta": "ID",
    "manila": "PH", "bangkok": "TH", "singapore": "SG", "kuala lumpur": "MY",
    "tokyo": "JP", "seoul": "KR", "beijing": "CN", "shanghai": "CN", "riyadh": "SA",
    "tehran": "IR", "tel aviv": "IL", "doha": "QA", "abu dhabi": "AE",
}

# The Arab world and North Africa: spellings, French names, Arabic script and
# big cities, since profiles there rarely use the English country name.
_ARAB_WORLD = {
    # Saudi Arabia
    "ksa": "SA", "k.s.a": "SA", "saudi": "SA", "saudia": "SA", "saudia arabia": "SA",
    "saudi arabia": "SA", "jeddah": "SA", "jiddah": "SA", "mecca": "SA", "makkah": "SA",
    "medina": "SA", "madinah": "SA", "dammam": "SA", "khobar": "SA", "al khobar": "SA",
    "السعودية": "SA", "المملكة العربية السعودية": "SA", "الرياض": "SA", "جدة": "SA",
    "مكة": "SA", "مكة المكرمة": "SA", "المدينة المنورة": "SA", "الدمام": "SA",
    # United Arab Emirates
    "u.a.e": "AE", "u.a.e.": "AE", "emirates": "AE", "sharjah": "AE", "ajman": "AE",
    "الإمارات": "AE", "الامارات": "AE", "دبي": "AE", "أبوظبي": "AE", "ابوظبي": "AE",
    # Gulf
    "kuwait city": "KW", "الكويت": "KW", "قطر": "QA", "الدوحة": "QA",
    "manama": "BH", "البحرين": "BH", "muscat": "OM", "عمان": "OM", "مسقط": "OM",
    # Levant, Iraq, Yemen
    "amman": "JO", "الأردن": "JO", "الاردن": "JO", "beirut": "LB", "liban": "LB",
    "لبنان": "LB", "بيروت": "LB", "damascus": "SY", "aleppo": "SY", "سوريا": "SY",
    "دمشق": "SY", "baghdad": "IQ", "erbil": "IQ", "basra": "IQ", "العراق": "IQ",
    "بغداد": "IQ", "gaza": "PS", "ramallah": "PS", "فلسطين": "PS", "غزة": "PS",
    "sanaa": "YE", "aden": "YE", "اليمن": "YE", "صنعاء": "YE",
    # Egypt and Sudan
    "egypte": "EG", "égypte": "EG", "alexandria": "EG", "giza": "EG", "مصر": "EG",
    "القاهرة": "EG", "الإسكندرية": "EG", "khartoum": "SD", "السودان": "SD",
    # Maghreb
    "tunisie": "TN", "sousse": "TN", "bizerte": "TN", "nabeul": "TN", "monastir": "TN",
    "تونس": "TN", "صفاقس": "TN", "algérie": "DZ", "algerie": "DZ", "alger": "DZ",
    "oran": "DZ", "constantine": "DZ", "الجزائر": "DZ", "وهران": "DZ",
    "maroc": "MA", "rabat": "MA", "marrakech": "MA", "marrakesh": "MA", "fes": "MA",
    "fès": "MA", "tanger": "MA", "tangier": "MA", "agadir": "MA", "المغرب": "MA",
    "الرباط": "MA", "الدار البيضاء": "MA", "libye": "LY", "tripoli": "LY",
    "benghazi": "LY", "ليبيا": "LY", "طرابلس": "LY", "nouakchott": "MR",
    "mauritanie": "MR", "موريتانيا": "MR",
}

# Words that say nothing about a country.
_NOWHERE = {"worldwide", "earth", "global", "internet", "everywhere", "online", "planet earth"}


@lru_cache(maxsize=1)
def _lookup() -> tuple[dict[str, str], dict[str, str]]:
    """Name → country code, and US state abbreviation → "US"."""
    import pycountry

    names: dict[str, str] = {}
    for c in pycountry.countries:
        for attr in ("name", "official_name", "common_name"):
            value = getattr(c, attr, None)
            if value:
                names[value.lower()] = c.alpha_2
    us_abbrev: dict[str, str] = {}
    for s in pycountry.subdivisions.get(country_code="US"):
        # A US state name wins over a country of the same name ("Georgia"):
        # on English-language Twitter, the state is by far the usual meaning.
        names[s.name.lower()] = "US"
        us_abbrev[s.code.split("-")[1]] = "US"
    names.update(_ALIASES)
    names.update(_CITIES)
    names.update(_ARAB_WORLD)
    return names, us_abbrev


_SPLIT = re.compile(r"[,،/|·•\-–—;()]+")


def country_from_text(location: str | None) -> str:
    """Best guess at the country in a free-text profile location."""
    text = (location or "").strip()
    if not text:
        return UNKNOWN
    names, us_abbrev = _lookup()
    whole = text.lower().strip(" .!")
    if whole in _NOWHERE:
        return UNKNOWN
    if whole in names:
        return names[whole]
    parts = [p.strip(" .!") for p in _SPLIT.split(text) if p.strip(" .!")]
    # The country is usually the last part: "Austin, TX", "Lyon, France".
    for part in reversed(parts):
        if part.isupper() and part in us_abbrev:     # "TX", "NY": only in capitals
            return "US"
        low = part.lower()
        if low in names:
            return names[low]
    return UNKNOWN


def infer_country(location: str | None = None, place_country_code: str | None = None) -> str:
    """Country of an engaging account: tweet place first, then profile text."""
    code = (place_country_code or "").strip().upper()
    if len(code) == 2 and code.isalpha():
        return code
    return country_from_text(location)


def country_name(code: str) -> str:
    """Readable name for a code, for reports."""
    if code == UNKNOWN:
        return "Unknown"
    import pycountry

    if code in _SHORT_NAMES:
        return _SHORT_NAMES[code]
    c = pycountry.countries.get(alpha_2=code)
    return getattr(c, "common_name", None) or getattr(c, "name", None) or code


# Everyday names where ISO only has an official "X, Y of" form.
_SHORT_NAMES = {
    "PS": "Palestine", "CD": "DR Congo", "FM": "Micronesia", "VA": "Vatican City",
    "FK": "Falkland Islands", "VG": "British Virgin Islands", "VI": "US Virgin Islands",
    "MF": "Saint Martin", "SX": "Sint Maarten", "CC": "Cocos Islands",
    "SH": "Saint Helena", "BQ": "Caribbean Netherlands",
}
