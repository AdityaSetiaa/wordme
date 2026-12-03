"""Candidate lists from the configured Wikimedia Action API."""

import re
from datetime import UTC, datetime
from urllib.parse import unquote, urlencode, urlsplit

from . import config

CATEGORIES = (
    ("WIKTIONARY_RARE_WORDS_URL", r"\brare\b"),
    ("WIKTIONARY_UNCOMMON_WORDS_URL", r"\buncommon\b"),
    ("WIKTIONARY_IDIOMS_URL", r"\bidioms?\b"),
    ("WIKTIONARY_USAGE_URL", r"\b(?:register|usage)\b"),
    ("WIKTIONARY_ADJECTIVES_URL", r"\badjectives?\b"),
    ("WIKTIONARY_VERBS_URL", r"\bverbs?\b"),
    ("WIKTIONARY_NOUNS_URL", r"\bnouns?\b"),
)


async def candidates(prompt, fetch):
    api = config.wiktionary_api()
    if not api:
        return []
    found = []
    for name, pattern in CATEGORIES:
        if not re.search(pattern, prompt, re.I):
            continue
        reference = config.endpoint(name, "", "en.wiktionary.org")
        if not reference:
            continue
        title = unquote(urlsplit(reference).path.removeprefix("/wiki/"))
        if not title.startswith("Category:"):
            continue
        result = await fetch("wiktionary", api + "?" + urlencode({
            "action": "query", "list": "categorymembers", "cmtitle": title, "cmlimit": 20, "cmnamespace": 0,
            "cmtype": "page", "format": "json", "formatversion": 2,
        }))
        query = result.get("query") if isinstance(result, dict) else None
        items = query.get("categorymembers") if isinstance(query, dict) else None
        if isinstance(items, list):
            found.extend(str(item.get("title", "")) for item in items if isinstance(item, dict))
        # One bounded request for the first explicitly named Wiktionary category.
        break
    if re.search(r"\bword of the day\b", prompt, re.I):
        reference = config.endpoint("WIKTIONARY_WORD_OF_DAY_URL", "", "en.wiktionary.org")
        if reference:
            page = unquote(urlsplit(reference).path.removeprefix("/wiki/"))
            now = datetime.now(UTC)
            page = f"{page}/{now.year}/{now.strftime('%B')} {now.day}"
            result = await fetch("wiktionary", api + "?" + urlencode({
                "action": "parse", "page": page, "prop": "wikitext", "format": "json", "formatversion": 2,
            }))
            parsed = result.get("parse") if isinstance(result, dict) else None
            wikitext = parsed.get("wikitext") if isinstance(parsed, dict) else None
            match = re.search(r"\{\{\s*WOTD\s*\|\s*([a-z]+(?:-[a-z]+)*)\s*\|",
                              wikitext, re.I) if isinstance(wikitext, str) else None
            if match:
                found.insert(0, match.group(1))
    return found
