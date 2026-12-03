import asyncio
import hashlib
import html
import json
import os
import re
import unicodedata
from collections import Counter
from functools import lru_cache
from pathlib import Path
from time import time
from urllib.parse import quote, urlencode

import httpx

from . import config, datasets, wiktionary
from .enrichment import Groq, includes_word
from .network import SourceError, fetch_json
from .schemas import Example, Failure, ResearchRequest, ResearchResponse, Skipped, SourceRef, Word

DATA = Path(__file__).resolve().parents[2] / "src/features/vocabulary/data"
VALID_WORD = re.compile(r"^[a-z]+(?:-[a-z]+)*$")
POS = {"n": "noun", "v": "verb", "a": "adjective", "s": "adjective", "r": "adverb",
       "adj": "adjective", "adv": "adverb"}
ENGLISH_POS = set(POS.values()) | {"pronoun", "interjection", "preposition", "conjunction", "determiner", "article", "numeral"}
STOP = set("a an and about at describing discover english find for give in like me meaning of some that the to vocabulary word words with".split())
STYLE_BITS = {"literary": 1, "poetic": 2, "formal": 4, "archaic": 8, "technical": 16}
THEMES = {
    "sad": {"sad", "sadness", "grief", "sorrow", "melancholy", "despair", "mourning", "loss"},
    "positive": {"happy", "happiness", "joy", "hope", "optimism", "delight"},
    "confident": {"confidence", "confident", "courage", "boldness", "assurance"},
    "intimate": {"affection", "love", "romance", "intimate", "intimacy", "longing"},
    "sarcasm": {"sarcasm", "sarcastic", "mocking", "irony", "ironic"},
}
CEFR = {"A1": "easy", "A2": "easy", "B1": "medium", "B2": "medium", "C1": "hard", "C2": "advanced"}
POINTER = re.compile(r"^(?!(?:an?|the) )(?:[a-z-]+ ){0,6}(?:form|spelling|plural|singular|participle|tense|abbreviation|misspelling|inflection) of\b", re.I)


@lru_cache(maxsize=1)
def load_catalog():
    data = json.loads((DATA / "lexicon.json").read_bytes())
    categories = data["meta"]["categories"]
    entries = {}
    category_words = {category: [] for category in categories}
    for row in data["rows"].splitlines():
        word, cefr, _, zipf, style_bits, flags, category_bits, pos = row.split("\t")
        frequency, style_bits, flags, category_bits = float(zipf), int(style_bits), int(flags), int(category_bits)
        tier = CEFR.get(cefr) or next(level for threshold, level in [
            (4, "medium"), (3, "hard"), (2, "c2_plus"), (1.5, "rare"), (0, "very_rare")
        ] if frequency >= threshold)
        styles = {name for name, bit in STYLE_BITS.items() if bit & style_bits} or {"everyday"}
        memberships = {category for index, category in enumerate(categories) if category_bits & (1 << index)}
        for category in memberships:
            category_words[category].append(word)
        entries[word] = (tier, styles, flags, memberships, POS.get(pos[:1]))
    return entries, category_words


@lru_cache(maxsize=26)
def shard(letter):
    if letter not in "abcdefghijklmnopqrstuvwxyz" or len(letter) != 1:
        return {}
    return json.loads(json.loads((DATA / "senses" / f"{letter}.json").read_bytes())["data"])


def senses(word):
    return shard(word[:1]).get(word, [])


def records(value):
    return [item for item in value if isinstance(item, dict)] if isinstance(value, list) else []


def plain(value):
    if not isinstance(value, str):
        return ""
    return " ".join(html.unescape(re.sub(r"<[^>]*>", "", value[:5000])).split())


def usable(definition):
    return (12 if config.flag("VOCAB_REQUIRE_VERIFIED_DEFINITION") else 6) <= len(definition) <= 2500 and not POINTER.match(definition) and not re.search(
        r"\b(?:surname|given name|municipality|census-designated)\b", definition, re.I)


def clean_wordlist(values, word):
    if not isinstance(values, list):
        return []
    values = (plain(value) for value in values)
    return list(dict.fromkeys(item for item in values if item != word and 0 < len(item) <= 100))[:8]


