"""Validated environment settings shared by the research adapters."""

import os
from urllib.parse import urlsplit

FLAGS = {
    "dictionary": "ENABLE_FREE_DICTIONARY", "wiktionary": "ENABLE_WIKTIONARY", "wordnet": "ENABLE_WORDNET",
    "datamuse": "ENABLE_DATAMUSE", "kaikki": "ENABLE_KAIKKI", "tatoeba": "ENABLE_TATOEBA",
}


def flag(name, default=True):
    value = os.getenv(name, "").strip().lower()
    return value in ("true", "1") if value else default


def enabled(source):
    return flag(FLAGS[source], source not in ("kaikki", "tatoeba"))


def number(name, default, low, high, cast=int):
    try:
        value = cast(os.getenv(name, ""))
        return value if low <= value <= high else default
    except ValueError:
        return default


def endpoint(name, default, host, alias=None):
    value = os.getenv(name, "").strip() or (os.getenv(alias, "").strip() if alias else "") or default
    try:
        parts = urlsplit(value)
    except ValueError:
        return None
    if parts.scheme != "https" or parts.netloc != host or parts.query or parts.fragment:
        return None
    return value


def allowed(host):
    raw = os.getenv("SCRAPE_ALLOWED_DOMAINS", "").strip()
    return not raw or host in raw.replace(",", " ").lower().split()


def datamuse():
    return endpoint("DATAMUSE_API_URL", "https://api.datamuse.com/words", "api.datamuse.com")


def dictionary():
    return endpoint("FREE_DICTIONARY_API_URL", "https://api.dictionaryapi.dev/api/v2/entries/en/", "api.dictionaryapi.dev",
                    "FREE_DICTIONARY_API")


def wiktionary():
    return endpoint("WIKTIONARY_URL", "https://en.wiktionary.org/", "en.wiktionary.org")


def wiktionary_api():
    return endpoint("WIKTIONARY_API_URL", "https://en.wiktionary.org/w/api.php", "en.wiktionary.org")


def examples_limit():
    return number("VOCAB_EXAMPLES_PER_WORD", 3, 1, 3)


def etymology_enabled():
    return flag("VOCAB_INCLUDE_ETYMOLOGY") if os.getenv("VOCAB_INCLUDE_ETYMOLOGY", "").strip() else flag("VOCAB_INCLUDE_ETYMology")
