# Private research service

Use Python 3.13 and install `requirements.txt` in a virtual environment. The service
reads Wordme’s generated lexical data from `../src/features/vocabulary/data`.

Set the same randomly generated `RESEARCH_API_SECRET` (32 or more characters)
for Next.js and the Python process. Set `RESEARCH_API_URL=http://127.0.0.1:8000`
in the Next.js environment. For local use with Wordme’s root `.env` and `.env.local`, install the Python environment and run
`bun run research` from the repository root. Standalone deployments can set the variables from
`research/.env.example` and the applicable provider, vocabulary and request settings in the [root environment example](../.env.example) directly in the Python process environment.

From the repository root:

```sh
python3 -m venv research/.venv
research/.venv/bin/pip install -r research/requirements.txt
research/.venv/bin/python -m uvicorn research.app.main:app --host 127.0.0.1 --port 8000
research/.venv/bin/python -m pytest research/tests
```

The application derives candidates from the prompt and verifies each against selected
sources. WordNet reads bundled data. Datamuse, Free Dictionary API and English
Wiktionary use configured official HTTPS endpoints. Wordme can also read [locally indexed Kaikki and Tatoeba data](../docs/environment-audit.md). Only selected remote sources receive
research lookups. Next.js uses the bundled category exclusion snapshot when Datamuse
is omitted. HTTP redirects and private destination addresses are rejected.
The current source registry uses official interfaces and has no rendered-only source.

Runs default to 35 seconds, 30 candidate attempts and two concurrent outbound
requests. The owner may run one research job at a time. The service returns
verified partial results if individual sources fail. MongoDB stores run state and
previews in Next.js. Explicit save actions add results to the collection.

## Optional Groq assistance

Set `GROQ_API_KEY` and `GROQ_MODEL` in the Python process environment. Choose a chat completion model
your account can use with [JSON object mode](https://console.groq.com/docs/structured-outputs).
Models with structured-output support use Groq’s JSON schema format. Other compatible
chat models use JSON Object Mode. The service typically makes one planning call and one batch enrichment call. Each run allows at most
`RESEARCH_MAX_AI_CALLS` calls, with a hard limit of four. The Python service caches verified enrichments
by sense, definition, model, language and prompt version for up to 24 hours. Provider account limits
depend on your Groq project. When assistance is unavailable, selected-source verification continues.