def make_word(word, category, source, url, choices, wanted, license_name=None, attribution=None):
    choices = [choice for choice in choices if choice[0] in ENGLISH_POS and usable(choice[1])]
    choices.sort(key=lambda item: (item[0] != wanted, not item[2]))
    if not choices:
        return None
    pos, definition, examples, synonyms, antonyms, related, extra = choices[0]
    normalized = unicodedata.normalize("NFKC", definition).lower().split()
    key = json.dumps([word, source, pos, " ".join(normalized)], ensure_ascii=False, separators=(",", ":"))
    proof = SourceRef(provider=source, url=extra.get("source_url") or url, retrievedAt=int(time() * 1000),
                      license=extra.get("license") or license_name, attribution=attribution)
    examples = list(dict.fromkeys(text for value in examples if (text := plain(value)) and len(text) <= 1000))
    examples = examples[:config.examples_limit()]
    origin = plain(extra.get("origin"))[:1500] if config.etymology_enabled() else ""
    ipa = plain(extra.get("ipa"))[:120] if config.flag("VOCAB_INCLUDE_PRONUNCIATION") else ""
    return Word(
        id=word, word=word, senseId=hashlib.sha256(key.encode()).hexdigest()[:24], partOfSpeech=pos,
        definition=definition, example=examples[0] if examples else None,
        examples=[Example(text=text, source=proof) for text in examples],
        synonyms=clean_wordlist(synonyms, word) if config.flag("VOCAB_INCLUDE_SYNONYMS") else [],
        antonyms=clean_wordlist(antonyms, word) if config.flag("VOCAB_INCLUDE_ANTONYMS") else [],
        relatedWords=(clean_wordlist(related, word) or None) if config.flag("VOCAB_INCLUDE_RELATED_WORDS") else None,
        etymology=origin or None, etymologySource=proof if origin else None,
        pronunciation=ipa or None, pronunciationSource=proof if ipa else None,
        discoveryCategories=[category], source=proof,
    )


def wordnet_word(word, category, wanted):
    choices = [(POS.get(pos), definition[0].upper() + definition[1:] + ("" if definition[-1] in ".!?" else "."),
                examples, synonyms, antonyms, related, {})
               for pos, definition, examples, synonyms, antonyms, related in senses(word) if definition]
    url = config.endpoint("WORDNET_URL", "https://en-word.net/", "en-word.net") or "https://en-word.net/"
    return make_word(word, category, "wordnet", url, choices, wanted, "CC BY 4.0", "Open English WordNet 2025")


def values(value):
    return value if isinstance(value, list) else []


def link_to_wiki(provenance):
    from urllib.parse import urlsplit
    for value in values(provenance):
        if isinstance(value, str):
            try:
                parts = urlsplit(value)
            except ValueError:
                continue
            if parts.scheme == "https" and parts.netloc == "en.wiktionary.org" and parts.path.startswith("/wiki/"):
                return value
    return None


def remote_word(source, payload, word, category, wanted):
    if source == "dictionary":
        choices = [(plain(meaning.get("partOfSpeech")).lower(), plain(item.get("definition")), [item.get("example")],
                    item.get("synonyms"), item.get("antonyms"), [],
                    {"origin": entry.get("origin"), "ipa": entry.get("phonetic") or next(
                        (p["text"] for p in records(entry.get("phonetics")) if isinstance(p.get("text"), str)), ""),
                     "source_url": link_to_wiki(entry.get("sourceUrls")), "license": plain((entry.get("license") or {}).get("name"))
                     if isinstance(entry.get("license"), dict) else None})
                   for entry in records(payload) if plain(entry.get("word", word)).lower() == word
                   for meaning in records(entry.get("meanings")) for item in records(meaning.get("definitions"))]
        url = f"{config.dictionary().rstrip('/')}/{quote(word)}"
        return make_word(word, category, source, url, choices, wanted)
    if source == "wiktionary":
        english = payload.get("en") if isinstance(payload, dict) else None
        choices = [(plain(meaning.get("partOfSpeech")).lower(), plain(item.get("definition")),
                    values(item.get("examples")), [], [], [], {})
                   for meaning in records(english) for item in records(meaning.get("definitions"))]
        return make_word(word, category, source, f"{config.wiktionary().rstrip('/')}/wiki/{quote(word)}#English",
                         choices, wanted, "CC BY-SA 4.0", "Wiktionary contributors")
    matches = [(POS.get(parts[0]), plain(parts[-1]), [], [], [], [], {})
               for entry in records(payload) if entry.get("word") == word and isinstance(entry.get("defs"), list)
               for value in entry["defs"] if isinstance(value, str) and "\t" in value
               for parts in [value.split("\t", 1)]]
    return make_word(word, category, source, "https://www.datamuse.com/api/", matches, wanted)


