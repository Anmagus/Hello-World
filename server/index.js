import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { normalizePlan, parsePlanText } from '../shared/plan.js';
import { HttpError } from './errors.js';
import {
  attachExistingIds,
  createPlan,
  deletePlan,
  getPlan,
  initDb,
  listPlans,
  resetChecks,
  setCheck,
  updatePlan,
} from './db.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const distDir = path.join(root, 'dist');
const indexPath = path.join(distDir, 'index.html');
const port = Number(process.env.PORT || 3000);
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function requireSlug(value) {
  if (!SLUG_RE.test(String(value || ''))) throw new HttpError(404, 'That plan is not here.');
  return value;
}

function readPlan(body) {
  try {
    return normalizePlan(body);
  } catch (error) {
    throw new HttpError(400, error.message);
  }
}

const wrap = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });
  app.use(express.json({ limit: '300kb' }));
  app.use('/api', (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  app.get('/api/health', (req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/plans', wrap(async (req, res) => {
    res.json(await listPlans());
  }));

  app.post('/api/plans', wrap(async (req, res) => {
    const plan = await createPlan(readPlan(req.body));
    res.status(201).json(plan);
  }));

  app.post('/api/plans/import', wrap(async (req, res) => {
    const text = String(req.body?.text || '');
    if (text.length > 200_000) throw new HttpError(400, 'That file is too big.');
    let data;
    try {
      data = parsePlanText(text);
    } catch (error) {
      throw new HttpError(400, error.message);
    }
    const replaceSlug = req.body?.replaceSlug;
    if (replaceSlug) {
      requireSlug(replaceSlug);
      data = await attachExistingIds(replaceSlug, data);
      const plan = await updatePlan(replaceSlug, data);
      res.json(plan);
      return;
    }
    const plan = await createPlan(data);
    res.status(201).json(plan);
  }));

  app.get('/api/plans/:slug', wrap(async (req, res) => {
    const plan = await getPlan(requireSlug(req.params.slug));
    if (!plan) throw new HttpError(404, 'That plan is not here.');
    res.json(plan);
  }));

  app.put('/api/plans/:slug', wrap(async (req, res) => {
    const slug = requireSlug(req.params.slug);
    const plan = await updatePlan(slug, readPlan(req.body));
    res.json(plan);
  }));

  app.delete('/api/plans/:slug', wrap(async (req, res) => {
    await deletePlan(requireSlug(req.params.slug));
    res.json({ ok: true });
  }));

  app.patch('/api/plans/:slug/checks', wrap(async (req, res) => {
    const slug = requireSlug(req.params.slug);
    const participant = String(req.body?.participant || '');
    const itemId = String(req.body?.itemId || '');
    if (!SLUG_RE.test(participant) || !UUID_RE.test(itemId)) {
      throw new HttpError(400, 'Choose a person and an item.');
    }
    if (typeof req.body?.checked !== 'boolean') {
      throw new HttpError(400, 'Say whether the item is packed.');
    }
    res.json(await setCheck(slug, participant, itemId, req.body.checked));
  }));

  app.post('/api/plans/:slug/reset', wrap(async (req, res) => {
    const slug = requireSlug(req.params.slug);
    const participant = String(req.body?.participant || '');
    if (!SLUG_RE.test(participant)) throw new HttpError(400, 'Choose a person to reset.');
    res.json(await resetChecks(slug, participant));
  }));

  app.use('/api', (req, res) => {
    res.status(404).json({ error: 'Not found.' });
  });

  app.get('/favicon.ico', (req, res) => {
    const icon = path.join(distDir, 'favicon.svg');
    if (!fs.existsSync(icon)) {
      res.status(204).end();
      return;
    }
    res.type('image/svg+xml');
    res.sendFile(icon);
  });

  app.get('/manifest.webmanifest', (req, res) => {
    const manifest = path.join(distDir, 'manifest.webmanifest');
    if (!fs.existsSync(manifest)) {
      res.status(404).end();
      return;
    }
    res.type('application/manifest+json');
    res.sendFile(manifest);
  });

  if (fs.existsSync(distDir)) {
    app.use(express.static(distDir, {
      index: false,
      setHeaders(res, filePath) {
        if (filePath.endsWith('.html')) res.setHeader('Cache-Control', 'no-cache');
      },
    }));
    app.use((req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') return next();
      if (req.path.startsWith('/api')) return next();
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(indexPath);
    });
  }

  app.use((error, req, res, next) => {
    if (res.headersSent) {
      next(error);
      return;
    }
    if (error instanceof HttpError) {
      res.status(error.status).json({ error: error.message });
      return;
    }
    if (error.type === 'entity.parse.failed') {
      res.status(400).json({ error: 'That was not valid JSON.' });
      return;
    }
    console.error(error);
    res.status(500).json({ error: 'Something went wrong on the server.' });
  });

  return app;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  if (!fs.existsSync(indexPath)) {
    console.error('Build the app first: npm run build');
    process.exit(1);
  }
  const app = createApp();
  initDb()
    .then(() => {
      app.listen(port, '0.0.0.0', () => {
        console.log(`Family Missions listening on http://localhost:${port}`);
      });
    })
    .catch((error) => {
      console.error(error);
      process.exit(1);
    });
}
