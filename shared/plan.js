const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function slugify(value) {
  const slug = String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '');
  return slug || 'plan';
}

function clip(value, max, label) {
  const text = String(value || '').trim();
  if (text.length > max) {
    throw new Error(`${label} needs to be ${max} characters or fewer.`);
  }
  return text;
}

function splitNames(value) {
  return String(value)
    .split(/,|\/|&|\band\b/i)
    .map((part) => part.trim())
    .filter(Boolean);
}

export function parseItemLine(input) {
  let line = String(input).trim().replace(/^[-*+]\s+/, '');
  line = line.replace(/^\[[ xX]\]\s*/, '').trim();
  const separated = line.match(/^(\d+)\s*(?:[x×]\s*|[—–]\s*|-\s+|:\s+)(.+)$/);
  if (separated) {
    return { qty: Number(separated[1]), label: separated[2].trim() };
  }
  const spaced = line.match(/^(\d+)\s+(.+)$/);
  if (spaced) {
    return { qty: Number(spaced[1]), label: spaced[2].trim() };
  }
  return { qty: 1, label: line };
}

function parseQty(value) {
  const qty = Number(value);
  if (!Number.isInteger(qty) || qty < 1 || qty > 99) {
    throw new Error('Quantities need to be whole numbers from 1 to 99.');
  }
  return qty;
}

function optionalId(value) {
  return typeof value === 'string' && UUID_RE.test(value) ? value : undefined;
}

export function normalizePlan(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('A plan file should be a JSON object.');
  }

  const title = clip(input.title, 120, 'The title');
  if (!title) throw new Error('Give the plan a title.');

  const subtitle = clip(input.subtitle, 240, 'The subtitle');
  const banner = clip(input.banner || input.weather || '', 500, 'The banner');
  const outfitTip = clip(input.outfitTip || input.outfit_tip || input.tip || '', 500, 'The outfit tip');
  const completionMessage = clip(
    input.completionMessage || input.completion_message || input.whenDone || input.done || '',
    500,
    'The completion message',
  );

  let people = input.participants;
  if (typeof people === 'string') people = splitNames(people);
  if (!Array.isArray(people) || people.length === 0) people = ['Noah', 'Mason'];
  if (people.length > 12) throw new Error('Use 12 people or fewer.');

  const seen = new Set();
  const participants = people.map((person) => {
    const source = typeof person === 'string' ? { name: person } : person || {};
    const name = clip(source.name, 40, 'A name');
    if (!name) throw new Error('Every person needs a name.');
    const key = name.toLowerCase();
    if (seen.has(key)) throw new Error(`"${name}" is listed twice.`);
    seen.add(key);
    const id = optionalId(source.id);
    return id ? { id, name } : { name };
  });

  const sourceItems = input.items || input.checklist || [];
  if (!Array.isArray(sourceItems) || sourceItems.length === 0) {
    throw new Error('Add at least one checklist item.');
  }
  if (sourceItems.length > 100) throw new Error('Use 100 items or fewer.');

  const items = sourceItems.map((item) => {
    const parsed = typeof item === 'string' ? parseItemLine(item) : item || {};
    const label = clip(parsed.label, 200, 'An item');
    if (!label) throw new Error('Every item needs a name.');
    const id = optionalId(parsed.id);
    const next = { qty: parseQty(parsed.qty ?? 1), label };
    if (id) next.id = id;
    return next;
  });

  const sourceRules = input.rules || [];
  if (!Array.isArray(sourceRules)) throw new Error('Rules should be a list.');
  if (sourceRules.length > 40) throw new Error('Use 40 rules or fewer.');
  const rules = sourceRules
    .map((rule) => clip(typeof rule === 'string' ? rule : rule?.text || rule?.body || '', 300, 'A rule'))
    .filter(Boolean);

  return { title, subtitle, banner, outfitTip, completionMessage, participants, items, rules };
}

