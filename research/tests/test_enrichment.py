import asyncio
import json
import uuid

import httpx

from research.app import discovery, enrichment
from research.app.schemas import ResearchRequest

REQUEST = {
    "runId": str(uuid.uuid4()),
    "prompt": "Quiet sadness in a literary register",
    "sourceIds": ["wordnet"],
    "count": 2,
    "difficulties": ["easy", "medium", "hard", "advanced", "c2_plus", "rare", "very_rare"],
    "styles": ["everyday", "formal", "literary", "poetic"],
    "enabledCategories": ["general", "positive", "sad", "confident", "sarcasm", "intimate"],
    "excludedWordIds": [],
}


def test_plan_and_batch_with_evidence_validation(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "test-only")
    monkeypatch.setenv("GROQ_MODEL", "test-model")
    enrichment.cache.clear()
    enrichment.cooldown.clear()

    requests = []

    async def completion(self, messages, max_tokens, schema):
        payload = json.loads(messages[1]["content"])
        requests.append(payload)
        if "theme" in payload:
            return json.dumps({"candidates": ["sadness", "zzsomeseudoword", "melancholy"]})
        rows = payload["senses"]
        assert rows[0]["definition"] and set(rows[0]) == {"definition", "pos", "id", "senseId", "synonyms", "needsExample"}
        return json.dumps({"enrichments": [{
            "id": rows[0]["id"], "senseId": rows[0]["senseId"],
            "explanation": "Feeling unhappy about something.",
            "example": "The sun rose and everyone went home.",
            "nuances": {"fiction": "This is an unsupported comparison."},
        }, {
            "id": rows[1]["id"], "senseId": "1" * 24, "explanation": "A different sense."
        }]})

    monkeypatch.setattr(enrichment.Groq, "_completion", completion)
    result = asyncio.run(discovery.search(ResearchRequest.model_validate(REQUEST)))
    assert result.aiCalls == 2
    assert result.aiStatus == "partial"
    assert [word.id for word in result.words] == ["sadness", "melancholy"]
    assert result.words[0].source.provider == "wordnet"
    assert result.words[0].enrichment.explanation == "Feeling unhappy about something."
    assert result.words[0].enrichment.example is None
    assert result.words[0].enrichment.nuances == {}
    assert result.words[1].enrichment is None
    assert len(requests) == 2
    assert any(item.reason == "unclassified" for item in result.skipped)

    word = result.words[0]
    ai = enrichment.Groq()
    hit = asyncio.run(ai.enrich([word]))
    assert hit[word.id] == word.enrichment
    assert ai.calls == 0


def test_ai_quota_and_missing_credentials_keep_verification_working(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "test-only")
    monkeypatch.setenv("GROQ_MODEL", "quota-model")
    enrichment.cache.clear()
    enrichment.cooldown.clear()

    async def completion(self, messages, max_tokens, schema):
        request = httpx.Request("POST", enrichment.URL)
        response = httpx.Response(429, request=request)
        response.raise_for_status()

    monkeypatch.setattr(enrichment.Groq, "_completion", completion)
    result = asyncio.run(discovery.search(ResearchRequest.model_validate(REQUEST)))
    assert result.aiStatus == "quota" and result.aiCalls == 1 and result.words and not result.words[0].enrichment
    result = asyncio.run(discovery.search(ResearchRequest.model_validate(REQUEST)))
    assert result.aiStatus == "quota" and result.aiCalls == 0

    monkeypatch.delenv("GROQ_API_KEY")
    result = asyncio.run(discovery.search(ResearchRequest.model_validate(REQUEST)))
    assert result.aiStatus == "unavailable" and result.aiCalls == 0 and result.words


def test_one_repair_and_restrict_examples(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "test-only")
    monkeypatch.setenv("GROQ_MODEL", "repair-model")
    attempts = 0

    async def completion(self, messages, max_tokens, schema):
        nonlocal attempts
        attempts += 1
        return "{broken" if attempts == 1 else '{"candidates":["taciturn"]}'

    monkeypatch.setattr(enrichment.Groq, "_completion", completion)
    ai = enrichment.Groq()
    assert asyncio.run(ai.plan("quiet people")) == ["taciturn"] and ai.calls == 2

    assert enrichment.includes_word("She carried the book home.", "carry")
    assert not enrichment.includes_word("The book was under the couch.", "carry")


def test_schema_model_uses_structured_output_and_repairs_validation_error(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "test-only")
    monkeypatch.setenv("GROQ_MODEL", "openai/gpt-oss-20b")
    calls = []

    def answer(request):
        data = json.loads(request.content)
        calls.append(data)
        output = data["response_format"]
        assert output["type"] == "json_schema"
        assert "candidates" in output["json_schema"]["schema"]["properties"]
        assert data["reasoning_effort"] == "low"
        if len(calls) == 1:
            return httpx.Response(400, json={"error": {"code": "json_validate_failed"}})
        return httpx.Response(200, json={"choices": [{"message": {"content": '{"candidates":["taciturn"]}'}}]})

    factory = httpx.AsyncClient
    monkeypatch.setattr(enrichment.httpx, "AsyncClient",
                        lambda **kwargs: factory(transport=httpx.MockTransport(answer), **kwargs))
    engine = enrichment.Groq()
    assert asyncio.run(engine.plan("quiet people")) == ["taciturn"]
    assert len(calls) == 2 and engine.calls == 2
