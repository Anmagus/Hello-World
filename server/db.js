import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { slugify } from '../shared/plan.js';
import { HttpError } from './errors.js';
import { seedTexas } from './seed.js';

const here = path.dirname(fileURLToPath(import.meta.url));

const connectionString = process.env.DATABASE_URL || 'postgres://family:family@127.0.0.1:5432/family_missions';
const localDatabase = /localhost|127\.0\.0\.1/.test(connectionString);

export const pool = new pg.Pool({
  connectionString,
  max: 10,
  ssl: !localDatabase && process.env.NODE_ENV === 'production'
    ? { rejectUnauthorized: false }
    : undefined,
});

function asJson(value, fallback) {
  if (value == null) return fallback;
  if (typeof value === 'string') return JSON.parse(value);
  return value;
}

function mapPlan(row) {
  const checks = asJson(row.checks, {});
  for (const key of Object.keys(checks)) {
    checks[key] = checks[key] || [];
  }
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    subtitle: row.subtitle,
    banner: row.banner,
    outfitTip: row.outfit_tip,
    completionMessage: row.completion_message,
    updatedAt: new Date(row.updated_at).toISOString(),
    participants: asJson(row.participants, []),
    items: asJson(row.items, []),
    rules: asJson(row.rules, []),
    checks,
  };
}

const PLAN_SQL = `
  SELECT
    p.id,
    p.slug,
    p.title,
    p.subtitle,
    p.banner,
    p.outfit_tip,
    p.completion_message,
    p.updated_at,
    COALESCE((
      SELECT json_agg(json_build_object(
        'id', pa.id, 'name', pa.name, 'slug', pa.slug, 'sortOrder', pa.sort_order
      ) ORDER BY pa.sort_order)
      FROM participants pa WHERE pa.plan_id = p.id
    ), '[]'::json) AS participants,
    COALESCE((
      SELECT json_agg(json_build_object(
        'id', i.id, 'qty', i.qty, 'label', i.label, 'sortOrder', i.sort_order
      ) ORDER BY i.sort_order)
      FROM items i WHERE i.plan_id = p.id
    ), '[]'::json) AS items,
    COALESCE((
      SELECT json_agg(json_build_object(
        'id', r.id, 'text', r.body, 'sortOrder', r.sort_order
      ) ORDER BY r.sort_order)
      FROM rules r WHERE r.plan_id = p.id
    ), '[]'::json) AS rules,
    COALESCE((
      SELECT json_object_agg(pa.slug, COALESCE((
        SELECT json_agg(c.item_id) FROM checks c WHERE c.participant_id = pa.id
      ), '[]'::json))
      FROM participants pa WHERE pa.plan_id = p.id
    ), '{}'::json) AS checks
  FROM plans p
`;

async function withTx(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      /* the connection is already unusable */
    }
    throw error;
  } finally {
    client.release();
  }
}

function takeSlug(base, used) {
  let slug = base || 'person';
  if (!used.has(slug)) return slug;
  let n = 2;
  while (used.has(`${base}-${n}`)) n += 1;
  return `${base}-${n}`;
}

async function uniquePlanSlug(client, base) {
  const root = !base || base === 'new' ? `${base || 'plan'}-plan` : base;
  let slug = root;
  let n = 2;
  while (true) {
    const found = await client.query('SELECT 1 FROM plans WHERE slug = $1', [slug]);
    if (!found.rowCount) return slug;
    slug = `${root}-${n}`;
    n += 1;
  }
}

async function writeChildren(client, planId, data) {
  const used = new Set();
  for (let index = 0; index < data.participants.length; index += 1) {
    const person = data.participants[index];
    const slug = takeSlug(slugify(person.name), used);
    used.add(slug);
    await client.query(
      `INSERT INTO participants (id, plan_id, name, slug, sort_order)
       VALUES ($1, $2, $3, $4, $5)`,
      [crypto.randomUUID(), planId, person.name, slug, index],
    );
  }
  for (let index = 0; index < data.items.length; index += 1) {
    const item = data.items[index];
    await client.query(
      `INSERT INTO items (id, plan_id, qty, label, sort_order)
       VALUES ($1, $2, $3, $4, $5)`,
      [crypto.randomUUID(), planId, item.qty, item.label, index],
    );
  }
  for (let index = 0; index < data.rules.length; index += 1) {
    await client.query(
      `INSERT INTO rules (id, plan_id, body, sort_order) VALUES ($1, $2, $3, $4)`,
      [crypto.randomUUID(), planId, data.rules[index], index],
    );
  }
}

