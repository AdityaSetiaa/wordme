# Build progress

## Phase 1 — Application shell and UI foundation

**Status** — Partial

The checkout started with the Next.js starter. At the user’s request to proceed with Phase 2, the work added the responsive shell, theme, core routes and browser-local controls needed to exercise the real engine. Today and Progress show local counts. Practice and AI discovery display their availability.

The Phase 2 browser smoke checks below exercised the shell and active routes. Phase 8 adds responsive browser checks, automated accessibility scans, keyboard checks and actual 200% browser zoom verification. A complete manual screen-reader audit remains open.

## Phase 2 — Reuse Mathme lexical engine

**Status** — Complete

### Implemented

- Imported the Mathme classifier, normalization, settings migration, providers, generated lexicon, sense shards, seed data and pinned generator inputs. Counted 52,663 unique words, including 50,837 in General, and 90,831 senses in 26 shards.
- Connected random and category discovery, enabled filters, seen exclusion and source-attributed details to the real engine. Added bounded lookup and caching, provider timeouts and cooldowns, and distinct settings, exhaustion and retryable outcomes.
- Kept definitions and examples together by sense. WordNet glosses and documented relations stay separate from Datamuse word-level suggestions. IPA and audio appear when supplied by a provider.
- Used browser-local collection, bookmarks, learned flags and settings as the temporary progress adapter. Web Locks serialize discoveries across tabs where supported.
- Captured Datamuse seed-query memberships for outage fallback. The snapshot contains only lexicon IDs and supports the same category exclusions with bundled WordNet.

### Important files

- `src/features/vocabulary/discovery.ts`, `providers.ts`, `lexicon.ts` and `data/`
- `app/api/discover/route.ts`, `app/discover/page.tsx` and `app/word/[id]/page.tsx`
- `scripts/build-vocabulary-dataset.py` and `scripts/snapshot-datamuse.ts`
- `DATA_SOURCES.md` for attribution, counts and reproducibility

### Decisions and deviations

- Reused the existing top-level App Router directory. The imported generator paths remain under `src/features/vocabulary`.
- Kept Mathme’s provider precedence and narrow vocabulary scope. Restricted synonyms to the selected sense. Preferred direct Commons audio when the dictionary media proxy returned an access error.
- Used real lexical data in the prerequisite screens immediately. Phase 3 owns cross-device persistence, word of the day and collection lifecycle actions.

### Verification

| Check | Result |
|---|---|
| `bun test` | 17 passed, including imported parser and classification tests and discovery fallback coverage |
| `python3 -m unittest scripts/test_build_vocabulary_dataset.py` | 8 passed |
| Isolated dataset rebuild from the checked inputs | 29 generated files matched byte-for-byte |
| `bun run lint`, `bun run build`, `bun run typecheck`, `git diff --check` | Passed |
| Production browser | Discovered distinct words with sourced examples, opened their details, preserved filter and library search context, persisted bookmark and learned flags after reload, and handled an invalid word and offline browser state |
| Production browser with simulated HTTP 503 for Datamuse, Free Dictionary API and Wiktionary | WordNet returned two distinct words with examples through the actual Discover UI |
| Browser widths and themes | No Discover page overflow at 320, 375, 390, 768, 1024, 1280 and 1440 px in light and dark modes |
| Live providers | Verified Datamuse snapshot capture, Free Dictionary API results in browser, and successful responses from Wiktionary definition and media endpoints. The Discover UI played the attributed Commons recording for “foreign” in Chromium. |
| Build output | Found the generated lexicon in the server output and verified its identifying metadata was absent from client chunks |

### Known limitations and next phase

Progress and word detail history belong to the current browser. Full browser-offline navigation and cross-device state require later phases. Live pronunciation playback depends on remote media availability. Phase 3 replaces the temporary adapter with owner-scoped MongoDB persistence and adds collection lifecycle actions.

## Phase 3 — MongoDB and personal collection

**Status** — Complete

- Added a shared MongoDB client, indexed owner-scoped progress and preferences, and distinct canonical records. Concurrent discovery inserts have one winner per owner and word. Discovery retries a lost race.
- Added owner password sessions, cookie and request-origin protection, and opt-in loopback development mode. MongoDB configuration and sign-in setup are documented in `.env.example`.
- Replaced browser-local vocabulary state with MongoDB reads and writes. Library filters and pagination run on the server. The daily word stays stable across sessions and counts as collected when explicitly saved. Remove keeps seen history, Restore reinstates it, and Forget permits rediscovery. A confirmed reset preserves discovery preferences by default and leaves browser theme unchanged.
- Key files include `src/features/vocabulary/repository.ts`, `src/lib/db.ts`, `src/lib/session.ts`, and the account, collection, daily, session and discovery API routes.

