import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { config } from "./config.ts";

const db = new DatabaseSync(path.join(config.dataDir, "nyaru-board.sqlite"));
db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS documents (
    name TEXT PRIMARY KEY,
    data BLOB NOT NULL,
    updated_at INTEGER NOT NULL
  );
`);

const selectStmt = db.prepare("SELECT data FROM documents WHERE name = ?");
const upsertStmt = db.prepare(`
  INSERT INTO documents (name, data, updated_at) VALUES (?, ?, ?)
  ON CONFLICT(name) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at
`);

export function loadDocument(name: string): Uint8Array | null {
  const row = selectStmt.get(name) as { data: Uint8Array } | undefined;
  return row ? new Uint8Array(row.data) : null;
}

export function saveDocument(name: string, data: Uint8Array): void {
  upsertStmt.run(name, data, Date.now());
}