function matchKey(line) {
  const cleaned = line.trim().replace(/^\*\*/, '').replace(/\*\*/g, '');
  const matched = cleaned.match(
    /^(banner|weather|participants|people|tabs|outfit tip|tip|when done|done|completion)\s*:\s*(.*)$/i,
  );
  if (!matched) return null;
  const name = matched[1].toLowerCase();
  const value = matched[2].trim();
  if (name === 'banner' || name === 'weather') return { field: 'banner', value };
  if (name === 'participants' || name === 'people' || name === 'tabs') return { field: 'participants', value };
  if (name === 'outfit tip' || name === 'tip') return { field: 'outfitTip', value };
  return { field: 'completionMessage', value };
}

function parseMarkdown(raw) {
  const draft = {
    title: '',
    subtitle: '',
    banner: '',
    outfitTip: '',
    completionMessage: '',
    participants: '',
    items: [],
    rules: [],
  };
  let mode = 'meta';
  let fence = false;

  for (const original of raw.split(/\r?\n/)) {
    const line = original.trim();
    if (line.startsWith('```')) {
      fence = !fence;
      continue;
    }
    if (fence || !line) continue;

    const heading = line.match(/^#{1,3}\s+(.+)$/);
    if (heading) {
      const text = heading[1].trim();
      if (!draft.title && line.startsWith('# ')) {
        draft.title = text;
        mode = 'meta';
        continue;
      }
      mode = /rule/i.test(text) ? 'rules' : 'items';
      continue;
    }

    const key = matchKey(line);
    if (key && mode === 'meta') {
      draft[key.field] = key.value;
      continue;
    }

    if (/^[-*+]\s+/.test(line) || /^\[[ xX]\]/.test(line) || /^\d+\s*[—–x×:-]/.test(line)) {
      if (mode === 'meta') mode = 'items';
      if (mode === 'rules') {
        draft.rules.push(line.replace(/^[-*+]\s+/, '').replace(/^\[[ xX]\]\s*/, '').trim());
      } else {
        draft.items.push(parseItemLine(line));
      }
      continue;
    }

    if (mode === 'rules') {
      draft.rules.push(line);
      continue;
    }
    if (mode === 'meta' && !draft.subtitle) draft.subtitle = line;
  }

  return draft;
}

function stripFence(raw) {
  const matched = raw.match(/^```(?:json|markdown|md)?\s*([\s\S]*?)\s*```$/i);
  return matched ? matched[1].trim() : raw;
}

export function parsePlanText(text) {
  const raw = stripFence(String(text || '').replace(/^\uFEFF/, '').trim());
  if (!raw) throw new Error('That file is empty.');
  if (raw.startsWith('{') || raw.startsWith('[')) {
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new Error('That JSON could not be read.');
    }
    if (Array.isArray(parsed)) throw new Error('A plan file should be a JSON object, not a list.');
    return normalizePlan(parsed);
  }
  return normalizePlan(parseMarkdown(raw));
}

export function toMarkdown(plan) {
  const names = (plan.participants || []).map((person) => (typeof person === 'string' ? person : person.name));
  const items = plan.items || [];
  const rules = (plan.rules || []).map((rule) => (typeof rule === 'string' ? rule : rule.text));
  return [
    `# ${plan.title}`,
    plan.subtitle || '',
    '',
    `Banner: ${plan.banner || ''}`,
    '',
    `Participants: ${names.join(', ')}`,
    '',
    `Outfit tip: ${plan.outfitTip || ''}`,
    '',
    `When done: ${plan.completionMessage || ''}`,
    '',
    '## Checklist',
    ...items.map((item) => `- ${item.qty} — ${item.label}`),
    '',
    '## Mission Rules',
    ...rules.map((rule) => `- ${rule}`),
    '',
  ].join('\n');
}

export function namesOf(plan) {
  return plan.participants.map((person) => (typeof person === 'string' ? person : person.name));
}