async function reconcileChildren(client, planId, data) {
  const existingParticipants = await client.query(
    'SELECT id, slug FROM participants WHERE plan_id = $1',
    [planId],
  );
  const participantById = new Map(existingParticipants.rows.map((row) => [row.id, row]));
  const keptIds = new Set(
    data.participants
      .map((person) => (person.id && participantById.has(person.id) ? person.id : null))
      .filter(Boolean),
  );
  for (const row of existingParticipants.rows) {
    if (!keptIds.has(row.id)) {
      await client.query('DELETE FROM participants WHERE id = $1', [row.id]);
    }
  }

  const usedSlugs = new Set();
  for (const person of data.participants) {
    const existing = person.id ? participantById.get(person.id) : null;
    if (existing && keptIds.has(existing.id)) usedSlugs.add(existing.slug);
  }

  const keptParticipants = [];
  for (let index = 0; index < data.participants.length; index += 1) {
    const person = data.participants[index];
    const existing = person.id ? participantById.get(person.id) : null;
    if (existing && keptIds.has(existing.id)) {
      await client.query(
        'UPDATE participants SET name = $2, sort_order = $3 WHERE id = $1',
        [existing.id, person.name, index],
      );
      keptParticipants.push(existing.id);
    } else {
      const slug = takeSlug(slugify(person.name), usedSlugs);
      usedSlugs.add(slug);
      const id = crypto.randomUUID();
      await client.query(
        `INSERT INTO participants (id, plan_id, name, slug, sort_order)
         VALUES ($1, $2, $3, $4, $5)`,
        [id, planId, person.name, slug, index],
      );
      keptParticipants.push(id);
    }
  }

  const existingItems = await client.query('SELECT id FROM items WHERE plan_id = $1', [planId]);
  const itemIds = new Set(existingItems.rows.map((row) => row.id));
  const keptItems = [];
  for (let index = 0; index < data.items.length; index += 1) {
    const item = data.items[index];
    if (item.id && itemIds.has(item.id)) {
      await client.query(
        'UPDATE items SET qty = $2, label = $3, sort_order = $4 WHERE id = $1',
        [item.id, item.qty, item.label, index],
      );
      keptItems.push(item.id);
    } else {
      const id = crypto.randomUUID();
      await client.query(
        `INSERT INTO items (id, plan_id, qty, label, sort_order)
         VALUES ($1, $2, $3, $4, $5)`,
        [id, planId, item.qty, item.label, index],
      );
      keptItems.push(id);
    }
  }
  for (const row of existingItems.rows) {
    if (!keptItems.includes(row.id)) {
      await client.query('DELETE FROM items WHERE id = $1', [row.id]);
    }
  }

  await client.query('DELETE FROM rules WHERE plan_id = $1', [planId]);
  for (let index = 0; index < data.rules.length; index += 1) {
    await client.query(
      'INSERT INTO rules (id, plan_id, body, sort_order) VALUES ($1, $2, $3, $4)',
      [crypto.randomUUID(), planId, data.rules[index], index],
    );
  }
}

