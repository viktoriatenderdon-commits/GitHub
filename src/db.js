const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

const DATA_DIR = path.join(__dirname, '..', 'data');
const DB_PATH = path.join(DATA_DIR, 'app.db');
const TEMPLATES_DIR = path.join(DATA_DIR, 'templates');

function ensureDirs() {
  for (const dir of [DATA_DIR, TEMPLATES_DIR]) {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  }
}

function initDb() {
  ensureDirs();
  const db = new Database(DB_PATH);
  db.pragma('journal_mode = WAL');

  db.exec(`
    CREATE TABLE IF NOT EXISTS templates (
      id TEXT PRIMARY KEY,
      portal_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      description TEXT,
      file_name TEXT NOT NULL,
      file_type TEXT NOT NULL,
      file_path TEXT NOT NULL,
      placeholders TEXT DEFAULT '[]',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS field_mappings (
      id TEXT PRIMARY KEY,
      template_id TEXT NOT NULL,
      placeholder TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      field_code TEXT NOT NULL,
      field_label TEXT,
      auto_fill INTEGER DEFAULT 1,
      default_value TEXT,
      FOREIGN KEY (template_id) REFERENCES templates(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS generated_docs (
      id TEXT PRIMARY KEY,
      template_id TEXT NOT NULL,
      portal_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      entity_type TEXT,
      entity_id TEXT,
      file_name TEXT NOT NULL,
      file_path TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (template_id) REFERENCES templates(id) ON DELETE SET NULL
    );

    CREATE INDEX IF NOT EXISTS idx_templates_portal ON templates(portal_id);
    CREATE INDEX IF NOT EXISTS idx_mappings_template ON field_mappings(template_id);
  `);

  return db;
}

module.exports = { initDb, DATA_DIR, TEMPLATES_DIR, DB_PATH };
