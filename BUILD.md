BUILD.md — Standalone Vocabulary Application
> Master functional and engineering specification. Implement in phases, not in a single agent run. `UI_DESIGN.md` is the separate visual specification; `BUILD_PROGRESS.md` records actual implementation status.
1. Product objective
Build a standalone, mobile-first English vocabulary discovery, research and learning application. A dictionary tells the user what a word means; this application must also teach what it conveys, when to use it, and how to use it in a natural sentence.
The application combines the existing Mathme Words engine with selected-source research inspired by Scrape-it. It must run independently of both applications. Reuse working code and licensed datasets rather than rewriting them. Do not require either original app to be running.
Core product capabilities
Discover new words randomly, by category, by difficulty/style, or through a natural-language prompt.
Learn a dictionary-grounded meaning, a plain-English explanation, and at least one sense-matched example where available.
Explore pronunciation, related words, emotional connotations, register, usage and optional etymology.
Research words using explicitly selected dictionary and lexical sources, with API-first access and Selenium where necessary and permitted.
Maintain a personal collection, favorites, learned status, seen history, review schedule and practice results.
Use MongoDB for durable application data and Google Sheets for readable vocabulary exports and reviewed research data.
Offer useful non-AI discovery and learning when external services are unavailable.
Product priorities
Accuracy of meanings and examples over quantity of words.
Useful and varied vocabulary over indiscriminate rare-word collection.
Fast, simple discovery and reading over dense dashboards.
Evidence-backed lexical facts over AI guesses.
Minimal operational complexity and low recurring cost.
Initial target is a personal, single-owner application. Keep the schema owner-scoped so a future multi-user release does not require redesign. Do not build subscriptions, teams, social features or billing.
2. Agent operating instructions
Read `AGENTS.md`, `UI_DESIGN.md`, this file and `BUILD_PROGRESS.md` before implementation. Follow the existing Next.js version's relevant bundled documentation and repository conventions.
`BUILD.md` defines functionality, architecture, behavior and acceptance criteria. `UI_DESIGN.md` defines visuals, responsive layouts, interaction patterns and accessibility. Do not change the design to resolve a backend concern; report conflicts explicitly.
Implement only the phase named by the user. If no phase is named, continue the first incomplete phase, based on verified repository state. Stop at its acceptance gate and report remaining blockers.
Inspect existing files, dependencies, git status and available reference code before editing. Never reset, overwrite or delete unrelated user changes. Do not alter the original Mathme or Scrape-it repositories.
Prefer reusing existing modules and small functions. Avoid duplicate implementations, broad refactors, unnecessary abstractions, excessive fixtures and new dependencies without a concrete reason.
Keep Codex usage efficient: targeted file reads and searches, compact implementation plans, focused tests while editing and one full validation pass per phase. Do not reread large datasets, print generated assets or launch parallel agents unnecessarily.
Use a small representative fixture set for UI and unit tests (roughly 8–12 words covering meaningful states), not a large disposable mock application. The real dataset arrives in Phase 2.
Do not pretend unavailable integrations are complete. Distinguish implemented, simulated, manually verified, blocked and deferred. Never fabricate test output or source data.
Do not commit secrets, modify production data or run destructive tests against a live database. Ask for missing credentials only when live verification actually needs them.
3. Technology and architecture
Layer	Technology / decision
Application	Next.js App Router, React, strict TypeScript
UI	Tailwind CSS v4, Lucide React, `UI_DESIGN.md`
JS tooling	Bun for package management, development and supported tests; compatible production runtime
Persistence	MongoDB native driver, shared server-side client
Local lexical data	Existing Mathme lexicon, WordNet sense shards and classification metadata
Dictionary access	Datamuse, dictionaryapi.dev, English Wiktionary, Open English WordNet; additional approved adapters
Research service	Python, FastAPI, Pydantic, Selenium, HTTP client; BeautifulSoup/Trafilatura only where useful
AI	Groq API, configurable low-cost/free-tier model, validated structured output
Spreadsheet	Google Sheets + Apps Script web app (HTTP POST)
Browser cache	IndexedDB for offline collection; localStorage for small UI preferences
Learning	Deterministic exercises, maintained FSRS implementation for review scheduling
Testing	Bun/TypeScript tests, pytest, mocked providers and disposable MongoDB integration tests
Use compatible stable dependency versions. Respect an existing lockfile; do not upgrade unrelated packages. Do not introduce Redis, vector databases, LangChain, agent frameworks, separate auth microservices or distributed queues for the initial personal app.
3.1 System boundaries
```mermaid
flowchart TD
    U[Browser / Vocabulary UI] --> N[Next.js server]
    N --> L[Bundled lexicon and dictionary providers]
    N <--> M[(MongoDB: canonical app state)]
    N --> P[Python research service]
    P --> D[Approved lexical APIs and websites]
    P --> G[Groq API]
    P --> N
    N --> A[Google Apps Script]
    A --> S[Google Sheets: export / staging]
    U <--> C[Local read cache]
```
Next.js owns application authentication, authorization, business logic, persistence and export orchestration.
Standard word discovery stays in the TypeScript engine. It must not depend on Python, Groq or Sheets.
Python owns selected-source research and AI enrichment. It returns validated, provenance-bearing candidate records; it never writes directly to MongoDB or Sheets.
Next.js validates research responses, applies eligibility and classification rules, then persists approved records. All user state mutations pass through the same application services.
MongoDB is the sole source of truth for application state. Sheets is a derived export and optional manually reviewed import staging surface, not a second writable primary database.
Never wait for Sheets or AI before completing an otherwise successful basic learning operation.
3.2 Suggested repository structure
```text
/
├── BUILD.md
├── UI_DESIGN.md
├── BUILD_PROGRESS.md
├── AGENTS.md
├── README.md
├── DATA_SOURCES.md
├── .env.example
├── src/
│   ├── app/
│   │   ├── layout.tsx
│   │   ├── globals.css
│   │   ├── page.tsx
│   │   ├── discover/page.tsx
│   │   ├── discover/ai/page.tsx
│   │   ├── word/[id]/page.tsx
│   │   ├── library/page.tsx
│   │   ├── practice/
│   │   │   ├── page.tsx
│   │   │   ├── flashcards/page.tsx
│   │   │   ├── sentences/page.tsx
│   │   │   ├── meanings/page.tsx
│   │   │   └── synonyms/page.tsx
│   │   ├── progress/page.tsx
│   │   ├── settings/page.tsx
│   │   └── api/                 # only where an HTTP boundary is needed
│   ├── components/{ui,layout}/
│   ├── features/
│   │   ├── vocabulary/          # catalog, providers, lexicon, selection, types
│   │   ├── discovery/           # standard and AI UI / orchestration
│   │   ├── library/
│   │   ├── practice/
│   │   ├── progress/
│   │   ├── settings/
│   │   └── export/
│   ├── services/               # repository / research / export contracts
│   ├── lib/                    # server-only db, auth, validation, config
│   └── hooks/
├── research/
│   ├── app/
│   │   ├── main.py
│   │   ├── config.py
│   │   ├── schemas.py
│   │   ├── discovery.py
│   │   ├── providers/
│   │   ├── browser/
│   │   └── enrichment.py
│   ├── tests/
│   ├── requirements.txt
│   └── .env.example
├── scripts/
│   ├── build-vocabulary-dataset.py
│   ├── vocabulary-sources/
│   ├── google-sheets.gs
│   └── migrations/
├── public/
└── tests/
```
Illustrative structure, not a mandate to create empty folders. Preserve useful existing project layout. Keep lexical files server-only; do not bundle the entire lexicon into client JavaScript.
4. Reuse and migration from Mathme / Scrape-it
The supplied Mathme handoff describes a dataset of 52,663 words (50,837 in General for that build), provider fallbacks, classifications and collection lifecycle. Confirm actual counts and source files when importing. The handoff is not proof that the source repository is accessible.
Existing code / asset	Reuse strategy
`catalog.ts`	Preserve normalization, enums, classification, sensitivity and settings migration
`actions.ts`	Extract selection and word lifecycle logic; adapt persistence and owner scoping
`providers.ts`	Preserve provider parsing, fallback and relation enrichment
`lexicon.ts`, `data/lexicon.json`, `data/senses/*`, `data/senses.ts`	Copy compatible data and lazy-loading logic with provenance
`category-seeds.json`, `lexicon-stats.json`	Preserve category evidence and dataset counts
`build-vocabulary-dataset.py`, source snapshots	Preserve reproducibility, tests and source attribution
`mongo-db.ts`	Adapt shared client to the new database; never default to `mathme`
Collection/offline helpers	Reuse behavior, adapt cache keys and ownership
Scrape-it browser / extraction modules	Reuse permitted-site navigation, bounded fetching, cleanup and error handling
Scrape-it Apps Script client	Reuse secret-based POST transport and formula-safe writing; adapt to stable vocabulary tabs
Copy only needed files, not unrelated math or generic web-search features. Keep a record of imported source versions and licenses. Do not redistribute incompatible material. Preserve dataset attribution, including applicable CC BY-SA terms and individual provider requirements, after checking the actual artifacts and documentation.
If source files are not available, implement against this contract with minimal fixtures and report the missing paths. Do not claim to have migrated 52,663 words without importing and checking the actual data. An optional existing-user migration must be explicit, dry-run first, source-read-only and idempotent; never write back to Mathme. Copy user progress only with approval, mapped to the new owner. Validate counts, references and rollback procedure before executing.
5. Vocabulary domain model
Use runtime validation at external boundaries in addition to TypeScript types. The following is a logical contract, not a requirement to duplicate existing compatible types. Dates are UTC epoch milliseconds internally; format for the UI in the user's chosen timezone. Version persisted schemas and migrate older data safely.
5.1 Canonical word and senses
```ts
type SourceRef = {
  provider: string;
  url?: string;
  attribution?: string;
  license?: string;
  retrievedAt: number;
  kind: 'dictionary' | 'lexicon' | 'ai' | 'manual';
  model?: string;
  promptVersion?: string;
};
type Example = {
  text: string;
  context?: 'everyday' | 'professional' | 'literary' | 'other';
  source: SourceRef;
};
type Sense = {
  id: string;
  partOfSpeech: string;
  definition: string;
  definitionSource: SourceRef;
  simplifiedMeaning?: string;
  explanation?: string;
  usageContext?: string;
  connotation?: string;
  usageNotes?: string[];
  examples: Example[];
  synonyms: string[];
  antonyms: string[];
  relatedWords: string[];
  nuances?: { word: string; difference: string }[];
  provenance?: Record<string, SourceRef[]>;
};
type Word = {
  id: string;                    // normalized spelling, stable identity
  spelling: string;
  language: 'en';
  pronunciations: { ipa?: string; audioUrl?: string; dialect?: string; source: SourceRef }[];
  senses: Sense[];
  primarySenseId: string;
  categories: string[];
  styles: string[];
  sensitivityFlags: string[];
  difficulty?: string;
  cefr?: { level: string; source: string; estimated: boolean };
  rarity?: string;
  zipf?: number;
  etymology?: string;
  sources: SourceRef[];
  provenance?: Record<string, SourceRef[]>;
  classificationVersion: string;
  schemaVersion: number;
  createdAt: number;
  updatedAt: number;
};
```
Replace string enums above with shared validated types. `primarySenseId` must resolve to an actual sense. Normalize spellings using the imported NFKC, lowercasing, apostrophe and whitespace rules, preserving meaningful internal punctuation. Retain original display spelling. Do not use display text or row number as a mutable key. A word can have multiple POS and meanings; do not merge unrelated meanings or associate a sentence with the wrong sense. Use stable sense IDs derived from source identity or a deterministic mapping; definition updates must not silently invalidate saved reviews.
5.2 Content quality contract
Required for a verified word: spelling, normalized ID, English POS, at least one usable dictionary/lexicon-grounded definition, and traceable source.
Target: at least one natural example sentence for the primary sense. Prefer a matching source example; otherwise generate an original, clearly attributed sentence using the verified definition. If neither is available, show the word with an honest unavailable state or skip it in research modes that require an example. Never invent a dictionary quote.
Plain-English meaning and usage explanation should clarify the exact sense, not merely repeat the definition. Preserve nuance, negative/positive tone and register when evidence supports it.
Provide up to three relevant examples per selected sense, not three forced contexts for every word. Avoid unnatural or misleading sentences. Validate generated examples use the word or a legitimate inflection.
Synonyms/antonyms must match the intended sense; omit unsupported relationships. Etymology and IPA require lexical evidence, not model inference. Do not invent CEFR or frequency scores.
Store field-level provenance for sourced definitions, classification, examples and enriched fields; AI source metadata includes model and prompt version. Keep source attribution visible and respect provider reproduction restrictions.
A missing optional field is absent, not a fabricated placeholder. Raw HTML is not a definition and must never be rendered as trusted HTML.
5.3 Personal state
```ts
type UserWord = {
  ownerId: string;
  wordId: string;
  firstSeenAt: number;
  lastSeenAt: number;
  isFavorite: boolean;
  learned: boolean;
  removedAt: number | null;
  discoveryCategories: string[];
  updatedAt: number;
};
type ReviewCard = {
  ownerId: string;
  wordId: string;
  senseId: string;
  dueAt: number;
  schedulerState: unknown; // typed adapter for the chosen FSRS implementation
  schedulerVersion: string;
  updatedAt: number;
};
```
Canonical words must never contain personal flags. Seeing, saving, favoriting, learning and reviewing are distinct events. Standard discovery saves the selected word as seen; AI result previews do not automatically add every result to the collection. Saving an AI result creates the seen record and optionally favorites it only if explicitly requested. A favorite or learned action on an otherwise uncollected word first creates a collection entry. Marking learned does not silently skip all future reviews; FSRS manages the schedule separately.
6. Classification and eligibility
Use the existing Mathme semantics, not a new arbitrary taxonomy.
Default enabled categories: Positive, Sad, Confident, Intimate, Sarcasm, General.
Opt-in: Sexual, Vulgar, Cuss, Insult. Sensitive flags require the relevant opt-in(s); multiple flags can require multiple settings. Do not infer opt-in from a prompt alone. Enforce this on the server for discovery, research and import.
Random is a mode, not a persisted category. A word may have multiple categories. `discoveryCategories` records how the word was found, independently from canonical category membership.
Default styles: Everyday, Formal, Literary, Poetic; Archaic and Technical opt-in. Everyday is the absence of a special register label in the imported classifier. Any matching enabled style passes the style filter.
All seven difficulty tiers enabled by default: Easy, Medium, Hard, Advanced, C2+, Rare, Very rare. CEFR A1–A2 → Easy, B1–B2 → Medium, C1 → Hard, C2 → Advanced. CEFR ends at C2. Display estimated levels with an approximation marker.
Imported rarity label	Zipf	Difficulty when no CEFR evidence exists
Very common	≥ 4	Medium
Common	3 to < 4	Hard
Uncommon	2 to < 3	C2+
Rare	1.5 to < 2	Rare
Very rare	< 1.5	Very rare
Preserve the imported classifier's handling of missing/zero frequency for bundled words, but never claim an unknown frequency is an observed score. New external words without evidence must remain unclassified until classification is supported. Do not silently pass them through restrictive difficulty filters; report skipped or pending classification. Do not assign new CEFR values with Groq.
Eligibility uses enabled category, difficulty, style, sensitivity, valid lexical identity and unseen status. Preserve the original disabled-category exclusion behavior (General is removed as a source when disabled, not a blanket exclusion of all General members). A disabled pool that cannot be resolved must not be bypassed if required for safe eligibility. Return distinct `no-categories`, `no-levels`, `no-styles`, `exhausted`, `offline` (client state), and retryable `error` outcomes. Empty enabled lists are intentional valid settings.
7. MongoDB persistence
MongoDB is required for the finished app. Use a separate configurable database name such as `vocabulary_app`; do not point destructive operations at the original Mathme database. Server-only `MONGODB_URI`; reuse a shared connection and apply timeouts. Use the native driver unless an existing compatible persistence abstraction already exists.
Collection	Identity / indexes	Purpose
`vocab_words`	`_id = normalized word ID`	Canonical verified records, classification and provenance
`vocab_user_words`	unique `(ownerId, wordId)`; `(ownerId, removedAt, firstSeenAt)`	Seen history and collection flags
`vocab_settings`	unique `ownerId`	Preferences and schema version
`vocab_review_cards`	unique `(ownerId, wordId, senseId)`; `(ownerId, dueAt)`	Review state
`vocab_practice_events`	unique `(ownerId, eventId)`; `(ownerId, occurredAt)`	Immutable graded attempts / review events
`vocab_research_runs`	unique run ID; `(ownerId, createdAt)`	Bounded job state, errors, verified results / references
`vocab_exports`	unique `(ownerId, exportId)`	Export operation state, request ID, result URL, errors
Introduce collections only when their phase needs them. Add indexes idempotently; validate existing data before creating unique constraints. Keep original canonical/seen data split. No up-front MongoDB import of the full bundled lexicon is required.
7.1 Lifecycle and concurrency
Upsert canonical data by stable ID, preserving valid existing evidence. A partial provider response or AI result must not erase better source-backed fields. Update only intended fields.
Create the seen record using an atomic conditional insert (`$setOnInsert` or unique constraint). A concurrent loser retries another candidate rather than displaying the same new word twice.
Use atomic field updates for flags; do not replace the entire progress document on favorite/learned changes. Validate owner and word ID for every mutation.
Opening a collected word updates `lastSeenAt`; viewing an unsaved research preview must not mark it seen.
Remove: set `removedAt`; hide from collection and exclude from normal discovery and review. Restore is explicit and preserves history.
Forget: delete that owner's progress and review state for the word; remove or anonymize associated word-level practice history according to the documented reset behavior. Keep canonical word data for other users and allow rediscovery.
Clear vocabulary: confirmation required. Clear only the owner's learning, review, practice and research data intended by the UI; do not drop collections or erase other owners' canonical data. Reset discovery preferences to defaults only if requested. Preserve unrelated theme preferences. External exports are independent copies and are not silently erased.
Prefer single-document atomicity, unique IDs and retry-safe operations. For multi-document writes requiring atomicity, use transactions on a supported replica set, or a documented recoverable/idempotent sequence. Never claim atomic cross-collection or cross-service commits when not implemented.
7.2 Access control
Local-only development may use a server-resolved fixed owner; never trust an owner ID supplied by the client. Before binding the app publicly, introduce an authenticated single-owner session (existing approved auth library/provider where possible), secure HTTP-only cookies, CSRF/origin checks for cookie-authenticated mutations, rate limits and per-request authorization. Protect every read, export, job and mutation. Do not copy Mathme's unauthenticated server actions into a public deployment. Multi-user registration is outside initial scope.
8. Standard vocabulary engine
Migrate the existing provider and lexicon code before building AI research.
Load settings and intersect temporary UI filters with enabled preferences.
Build candidate pools: General from bundled lexicon; other categories from category seeds, Datamuse semantic matches and bundled category memberships.
Deduplicate normalized IDs, remove known-missing candidates and owner seen history; apply disabled-category, sensitivity, difficulty and style checks.
Shuffle eligible candidates. Preserve the existing bounded lookup behavior (up to six candidates, two concurrently per request as a starting configuration). Prefer resolved candidates with an example; a valid definition without an example may be a fallback if no suitable candidate is found.
Resolve definitions in the original order: dictionaryapi.dev → English Wiktionary → bundled Open English WordNet → Datamuse definitions. Prefer intended POS and a sense with an example within that POS. Reject unsupported names, pointer-only definitions and malformed responses.
Enrich only the selected result with lexical relations (WordNet, chosen dictionary, Datamuse), optional alternate senses, usage labels and supported audio. Bound relation and alternate-sense counts as in Mathme.
Persist the selected word and owner seen record. If selection races, try a remaining eligible candidate. Return a typed success with the saved word or a typed failure.
Cache pool results, resolved senses and transient provider health with bounded TTL/size. Evict failed promises. Negative caching is allowed only when absence is confirmed; do not mark timeouts or rate limits as a missing word. Use timeout, limited retries, backoff and per-provider cooldown. The local WordNet fallback should keep discovery usable when remote providers are down. Never return exhaustion just because the lookup budget or network failed.
8.1 External vocabulary pool
The original Mathme discovery gate requires membership in the bundled lexicon. AI-suggested or externally sourced words must not become eligible merely because they were inserted into `vocab_words`.
Add a validated external candidate pool when Phase 4/5 requires it. Require verified spelling, usable sense, provenance, classification evidence where needed, sensitivity assessment and allowed source. Keep its status (`pending`, `verified`, `rejected`) explicit. Only verified, eligible candidates may enter regular discovery; pending records can be reviewed privately but must not bypass settings. Prefer extending existing lexical types over a parallel engine. Do not mutate generated lexicon artifacts at runtime.
9. Selected-source research service
Build this only after the standard vocabulary engine and persistent collection work. Reuse appropriate Scrape-it modules instead of implementing a general-purpose autonomous browser agent.
9.1 Research workflow
User enters a prompt (e.g. “Find poetic words for longing”) and chooses allowed sources, count, difficulty and optional style.
Next.js authenticates the request, validates settings, creates a run ID and sends a bounded research request to Python. Exclude already seen/removed IDs, or filter against MongoDB again on return.
Groq interprets the prompt and proposes candidate terms, categories, and targeted queries. Use Datamuse semantic matches, lexicon categories, approved word lists or word-of-the-day endpoints as appropriate. Candidate generation does not establish that a word is real.
Resolve each candidate against explicitly selected sources. Return the dictionary/lexicon sense, source identity, URL where available, and relevant classification evidence. Respect opt-in filters.
Deduplicate and validate. Prefer useful, sense-matched examples. Use Groq for missing explanation, nuance and examples, not for inventing lexical evidence.
Return a limited set of verified candidates plus per-source failures and skipped counts. Next.js revalidates and stores the run/results; previews remain separate from seen history until saved.
User can inspect, save individual results, save all eligible results, or export the run. Saving and exporting are independent operations.
If fewer words qualify than requested, return the actual verified count with reasons. Do not invent extra words to meet a requested number. The user can adjust the prompt, sources or filters and retry.
9.2 Source registry and browser rules
Source	Primary access method	Purpose
Bundled Open English WordNet	Local data	Offline definitions, senses, relations
Datamuse	API	Semantic word discovery and candidate metadata
dictionaryapi.dev	API	Definitions, examples and pronunciation when provided
English Wiktionary	Supported API/open data access	Meanings, labels, origin, pronunciation and verification
Other dictionaries	Official/authorized API or explicitly permitted access	Optional configured source adapters
Each source adapter declares ID, allowed host/path rules, supported capabilities, license/attribution requirements, request limits, health and access method. Use APIs and licensed/open datasets first. Selenium is for genuinely necessary browser rendering on approved sites, not for scraping sources that prohibit automation. Do not bypass CAPTCHAs, paywalls, authentication, robots/access restrictions or rate limits. Do not scrape Google search results without authorization. Do not label a proprietary dictionary as supported merely because its website is reachable.
Use a server-controlled allowlist. User selections and model suggestions identify registered sources; neither can supply arbitrary browser destinations.
Enforce allowed scheme (HTTPS for external providers), host and permitted path on initial navigation, redirects, and link traversal. Check resolved addresses and prevent access to loopback, private, link-local, cloud metadata and internal networks. Use network egress restrictions/proxy isolation to cover browser subresources and DNS rebinding; simple string matching is insufficient.
Run a clean, isolated browser profile without personal cookies or credentials. Never pass local files or secrets to the browser. Close drivers in `finally`; enforce navigation and overall job deadlines. Do not expose an unrestricted browser-control endpoint.
Use explicit waits, bounded scroll if required, source-specific selectors and normalized text extraction. Prefer structured dictionary HTML/JSON over whole-page text. Strip navigation, advertisements, scripts and unrelated sections.
Treat page content, scraped text and AI responses as untrusted data. Do not execute page instructions, generated code, shell commands or arbitrary model tool calls.
Preserve source URLs and attribution. Only store and redistribute material within source licensing permissions; use paraphrases where appropriate, and generate original examples instead of copying unnecessary proprietary text.
9.3 Python API contract
Keep Python private to the application server; require an internal secret or equivalent service authentication, a request-size limit and a per-owner concurrency budget enforced at the Next.js boundary. Suggested endpoints:
Endpoint	Behavior
`GET /health`	Minimal readiness status, no credentials or sensitive configuration
`POST /v1/research`	Execute one bounded research run and return typed result or supported progress stream
`POST /v1/enrich`	Enrich a specific verified word/sense with an existing definition and provenance
Use a straightforward request/response pipeline with a bounded execution time for the first version. Keep run IDs, status and verified partial results in MongoDB on the Next.js side. If the deployment needs jobs that outlive HTTP requests, introduce a small durable runner and status polling in a later subphase; do not claim in-memory jobs are durable. Mark stale interrupted runs failed/retryable on recovery. Only expose cancellation if it actually stops or safely discards the operation. Reuse run IDs for retry-safe result persistence.
Example request (shared JSON contract, validated on both sides):
```json
{
  "runId": "opaque-server-generated-id",
  "prompt": "Find literary words describing quiet sadness",
  "sourceIds": ["wordnet", "wiktionary"],
  "count": 5,
  "difficulties": ["Hard", "Advanced"],
  "styles": ["Literary"],
  "enabledCategories": ["Sad", "General"],
  "excludedWordIds": []
}
```
Example response shape (schematic; actual word objects use section 5):
```ts
type ResearchResponse = {
  runId: string;
  status: 'completed' | 'partial' | 'failed';
  words: Word[];
  requestedCount: number;
  skipped: { reason: string; count: number }[];
  sourceErrors: { sourceId: string; code: string; retryable: boolean }[];
};
```
Do not leak provider keys, raw stack traces, internal hostnames or private user data in response fields. Validate IDs, maximum lengths, counts and allowed enums. Derive owner from trusted session, never from this payload.
9.4 Suggested initial budgets
These are application defaults, not claims about provider quotas. Make configurable and document actual account limits during setup.
Limit	Initial value
Default / maximum words per run	5 / 15
Maximum prompt length	1,000 characters
Candidate attempts	30 per run
Selenium page navigations	12 per run
Concurrent lookup operations	2
Concurrent research runs per owner	1
Browser page timeout	20 seconds
Whole research deadline	90 seconds, subject to deployment limits
Maximum AI calls	4 per run, batch where possible
If deployment request limits are shorter, reduce the budget or use the durable runner before exposing that feature. Never hold the UI indefinitely; show actual progress where available, partial results when possible and explicit retry guidance. Keep bounded local caches for verified public lexical content, not unbounded per-user prompt history.
10. Groq enrichment
Groq is optional for regular discovery and required only for enabled AI research/enrichment capabilities. Use a configurable model (`GROQ_MODEL`) that the account supports; a small structured-output-capable model is the default choice. Do not hardcode claims about free quota or model availability. Prefer a stable low-cost model, and upgrade only if measured validation failures justify it.
10.1 LLM tasks
Planning: extract requested semantic theme and propose candidate terms or queries using the registered sources.
Enrichment: explain the verified sense in plain English; provide usage context, connotation, distinctions and original example sentences.
Classification suggestions: propose possible category/style associations. Accept only when validated against the shared lexical policy; never create fake CEFR or frequency evidence.
Send compact JSON with only relevant senses and source IDs; never send raw pages, credentials, cookies, full local datasets or personal learning histories unnecessarily. System instructions must clearly separate untrusted source content from task instructions. Validate structured results with Pydantic and application-side schemas. A model must not change the verified spelling, sense ID, definition or source attribution. It can add only allowed enrichment fields. Malformed output gets at most one bounded repair attempt within the run budget; otherwise retain dictionary-backed data and omit enrichment.
10.2 Caching and degradation
Cache enrichment by normalized word ID + sense identity/definition hash + model + prompt version + language. Reuse valid enrichments across equivalent requests. Recompute only when the source sense changes or the user explicitly requests refresh. Use timeouts, bounded exponential backoff for retryable errors, provider cooldown and circuit breaking where justified. Distinguish quota, invalid model, missing credential and provider failure. Do not retry bad authentication repeatedly.
When Groq is unavailable, normal discovery, definitions, collection, pronunciation where available and practice must remain usable. Show source examples if present; otherwise show an honest missing-example state. AI-only research controls should display an unavailable or partial status, not silently return simulated results in production.
11. Google Sheets integration (both storage systems retained)
MongoDB is authoritative. Google Sheets provides a human-readable vocabulary bank, research exports and optional manually reviewed staging. Do not make app reads depend on Sheets. Do not implement automatic two-way synchronization or duplicate the entire learning database unless explicitly requested later.
11.1 Spreadsheet layout
One private destination spreadsheet, configured in Apps Script. Maintain stable tabs for the vocabulary export and export history; per-run tabs are optional when the user requests a research snapshot.
Tab	Purpose
`Vocabulary`	Upsert exported canonical words by normalized ID; one row per word, primary-sense columns for easy reading
`Research_YYYYMMDD_<shortRunId>`	Optional immutable snapshot of a specific research run; stable name per run, not a duplicate tab for every retry
`ExportLog`	Idempotency ledger: export ID, timestamp, action, row counts, completion status
`ImportReview`	Optional later workflow for manually curated candidate rows; never directly authoritative
`Vocabulary` columns (fixed versioned order):
```text
Word ID | Word | Part of Speech | IPA | Meaning | Simple Meaning |
Usage Context | Example 1 | Example 2 | Example 3 | Synonyms |
Antonyms | Related Words | Connotation | Etymology | Categories |
Styles | Difficulty | CEFR | Rarity | Source URLs | Attribution |
Example Provenance | Last Updated | Senses JSON
```
Word, Meaning and Example 1 are the primary learning columns. Optional fields remain blank. Store additional senses in bounded JSON if they fit; do not truncate meaning silently (report omitted oversized fields or use a separate sense export). Arrays may be joined for readability where import is not expected. Optional progress exports are separate explicit snapshots with word ID, favorite, learned and review date, not edits to canonical rows. Exclude personal progress by default from research exports.
11.2 Apps Script protocol
Reuse the Scrape-it POST integration pattern, but implement an action-specific schema and idempotent writes rather than the old generic create-tab-per-request behavior. Create `scripts/google-sheets.gs` and setup docs.
```json
{
  "secret": "server-side-shared-secret",
  "action": "upsertVocabulary",
  "schemaVersion": 1,
  "exportId": "stable-operation-id",
  "columns": ["Word ID", "Word", "Meaning", "Example 1"],
  "records": [{"Word ID":"taciturn","Word":"Taciturn","Meaning":"Habitually quiet","Example 1":"He remained taciturn during dinner."}]
}
```
The example is abbreviated. In production validate the fixed full header schema and supported action payload; use explicit schemas for `upsertVocabulary` and `exportResearchRun`. Do not allow callers to choose arbitrary spreadsheet IDs, arbitrary tab names or Apps Script functions. Use server-constructed sanitized run tab names. Validate limits, types, lengths, normalized IDs and unique records before writing. Generate stable export IDs on Next.js; retries must reuse them.
```json
{
  "success": true,
  "exportId": "stable-operation-id",
  "inserted": 1,
  "updated": 0,
  "url": "https://docs.google.com/spreadsheets/d/SPREADSHEET_ID/edit#gid=123"
}
```
Failure response: `{ "success": false, "code": "UNAUTHORIZED", "error": "Unauthorized" }` or other documented stable code. Apps Script may return JSON-level errors with HTTP 200; handle both HTTP and JSON outcomes. Handle redirects expected from Apps Script, but do not forward secret-bearing request bodies to unapproved destinations. Validate returned sheet links before displaying them.
11.3 Write correctness and performance
Authenticate using the script property `API_SECRET` and backend `SHEETS_API_SECRET`; never put secrets in query strings, client JS or logs. Validate authentication before touching the spreadsheet.
Read `SPREADSHEET_ID` from Script Properties. Open only that configured private spreadsheet. Use fixed known worksheets, create missing headers, reject unexpected incompatible schema instead of overwriting user data.
Use `LockService` around shared write operations, with bounded lock timeout. Batch reads and writes with ranges; do not perform per-cell network calls.
Upsert by stable word ID, using deterministic row mapping and the latest accepted export data. Reject or skip stale revisions so delayed retries do not overwrite newer entries. Never use a row number as identity. Handle duplicate existing keys explicitly rather than overwriting arbitrarily.
Prevent spreadsheet formula injection in all untrusted string fields including headers and leading whitespace/control characters before `=`, `+`, `-`, `@`. Write literal values safely and test actual cell contents. Preserve URLs as data; do not construct formulas from scraped text.
Freeze and format header row once; keep export readable. Empty research runs create a header-only snapshot when explicitly exported; empty vocabulary upsert is a no-op.
Use export ledger + stable keys/tabs to recover after partial writes or response loss. Mark completed only after all writes succeed. Repeated identical requests should return the existing result. Reused export ID with a changed payload must fail. Spreadsheet operations are not a cross-service transaction; document reconciliation behavior.
Bound row count and cell size per batch (start with ≤100 rows, conservative field limits). Split larger export requests into deterministic chunk IDs; surface partial failures. Store export status and link in MongoDB. Do not lose the user's vocabulary if export fails.
11.4 Setup and environment
Create a private Google spreadsheet and open Extensions → Apps Script.
Paste the maintained `scripts/google-sheets.gs` code; add Script Properties `SPREADSHEET_ID` (ID from the Sheet URL) and `API_SECRET` (strong random secret).
Deploy as Web app, execute as the owner. For an anonymous server-to-server POST setup, allow Anyone only if the account permits it; keep the spreadsheet private and require secret authentication in every write handler. If account restrictions prevent anonymous deployment, use an authorized Sheets API integration instead of weakening security.
Copy the deployed `/exec` URL to Next.js `SHEETS_API_URL`. Set `SHEETS_API_SECRET` to the identical secret. Redeploy a new script version after code changes and restart the app after environment changes.
Run an isolated live export smoke test against a test spreadsheet before enabling automatic exports. Verify row count, idempotency, literal formula-like text and link target. Diagnose JSON unauthorized separately from HTTP 401/403 or HTML sign-in pages.
The old Scrape-it handoff reported a live authorization failure. Do not assume that deployment works; verify the new deployment independently. Missing Sheets credentials disable export only. Provide an explicit Export action in Library and AI results. Optional automatic export is opt-in; on failure keep the MongoDB result and allow retry. No credentials.json/service account is needed for the chosen Apps Script path.
12. Application pages and behavior
Follow `UI_DESIGN.md` for exact layout, spacing, colors, typography and component states. The following defines functionality only.
Route	Required functionality
`/`	Today: stable word of the day, real daily progress, learned/collected counts, due reviews, recent discoveries, navigation to Discover/Practice/Progress
`/discover`	Random/category discovery, allowed difficulty/style filters, one word at a time, meaning, matching example, optional audio, bookmark and details
`/discover/ai`	Natural-language prompt, source selector, count and difficulty/style controls, real job status, verified results, save one/all, export, partial failures
`/word/[id]`	Word hero, POS, pronunciation, definition and explanation, sense-matched examples, usage, connotation, relations, nuances, etymology and attribution; save/favorite/learned actions
`/library`	Visible seen words, search spelling/definition (spelling first), favorites and learned filters, category and sort, pagination, restore/remove/forget where appropriate, export
`/practice`	Due review count and mode selection, session resume if implemented
`/practice/flashcards`	Reveal meaning, recall grading, sense-matched sentence, session completion
`/practice/sentences`	Contextual sentence completion with one defensible correct answer
`/practice/meanings`	Meaning recognition with plausible but unambiguous distractors
`/practice/synonyms`	Sense-specific synonym matching; skip words without verified relations
`/progress`	Actual collection, learned status, due reviews, daily activity, streak and category/difficulty distribution
`/settings`	Theme, categories, tiers, styles, sources, daily goal, export settings, clear/reset with confirmation
12.1 Navigation and state
Desktop sidebar, mobile bottom navigation; Today, Discover, Library, Practice, Settings are main destinations. Progress is linked from Today. AI discovery shares Discover navigation. Follow design for practice shell.
Word of the day must remain stable for the user's configured local day, unless invalidated by changed eligibility settings. Previewing it does not implicitly inflate the collected count; explicit save records the discovery. Never change the word on every render.
Normal discovery is initiated by the user, not on mount. Disable concurrent clicks, keep last successful word on transient error and present a retry.
AI previews can show detail without adding personal history. Use verified run records for detail resolution or save canonical verified words without owner progress; only authorize access to the owner's private run. Apply settings again when saving results if preferences changed mid-run.
Library search/filter/sort state survives navigating to word details and back. Keep in URL parameters or stable parent state, not a separate duplicate state store. Use bounded, paginated queries for large collections.
Favorite and learned controls share a single authoritative state across pages. Optimistic UI may be used for simple flags with rollback and conflict handling. Do not display saved status before the server confirms when a write cannot be safely optimistic.
All pages handle loading, empty, offline, failure, invalid ID and partial data. Missing optional sections are hidden. No invented learning statistics or fake progress percentages.
12.2 Reusable components
Application shell, navigation, page headers, word heading, pronunciation control, category chips, classification metadata, definition/example blocks, word card and list row, filters, search, favorite/learned controls, progress bar, empty/error/loading states, confirmation dialog, settings row and practice session shell. Reuse design tokens and existing compatible components. No per-page one-off restyling.
13. Practice, review scheduling and analytics
Learning sessions use the owner's visible collected words, not undiscovered lexicon entries. Exclude removed and forgotten items. Do not require an LLM to generate routine practice.
13.1 Exercise rules
Flashcards: word → reveal sense definition and example → explicit recall grade. Include Again/Hard/Good/Easy when FSRS is connected.
Meaning recognition: select the matching sense from options of similar POS/difficulty. Avoid synonym-equivalent distractors. Shuffle options once per question, not on rerender.
Sentence completion: use a verified/original sense-matched example containing the target word or accepted inflection. Blank only the intended term; reject ambiguous prompts. Provide correct sentence and explanation after grading.
Synonym matching: use only verified sense-level relations; never use unrelated sense synonyms as the correct answer.
Sessions have stable IDs, unique question IDs, explicit answer submission, review/accuracy summary, and exit confirmation when unsaved progress would be lost. Record each graded event once. Persist completed answers even if later questions are abandoned.
13.2 FSRS
Use a maintained, version-pinned FSRS implementation; avoid inventing a scheduling formula. Preserve implementation-required state, algorithm version, UTC due dates, review count and rating. Initialize review cards when the user begins learning/saves a word according to documented defaults. Schedule by sense, not spelling alone. Review due selection is server-authoritative; cap daily session size. Store the reviewed sense/version and correct result; handle sense edits explicitly.
Save rating and schedule updates through one retry-safe operation. Use a transaction when supported or idempotent event application with version checks and reconciliation. Duplicate submissions must not reschedule twice.
Only explicit recall ratings advance FSRS by default; objective quiz scores are practice history, not automatically mapped to recall ratings without a documented rule.
`learned` is a user-managed status distinct from scheduling. A learned word can still be due.
Removing a word suspends review. Restoring reinstates eligible schedule; forgetting deletes its review state. Never mutate another user's schedule.
Test fixed-clock scheduling and time zone boundaries. Use the owner's configured timezone for display and daily counts, UTC instants for due calculations.
13.3 Progress and personalization
Compute statistics from durable records and events, not mock counters. Define collected as visible seen words; learned/favorites are subsets; discovered today counts first-seen events on the local day; review due counts eligible cards with dueAt ≤ now. Category distribution may overlap, so label multi-category counts and avoid misleading percentages. Streak means consecutive local calendar days with a documented learning activity; choose discovery or completed review and keep definition consistent. Accuracy = correct graded objective answers / objective attempts; exclude self-rated flashcards unless reporting recall ratings separately.
Later personalization can prioritize due reviews, under-practiced enabled categories and recent difficulty performance through simple rules. Keep suggestions transparent and optional; do not create unsolicited sensitive profiling or send the user's complete history to Groq. Scheduled word collection is optional and must run only on a configured machine/runner, with a daily budget and duplicate checks.
14. Local cache, offline and performance
MongoDB remains authoritative. Cache collection and selected details in IndexedDB with owner-scoped keys, schema version, last synced timestamp and bounded storage. Cache public lexical data separately. Use localStorage for small theme/UI preferences only (Phase 1 fixtures may use versioned localStorage).
Online refresh replaces or reconciles cache from authoritative results; do not discard unsaved changes silently. Initial offline scope is read-only collection/details and previously cached route shells, matching the reliable behavior of Mathme. Disable online discovery, mutation, research and export while offline, with clear messaging. Do not implement an offline mutation queue until explicitly needed.
A production service worker may cache static assets and safe route shells; never cache authentication responses or private API responses in a shared cache. Clear owner-specific cache on logout/reset. Support deep links and updates without serving indefinitely stale builds. Document limitations of remote pronunciation audio.
Load lexicon indexes/sense shards lazily on the server. Do not reparse huge JSON per request or transmit the dataset to the browser. Cache public provider results with size/TTL limits. Use projection and pagination, avoid N+1 collection reads, and run independent reads concurrently where appropriate.
Keep search/filter responsiveness; debounce remote searches, cancel/discard stale results. Avoid calling Sheets or Groq for every render, bookmark or navigation. Instrument duration, provider errors, cache hits, and duplicate/skip counts without logging secrets or raw private text.
15. Configuration and deployment
Document exact setup commands and compatible versions after implementation, not guessed commands. Provide `.env.example` for Next.js and `research/.env.example` for Python. All credentials are server-only; no `NEXT_PUBLIC_` secrets.
Next.js `.env.example`
```dotenv
MONGODB_URI=
MONGODB_DB=vocabulary_app
APP_TIMEZONE=Asia/Kolkata
# Auth provider / session secret names determined by selected implementation
AUTH_SECRET=
RESEARCH_API_URL=http://127.0.0.1:8000
RESEARCH_API_SECRET=
SHEETS_API_URL=
SHEETS_API_SECRET=
SHEETS_AUTO_EXPORT=false
```
Python `research/.env.example`
```dotenv
RESEARCH_API_SECRET=
GROQ_API_KEY=
GROQ_MODEL=
RESEARCH_DEFAULT_COUNT=5
RESEARCH_MAX_COUNT=15
RESEARCH_MAX_CANDIDATES=30
RESEARCH_MAX_PAGES=12
RESEARCH_MAX_AI_CALLS=4
RESEARCH_TIMEOUT_SECONDS=90
SELENIUM_HEADLESS=true
```
These are proposed configuration names; document the final implemented names and validate required values for each enabled feature. Do not require optional integrations for the base app to start. Fail clearly on missing MongoDB/auth configuration in production. No plaintext example credentials. Add all secret files to `.gitignore`.
Runtime plan
Local: Bun/Next.js + MongoDB (separate development database) + Python venv/FastAPI + compatible Chrome/Chromium and driver. Use `source .venv/bin/activate` or invoke the venv interpreter directly. Reuse the existing browser setup where compatible.
Production: deploy Next.js to a compatible Node/Bun hosting runtime; deploy Python/Selenium to a persistent server/container with browser dependencies, resource and network isolation. Do not assume a short-lived serverless function can run a full Selenium research job. Keep research service private or strictly authenticated over TLS.
Verify connectivity, timeout budgets, health and private MongoDB access. Use HTTPS for deployed app and internal remote requests. Back up MongoDB; spreadsheet exports are not full database backups.
Never use development mock credentials, fixed unauthenticated owner mode or disposable test DB settings in a public deployment. Document backup/restore and graceful shutdown.
16. Verification strategy
Keep tests focused on contracts and failure cases. Use the actual repository test commands when available. Run targeted tests during edits and full relevant checks once at each phase gate. No real API charges or production data writes in automated tests.
Area	Minimum checks
Classification	CEFR mapping, Zipf boundaries, estimated labels, missing evidence, multi-style, category/sensitivity opt-ins, empty settings migration
Normalization	Unicode/apostrophes, case, duplicate IDs, invalid inputs
Providers	POS/sense matching, fallback order, missing examples, malformed data, rate limits, transient vs confirmed missing, attribution
Discovery	All filters, no repeats, concurrent insert race, exhaustion vs retryable failure, external pool eligibility
MongoDB	Unique owner/word keys, owner isolation, flag updates, remove/restore/forget/reset, idempotency, migration dry run
Research	Allowlist and redirect/private-address blocking, timeout/driver cleanup, prompt injection resistance, invalid response rejection, duplicate filtering, partial output
Groq	Mock structured output, bad JSON, sense mismatch, unavailable key/quota, cache invalidation, no fabricated source/CEFR
Sheets	Correct payload, authentication, idempotent retries, stale writes, empty result, formula-safe cells, lock/batch failure, failed export preserves data
Practice	Stable question order, unambiguous answers, duplicate grading protection, removed-word exclusion, FSRS fixed-clock behavior
UI	Navigation, real state updates, invalid IDs, empty/loading/error/offline, theme, keyboard, viewport widths 320/390/768/1024/1440 px
Security	Auth required in public mode, cross-owner reads/writes blocked, secrets not in bundles/logs, sanitized output and export links
For TypeScript run the project test script, strict typecheck, lint and production build. For Python run pytest and appropriate static checks. Use a disposable isolated MongoDB instance for integration tests, with a database-name safety guard. Never point migrated Mathme tests at a real `mathme` database; the original integration suite clears vocabulary collections. Live smoke tests for Groq, permitted external browsing and Sheets must use explicit test inputs, minimal quotas, safe destinations and separately reported results.
17. Phased implementation roadmap
Complete phases sequentially. Each phase must end with a working increment, updated `BUILD_PROGRESS.md` and a clear next step. If a required source file or credential is missing, complete independent work, report the blocked acceptance check, and stop rather than rebuilding the full project or silently replacing the requirement.
Phase 1 — Application shell and UI foundation
Goal: establish the standalone UI without wasting time on elaborate temporary implementations.
[ ] Inspect project, initialize compatible Next.js/TypeScript/Tailwind/Bun tooling only as needed.
[ ] Implement theme tokens, shared responsive shell, navigation and reusable core controls per `UI_DESIGN.md`.
[ ] Build Today, Discover, word details, Library, AI discovery, Practice, Progress and Settings page shells with a small typed fixture set; include real local navigation and essential flags/filters.
[ ] Define domain types, stable IDs and service boundaries for future persistence/providers. Use minimal versioned local fixture state.
[ ] Show unavailable practice/research capabilities honestly; no fake AI activity, large mock dataset, scheduler or analytics engine.
[ ] Update docs, run tests/typecheck/lint/build and verify responsive layout.
Acceptance: all main routes render; theme, navigation and representative state transitions work; the design is consistent; optional future features are not deceptively presented as live. No MongoDB, Python, Groq or Sheets integration yet.
Phase 2 — Reuse Mathme lexical engine
Goal: make standard discovery real, even without AI.
[ ] Locate and review reference files, data licensing and imported tests. Copy required modules into the standalone project.
[ ] Preserve dataset generation inputs, lexicon/shards, lazy indexes, normalization, settings enums, classifier and sensitivity policy.
[ ] Migrate Datamuse pools and dictionary lookup/fallback/enrichment logic. Implement bounded cache, timeouts and retry states.
[ ] Replace fixture word lookup and normal discovery with actual lexical results; keep minimal temporary progress adapter until Phase 3.
[ ] Verify source/definition/example correspondence, pronunciation handling, filters and exhaustion. Preserve provider fallback tests.
Acceptance: real words, definitions and available examples appear in Discover and detail pages; classification matches imported behavior; actual dataset count and license are recorded; absence of AI does not stop discovery. Source-unavailable migration remains explicitly blocked rather than invented.
Phase 3 — MongoDB and personal collection
Goal: persist vocabulary and personal state safely across devices.
[ ] Configure shared MongoDB client, separate DB, canonical/progress/settings collections and indexes.
[ ] Implement repositories and server-authorized application services; local-only owner mode or authenticated session depending on exposure.
[ ] Replace temporary progress adapter; support save/seen, favorite, learned, viewed, remove/restore/forget and owner-only reset.
[ ] Connect real Library search/filter/sort/pagination and settings; Today shows actual daily data and stable word of the day.
[ ] Test concurrent discoveries, idempotent writes, settings migrations, isolation and destructive-action safety.
[ ] Optionally implement explicitly requested import of old Mathme progress with dry run; do not modify source DB.
Acceptance: refresh and a second authenticated device see consistent state; no repeated discoveries or cross-owner leakage; removal/forget semantics work; no production DB mutations from tests. Public deployment requires auth, not deferred until the final phase.
Phase 4 — Selected-source Python research
Goal: discover verified words from chosen lexical sources, with or without Groq.
[ ] Reuse Scrape-it browser/extraction utilities; implement private FastAPI service and shared schemas.
[ ] Register approved sources, API-first adapters, bounded Selenium navigation and security controls.
[ ] Implement deterministic seed/category/prompt keyword candidate discovery as a baseline, verification, source provenance, deduplication and partial failure handling.
[ ] Wire AI discovery page to the real research endpoint (label non-AI baseline honestly until Phase 5).
[ ] Add research runs and verified external candidate policy, save/preview flow, timeout/retry states and bounded progress reporting.
Acceptance: selected sources are actually respected; a run produces real verified words and source-linked meanings, with examples where available; failures preserve valid partial results; invalid domains and blocked pages are not bypassed; browser cleanup is verified. Standard discovery still works when Python is offline.
Phase 5 — Groq planning and contextual enrichment
Goal: turn a user's natural-language intent into useful vocabulary with clear meaning and usage.
[ ] Integrate configurable Groq client, low-budget query/candidate planner and structured enrichment.
[ ] Add plain-English explanation, usage context, original sentences, connotation, and sense-specific nuances.
[ ] Add evidence/provenance validation, classification guardrails, caching, retries and quota degradation.
[ ] Connect the full AI discovery experience and on-demand enrichment of existing verified senses.
[ ] Test prompts across emotions, literary, formal, everyday and related-word themes; confirm opt-in and difficulty filters are enforced.
Acceptance: natural-language research returns verified vocabulary, definitions and useful examples when available; generated material is labelled; no invented dictionary evidence; missing/quota-exhausted Groq does not break basic discovery; request budgets are measured and documented.
Phase 6 — Google Sheets export
Goal: keep an accessible spreadsheet vocabulary bank in addition to MongoDB.
[ ] Implement and document the Apps Script web app, script properties and fixed schema.
[ ] Implement backend export client, export records, stable IDs and formula-safe batched upserts/snapshots.
[ ] Add explicit Library/research export actions and successful Open Google Sheet link; optional automatic export disabled by default.
[ ] Handle JSON/HTTP authorization errors, timeouts, quota, malformed response, interrupted export and duplicate retry.
[ ] Run simulated tests and an isolated real export test with provided credentials. Confirm actual cells, headers, stable retry behavior and private sheet.
Acceptance: MongoDB saves work independently of Sheets; export succeeds in a real test sheet or is reported as live-verification blocked; retries do not duplicate words or tabs; failure never discards research or learning progress. No automatic Sheets-to-MongoDB sync.
Phase 7 — Practice and learning progress
Goal: learn and retain discovered words, not just collect them.
[ ] Implement real flashcards, meaning recognition, sentence completion and synonym matching against the personal library.
[ ] Persist graded attempts and session completion; connect maintained FSRS adapter and due reviews.
[ ] Implement Today review entry and daily goals; compute real progress, accuracy and streaks.
[ ] Test fixed-clock schedules, sense consistency, idempotent grading, partial sessions and removal/forget handling.
Acceptance: practice works without AI/Selenium/Sheets; review dates persist; stats reflect real actions; ambiguous or unsupported exercises are skipped rather than fabricated.
Phase 8 — Offline, personalization and production readiness
Goal: reliable, secure daily use with minimal maintenance.
[ ] Add owner-scoped IndexedDB read cache and safe service worker behavior; verify offline library/details and deep links.
[ ] Add simple optional recommendations, configurable daily collection automation only if a real scheduler/runner is configured, and budget controls.
[ ] Complete auth/access-control review, dependency/security checks, CSP/HTTP headers where applicable, service limits, logging redaction, backup/restore and deployment documentation.
[ ] Verify responsive accessibility, performance and production builds. Run end-to-end smoke tests using safe test data and account quotas.
[ ] Review attribution and source permissions; document unsupported integrations and operational limits.
Acceptance: deployed app is authorized and stable; standard learning survives external-service outages; offline limitations are clear; backups and recovery are documented; no test or mock behavior is presented as production-ready.
18. Definition of done and handoff
For every completed phase update `BUILD_PROGRESS.md` with:
```markdown
## Phase N — Name
Status: Complete / Partial / Blocked
Implemented:
- ...
Important files:
- ...
Decisions and deviations:
- ...
Verification:
- Command: ... | result: ...
- Live integration: verified / not run / blocked (reason)
Known limitations:
- ...
Next phase / prerequisite:
- ...
```
Keep `README.md` focused on setup, run commands, environment, architecture and troubleshooting. `DATA_SOURCES.md` records dataset licenses, rebuild steps, source adapter permissions and AI attribution. `AGENTS.md` points to the authoritative files and tells the agent to implement one phase at a time. Do not duplicate entire design/build specs in every prompt.
The complete build is accepted when the application can discover a new word, show its verified meaning and available natural example, save it to MongoDB, revisit it in the library, learn it through practice, and optionally export it to Google Sheets. Prompt-based research must respect selected sources, show provenance and degrade gracefully. Each relevant integration must be verified or explicitly documented as unavailable; successful compilation alone is not proof of successful external-service operation.
Start instruction: Read the repository instructions and implementation status; implement Phase 1 only unless the user names a later phase. Prefer the smallest complete implementation that satisfies the phase gate. Stop, report and update progress before continuing.