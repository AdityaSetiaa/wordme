# Export to Google Sheets

1. Create a private test spreadsheet and open **Extensions → Apps Script**.
2. Paste `scripts/google-sheets.gs` into the project.
3. In **Project Settings → Script properties**, set `SPREADSHEET_ID` to the test spreadsheet’s ID and set a strong random `API_SECRET`.
4. Deploy as a web app that executes as the owner. The server-to-server deployment requires that the account policy allow **Anyone** to call the deployment. Keep the spreadsheet private. The script enforces its own shared secret.
5. Set `SHEETS_EXPORT_ENABLED=true` and set Next.js `SHEETS_API_URL` to the deployment’s `/exec` URL and `SHEETS_API_SECRET` to the same secret. Restart Next.js. Create a new deployment version after changing the script.

In Wordme, select **Export to Google Sheets** from Library or research results. Library upserts by Word ID in the `Vocabulary` worksheet. Research creates or reuses a dated, immutable snapshot worksheet. The header includes the dictionary meaning, examples, pronunciation and links where available. `ExportLog` records stable batch IDs and their outcomes. MongoDB retains the collection and research data.

If a batch is interrupted, use **Retry export**. The app resumes the original batches. It checks for already written rows and keeps newer accepted revisions. The Apps Script ledger records planned insert/update counts before writing, so they describe the original batch plan. Reconcile with the sheet if a third party edited rows during interruption. Progress and user flags stay in Wordme. Use MongoDB backups for recovery.

For a live smoke test, export a small set to the isolated spreadsheet. Check the headers, actual rows and literal formula-like fixture content. Repeat the same operation ID to verify that tabs and rows stay stable. Check the users who can access the spreadsheet before connecting a personal collection.
