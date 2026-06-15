import Database from 'better-sqlite3';
import * as path from 'path';

// Use process.cwd() for portability; set DB_PATH env var to override
// Read dynamically so tests can change process.env.DB_PATH between tests
function getDbPath(): string {
  return (process.env.DB_PATH as string) || path.join(process.cwd(), 'data/warroom.db');
}

let db: Database.Database | null = null;

export function getDatabase(): Database.Database {
  if (!db) {
    db = new Database(getDbPath());
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');
  }
  return db;
}

export async function initializeDatabase(): Promise<void> {
  const database = getDatabase();

  database.exec(`
    CREATE TABLE IF NOT EXISTS simulations (
      run_id TEXT PRIMARY KEY,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      rule_package_id TEXT,
      finished_at TEXT
    );

    CREATE TABLE IF NOT EXISTS signatures (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      run_id TEXT NOT NULL,
      role TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      comment TEXT,
      signed_at TEXT,
      FOREIGN KEY (run_id) REFERENCES simulations(run_id)
    );

    CREATE TABLE IF NOT EXISTS rule_packages (
      version_id TEXT PRIMARY KEY,
      policy_ref TEXT,
      uploaded_at TEXT NOT NULL DEFAULT (datetime('now')),
      content TEXT
    );

    CREATE TABLE IF NOT EXISTS audit_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      run_id TEXT,
      action TEXT NOT NULL,
      actor TEXT,
      timestamp TEXT NOT NULL DEFAULT (datetime('now')),
      details TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_simulations_status ON simulations(status);
    CREATE INDEX IF NOT EXISTS idx_signatures_run_id ON signatures(run_id);
    CREATE INDEX IF NOT EXISTS idx_audit_log_run_id ON audit_log(run_id);
  `);

  console.log('[DB] Database initialized at', getDbPath());
}

export function closeDatabase(): void {
  if (db) {
    db.close();
    db = null;
  }
}

// Test helper: reset module-level db cache without closing
export function resetDatabase(): void {
  db = null;
}