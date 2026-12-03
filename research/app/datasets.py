"""Index operator-supplied lexical files. This module never downloads datasets."""

import argparse
import gzip
import json
import os
import re
import sqlite3
from contextlib import closing
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ALLOWED_LICENSES = {"CC BY 2.0 FR", "CC0 1.0"}
WORD = re.compile(r"^[a-z]+(?:-[a-z]+)*$")
SCHEMA = """
CREATE TABLE IF NOT EXISTS kaikki (
  word TEXT NOT NULL, pos TEXT NOT NULL, entry TEXT NOT NULL, UNIQUE(word,pos,entry)
);
CREATE INDEX IF NOT EXISTS kaikki_word ON kaikki(word);
CREATE TABLE IF NOT EXISTS tatoeba (
  sense TEXT NOT NULL, id TEXT NOT NULL, text TEXT NOT NULL, author TEXT NOT NULL, license TEXT NOT NULL,
  PRIMARY KEY(sense,id)
);
"""


def database_path():
    return Path((os.getenv("VOCAB_DATASET_DB", "").strip() or str(ROOT / "data" / "lexical.sqlite3"))).resolve()


def query(table, column, value):
    db = database_path()
    if not db.is_file():
        return None
    try:
        with closing(sqlite3.connect(db.as_uri() + "?mode=ro", uri=True)) as connection:
            return connection.execute(f"SELECT * FROM {table} WHERE {column}=? ORDER BY rowid LIMIT 24", (value,)).fetchall()
    except sqlite3.Error:
        return None


def kaikki_entries(word):
    rows = query("kaikki", "word", word)
    if rows is None:
        return None
    return [json.loads(entry) for _, _, entry in rows]


def tatoeba_examples(sense):
    return query("tatoeba", "sense", sense)


def lines(path):
    return gzip.open(path, "rt", encoding="utf8") if path.suffix == ".gz" else path.open(encoding="utf8")


def import_kaikki(connection, path):
    count = 0
    with lines(path) as stream:
        for line in stream:
            if len(line) > 512_000:
                continue
            try:
                entry = json.loads(line)
            except ValueError:
                continue
            if not isinstance(entry, dict):
                continue
            word = entry.get("word")
            pos = entry.get("pos")
            if entry.get("lang_code") != "en" or not isinstance(pos, str) or not isinstance(word, str) or not WORD.fullmatch(word):
                continue
            if len(word) > 100 or not isinstance(entry.get("senses"), list):
                continue
            compact = {key: entry.get(key) for key in ("word", "pos", "senses", "etymology_text", "sounds")}
            connection.execute("INSERT OR IGNORE INTO kaikki VALUES (?, ?, ?)", (word, pos, json.dumps(compact)))
            count += 1
            if count % 2000 == 0:
                connection.commit()
    return count


def import_tatoeba(connection, path):
    count = 0
    with lines(path) as stream:
        for line in stream:
            columns = line.rstrip("\r\n").split("\t")
            if len(columns) != 5:
                continue
            sense, identifier, text, author, license = columns
            if not re.fullmatch(r"[a-f0-9]{24}", sense) or not identifier.isascii() or not identifier.isdecimal():
                continue
            if not (2 <= len(text) <= 1000 and 1 <= len(author) <= 120) or license not in ALLOWED_LICENSES:
                continue
            connection.execute("INSERT OR IGNORE INTO tatoeba VALUES (?, ?, ?, ?, ?)", tuple(columns))
            count += 1
    return count


def main():
    parser = argparse.ArgumentParser(description="Index local, operator-supplied lexical data")
    parser.add_argument("--kaikki", type=Path)
    parser.add_argument("--tatoeba", type=Path)
    parser.add_argument("--db", type=Path, default=database_path())
    args = parser.parse_args()
    if not args.kaikki and not args.tatoeba:
        parser.error("Supply a local input file for --kaikki or --tatoeba.")
    args.db.parent.mkdir(parents=True, exist_ok=True)
    with closing(sqlite3.connect(args.db)) as connection:
        connection.executescript(SCHEMA)
        if args.kaikki:
            print("Kaikki English entries processed:", import_kaikki(connection, args.kaikki))
        if args.tatoeba:
            print("Reviewed Tatoeba mappings processed:", import_tatoeba(connection, args.tatoeba))
        connection.commit()


if __name__ == "__main__":
    main()
