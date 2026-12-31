import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env['PORT']) || 3000;
const HOST = process.env['HOST'] || '0.0.0.0';

const distDir = path.join(__dirname, 'dist');
const indexHtmlPath = path.join(distDir, 'index.html');
const assetsDir = path.join(distDir, 'assets');

if (!fs.existsSync(indexHtmlPath)) {
  console.error(
    'Production build not found at dist/index.html. Run "npm run build" before "npm run start".',
  );
  process.exit(1);
}

app.disable('x-powered-by');
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Ensure hashed Vite build assets are cached aggressively while unhashed assets stay fresh.
app.use(
  '/assets',
  express.static(assetsDir, {
    dotfiles: 'ignore',
    maxAge: '1y',
    immutable: true,
    setHeaders: (res, filePath) => {
      if (filePath.endsWith('.wasm')) {
        res.setHeader('Content-Type', 'application/wasm');
      }
      if (filePath.endsWith('.json')) {
        res.setHeader('Cache-Control', 'no-cache');
      }
    },
  }),
);

app.use(
  express.static(distDir, {
    dotfiles: 'ignore',
    index: false,
    setHeaders: (res, filePath) => {
      if (filePath.endsWith('.wasm')) {
        res.setHeader('Content-Type', 'application/wasm');
      }
      if (filePath.endsWith('.html') || filePath.endsWith('.json')) {
        res.setHeader('Cache-Control', 'no-cache');
      }
    },
  }),
);

// Express 5 requires regex/middleware catch-all rather than raw "*".
app.get(/.*/, (req, res) => {
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(indexHtmlPath);
});

app.listen(PORT, HOST, () => {
  console.log(`ROXTHON production server listening on http://${HOST}:${PORT}`);
});
