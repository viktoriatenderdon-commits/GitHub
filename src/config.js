import path from 'node:path';
import fs from 'node:fs';

export const VIBE_API = process.env.VIBE_API || 'https://vibecode.bitrix24.tech';
export const VIBE_APP_KEY = process.env.VIBE_APP_KEY || '';
export const PORT = Number(process.env.PORT) || 3000;
export const DATA_DIR = process.env.DATA_DIR || path.join(process.cwd(), 'data');

export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
export const DB_DIR = path.join(DATA_DIR, 'db');

for (const dir of [DATA_DIR, UPLOADS_DIR, DB_DIR]) {
  fs.mkdirSync(dir, { recursive: true });
}

if (!VIBE_APP_KEY) {
  console.warn('[config] VIBE_APP_KEY is not set — CRM calls and identity resolution will fail.');
}
