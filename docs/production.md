# Running Wordme in production

The production build was tested with Bun 1.3.14, Node.js 20.20.2 and MongoDB 8.0.38. Python research uses Python 3.13 and the pinned requirements in `research/requirements.txt`. Host Next.js on a Node-capable service, with MongoDB on a private network or a managed deployment. Run optional research as a separate private service with its matching lexical data and shared secret. See [research setup](../research/README.md) and [Sheets deployment](google-sheets.md).

## Configure and verify

1. Set `MONGODB_URI` and a dedicated `MONGODB_DATABASE`, with access limited to that database. Use a separate database and credentials for staging. Set `APP_TIMEZONE` for the owner’s calendar.
2. Use `bun run owner:password` to generate `WORDME_OWNER_PASSWORD_HASH` for the owner password. Set an independent `AUTH_SECRET` of at least 32 characters. Existing deployments can continue using `WORDME_OWNER_PASSWORD` with a minimum of 16 characters. Set `WORDME_PUBLIC_ORIGIN` to the public HTTPS origin. Terminate TLS at the reverse proxy or hosting platform. Keep `WORDME_LOCAL_OWNER` off on any network-accessible instance.
3. Set credentials using the hosting environment or secret manager before starting services. Use [the environment example](../.env.example) for key names. Optional integration credentials control their own features.
4. Install with `bun install --frozen-lockfile`, build with `bun run build`, and start with `bun run start --hostname 127.0.0.1` behind a same-machine proxy. On managed hosting, use the platform’s private bind address and port. Use `GET /api/health` for an application readiness probe. It returns a status and a boolean.
5. Check unauthenticated access returns 401 for private API routes, a signed-in request can open the library, and cross-origin mutations fail. Smoke-test one daily word, one discovery, a reload from the library, one practice rating, and offline reading. Confirm optional integrations against separate test destinations.
6. Set reverse-proxy request body and time limits appropriate to the supported deployment. Allow for the configured research timeout plus a response margin. If the hosting platform cannot hold the bounded request, lower the timeout or use a platform with a longer request window.

Owner cookies in production are Secure, HttpOnly, and SameSite Strict. Session expiry is seven days. Rotating `AUTH_SECRET` or the owner password hash invalidates existing sessions. Sign-out clears the cookie and offline copy on that browser. The application uses per-worker request limits, plus MongoDB guards for concurrent research, progress and export writes. For public exposure, apply edge rate limits as well. Hold browser egress to approved services. The current lexical adapters use API or bundled data, so a browser runtime is unnecessary.

Production headers deny framing and object loads. The Next.js bootstrap and early theme initialization use inline scripts, which the CSP permits. Operational logs include feature, outcome, duration and counts. Keep provider credentials, owner credentials, prompts and session tokens out of proxy logs.

## Offline operation

Open Library once while signed in, then select **Make library available offline**. The app stores up to 200 recent collected words and their details, with a 5 MiB cap, in IndexedDB on that browser. The copy has the signed-in owner scope and session expiry. The worker stores the offline shell and its public build assets in Cache Storage. Private API responses and authenticated pages bypass that cache.

Search and word details remain available from **Open offline library**. With the worker active, a cached word also opens from a direct word link while disconnected. Discovery, collection edits, practice sessions, research, export and remote pronunciation playback require a connection. The copy refreshes after reconnecting and successful edits. Remove and Forget evict affected cached words. Reset purges the current copy, and sign-out disables it. You can remove the copy in Library while online.

Study suggestions are optional on each browser and use saved progress. Daily collection jobs require an external runner. The current application uses user-initiated discovery.

## MongoDB backup and restore

Use managed snapshots where available. For a manual consistent backup from a standalone database, pause writes first. Use encrypted storage and keep exports private. A backup contains canonical data, owner state, practice, research and export metadata. Preserve deployment configuration and signing secrets in the secret manager independently.

Use the [MongoDB Database Tools](https://www.mongodb.com/docs/database-tools/) matching the deployed server. Put the trusted MongoDB URI in a protected Database Tools config file and set `MONGODB_DATABASE` to the Wordme database. Restore into a fresh database on a staging instance first.

```sh
umask 077
mongodump --config /secure/wordme-source.yml --db "$MONGODB_DATABASE" --archive=wordme.archive --gzip
mongorestore --config /secure/wordme-staging.yml --archive=wordme.archive --gzip \
  --nsInclude="$MONGODB_DATABASE.*" --nsFrom="$MONGODB_DATABASE.*" --nsTo='wordme_restore_check.*'
```

Verify counts, indexes and a sample of saved flags and review dates. Point a staging Wordme process at the restored namespace and repeat the smoke test. Keep the previous database available for rollback when switching the production database. Google Sheets is an export surface. IndexedDB is a browser read copy.
