const express = require('express');
const path = require('path');
const cors = require('cors');
const fs = require('fs');

const { initDB } = require('./src/db/database');
const templatesRouter = require('./src/routes/templates');
const fieldsRouter = require('./src/routes/fields');
const crmRouter = require('./src/routes/crm');
const documentsRouter = require('./src/routes/documents');
const authRouter = require('./src/routes/auth');
const setupRouter = require('./src/routes/setup');

const app = express();
const PORT = process.env.PORT || 3000;

// Trust proxy for VibeCode gateway
app.set('trust proxy', true);

// Middleware
app.use(cors({
  origin: true,
  credentials: true
}));
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Create required directories
const uploadsDir = path.join(__dirname, 'uploads');
const generatedDir = path.join(__dirname, 'generated');
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });
if (!fs.existsSync(generatedDir)) fs.mkdirSync(generatedDir, { recursive: true });

// Initialize database
initDB();

// API routes
app.use('/api/auth', authRouter);
app.use('/api/setup', setupRouter);
app.use('/api/templates', templatesRouter);
app.use('/api/fields', fieldsRouter);
app.use('/api/crm', crmRouter);
app.use('/api/documents', documentsRouter);

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', service: 'b24-doc-constructor', version: '1.0.0' });
});

// Serve static client files in production
const clientDist = path.join(__dirname, '..', 'client', 'dist');
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get('*', (req, res) => {
    if (!req.path.startsWith('/api') && !req.path.startsWith('/health')) {
      res.sendFile(path.join(clientDist, 'index.html'));
    }
  });
} else {
  app.get('/', (req, res) => {
    res.json({ message: 'B24 Doc Constructor API', status: 'running' });
  });
}

// Error handler
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(err.status || 500).json({
    error: err.message || 'Internal server error'
  });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`B24 Doc Constructor running on port ${PORT}`);
});

module.exports = app;