| Check | Result |
|---|---|
| `WORDME_TEST_MONGO_URI=mongodb://127.0.0.1:27194 bun test` | 18 passed against disposable MongoDB, including one-winner inserts, owner isolation, lifecycle, migrations and daily preview |
| `bun run lint`, `bun run build`, `bun run typecheck`, `git diff --check` | Passed |
| Production build in two independently signed-in Chromium contexts | Verified unauthorized reads return 401, shared daily word and preferences, simultaneous distinct discoveries, persisted flags, restore, forget and confirmed reset. The successful full smoke run simulated provider outages to cover the bundled lexical fallback. |

The Phase 2 browser-local history remains in its prior browser storage. Phase 3 starts its MongoDB collection independently. Tests used local disposable databases and locally generated sign-in credentials. Phase 4 adds selected-source research.

## Phase 4 — Selected-source Python research

**Status** — Complete for the approved sources

- Added a private FastAPI service with strict request validation, bounded candidates and deadlines, partial results, and source-linked lexical evidence.
- Added authenticated, owner-scoped research runs, preview details and Save One / Save All. Runs and outcomes are durable. Eligibility is reapplied at save time. Words without supported classification are counted and skipped.
- Adapted the public-address validation pattern from Scrape-it. HTTPX pins a resolved public address while validating the provider TLS name. Redirects, private addresses and unregistered URLs are rejected.
- All four approved adapters use APIs or bundled WordNet. The registry has no approved source that requires a browser, so no Selenium session is started.
- Key files are `research/app/`, `src/features/research/service.ts`, and `app/discover/ai/page.tsx`.

| Check | Result |
|---|---|
| `research/.venv/bin/python -m pytest research/tests -q` | 5 passed, covering service authentication, source selection, partial results, and destination restrictions |
| Bun tests including MongoDB repository, lint, type checking and production build | Passed |
| Chromium + production Next.js + real FastAPI | WordNet-only research verified five words for subtle sadness. Opening previews left the library empty. Save One and Save All added all five. An unregistered source returned HTTP 400. |
| Live Free Dictionary API | Python returned the entry for “foreign” with a sourced example. |
| Python stopped | Standard discovery still returned a real word. |

Phase 5 adds optional Groq planning and enrichment while retaining this workflow.

## Phase 5 — Groq planning and contextual enrichment

**Status** — Complete

- Added configurable Groq candidate planning and batch enrichment. Compatible models use the provider JSON schema mode, with JSON Object Mode for other chat models. Selected source verification still determines whether a word is accepted.
- Added sense-linked explanations, usage, connotation, original examples and synonym nuance. Structured validation rejects mismatched sense IDs, unsupported nuance terms, fabricated source fields and examples without a recognized form of the word.
- Added model and prompt-version provenance, a bounded sense cache, one structured-output repair attempt per operation and a limit of four model calls per run. Quota and missing configuration fall back to selected-source research. A successful production-browser test used two calls for a five-word run.
- The word detail page can request or refresh an explanation. Canonical definition, example and source stay intact.

| Check | Result |
|---|---|
| Python pytest | 8 passed, including malformed output, mismatched senses, cache reuse, quota and missing credentials |
| Chromium with production Next.js, real Python and simulated Groq output | Verified five source-backed results, labelled explanations, save and on-demand refresh |
| Next.js lint, type checking, production build | Passed |
| Live Groq | Verified through production Next.js and the real Python service. GPT-OSS 20B planned and enriched two WordNet results in two provider calls. |

Phase 6 adds opt-in spreadsheet export. Dictionary discovery and study remain independent of Groq.

## Phase 6 — Google Sheets export

**Status** — Implemented. The configured private Apps Script deployment accepts the shared secret and export schema. Live write verification remains open after a `WRITE_FAILED` response.

- Added explicit Library and research exports with the fixed vocabulary schema, preserved source attribution, immutable research snapshots and validated sheet links.
- The Apps Script implementation verifies a shared secret before opening the configured spreadsheet. Script locking, stable word IDs, a log and versioned payload hashes support safe retries and stale-write handling. Untrusted formula-like text is written as literal text.
- MongoDB stores export batches independently of vocabulary. Partial export retries use the same batch IDs and the original rows. Export failure leaves vocabulary and research intact.
- Key files are `scripts/google-sheets.gs`, `src/features/export/` and `docs/google-sheets.md`.

| Check | Result |
|---|---|
| Bun Apps Script and transport tests | 3 passed, covering auth, formula handling, retry and write interruption, stale updates, immutable snapshots, and redirect restrictions |
| Chromium with production build and simulated Sheets endpoint | Exported five research results and five library words. A simulated HTTP 429 preserved saved vocabulary. Retry reused the first batch ID and then showed the expected sheet link. |
| Lint, type checking and production build | Passed |
| Live Apps Script and real Sheet cell verification | Apps Script authenticated the approved two-word test and accepted its schema. It returned `WRITE_FAILED` before issuing an export receipt. Row presence remains unverified. |