export async function initDb() {
  let lastError;
  for (let attempt = 0; attempt < 20; attempt += 1) {
    try {
      await pool.query('SELECT 1');
      lastError = null;
      break;
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
  if (lastError) throw lastError;
  const sql = fs.readFileSync(path.join(here, 'schema.sql'), 'utf8');
  await pool.query(sql);
  await seedTexas(pool);
}

export async function listPlans() {
  const { rows } = await pool.query(`
    SELECT
      p.id, p.slug, p.title, p.subtitle, p.banner, p.updated_at,
      (SELECT count(*)::int FROM items i WHERE i.plan_id = p.id) AS item_count,
      COALESCE((
        SELECT json_agg(json_build_object(
          'name', pa.name,
          'slug', pa.slug,
          'packed', (SELECT count(*)::int FROM checks c WHERE c.participant_id = pa.id),
          'total', (SELECT count(*)::int FROM items i WHERE i.plan_id = p.id)
        ) ORDER BY pa.sort_order)
        FROM participants pa WHERE pa.plan_id = p.id
      ), '[]'::json) AS participants
    FROM plans p
    ORDER BY p.created_at ASC
  `);
  return rows.map((row) => ({
    id: row.id,
    slug: row.slug,
    title: row.title,
    subtitle: row.subtitle,
    banner: row.banner,
    updatedAt: new Date(row.updated_at).toISOString(),
    itemCount: Number(row.item_count),
    participants: asJson(row.participants, []),
  }));
}

export async function getPlan(slug) {
  const { rows } = await pool.query(`${PLAN_SQL} WHERE p.slug = $1`, [slug]);
  return rows[0] ? mapPlan(rows[0]) : null;
}

export async function createPlan(data) {
  const slug = await withTx(async (client) => {
    const id = crypto.randomUUID();
    const nextSlug = await uniquePlanSlug(client, slugify(data.title));
    await client.query(
      `INSERT INTO plans (id, slug, title, subtitle, banner, outfit_tip, completion_message)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [id, nextSlug, data.title, data.subtitle, data.banner, data.outfitTip, data.completionMessage],
    );
    await writeChildren(client, id, data);
    return nextSlug;
  });
  return getPlan(slug);
}

export async function updatePlan(slug, data) {
  await withTx(async (client) => {
    const found = await client.query('SELECT id FROM plans WHERE slug = $1 FOR UPDATE', [slug]);
    if (!found.rows[0]) throw new HttpError(404, 'That plan is not here.');
    await client.query(
      `UPDATE plans
       SET title = $2, subtitle = $3, banner = $4, outfit_tip = $5,
           completion_message = $6, updated_at = now()
       WHERE id = $1`,
      [found.rows[0].id, data.title, data.subtitle, data.banner, data.outfitTip, data.completionMessage],
    );
    await reconcileChildren(client, found.rows[0].id, data);
  });
  return getPlan(slug);
}

export async function attachExistingIds(slug, data) {
  const current = await getPlan(slug);
  if (!current) throw new HttpError(404, 'That plan is not here.');
  const usedPeople = new Set();
  const participants = data.participants.map((person) => ({ ...person }));
  for (const person of participants) {
    const found = current.participants.find((candidate) => (
      !usedPeople.has(candidate.id)
      && candidate.name.toLowerCase() === person.name.toLowerCase()
    ));
    if (!found) continue;
    usedPeople.add(found.id);
    person.id = found.id;
  }
  for (const person of participants) {
    if (person.id) continue;
    const found = current.participants.find((candidate) => (
      !usedPeople.has(candidate.id)
      && candidate.slug === slugify(person.name)
    ));
    if (!found) continue;
    usedPeople.add(found.id);
    person.id = found.id;
  }
  const usedItems = new Set();
  const items = data.items.map((item) => {
    const found = current.items.find((candidate) => {
      if (usedItems.has(candidate.id)) return false;
      return candidate.label.trim().toLowerCase() === item.label.trim().toLowerCase();
    });
    if (!found) return item;
    usedItems.add(found.id);
    return { ...item, id: found.id };
  });
  return { ...data, participants, items };
}

export async function deletePlan(slug) {
  const result = await pool.query('DELETE FROM plans WHERE slug = $1 RETURNING id', [slug]);
  if (!result.rowCount) throw new HttpError(404, 'That plan is not here.');
}

async function findTarget(slug, participantSlug, itemId) {
  const found = await pool.query(
    `SELECT pa.id AS participant_id
     FROM plans p
     JOIN participants pa ON pa.plan_id = p.id AND pa.slug = $2
     JOIN items i ON i.plan_id = p.id AND i.id = $3
     WHERE p.slug = $1`,
    [slug, participantSlug, itemId],
  );
  if (!found.rows[0]) throw new HttpError(404, 'That item is not on this list.');
  return found.rows[0].participant_id;
}

export async function setCheck(slug, participantSlug, itemId, checked) {
  const participantId = await findTarget(slug, participantSlug, itemId);
  if (checked) {
    await pool.query(
      `INSERT INTO checks (participant_id, item_id)
       VALUES ($1, $2)
       ON CONFLICT DO NOTHING`,
      [participantId, itemId],
    );
  } else {
    await pool.query(
      'DELETE FROM checks WHERE participant_id = $1 AND item_id = $2',
      [participantId, itemId],
    );
  }
  await pool.query('UPDATE plans SET updated_at = now() WHERE slug = $1', [slug]);
  return { ok: true, checked: Boolean(checked) };
}

export async function resetChecks(slug, participantSlug) {
  const found = await pool.query(
    `SELECT pa.id
     FROM plans p
     JOIN participants pa ON pa.plan_id = p.id AND pa.slug = $2
     WHERE p.slug = $1`,
    [slug, participantSlug],
  );
  if (!found.rows[0]) throw new HttpError(404, 'That person is not on this plan.');
  await pool.query('DELETE FROM checks WHERE participant_id = $1', [found.rows[0].id]);
  await pool.query('UPDATE plans SET updated_at = now() WHERE slug = $1', [slug]);
  return { ok: true };
}
