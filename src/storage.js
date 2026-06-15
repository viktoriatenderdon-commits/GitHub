const fs = require("fs/promises");
const path = require("path");

const COLLECTIONS = {
  templates: "templates.json",
  documents: "documents.json",
};

async function ensureDirectory(dirPath) {
  await fs.mkdir(dirPath, { recursive: true });
}

async function ensureCollectionFile(dataDir, name) {
  const filename = COLLECTIONS[name];
  if (!filename) {
    throw new Error(`Unknown collection: ${name}`);
  }

  const targetPath = path.join(dataDir, filename);
  try {
    await fs.access(targetPath);
  } catch {
    await fs.writeFile(targetPath, "[]", "utf8");
  }

  return targetPath;
}

async function readCollection(dataDir, name) {
  const targetPath = await ensureCollectionFile(dataDir, name);
  const raw = await fs.readFile(targetPath, "utf8");
  return JSON.parse(raw);
}

async function writeCollection(dataDir, name, payload) {
  const targetPath = await ensureCollectionFile(dataDir, name);
  await fs.writeFile(targetPath, JSON.stringify(payload, null, 2), "utf8");
}

async function bootstrapStorage({ dataDir, uploadsDir, generatedDir }) {
  await ensureDirectory(dataDir);
  await ensureDirectory(uploadsDir);
  await ensureDirectory(generatedDir);
  await Promise.all(Object.keys(COLLECTIONS).map((key) => ensureCollectionFile(dataDir, key)));
}

module.exports = {
  bootstrapStorage,
  readCollection,
  writeCollection,
};
