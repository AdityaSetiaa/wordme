import hmac
import os

from fastapi import FastAPI, Header, HTTPException, Request
from pydantic import ValidationError

from .discovery import search
from .enrichment import Groq
from .schemas import EnrichRequest, EnrichResponse, ResearchRequest, ResearchResponse

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
MAX_BODY = 2 * 1024 * 1024


@app.get("/health")
async def health():
    return {"ready": len(os.environ.get("RESEARCH_API_SECRET", "")) >= 32}


async def validated(request, authorization, schema):
    secret = os.environ.get("RESEARCH_API_SECRET", "")
    if len(secret) < 32 or not hmac.compare_digest(authorization.encode(), ("Bearer " + secret).encode()):
        raise HTTPException(401, "Unauthorized service request")
    raw = bytearray()
    async for chunk in request.stream():
        if len(raw) + len(chunk) > MAX_BODY:
            raise HTTPException(413, "Request too large")
        raw.extend(chunk)
    try:
        return schema.model_validate_json(raw)
    except ValidationError as exc:
        raise HTTPException(422, "Invalid research request") from exc


@app.post("/v1/research", response_model=ResearchResponse, response_model_exclude_none=True)
async def research(request: Request, authorization: str = Header(default="")):
    return await search(await validated(request, authorization, ResearchRequest))


@app.post("/v1/enrich", response_model=EnrichResponse, response_model_exclude_none=True)
async def enrich(request: Request, authorization: str = Header(default="")):
    payload = await validated(request, authorization, EnrichRequest)
    ai = Groq()
    results = await ai.enrich([payload.word], refresh=payload.refresh)
    return EnrichResponse(enrichment=results.get(payload.word.id), aiStatus=ai.status, aiCalls=ai.calls)
