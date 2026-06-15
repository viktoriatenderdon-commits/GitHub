import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DB_DIR } from './config.js';

// Tiny atomic JSON collection store (no native deps, deploy-safe).
class Collection {
  constructor(name) {
    this.name = name;
    this.file = path.join(DB_DIR, `${name}.json`);
    this._cache = null;
  }

  _read() {
    if (this._cache) return this._cache;
    try {
      const raw = fs.readFileSync(this.file, 'utf8');
      this._cache = JSON.parse(raw);
    } catch {
      this._cache = [];
    }
    return this._cache;
  }

  _write(items) {
    this._cache = items;
    const tmp = `${this.file}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(items, null, 2));
    fs.renameSync(tmp, this.file);
  }

  all() {
    return this._read().slice();
  }

  find(predicate) {
    return this._read().find(predicate) || null;
  }

  filter(predicate) {
    return this._read().filter(predicate);
  }

  get(id) {
    return this._read().find((x) => x.id === id) || null;
  }

  insert(doc) {
    const items = this._read();
    const now = new Date().toISOString();
    const record = { id: doc.id || crypto.randomUUID(), createdAt: now, updatedAt: now, ...doc };
    items.push(record);
    this._write(items);
    return record;
  }

  update(id, patch) {
    const items = this._read();
    const idx = items.findIndex((x) => x.id === id);
    if (idx === -1) return null;
    items[idx] = { ...items[idx], ...patch, updatedAt: new Date().toISOString() };
    this._write(items);
    return items[idx];
  }

  remove(id) {
    const items = this._read();
    const idx = items.findIndex((x) => x.id === id);
    if (idx === -1) return false;
    items.splice(idx, 1);
    this._write(items);
    return true;
  }
}

export const templates = new Collection('templates');
