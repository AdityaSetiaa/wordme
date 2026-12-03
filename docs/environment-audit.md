# Environment configuration audit

This audit covers the variable names in the existing root `.env`. It records how each was wired before the audit and what consumes it now. `.env.example` lists canonical names and leaves credentials blank. Next.js loads the root environment and local overrides. Run `bun run research` to pass the same configuration to the private Python service. Standalone Python deployments must provide the corresponding variables in the process environment.

## Providers and data

| Variable | Before | Current use |
| --- | --- | --- |
| `WIKTIONARY_URL` | Unused | Next.js and Python use the approved Wiktionary site for REST definition requests. Python also uses it for entry citations. |
| `WIKTIONARY_API_URL` | Unused | Python uses the MediaWiki Action API for category candidates and Word of the Day. |
| `WIKTIONARY_RARE_WORDS_URL`, `WIKTIONARY_UNCOMMON_WORDS_URL` | Unused | Python takes the category title from the configured page for prompts that explicitly ask for rare or uncommon words. Wordme still applies its own difficulty classification and the user’s filters. |
| `WIKTIONARY_ADJECTIVES_URL`, `WIKTIONARY_NOUNS_URL`, `WIKTIONARY_VERBS_URL` | Unused | Python takes category candidates for the requested part of speech. Each returned definition must match that part of speech. |
| `WIKTIONARY_IDIOMS_URL`, `WIKTIONARY_USAGE_URL` | Unused | Python queries the configured category for prompts mentioning idioms or usage. The current collection accepts classified headwords. Multiword expressions and unclassified titles are skipped. |
| `WIKTIONARY_WORD_OF_DAY_URL` | Unused | A research prompt mentioning “word of the day” resolves the dated upstream page in UTC and submits its headword for verification. Wordme’s personal Today deck keeps its own selection and history. |
| `KAIKKI_URL` | Unused | Python builds source citations for English Wiktextract definitions, examples, etymology and pronunciations in the local index. |
| `KAIKKI_WORDS_URL` | Unused | Settings shows the configured provider index as a link for manual data acquisition. |
| `WORDNET_URL` | Unused | Next.js and Python use it for citations of Open English WordNet’s bundled data. |
| `WORDNET_DOWNLOAD_URL` | Unused | Settings shows the configured download page link. The existing vocabulary dataset builder continues to generate the bundled data. |
| `FREE_DICTIONARY_API_URL` | Unused | The canonical base URL for Free Dictionary lookups in both runtimes. |
| `FREE_DICTIONARY_API` | Duplicate | Legacy alias for the same Free Dictionary URL. The canonical name takes precedence. |
| `DATAMUSE_API_URL` | Unused | Both runtimes use the configured endpoint for candidate and sense queries. Standard discovery also uses it for related words. |
| `DATAMUSE_API` | Unused | Legacy credential name supported by both runtimes. The canonical name is `DATAMUSE_API_KEY`. Both stay server-side. |
| `TATOEBA_URL` | Unused | Python uses the configured site for sentence citations from the local index. Each example carries its documented contributor and license. |
| `TATOEBA_DOWNLOAD_URL` | Unused | Settings shows the official downloads link when Tatoeba is enabled. |
| `ENABLE_WIKTIONARY`, `ENABLE_WORDNET`, `ENABLE_FREE_DICTIONARY`, `ENABLE_DATAMUSE` | Unused | Both runtimes gate provider lookups and Next.js exposes the allowed research choices. A disabled source receives no lookup requests. |
| `ENABLE_KAIKKI`, `ENABLE_TATOEBA` | Unused | Enable the local research adapters and their Settings links. An enabled provider also needs its imported data. |

Standard discovery keeps the automatic Free Dictionary → Wiktionary → bundled WordNet → Datamuse order among enabled sources. Prompt-based research only verifies against the selected, enabled sources. Its definition fallback order is Free Dictionary → Wiktionary → Kaikki → bundled WordNet → Datamuse, with Tatoeba optional for examples. Research shows source errors and can return partial results. Candidates must still pass Wordme’s classification and content filters. Citations distinguish dictionary evidence, separately sourced examples, and AI enrichment.

App startup performs no dataset downloads. Open English WordNet ships with Wordme. To use Kaikki or Tatoeba, acquire the data manually and index it from the repository root. The optional `VOCAB_DATASET_DB` sets the shared SQLite path in Python. It defaults to `research/data/lexical.sqlite3`.

```sh
research/.venv/bin/python -m research.app.datasets --kaikki /path/to/english.jsonl.gz
research/.venv/bin/python -m research.app.datasets --tatoeba /path/to/reviewed-examples.tsv
```

