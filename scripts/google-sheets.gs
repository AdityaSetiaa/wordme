const WORDME_COLUMNS = [
  "Word ID", "Word", "Part of Speech", "IPA", "Meaning", "Simple Meaning", "Usage Context",
  "Example 1", "Example 2", "Example 3", "Synonyms", "Antonyms", "Related Words", "Connotation",
  "Etymology", "Categories", "Styles", "Difficulty", "CEFR", "Rarity", "Source URLs", "Attribution",
  "Example Provenance", "Last Updated", "Senses JSON",
];
const WORDME_LOG = ["Export ID", "Timestamp", "Action", "Payload SHA-256", "Inserted", "Updated", "URL", "Status"];
const REVISION_COLUMN = WORDME_COLUMNS.indexOf("Last Updated");

function doPost(event) {
  const content = event && event.postData && event.postData.contents;
  if (typeof content !== "string" || content.length > 1400000) return result({ success: false, code: "INVALID_PAYLOAD" });
  let payload;
  try { payload = JSON.parse(content); } catch (_) { return result({ success: false, code: "INVALID_PAYLOAD" }); }

  const config = PropertiesService.getScriptProperties();
  const secret = config.getProperty("API_SECRET");
  if (!secret || !payload || !secureEqual(secret, payload.secret)) return result({ success: false, code: "UNAUTHORIZED" });
  if (!validPayload(payload)) return result({ success: false, code: "INVALID_PAYLOAD" });
  const spreadsheetId = config.getProperty("SPREADSHEET_ID");
  if (!spreadsheetId) return result({ success: false, code: "NOT_CONFIGURED" });

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(4500)) return result({ success: false, code: "BUSY" });
  try {
    return result(writeExport(SpreadsheetApp.openById(spreadsheetId), payload));
  } catch (error) {
    return result({ success: false, code: /^(SCHEMA_MISMATCH|DUPLICATE_ID|PAYLOAD_CHANGED|SNAPSHOT_CHANGED)$/.test(error.message)
      ? error.message : "WRITE_FAILED" });
  } finally {
    lock.releaseLock();
  }
}

// Run manually in the Apps Script editor. This does not write to the spreadsheet.
function checkWordmeSheet() {
  const id = PropertiesService.getScriptProperties().getProperty("SPREADSHEET_ID");
  if (!id || !/^[A-Za-z0-9_-]+$/.test(id)) throw new Error("Set SPREADSHEET_ID to the spreadsheet ID in Script properties.");
  SpreadsheetApp.openById(id).getName();
  console.log("Spreadsheet access OK");
}

function secureEqual(expected, actual) {
  if (typeof actual !== "string" || actual.length > 512) return false;
  const left = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, expected);
  const right = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, actual);
  let diff = 0;
  for (let index = 0; index < left.length; index++) diff |= left[index] ^ right[index];
  return diff === 0;
}

function result(data) {
  return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON);
}

function validPayload(payload) {
  if (payload.schemaVersion !== 1 || typeof payload.exportId !== "string" || !/^[a-f0-9]{64}$/.test(payload.exportId) ||
      !["upsertVocabulary", "exportResearchRun"].includes(payload.action) ||
      !Array.isArray(payload.columns) || JSON.stringify(payload.columns) !== JSON.stringify(WORDME_COLUMNS) ||
      !Array.isArray(payload.records) || payload.records.length > 100) return false;

  if (payload.action === "exportResearchRun" && (!/^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i.test(payload.runId) ||
      typeof payload.runDate !== "string" || !/^\d{8}$/.test(payload.runDate) || payload.records.length > 15)) return false;

  const ids = new Set();
  for (const row of payload.records) {
    if (!row || typeof row !== "object" || Array.isArray(row) || Object.keys(row).length !== WORDME_COLUMNS.length) return false;
    for (const name of WORDME_COLUMNS) {
      if (typeof row[name] !== "string" || row[name].length > (name === "Senses JSON" ? 40000 : 5000)) return false;
    }
    const id = row["Word ID"];
    if (ids.has(id) || id.length > 100 || !/^[a-z]+(?:-[a-z]+)*$/.test(id) || !row.Word || !row.Meaning ||
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(row["Last Updated"])) return false;
    ids.add(id);
  }
  return true;
}

function digest(value) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, JSON.stringify(value), Utilities.Charset.UTF_8);
  return bytes.map((byte) => ("0" + ((byte + 256) % 256).toString(16)).slice(-2)).join("");
}

function literal(value) {
  return /^[\s\u0000-\u001f\u007f\u200b\ufeff]*[=+\-@]/.test(value) ? "'" + value : value;
}

function writeRows(sheet, start, rows) {
  if (!rows.length) return;
  const last = start + rows.length - 1;
  if (last > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(), last - sheet.getMaxRows());
  sheet.getRange(start, 1, rows.length, rows[0].length).setNumberFormat("@").setValues(rows.map((row) => row.map((value) => literal(String(value)))));
}