def kaikki_word(word, category, wanted, entries):
    choices = []
    reference = config.endpoint("KAIKKI_URL", "https://kaikki.org/dictionary/English/", "kaikki.org")
    if not reference:
        return None
    for entry in records(entries):
        raw_pos = plain(entry.get("pos"))
        pos = POS.get(raw_pos, raw_pos)
        for sense in records(entry.get("senses")):
            tags = set(tag for tag in values(sense.get("tags")) if isinstance(tag, str))
            if tags.intersection({"vulgar", "offensive", "derogatory", "slur", "form-of", "alt-of", "obsolete"}):
                continue
            gloss = " ".join(plain(text) for text in values(sense.get("glosses")))
            examples = [item.get("text") for item in records(sense.get("examples"))]
            synonyms = [item.get("word") for item in records(sense.get("synonyms"))]
            antonyms = [item.get("word") for item in records(sense.get("antonyms"))]
            extra = {"origin": entry.get("etymology_text"), "ipa": next(
                (s["ipa"] for s in records(entry.get("sounds")) if isinstance(s.get("ipa"), str)), "")}
            choices.append((pos, gloss, examples, synonyms, antonyms, [], extra))
    source = make_word(word, category, "kaikki", reference, choices, wanted, "CC BY-SA 4.0", "Wiktionary contributors via Kaikki")
    return source


def add_tatoeba(word, rows):
    root = config.endpoint("TATOEBA_URL", "https://tatoeba.org/en/", "tatoeba.org")
    if not root:
        return word
    known = {example.text for example in word.examples}
    for _, identifier, text, author, license in rows:
        if len(word.examples) >= config.examples_limit():
            break
        text = plain(text)
        if text in known or not includes_word(text, word.id):
            continue
        word.examples.append(Example(text=text, source=SourceRef(provider="tatoeba",
            url=f"{root.rstrip('/')}/sentences/show/{identifier}", retrievedAt=int(time() * 1000),
            license=license, attribution=author)))
        known.add(text)
    if not word.example and word.examples:
        word.example = word.examples[0].text
    return word


def datamuse_url(key, term, limit):
    params = {key: term, "md": "d", "max": str(limit)}
    if token := (os.environ.get("DATAMUSE_API_KEY", "").strip() or os.environ.get("DATAMUSE_API", "").strip()):
        params["key"] = token
    return config.datamuse() + "?" + urlencode(params) if config.datamuse() else None


