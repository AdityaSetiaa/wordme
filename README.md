# Wordme

Wordme discovers English vocabulary and shows dictionary definitions, examples and pronunciation when the sources provide them. 

## Run locally

Use Bun 1.3.14, Node.js 20.20.2 or a compatible runtime, and MongoDB. Copy `.env.example` to `.env.local` for a fresh local setup and configure a dedicated Wordme database.

```sh
bun install --frozen-lockfile
bun run dev --hostname 127.0.0.1
```

Open [Wordme](http://localhost:3000). In Discover, choose Random or a category, optionally select a difficulty and style, then select **New word**. Discovered words appear in Library. Collection, bookmarks, learned status and discovery preferences persist in MongoDB. Theme is a browser preference. Set up [owner sign-in](#owner-sign-in) before saving vocabulary. For development on loopback, you can set `WORDME_LOCAL_OWNER=true`. Production requires owner sign-in and HTTPS.

The app uses its own server-side copy of the Mathme lexicon. Definition lookup tries Free Dictionary API, English Wiktionary, bundled Open English WordNet and Datamuse in order. A checked-in snapshot of Datamuse category memberships covers temporary pool failures. Optional `DATAMUSE_API_KEY` is server-side. Standard discovery requires the Wordme database and works independently of AI and research services.

## Owner sign-in

Run `bun run owner:password` in a terminal and enter a password of at least 8 characters at the hidden prompts. Copy the generated `WORDME_OWNER_PASSWORD_HASH` line into `.env.local` and keep an independent `AUTH_SECRET` of at least 32 characters. Remove the legacy `WORDME_OWNER_PASSWORD` value when switching to a hash. Restart Wordme and sign in with the password you entered. Generate a new hash to rotate the password and invalidate previous sessions.

## Selected-source research

[Set up the private FastAPI service](research/README.md) to use prompt-based discovery. Standard discovery continues to work when the service is offline.

## Google Sheets export

[Configure an optional Apps Script deployment](docs/google-sheets.md) for explicit library and research exports. See the [environment configuration audit](docs/environment-audit.md) for provider flags, variable aliases and manual dataset imports.

## Practice

Collect words through Discover or save research results. In Practice, recall a word with flashcards or use definition, sentence and synonym exercises when your collection has suitable material. Flashcards use FSRS and save each recall rating. Progress shows quiz accuracy separately from recall ratings. Today shows the due count and daily discovery goal. Practice works with MongoDB and the bundled lexical records.

## Offline reading and deployment

Install Wordme from your browser on a production HTTPS deployment or a local production build. On iPhone, use Safari’s **Add to Home Screen**. Offline reading is enabled separately in Library.

In Library, enable **Make library available offline** to keep a browser-local, read-only copy. Offline reloads and saved word links use the production service worker. See [production setup, offline limits and backup recovery](docs/production.md).

## Checks

```sh
bun test
bun run lint
bun run build
bun run typecheck
python3 -m unittest scripts/test_build_vocabulary_dataset.py
```

To also run the repository tests, set `WORDME_TEST_MONGO_URI` to a disposable MongoDB server bound to 127.0.0.1. The suite creates its own uniquely named database.

For dataset credits and rebuild instructions, see [DATA_SOURCES.md](DATA_SOURCES.md).