function tab(spreadsheet, name, columns) {
  const sheet = spreadsheet.getSheetByName(name) || spreadsheet.insertSheet(name);
  if (!sheet.getLastRow()) {
    writeRows(sheet, 1, [columns]);
    sheet.getRange(1, 1, 1, columns.length).setFontWeight("bold");
    sheet.setFrozenRows(1);
  } else if (sheet.getLastColumn() !== columns.length ||
    JSON.stringify(sheet.getRange(1, 1, 1, columns.length).getDisplayValues()[0]) !== JSON.stringify(columns)) {
    throw new Error("SCHEMA_MISMATCH");
  }
  return sheet;
}

function planRows(sheet, rows) {
  const count = sheet.getLastRow() - 1;
  const ids = count ? sheet.getRange(2, 1, count, 1).getDisplayValues() : [];
  const revisions = count ? sheet.getRange(2, REVISION_COLUMN + 1, count, 1).getDisplayValues() : [];
  const positions = new Map();
  for (let index = 0; index < ids.length; index++) {
    const id = ids[index][0];
    if (!id || positions.has(id)) throw new Error("DUPLICATE_ID");
    if (!/^\d{4}-\d{2}-\d{2}T/.test(revisions[index][0])) throw new Error("SCHEMA_MISMATCH");
    positions.set(id, { row: index + 2, revision: revisions[index][0] });
  }
  let next = sheet.getLastRow() + 1;
  let updated = 0;
  const writes = [];
  for (const row of rows) {
    const position = positions.get(row[0]);
    if (position && position.revision >= row[REVISION_COLUMN]) continue;
    if (position) updated++;
    writes.push({ index: position ? position.row : next++, row });
  }
  return { writes, updated, inserted: writes.length - updated };
}

function applyRows(sheet, writes) {
  const groups = [];
  for (const write of writes.sort((a, b) => a.index - b.index)) {
    const previous = groups[groups.length - 1];
    if (previous && write.index === previous.start + previous.rows.length) previous.rows.push(write.row);
    else groups.push({ start: write.index, rows: [write.row] });
  }
  for (const group of groups) writeRows(sheet, group.start, group.rows);
}

function writeExport(spreadsheet, payload) {
  const rows = payload.records.map((record) => WORDME_COLUMNS.map((column) => record[column]));
  const fingerprint = digest([payload.schemaVersion, payload.action, payload.runId, payload.runDate, rows]);
  const ledger = tab(spreadsheet, "ExportLog", WORDME_LOG);
  const previousRows = ledger.getLastRow() > 1
    ? ledger.getRange(2, 1, ledger.getLastRow() - 1, WORDME_LOG.length).getDisplayValues() : [];
  const matches = previousRows.map((row, i) => ({ row, i })).filter((entry) => entry.row[0] === payload.exportId);
  if (matches.length > 1) throw new Error("DUPLICATE_ID");
  const previous = matches[0];
  if (previous && previous.row[3] !== fingerprint) throw new Error("PAYLOAD_CHANGED");
  if (previous && previous.row[7] === "complete") {
    return { success: true, exportId: payload.exportId, inserted: Number(previous.row[4]), updated: Number(previous.row[5]), url: previous.row[6] };
  }

  const snapshot = payload.action === "exportResearchRun";
  const name = snapshot ? "Research_" + payload.runDate + "_" + payload.runId.replace(/-/g, "").slice(0, 12) : "Vocabulary";
  const target = snapshot || rows.length ? tab(spreadsheet, name, WORDME_COLUMNS) : spreadsheet.getSheetByName(name);
  if (snapshot) {
    const identity = digest([payload.runId, rows]);
    const metadata = target.getDeveloperMetadata().filter((entry) => entry.getKey() === "wordmeSnapshot");
    if (!metadata.length && target.getLastRow() === 1) target.addDeveloperMetadata("wordmeSnapshot", identity);
    else if (metadata.length !== 1 || metadata[0].getValue() !== identity) throw new Error("SNAPSHOT_CHANGED");
  }

  const plan = target ? planRows(target, rows) : { writes: [], inserted: 0, updated: 0 };
  const url = "https://docs.google.com/spreadsheets/d/" + spreadsheet.getId() + "/edit" + (target ? "#gid=" + target.getSheetId() : "");
  const rowIndex = previous ? previous.i + 2 : ledger.getLastRow() + 1;
  const values = previous ? previous.row : [
    payload.exportId, new Date().toISOString(), payload.action, fingerprint, plan.inserted, plan.updated, url, "pending",
  ];
  writeRows(ledger, rowIndex, [values]);
  SpreadsheetApp.flush();
  if (target) applyRows(target, plan.writes);
  SpreadsheetApp.flush();
  values[7] = "complete";
  writeRows(ledger, rowIndex, [values]);
  SpreadsheetApp.flush();
  return { success: true, exportId: payload.exportId, inserted: Number(values[4]), updated: Number(values[5]), url };
}