async def search(request: ResearchRequest) -> ResearchResponse:
    entries, category_words = load_catalog()
    keys = list(dict.fromkeys(re.findall(r"[a-z]+(?:-[a-z]+)*", request.prompt.lower())))
    keywords = [word for word in keys if word not in STOP and word not in STYLE_BITS][:12]
    themes = [category for category, triggers in THEMES.items() if triggers.intersection(keywords)]
    anchors = [word for word in keywords if any(word in THEMES[category] for category in themes)] or keywords
    enabled = set(request.enabledCategories)
    seen = set(request.excludedWordIds)
    sources = {source for source in request.sourceIds if config.enabled(source)}
    errors: dict[str, Failure] = {source: Failure(sourceId=source, code="source-disabled", retryable=False)
                                  for source in request.sourceIds if source not in sources}
    skipped = Counter()
    validated: list[Word] = []
    datamuse_matches = {}
    ai = Groq()

    max_seconds = config.number("RESEARCH_TIMEOUT_SECONDS", 35, 5, 90)
    concurrency = config.number("SCRAPE_MAX_CONCURRENT_REQUESTS", 2, 1, 8)
    # Disabling keepalive prevents a pinned TLS request to one source from sharing a connection with another source.
    async with httpx.AsyncClient(trust_env=False, limits=httpx.Limits(max_connections=concurrency, max_keepalive_connections=0)) as client:
        async def fetch(source, url):
            known = errors.get(source)
            if known and (known.code == "rate-limited" or not known.retryable):
                return None
            try:
                return await fetch_json(client, source, url)
            except SourceError as error:
                errors[source] = Failure(sourceId=source, code=error.code, retryable=error.retryable)
                return None

        async def verify(word):
            if not VALID_WORD.fullmatch(word):
                return None
            if word in seen:
                skipped["already-seen"] += 1
                return None
            if word not in entries:
                skipped["unclassified"] += 1
                return None
            tier, styles, flags, memberships, wanted = entries[word]
            requested_pos = next((kind for kind in ("adjective", "verb", "noun")
                                  if re.search(r"\b" + kind + r"s?\b", request.prompt, re.I)), None)
            if requested_pos:
                wanted = requested_pos
            if (tier not in request.difficulties or not styles.intersection(request.styles)
                    or memberships.difference(enabled | {"general"}) or not enabled.intersection(memberships)
                    or (flags & 4 and "sexual" not in enabled) or (flags & 2 and "insult" not in enabled)
                    or (flags & 1 and not enabled.intersection({"cuss", "vulgar"}))):
                skipped["filters"] += 1
                return None
            category = next((category for category in themes if category in memberships), sorted(enabled.intersection(memberships))[0])
            for source in ("dictionary", "wiktionary", "kaikki", "wordnet", "datamuse"):
                if source not in sources:
                    continue
                if source == "wordnet":
                    result = wordnet_word(word, category, wanted)
                elif source == "kaikki":
                    local = await asyncio.to_thread(datasets.kaikki_entries, word)
                    if local is None:
                        errors[source] = Failure(sourceId=source, code="dataset-not-installed", retryable=False)
                    result = kaikki_word(word, category, wanted, local)
                else:
                    if source == "datamuse":
                        payload = [datamuse_matches[word]] if word in datamuse_matches else await fetch(source, datamuse_url("sp", word, 1))
                    elif source == "dictionary":
                        payload = await fetch(source, f"{config.dictionary().rstrip('/')}/{quote(word)}" if config.dictionary() else None)
                    else:
                        payload = await fetch(source, f"{config.wiktionary().rstrip('/')}/api/rest_v1/page/definition/{quote(word)}"
                                              if config.wiktionary() else None)
                    result = remote_word(source, payload, word, category, wanted) if payload is not None else None
                if result and (not requested_pos or result.partOfSpeech == requested_pos):
                    if "tatoeba" in sources and len(result.examples) < config.examples_limit():
                        local = await asyncio.to_thread(datasets.tatoeba_examples, result.senseId)
                        if local is None:
                            errors["tatoeba"] = Failure(sourceId="tatoeba", code="dataset-not-installed", retryable=False)
                        else:
                            result = add_tatoeba(result, local)
                    return result
            skipped["no-verified-definition"] += 1
            return None

        loop = asyncio.get_running_loop()
        deadline = loop.time() + max_seconds
        try:
            async with asyncio.timeout_at(deadline) as lookup_budget:
                proposals = await ai.plan(request.prompt)
                candidates = proposals + list(anchors)
                if "wiktionary" in sources:
                    candidates.extend(await wiktionary.candidates(request.prompt, fetch))
                if "datamuse" in sources and keywords:
                    query = " ".join(keywords[:5])
                    for entry in records(await fetch("datamuse", datamuse_url("ml", query, 25))):
                        if isinstance(word := entry.get("word"), str) and VALID_WORD.fullmatch(word):
                            datamuse_matches[word] = entry
                            candidates.append(word)
                if "wordnet" in sources:
                    for keyword in anchors:
                        for _, _, _, synonyms, _, related in senses(keyword)[:2]:
                            candidates.extend(synonyms + related)
                for category in themes:
                    if category in enabled:
                        candidates.extend(category_words[category])
                candidates = list(dict.fromkeys(candidates))[:30]
                candidates = [word for word in candidates if VALID_WORD.fullmatch(word)]
                for index in range(0, len(candidates), concurrency):
                    pair = await asyncio.gather(*(verify(word) for word in candidates[index:index + concurrency]))
                    validated.extend(word for word in pair if word)
                    if len(validated) >= request.count:
                        break
                    if (validated and lookup_budget.when() == deadline and ai.remaining
                            and ai.status in ("ready", "used", "partial")):
                        lookup_budget.reschedule(deadline - min(7, max_seconds / 3))
        except TimeoutError:
            skipped["deadline"] += 1

        if validated and loop.time() < deadline:
            try:
                async with asyncio.timeout_at(deadline):
                    enrichments = await ai.enrich(validated[:request.count])
                    for word in validated:
                        word.enrichment = enrichments.get(word.id)
            except TimeoutError:
                if ai.status not in ("unavailable", "quota", "misconfigured"):
                    ai.status = "partial"

    if len(validated) < request.count and not skipped and not errors:
        skipped["too-few-candidates"] += request.count - len(validated)
    return ResearchResponse(
        runId=request.runId, status="completed" if len(validated) >= request.count else "failed" if not validated and errors else "partial",
        words=validated[:request.count], requestedCount=request.count,
        skipped=[Skipped(reason=reason, count=count) for reason, count in skipped.items()],
        sourceErrors=list(errors.values()), aiStatus=ai.status, aiCalls=ai.calls,
    )