Phase 7 adds exercises, FSRS reviews and progress tracking. Export remains explicit and optional.

## Phase 7 — Practice and learning progress

**Status** — Complete

- Added recall flashcards, definition recognition, typed sentence completion and sense-specific synonym matching. Each question has its own stable ID and answer order. The app skips unsupported or ambiguous exercises.
- Pinned `ts-fsrs@5.4.2` for Node.js 20 compatibility. Collected words are initially due. A card is initialized for its primary sense when first queued. Sessions contain up to 10 questions, with a daily cap of 20 rated reviews. Only explicit recall ratings change a schedule.
- Persisted sessions, objective attempts and recall ratings. An event ID and version-checked card update make repeats safe. A retry reconciles a pending rating with the card’s last applied event. Remove suspends a card, Restore reinstates it and Forget removes its review and practice state.
- Today shows the current discovery goal and due reviews. Progress shows retained discovery streak, objective quiz accuracy, recent discovery counts, and category and difficulty distributions. Streaks count local calendar days with discoveries, active through today or yesterday.
- Important files include `src/features/practice/`, `app/api/practice/route.ts` and `src/components/practice-session.tsx`.

| Check | Result |
|---|---|
| Bun suite against disposable MongoDB | 24 tests passed, including concurrent grade replay, fixed-clock scheduling, local day rollover, retained partial sessions and owner-isolation and removal behavior |
| Python research and dataset generator suites | 8 passed each |
| Lint, type checking, optimized production build and whitespace checks | Passed |
| Chromium against the production build with six bundled source words and optional services off | Verified all four modes, one durable schedule for duplicate grade requests, resumed at question two after reload, three objective attempts, five remaining due and a saved daily goal. The 30-day progress chart had no horizontal overflow at 320 px. |

Phase 8 adds read-only offline access and production verification.

## Phase 8 — Offline, personalization and production readiness

**Status** — Implemented and verified locally. Public deployment remains pending.

- Added opt-in offline reading for the most recent 200 collected words, bounded by 5 MiB in IndexedDB. The copy carries a server-provided owner scope and session expiry. Changes reconcile online and logout, reset and removal clear the appropriate cached data. The service worker caches a public offline shell and its static build assets, including direct offline links to cached word details.
- Added optional study suggestions based on due reviews and enabled underrepresented categories. The current app uses user-initiated discovery. Scheduled collection requires a configured runner.
- Added readiness checks, production security headers, exact configured-origin checks, streamed request-size limits, per-worker request budgets and redacted operational metrics. Pinned the installed FSRS version in the manifest.
- Fixed the Library’s second-page rendering so each server-paginated response displays its rows once. Documented deployment, backup/restore, offline limits and upstream attribution.
- Important files include `src/features/offline/`, `public/sw.js`, `src/components/offline-view.tsx`, `app/api/health/route.ts`, `next.config.ts` and `docs/production.md`.

| Check | Result |
|---|---|
| Bun repository and integration tests | 24 passed with disposable MongoDB |
| Python research and generator tests | 9 research and 8 generator tests passed |
| Lint, strict type check, optimized build and whitespace | Passed |
| Bun audit and pip-audit | No known dependency vulnerabilities reported |
| Chromium on the production build | Verified a 35-word library, second page, offline search, direct word link and reload, cache eviction on remove, clearing on reset and sign-out, and read-only controls. The worker contained only the public shell and static assets. |
| Accessibility and layout | Seven sampled views passed automated axe WCAG A/AA checks at widths from 320 to 1440 px in light and dark themes. Keyboard skip navigation passed. Library, Settings, Progress, Discover and Practice fit at actual 200% Chromium zoom. |
| Recovery | Restored a disposable MongoDB archive into a fresh namespace and verified two collections, an index and the learned flag. |
| Local services | Wordme and the private research service both returned ready. Live Groq planning and enrichment passed through Wordme. |
| Public deployment and HTTPS smoke test | Pending a hosting target and public origin. |
| Live Google Sheets | The configured deployment accepted authentication and returned `WRITE_FAILED` for the approved test batch. |

The outstanding end-to-end checks are public deployment and the real Sheets export. Offline playback of remote recordings requires reconnecting. See `docs/production.md` for operations and `docs/google-sheets.md` for the test deployment requirements.

## Environment integration audit

The existing environment now controls provider availability, research defaults, outbound request limits, MongoDB database selection and Sheets export availability. The audit covers each original setting, compatibility aliases, manual dataset imports and the deferred Selenium flag. See [environment configuration audit](docs/environment-audit.md).