Kaikki accepts English Wiktextract JSONL, optionally gzip-compressed. Tatoeba accepts a tab-delimited file of reviewed mappings with five columns ordered by Wordme sense ID, Tatoeba sentence ID, English sentence, contributor and license. The importer accepts `CC BY 2.0 FR` and `CC0 1.0`. Associating examples with an exact sense keeps an unrelated use of the same spelling out of the entry. Neither full dataset is installed in the current workspace. The importer and retrieval paths were verified with fixtures. [MediaWiki categorymembers](https://www.mediawiki.org/wiki/API:Categorymembers) · [Wiktionary Word of the Day](https://en.wiktionary.org/wiki/Wiktionary:Word_of_the_day) · [Kaikki English data](https://kaikki.org/dictionary/English/) · [Tatoeba downloads](https://tatoeba.org/en/downloads) · [Open English WordNet downloads](https://en-word.net/downloads)

## Request controls

| Variable | Before | Current use |
| --- | --- | --- |
| `SCRAPE_ALLOWED_DOMAINS` | Unused | Both runtimes intersect exact configured hosts with the code’s official API hosts. They require HTTPS, validate the DNS addresses used to connect, and reject redirects for dictionary/provider requests. |
| `SCRAPE_HEADLESS` | Unused | Deferred. All selected providers use official APIs or local datasets. No implemented phase launches Selenium. |
| `SCRAPE_TIMEOUT_SECONDS` | Unused | Caps provider request time. Interactive discovery and research retain their shorter operation deadlines where applicable. |
| `SCRAPE_REQUEST_DELAY_SECONDS` | Unused | Sets minimum spacing per provider host in each process. Standard discovery uses its bundled category snapshot where multi-query requests would exceed the interactive budget. |
| `SCRAPE_MAX_RETRIES` | Unused | Bounds transient retries in Python and Datamuse pool retries in Next.js. Rate limits and forbidden responses halt retries against that source. |
| `SCRAPE_MAX_CONCURRENT_REQUESTS` | Unused | Limits in-flight Next.js provider requests and Python research connection and candidate concurrency. |

## Vocabulary defaults

`src/lib/environment.ts` and `src/features/vocabulary/word-policy.ts` handle Next.js defaults and the output projection for stored words. Python applies the relevant flags when gathering evidence and enriching verified words. Explicit run counts and difficulty selection override defaults within the account’s enabled content filters. Existing records remain available and projections do not require MongoDB migrations.

| Variable | Before | Current use |
| --- | --- | --- |
| `VOCAB_WORDS_PER_RUN` | Unused | Default AI research result count in the UI and API. Explicit requests may select 1–15. |
| `VOCAB_EXAMPLES_PER_WORD` | Unused | Caps returned examples at 1–3 per word. An AI example fills an empty example slot when allowed. |
| `VOCAB_DIFFICULTY` | Unused | Default difficulty for interactive Discover and research. Mixed difficulty uses the learner’s enabled tiers. |
| `VOCAB_INCLUDE_PRONUNCIATION` | Unused | Includes sourced pronunciation and permitted recordings, and controls optional recording lookups. |
| `VOCAB_INCLUDE_SIMPLIFIED_MEANING` | Unused | Enables the separate Groq plain-language explanation of a verified definition when available. |
| `VOCAB_INCLUDE_SYNONYMS`, `VOCAB_INCLUDE_ANTONYMS` | Unused | Includes sourced relations when available. Disabling synonyms also removes AI synonym nuances. |
| `VOCAB_INCLUDE_ETYMology` | Unused, inconsistent name | Renamed the key in `.env` to `VOCAB_INCLUDE_ETYMOLOGY` while preserving its value. Both runtimes accept the legacy spelling when the canonical key is absent. Includes etymology when the source supplies it. |
| `VOCAB_INCLUDE_CONTEXT`, `VOCAB_INCLUDE_CONNOTATION` | Unused | Enable the contextual explanation and connotation fields in verified-word Groq enrichment. |
| `VOCAB_INCLUDE_RELATED_WORDS` | Unused | Includes actual WordNet relationships and optional Datamuse associations. |
| `VOCAB_SKIP_DUPLICATES` | Unused | Controls automatic exclusion of previously seen words in discovery and research. Removed words stay excluded, and in-run deduplication and database uniqueness always apply. |
| `VOCAB_REQUIRE_VERIFIED_DEFINITION` | Partially connected through an unconditional verification rule | Enables the stricter minimum gloss length. The relaxed setting still requires a real, validated dictionary definition. |
| `VOCAB_REQUIRE_SOURCE_URL` | Partially connected through an unconditional source requirement | Requires the supplied citation to include a source URL. The relaxed setting can use the trusted provider homepage when an entry URL is missing. |
| `VOCAB_ALLOW_AI_EXAMPLES` | Unused | Allows clearly labeled original practice examples for already verified words. AI examples carry model provenance and never serve as dictionary evidence. |

## Groq, MongoDB and Sheets

| Variable | Before | Current use |
| --- | --- | --- |
| `GROQ_API_KEY` | Connected | Private Python service only. Existing structured result validation, bounded retries and call budget, 429 cooldown, and per-sense enrichment caching remain active. |
| `GROQ_MODEL` | Connected | Python uses the configured model in the request and records its provenance. Wordme still verifies words and can serve standard discovery when Groq is unavailable. |
| `MONGODB_URI` | Connected | Next.js retains its shared MongoDB client. MongoDB is the primary store for vocabulary, settings, research state and progress. |
| `MONGODB_DATABASE` | Missing from `.env` and client | Next.js now reads the canonical key, then the older `MONGODB_DB` override, then the existing `vocabulary_app` default. Keep the existing name to read the same collection. |
| `SHEETS_API_URL` | Connected | Next.js only POSTs to the configured Apps Script `/exec` deployment. It follows the Google Content Service response URL as a GET without the shared secret. |
| `SHEETS_API_SECRET` | Connected | Next.js supplies the secret in the server-side POST body. Apps Script authenticates before opening the spreadsheet. |
| `SHEETS_EXPORT_ENABLED` | Unused | Next.js gates export availability and requests. If unset, existing installations with valid credentials stay enabled. MongoDB stores export state and the stable batch identifier for a retry. |

## Verification

- The configured MongoDB server responded to a read-only ping. Repository integration tests and research smoke tests used disposable databases.
- The configured Groq model enriched two verified WordNet results through the production Wordme app. Live Free Dictionary API, Datamuse and Wiktionary calls returned usable definitions. The configured Wiktionary Action API returned 20 category candidates.
- The configured Apps Script deployment accepted the shared secret and payload schema. A retry of the same two-word test batch reached the script and returned `WRITE_FAILED`. The presence of rows and a successful replay remain unverified. Check the deployment’s execution and spreadsheet access before retrying that batch. [Apps Script deployment setup](google-sheets.md)
