const path = require("path");
const dotenv = require("dotenv");

dotenv.config();

const ROOT_DIR = path.resolve(__dirname, "..");

const config = {
  rootDir: ROOT_DIR,
  port: Number(process.env.PORT || 3000),
  appBaseUrl: process.env.APP_BASE_URL || `http://localhost:${process.env.PORT || 3000}`,
  sessionSecret: process.env.SESSION_SECRET || "local-dev-session-secret",
  vibecodeApiUrl: process.env.VIBECODE_API_URL || "https://vibecode.bitrix24.tech/v1",
  vibecodeAppKey: process.env.VIBECODE_APP_KEY || "",
  oauthCallbackPath: process.env.OAUTH_CALLBACK_PATH || "/oauth/callback",
  dataDir: path.join(ROOT_DIR, "data"),
  uploadsDir: path.join(ROOT_DIR, "uploads"),
  generatedDir: path.join(ROOT_DIR, "generated"),
  maxUploadSizeBytes: Number(process.env.MAX_UPLOAD_SIZE_BYTES || 30 * 1024 * 1024),
  allowedTemplateExtensions: ["doc", "docx", "xls", "xlsx", "pdf"],
};

module.exports = config;
