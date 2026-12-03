import asyncio
import socket
import uuid

import httpx
import pytest

from research.app import discovery, network
from research.app.main import app
from research.app.schemas import ResearchRequest

SECRET = "test-service-secret-for-local-suite-only"
DEFAULT = {
    "prompt": "Words for quiet sadness",
    "sourceIds": ["wordnet"],
    "count": 5,
    "difficulties": ["easy", "medium", "hard", "advanced", "c2_plus", "rare", "very_rare"],
    "styles": ["everyday", "formal", "literary", "poetic"],
    "enabledCategories": ["general", "positive", "sad", "confident", "sarcasm", "intimate"],
    "excludedWordIds": [],
}


def payload(**values):
    return {"runId": str(uuid.uuid4()), **DEFAULT, **values}


def test_service_auth_and_validated_input(monkeypatch):
    monkeypatch.setenv("RESEARCH_API_SECRET", SECRET)
    async def run():
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
            auth = {"Authorization": "Bearer " + SECRET}
            assert (await client.get("/health")).json() == {"ready": True}
            assert (await client.post("/v1/research", json=payload())).status_code == 401
            assert (await client.post("/v1/research", json=payload(sourceIds=["custom"]), headers=auth)).status_code == 422
            assert (await client.post("/v1/research", json=payload(count=100), headers=auth)).status_code == 422
            assert (await client.post("/v1/research", content="x" * (2 * 1024 * 1024 + 1), headers=auth)).status_code == 413
            result = (await client.post("/v1/research", json=payload(), headers=auth)).json()
        assert len(result["words"]) == 5
        assert result["words"][0]["id"] == "sadness"
        assert len({word["id"] for word in result["words"]}) == 5
        assert all(word["source"]["provider"] == "wordnet" for word in result["words"])
    asyncio.run(run())


def test_unavailable_selected_source_keeps_partial_wordnet_evidence(monkeypatch):
    async def fetch(client, source, url):
        assert source == "dictionary"
        raise network.SourceError("rate-limited", True)

    monkeypatch.setattr(discovery, "fetch_json", fetch)
    request = ResearchRequest.model_validate(payload(
        sourceIds=["dictionary", "wordnet"], count=15, prompt="Words for melancholy", excludedWordIds=["melancholy"]))
    result = asyncio.run(discovery.search(request))
    assert result.words
    assert all(word.id != "melancholy" and word.source.provider == "wordnet" for word in result.words)
    assert result.sourceErrors[0].code == "rate-limited"


def test_omitted_sources_are_never_contacted_and_unknown_words_skip(monkeypatch):
    async def fetch(client, source, url):
        raise AssertionError("WordNet-only runs must never access a remote source")

    monkeypatch.setattr(discovery, "fetch_json", fetch)
    request = ResearchRequest.model_validate(payload(prompt="zzfoobar", sourceIds=["wordnet"]))
    result = asyncio.run(discovery.search(request))
    assert result.status == "partial"
    assert not result.words
    assert result.skipped[0].reason == "unclassified"


def test_dns_rejects_mixed_private_results(monkeypatch):
    monkeypatch.setattr(socket, "getaddrinfo", lambda *args, **kwargs: [
        (socket.AF_INET, socket.SOCK_STREAM, 6, "", ("93.184.215.14", 443)),
        (socket.AF_INET, socket.SOCK_STREAM, 6, "", ("169.254.169.254", 443)),
    ])
    with pytest.raises(network.SourceError, match="blocked-address"):
        network.public_addresses("api.datamuse.com")


def test_http_client_pins_ip_and_never_follows_redirect(monkeypatch):
    monkeypatch.setattr(network, "public_addresses", lambda _host: ("93.184.215.14",))

    def transport(request):
        assert request.url.host == "93.184.215.14"
        assert request.headers["Host"] == "api.datamuse.com"
        assert request.extensions["sni_hostname"] == "api.datamuse.com"
        return httpx.Response(302, headers={"location": "https://127.0.0.1/private"})

    async def run():
        async with httpx.AsyncClient(transport=httpx.MockTransport(transport)) as client:
            with pytest.raises(network.SourceError, match="blocked-redirect"):
                await network.fetch_json(client, "datamuse", "https://api.datamuse.com/words?ml=sadness")
            with pytest.raises(network.SourceError, match="blocked-url"):
                await network.fetch_json(client, "datamuse", "https://127.0.0.1/words")
    asyncio.run(run())


def test_configured_wiktionary_category_uses_action_api(monkeypatch):
    from urllib.parse import parse_qs, urlsplit
    from research.app import wiktionary

    monkeypatch.setenv("WIKTIONARY_NOUNS_URL", "https://en.wiktionary.org/wiki/Category:English_nouns")
    monkeypatch.setenv("WIKTIONARY_API_URL", "https://en.wiktionary.org/w/api.php")
    urls = []

    async def fetch(source, url):
        urls.append(url)
        assert source == "wiktionary"
        return {"query": {"categorymembers": [{"title": "melancholy"}]}}

    assert asyncio.run(wiktionary.candidates("English nouns", fetch)) == ["melancholy"]
    parts = urlsplit(urls[0])
    assert parts.hostname == "en.wiktionary.org" and parts.path == "/w/api.php"
    assert parse_qs(parts.query)["cmtitle"] == ["Category:English_nouns"]


def test_local_kaikki_and_reviewed_tatoeba_sources(tmp_path, monkeypatch):
    from contextlib import closing
    import json
    import sqlite3
    from research.app import datasets

    monkeypatch.setenv("ENABLE_KAIKKI", "true")
    monkeypatch.setenv("ENABLE_TATOEBA", "true")
    monkeypatch.setenv("VOCAB_EXAMPLES_PER_WORD", "2")
    monkeypatch.setenv("VOCAB_DATASET_DB", str(tmp_path / "lexical.sqlite3"))
    entry = {"word": "taciturn", "lang_code": "en", "pos": "adj", "etymology_text": "From Latin taciturnus.",
             "senses": [{"glosses": ["Habitually quiet."], "examples": [{"text": "He was taciturn throughout the meeting."}]}]}
    kaikki = tmp_path / "kaikki.jsonl"
    kaikki.write_text(json.dumps(entry) + "\n")
    word = discovery.kaikki_word("taciturn", "general", "adjective", [entry])
    examples = tmp_path / "reviewed.tsv"
    examples.write_text(f"{word.senseId}\t123\tHe remained taciturn at dinner.\tFixture author\tCC BY 2.0 FR\n")
    with closing(sqlite3.connect(datasets.database_path())) as db:
        db.executescript(datasets.SCHEMA)
        assert datasets.import_kaikki(db, kaikki) == 1
        assert datasets.import_tatoeba(db, examples) == 1
        db.commit()

    async def no_network(*args):
        raise AssertionError("Local datasets must not hit remote sources")

    monkeypatch.setattr(discovery, "fetch_json", no_network)
    request = ResearchRequest.model_validate(payload(prompt="taciturn", sourceIds=["kaikki", "tatoeba"], count=1))
    answer = asyncio.run(discovery.search(request)).words[0]
    assert answer.source.provider == "kaikki"
    assert answer.etymology == "From Latin taciturnus."
    assert [example.source.provider for example in answer.examples] == ["kaikki", "tatoeba"]
    assert answer.examples[-1].source.attribution == "Fixture author"
