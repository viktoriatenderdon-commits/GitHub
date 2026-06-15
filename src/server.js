const express = require("express");
const path = require("path");
const fs = require("fs/promises");
const crypto = require("crypto");
const cookieParser = require("cookie-parser");
const morgan = require("morgan");
const multer = require("multer");
const jwt = require("jsonwebtoken");
const { v4: uuidv4 } = require("uuid");
const config = require("./config");
const { bootstrapStorage, readCollection, writeCollection } = require("./storage");
const { buildTemplateMetadata, getExtension, generateDocumentFromTemplate } = require("./templateEngine");
const { getCurrentContext, exchangeOauthCode, normalizeSessionToken } = require("./vibecodeClient");
const { buildCrmContext, resolveTemplateValues, loadEntityPreview } = require("./crmDataService");

const SESSION_COOKIE = "doc_builder_session";
const OAUTH_STATE_COOKIE = "doc_builder_oauth_state";

function getRedirectUri(req) {
  return new URL(config.oauthCallbackPath, config.appBaseUrl || `${req.protocol}://${req.get("host")}`).toString();
}

function createSession({ token, me }) {
  return jwt.sign(
    {
      token: normalizeSessionToken(token),
      portal: me?.portal || null,
      currentUser: me?.currentUser || null,
      app: me?.app || null,
    },
    config.sessionSecret,
    { expiresIn: "24h" }
  );
}

function parseSession(req) {
  const encoded = req.cookies[SESSION_COOKIE];
  if (!encoded) return null;
  try {
    return jwt.verify(encoded, config.sessionSecret);
  } catch {
    return null;
  }
}

function setSessionCookie(res, encodedSession) {
  res.cookie(SESSION_COOKIE, encodedSession, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 24 * 60 * 60 * 1000,
  });
}

function buildOauthAuthorizeUrl({ state, req }) {
  const authorize = new URL(`${config.vibecodeApiUrl}/oauth/authorize`);
  authorize.searchParams.set("app_key", config.vibecodeAppKey);
  authorize.searchParams.set("state", state);
  authorize.searchParams.set("redirect_uri", getRedirectUri(req));
  return authorize.toString();
}

function withErrorHandling(handler) {
  return async (req, res, next) => {
    try {
      await handler(req, res, next);
    } catch (error) {
      next(error);
    }
  };
}

function fileExists(filepath) {
  return fs
    .access(filepath)
    .then(() => true)
    .catch(() => false);
}

