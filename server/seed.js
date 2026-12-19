import { TEXAS, TEXAS_SLUG } from '../shared/texas.js';

const PLAN_ID = '11111111-1111-4111-8111-111111111111';
const PARTICIPANT_IDS = [
  '22222222-2222-4222-8222-222222222201',
  '22222222-2222-4222-8222-222222222202',
];

function itemId(index) {
  return `33333333-3333-4333-8333-${String(index + 1).padStart(12, '0')}`;
}

function ruleId(index) {
  return `44444444-4444-4444-8444-${String(index + 1).padStart(12, '0')}`;
}

export async function seedTexas(pool) {
  const existing = await pool.query('SELECT id FROM plans WHERE slug = $1', [TEXAS_SLUG]);
  if (existing.rowCount) {
    const items = await pool.query(
      'SELECT count(*)::int AS n FROM items WHERE plan_id = $1',
      [existing.rows[0].id],
    );
    if (items.rows[0].n > 0) return;
    await pool.query('DELETE FROM plans WHERE id = $1', [existing.rows[0].id]);
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `INSERT INTO plans (id, slug, title, subtitle, banner, outfit_tip, completion_message)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        PLAN_ID,
        TEXAS_SLUG,
        TEXAS.title,
        TEXAS.subtitle,
        TEXAS.banner,
        TEXAS.outfitTip,
        TEXAS.completionMessage,
      ],
    );
    for (let index = 0; index < TEXAS.participants.length; index += 1) {
      const name = TEXAS.participants[index];
      await client.query(
        `INSERT INTO participants (id, plan_id, name, slug, sort_order)
         VALUES ($1, $2, $3, $4, $5)`,
        [PARTICIPANT_IDS[index], PLAN_ID, name, name.toLowerCase(), index],
      );
    }
    for (let index = 0; index < TEXAS.items.length; index += 1) {
      const item = TEXAS.items[index];
      await client.query(
        `INSERT INTO items (id, plan_id, qty, label, sort_order)
         VALUES ($1, $2, $3, $4, $5)`,
        [itemId(index), PLAN_ID, item.qty, item.label, index],
      );
    }
    for (let index = 0; index < TEXAS.rules.length; index += 1) {
      await client.query(
        'INSERT INTO rules (id, plan_id, body, sort_order) VALUES ($1, $2, $3, $4)',
        [ruleId(index), PLAN_ID, TEXAS.rules[index], index],
      );
    }
    await client.query('COMMIT');
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      /* ignore */
    }
    if (error.code === '23505') return;
    throw error;
  } finally {
    client.release();
  }
}
