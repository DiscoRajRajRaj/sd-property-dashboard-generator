import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { chromium } from 'playwright';
import { buildReportHtml } from './reportHtml.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..');
const DATA_DIR = path.join(PROJECT_ROOT, 'data');
const REPORTS_DIR = path.join(DATA_DIR, 'reports');
const DB_FILE = path.join(DATA_DIR, 'sd-consulting-db.json');

const app = express();
const PORT = Number(process.env.PDF_PORT || 3100);

app.use(express.json({ limit: '15mb' }));

let browserPromise = null;

async function ensureStorageDirs() {
  await fs.mkdir(REPORTS_DIR, { recursive: true });
}

async function getBrowser() {
  if (!browserPromise) {
    browserPromise = chromium.launch({ headless: true }).catch((err) => {
      browserPromise = null;
      throw err;
    });
  }
  return browserPromise;
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, engine: 'playwright-chromium', storage: 'disk-json' });
});

// Load persisted workspace database from disk
app.get('/api/data', async (_req, res) => {
  try {
    await ensureStorageDirs();
    const raw = await fs.readFile(DB_FILE, 'utf8');
    res.json({ exists: true, data: JSON.parse(raw) });
  } catch (err) {
    if (err && typeof err === 'object' && 'code' in err && err.code === 'ENOENT') {
      res.json({ exists: false, data: null });
      return;
    }
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to read database file' });
  }
});

// Save entire workspace database atomically to disk
app.put('/api/data', async (req, res) => {
  try {
    const payload = req.body;
    if (!payload || !Array.isArray(payload.customers)) {
      res.status(400).json({ error: 'Invalid database payload.' });
      return;
    }
    await ensureStorageDirs();
    const tmpFile = `${DB_FILE}.tmp`;
    await fs.writeFile(tmpFile, JSON.stringify(payload, null, 2), 'utf8');
    await fs.rename(tmpFile, DB_FILE);
    res.json({ ok: true, savedAt: new Date().toISOString(), path: DB_FILE });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to write database file' });
  }
});

// Download a previously saved PDF from data/reports/
app.get('/api/reports/file/:filename', async (req, res) => {
  try {
    const safeName = path.basename(String(req.params.filename || '')).replace(/[^a-zA-Z0-9._-]/g, '_');
    if (!safeName) {
      res.status(400).json({ error: 'Invalid filename' });
      return;
    }
    const target = path.join(REPORTS_DIR, safeName);
    const pdfBuf = await fs.readFile(target);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
    res.send(pdfBuf);
  } catch {
    res.status(404).json({ error: 'Saved PDF file not found on disk' });
  }
});

app.post('/api/generate-pdf', async (req, res) => {
  const { snapshot, filename } = req.body || {};
  if (!snapshot || !snapshot.customer || !snapshot.statement) {
    res.status(400).json({ error: 'Invalid report snapshot payload.' });
    return;
  }

  let page = null;
  try {
    const html = buildReportHtml(snapshot);
    const browser = await getBrowser();
    page = await browser.newPage();
    await page.setContent(html, { waitUntil: 'networkidle' });

    const pdfBuffer = await page.pdf({
      format: 'A4',
      printBackground: true,
      displayHeaderFooter: true,
      headerTemplate: '<div></div>',
      footerTemplate: `
        <div style="width:100%;font-size:9px;color:#5D6B66;padding:0 13mm;display:flex;justify-content:space-between;font-family:sans-serif;">
          <span>SD Consulting · Property Owner Dashboard</span>
          <span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span>
        </div>`,
      margin: {
        top: '12mm',
        right: '13mm',
        bottom: '18mm',
        left: '13mm',
      },
    });

    const safeName = path.basename(String(filename || 'Owner_Dashboard.pdf')).replace(/[^a-zA-Z0-9._-]/g, '_');
    // Save a permanent copy on disk under data/reports/
    await ensureStorageDirs();
    await fs.writeFile(path.join(REPORTS_DIR, safeName), Buffer.from(pdfBuffer)).catch(() => {});

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
    res.send(Buffer.from(pdfBuffer));
  } catch (err) {
    console.error('[pdf-server] Failed to generate PDF:', err);
    res.status(500).json({ error: err instanceof Error ? err.message : 'PDF generation failed' });
  } finally {
    if (page) {
      await page.close().catch(() => {});
    }
  }
});

const server = app.listen(PORT, () => {
  console.log(`[pdf-server] SD Consulting PDF & Disk DB listening on http://localhost:${PORT}`);
  console.log(`[pdf-server] Data file: ${DB_FILE}`);
});

async function shutdown() {
  server.close();
  if (browserPromise) {
    const b = await browserPromise.catch(() => null);
    if (b) await b.close().catch(() => {});
  }
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