async function main() {
  await bootstrapStorage(config);

  const app = express();
  app.use(morgan("dev"));
  app.use(express.json({ limit: "2mb" }));
  app.use(cookieParser());

  const uploadStorage = multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, config.uploadsDir),
    filename: (_req, file, cb) => {
      const extension = getExtension(file.originalname);
      cb(null, `${uuidv4()}.${extension}`);
    },
  });

  const upload = multer({
    storage: uploadStorage,
    limits: { fileSize: config.maxUploadSizeBytes },
    fileFilter: (_req, file, cb) => {
      const extension = getExtension(file.originalname);
      if (!config.allowedTemplateExtensions.includes(extension)) {
        cb(new Error(`Unsupported file extension .${extension}`));
        return;
      }
      cb(null, true);
    },
  });

  app.use(
    withErrorHandling(async (req, res, next) => {
      if (req.cookies[SESSION_COOKIE]) {
        next();
        return;
      }

      const injectedHeader = req.headers["x-vibe-authorization"];
      if (!injectedHeader || !config.vibecodeAppKey) {
        next();
        return;
      }

      const me = await getCurrentContext(injectedHeader);
      const encodedSession = createSession({ token: injectedHeader, me });
      setSessionCookie(res, encodedSession);
      next();
    })
  );

  const requireAuth = (req, res, next) => {
    const session = parseSession(req);
    if (!session) {
      res.status(401).json({
        success: false,
        error: "AUTH_REQUIRED",
        message:
          "Требуется авторизация через Bitrix24. Нажмите «Подключить авторизацию» в интерфейсе приложения.",
      });
      return;
    }

    req.session = session;
    next();
  };

  app.get("/health", (_req, res) => {
    res.json({ success: true, status: "ok" });
  });

  app.get("/api/config", (_req, res) => {
    res.json({
      success: true,
      data: {
        appBaseUrl: config.appBaseUrl,
        vibecodeApiUrl: config.vibecodeApiUrl,
        oauthEnabled: Boolean(config.vibecodeAppKey),
      },
    });
  });

  app.post(
    "/api/auth/bootstrap",
    withErrorHandling(async (req, res) => {
      const rawToken = req.headers["x-vibe-authorization"] || req.body?.sessionToken;
      if (!rawToken) {
        res.status(400).json({ success: false, message: "Session token not provided" });
        return;
      }

      const me = await getCurrentContext(rawToken);
      const encoded = createSession({ token: rawToken, me });
      setSessionCookie(res, encoded);
      res.json({ success: true, data: { portal: me.portal, currentUser: me.currentUser } });
    })
  );

  app.get("/api/auth/url", (req, res) => {
    if (!config.vibecodeAppKey) {
      res.status(400).json({ success: false, message: "VIBECODE_APP_KEY is not configured" });
      return;
    }

    const state = crypto.randomBytes(24).toString("hex");
    res.cookie(OAUTH_STATE_COOKIE, state, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 15 * 60 * 1000,
    });

    res.json({
      success: true,
      data: {
        authorizeUrl: buildOauthAuthorizeUrl({ state, req }),
      },
    });
  });

  app.get(
    config.oauthCallbackPath,
    withErrorHandling(async (req, res) => {
      const { code, state } = req.query;
      const expectedState = req.cookies[OAUTH_STATE_COOKIE];
      if (!code || !state || !expectedState || state !== expectedState) {
        res.status(400).send("OAuth callback rejected: invalid state or code.");
        return;
      }

      const tokenData = await exchangeOauthCode({
        code,
        redirectUri: getRedirectUri(req),
      });
      const me = await getCurrentContext(tokenData.access_token);
      const encoded = createSession({ token: tokenData.access_token, me });
      setSessionCookie(res, encoded);
      res.clearCookie(OAUTH_STATE_COOKIE);
      res.redirect("/?auth=success");
    })
  );

  app.get("/api/me", (req, res) => {
    const session = parseSession(req);
    if (!session) {
      res.status(401).json({ success: false, message: "Not authorized" });
      return;
    }
    res.json({
      success: true,
      data: {
        portal: session.portal,
        currentUser: session.currentUser,
        app: session.app,
      },
    });
  });

  app.get(
    "/api/templates",
    requireAuth,
    withErrorHandling(async (_req, res) => {
      const templates = await readCollection(config.dataDir, "templates");
      res.json({ success: true, data: templates });
    })
  );

  app.post(
    "/api/templates/upload",
    requireAuth,
    upload.single("template"),
    withErrorHandling(async (req, res) => {
      if (!req.file) {
        res.status(400).json({ success: false, message: "Template file is required" });
        return;
      }

      const templates = await readCollection(config.dataDir, "templates");
      const metadata = await buildTemplateMetadata(req.file.path);
      const placeholderMappings = metadata.placeholders.map((placeholder) => ({
        templateField: placeholder,
        mode: "auto",
        sourcePath: `deal.${placeholder}`,
        defaultValue: "",
      }));

      const template = {
        id: uuidv4(),
        name: req.body?.name || req.file.originalname,
        filename: req.file.originalname,
        storedFilename: req.file.filename,
        extension: getExtension(req.file.originalname),
        uploadedAt: new Date().toISOString(),
        placeholders: metadata.placeholders,
        extractedText: metadata.extractedText,
        mappings: placeholderMappings,
      };

      templates.unshift(template);
      await writeCollection(config.dataDir, "templates", templates);
      res.status(201).json({ success: true, data: template });
    })
  );

  app.get(
    "/api/templates/:id",
    requireAuth,
    withErrorHandling(async (req, res) => {
      const templates = await readCollection(config.dataDir, "templates");
      const template = templates.find((item) => item.id === req.params.id);
      if (!template) {
        res.status(404).json({ success: false, message: "Template not found" });
        return;
      }
      res.json({ success: true, data: template });
    })
  );

  app.patch(
    "/api/templates/:id",
    requireAuth,
    withErrorHandling(async (req, res) => {
      const templates = await readCollection(config.dataDir, "templates");
      const index = templates.findIndex((item) => item.id === req.params.id);
      if (index < 0) {
        res.status(404).json({ success: false, message: "Template not found" });
        return;
      }

      const patch = req.body || {};
      if (patch.mappings && !Array.isArray(patch.mappings)) {
        res.status(400).json({ success: false, message: "mappings should be an array" });
        return;
      }

      templates[index] = {
        ...templates[index],
        name: patch.name ?? templates[index].name,
        mappings: patch.mappings ?? templates[index].mappings,
      };

      await writeCollection(config.dataDir, "templates", templates);
      res.json({ success: true, data: templates[index] });
    })
  );

  app.get(
    "/api/crm/:entityType",
    requireAuth,
    withErrorHandling(async (req, res) => {
      const limit = Math.min(Number(req.query.limit || 20), 100);
      const records = await loadEntityPreview({
        sessionToken: req.session.token,
        entityType: req.params.entityType,
        limit,
      });
      res.json({ success: true, data: records });
    })
  );

  app.post(
    "/api/crm/context",
    requireAuth,
    withErrorHandling(async (req, res) => {
      const { dealId, companyId, clientId, contactId } = req.body || {};
      const context = await buildCrmContext({
        sessionToken: req.session.token,
        dealId,
        companyId,
        contactId: contactId || clientId,
      });
      res.json({ success: true, data: context });
    })
  );

  app.post(
    "/api/documents/generate",
    requireAuth,
    withErrorHandling(async (req, res) => {
      const { templateId, dealId, companyId, clientId, contactId, manualValues = {} } = req.body || {};
      if (!templateId) {
        res.status(400).json({ success: false, message: "templateId is required" });
        return;
      }

      const templates = await readCollection(config.dataDir, "templates");
      const template = templates.find((item) => item.id === templateId);
      if (!template) {
        res.status(404).json({ success: false, message: "Template not found" });
        return;
      }

      const crmContext = await buildCrmContext({
        sessionToken: req.session.token,
        dealId,
        companyId,
        contactId: contactId || clientId,
      });

      const values = resolveTemplateValues({
        templateMappings: template.mappings || [],
        crmContext: crmContext.flattened,
        manualValues,
      });

      const sourcePath = path.join(config.uploadsDir, template.storedFilename);
      if (!(await fileExists(sourcePath))) {
        res.status(404).json({ success: false, message: "Template file not found in storage" });
        return;
      }

      const documentId = uuidv4();
      const outputBase = `${documentId}-${template.name.replace(/\s+/g, "-").toLowerCase()}`;
      const outputBasePath = path.join(config.generatedDir, outputBase);
      const generated = await generateDocumentFromTemplate({
        templatePath: sourcePath,
        outputBasePath,
        data: values,
      });

      const finalName = path.basename(generated.outputPath);
      const documents = await readCollection(config.dataDir, "documents");
      const record = {
        id: documentId,
        templateId: template.id,
        templateName: template.name,
        createdAt: new Date().toISOString(),
        context: { dealId, companyId, clientId: clientId || contactId },
        values,
        fileName: finalName,
        mimeType: generated.mimeType,
      };

      documents.unshift(record);
      await writeCollection(config.dataDir, "documents", documents);

      res.status(201).json({ success: true, data: record });
    })
  );

  app.get(
    "/api/documents",
    requireAuth,
    withErrorHandling(async (_req, res) => {
      const documents = await readCollection(config.dataDir, "documents");
      res.json({ success: true, data: documents });
    })
  );

  app.get(
    "/api/documents/:id/download",
    requireAuth,
    withErrorHandling(async (req, res) => {
      const documents = await readCollection(config.dataDir, "documents");
      const document = documents.find((item) => item.id === req.params.id);
      if (!document) {
        res.status(404).json({ success: false, message: "Document not found" });
        return;
      }

      const filePath = path.join(config.generatedDir, document.fileName);
      if (!(await fileExists(filePath))) {
        res.status(404).json({ success: false, message: "Generated file missing" });
        return;
      }

      res.download(filePath, document.fileName);
    })
  );

  app.get(
    "/api/templates/:id/download",
    requireAuth,
    withErrorHandling(async (req, res) => {
      const templates = await readCollection(config.dataDir, "templates");
      const template = templates.find((item) => item.id === req.params.id);
      if (!template) {
        res.status(404).json({ success: false, message: "Template not found" });
        return;
      }

      const filePath = path.join(config.uploadsDir, template.storedFilename);
      if (!(await fileExists(filePath))) {
        res.status(404).json({ success: false, message: "Template file missing" });
        return;
      }
      res.download(filePath, template.filename);
    })
  );

  app.post("/api/logout", (_req, res) => {
    res.clearCookie(SESSION_COOKIE);
    res.json({ success: true });
  });

  app.use(express.static(path.join(config.rootDir, "public")));
  app.use((req, res, next) => {
    if (req.method === "GET" && !req.path.startsWith("/api/")) {
      res.sendFile(path.join(config.rootDir, "public/index.html"));
      return;
    }
    next();
  });

  app.use((error, _req, res, _next) => {
    console.error(error);
    res.status(500).json({
      success: false,
      error: "INTERNAL_ERROR",
      message: error.message || "Unexpected server error",
    });
  });

  app.listen(config.port, () => {
    console.log(`Document constructor app is running on port ${config.port}`);
  });
}

main().catch((error) => {
  console.error("Startup error:", error);
  process.exit(1);
});
