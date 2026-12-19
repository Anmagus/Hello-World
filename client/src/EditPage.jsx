import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { toMarkdown } from '@shared/plan.js';
import { createPlan, deletePlan, getPlan, importPlan, updatePlan } from './api';
import { ConfirmDialog, Shell, Toast, useToast } from './App';
import { downloadFile, planUrl, copyText } from './share';

function uid() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return `tmp-${Math.random().toString(16).slice(2)}`;
}

function blankForm() {
  return {
    title: '',
    subtitle: '',
    banner: '',
    outfitTip: '',
    completionMessage: 'ALL PACKED! Check with Dad before you zip up your bag!',
    participants: [
      { key: uid(), name: 'Noah' },
      { key: uid(), name: 'Mason' },
    ],
    items: [{ key: uid(), qty: 1, label: '' }],
    rules: [{ key: uid(), text: "Check a box when it's in your bag." }],
  };
}

function fromPlan(plan) {
  return {
    title: plan.title,
    subtitle: plan.subtitle,
    banner: plan.banner,
    outfitTip: plan.outfitTip,
    completionMessage: plan.completionMessage,
    participants: plan.participants.map((person) => ({ key: person.id, id: person.id, name: person.name })),
    items: plan.items.map((item) => ({ key: item.id, id: item.id, qty: item.qty, label: item.label })),
    rules: plan.rules.map((rule) => ({ key: rule.id, text: rule.text })),
  };
}

function payloadOf(form) {
  return {
    title: form.title.trim(),
    subtitle: form.subtitle.trim(),
    banner: form.banner.trim(),
    outfitTip: form.outfitTip.trim(),
    completionMessage: form.completionMessage.trim(),
    participants: form.participants.map((person) => ({ id: person.id, name: person.name.trim() })),
    items: form.items.map((item) => ({
      id: item.id,
      qty: Number(item.qty),
      label: item.label.trim(),
    })),
    rules: form.rules.map((rule) => rule.text.trim()).filter(Boolean),
  };
}

export default function EditPage({ creating = false }) {
  const { slug } = useParams();
  const navigate = useNavigate();
  const [form, setForm] = useState(blankForm);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(!creating);
  const [loadFailed, setLoadFailed] = useState(false);
  const [shareVersion, setShareVersion] = useState(0);
  const [saving, setSaving] = useState(false);
  const [replaceText, setReplaceText] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [toast, showToast] = useToast();

  useEffect(() => {
    if (creating) return undefined;
    let cancel = false;
    setLoadFailed(false);
    getPlan(slug)
      .then((plan) => {
        if (!cancel) {
          setForm(fromPlan(plan));
          setShareVersion((value) => value + 1);
        }
      })
      .catch((err) => {
        if (!cancel) {
          setError(err.message);
          setLoadFailed(true);
        }
      })
      .finally(() => {
        if (!cancel) setLoading(false);
      });
    return () => {
      cancel = true;
    };
  }, [creating, slug]);

  function updateItem(index, patch) {
    setForm((current) => ({
      ...current,
      items: current.items.map((item, itemIndex) => (itemIndex === index ? { ...item, ...patch } : item)),
    }));
  }

  function moveItem(index, direction) {
    setForm((current) => {
      const next = [...current.items];
      const target = index + direction;
      if (target < 0 || target >= next.length) return current;
      const [row] = next.splice(index, 1);
      next.splice(target, 0, row);
      return { ...current, items: next };
    });
  }

  function validate(body) {
    if (!body.title) return 'Give the plan a title.';
    if (body.participants.length === 0) return 'Add at least one person.';
    if (body.participants.some((person) => !person.name)) return 'Every person needs a name.';
    if (body.items.length === 0) return 'Add at least one item.';
    if (body.items.some((item) => !item.label)) return 'Every item needs a name.';
    if (body.items.some((item) => !Number.isInteger(item.qty) || item.qty < 1 || item.qty > 99)) {
      return 'Quantities need to be whole numbers from 1 to 99.';
    }
    return '';
  }

  async function onSave(event) {
    event.preventDefault();
    if (!creating && loadFailed) return;
    const body = payloadOf(form);
    const problem = validate(body);
    if (problem) {
      setError(problem);
      return;
    }
    setSaving(true);
    setError('');
    try {
      const saved = creating ? await createPlan(body) : await updatePlan(slug, body);
      const person = saved.participants[0]?.slug;
      navigate(person ? `/p/${saved.slug}/${person}` : `/p/${saved.slug}`);
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  async function onReplace(event) {
    event.preventDefault();
    if (!replaceText.trim()) {
      setError('Paste a Markdown checklist or JSON plan first.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const saved = await importPlan(replaceText, slug);
      setForm(fromPlan(saved));
      setShareVersion((value) => value + 1);
      setReplaceText('');
      showToast('Plan replaced. Matching items kept their checks.');
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function onDelete() {
    try {
      await deletePlan(slug);
      navigate('/manage');
    } catch (err) {
      setError(err.message);
      setConfirmDelete(false);
    }
  }

  async function copy(url) {
    const ok = await copyText(url);
    showToast(ok ? 'Link copied. Paste it into iMessage.' : 'Select the link and copy it.');
  }

  if (loading) {
    return <Shell><p className="loading">Loading the plan…</p></Shell>;
  }

  if (!creating && loadFailed) {
    return (
      <Shell>
        <p className="alert" role="alert">{error || 'That plan could not be loaded.'} <Link to="/manage">See the plans</Link></p>
      </Shell>
    );
  }

  const exportPlan = payloadOf(form);

  return (
    <Shell>
      <form className="panel" onSubmit={onSave}>
        <p className="eyebrow">{creating ? 'New plan' : 'Edit plan'}</p>
        <h1>{creating ? 'New plan' : form.title || 'Edit plan'}</h1>
        {error ? <p className="alert" role="alert">{error}</p> : null}
        <div className="stack">
          <label>
            Title
            <input value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} maxLength={120} required />
          </label>
          <label>
            Subtitle
            <input value={form.subtitle} onChange={(event) => setForm({ ...form, subtitle: event.target.value })} maxLength={240} />
          </label>
          <label>
            Banner / notes
            <textarea value={form.banner} onChange={(event) => setForm({ ...form, banner: event.target.value })} maxLength={500} />
          </label>
          <label>
            Outfit tip
            <textarea value={form.outfitTip} onChange={(event) => setForm({ ...form, outfitTip: event.target.value })} maxLength={500} />
          </label>
          <label>
            Completion message
            <textarea value={form.completionMessage} onChange={(event) => setForm({ ...form, completionMessage: event.target.value })} maxLength={500} />
          </label>
        </div>

        <h2>People</h2>
        <div className="stack">
          {form.participants.map((person, index) => (
            <div className="edit-row" key={person.key}>
              <input
                aria-label="Person name"
                value={person.name}
                maxLength={40}
                onChange={(event) => {
                  const name = event.target.value;
                  setForm((current) => ({
                    ...current,
                    participants: current.participants.map((row, rowIndex) => (rowIndex === index ? { ...row, name } : row)),
                  }));
                }}
              />
              <button
                type="button"
                className="secondary"
                disabled={form.participants.length === 1}
                onClick={() => setForm((current) => ({
                  ...current,
                  participants: current.participants.filter((_, rowIndex) => rowIndex !== index),
                }))}
              >
                Remove
              </button>
            </div>
          ))}
          <button
            type="button"
            className="secondary"
            onClick={() => setForm((current) => ({
              ...current,
              participants: [...current.participants, { key: uid(), name: '' }],
            }))}
          >
            Add person
          </button>
        </div>

        <h2>Checklist</h2>
        <div className="stack">
          {form.items.map((item, index) => (
            <div className="edit-item" key={item.key}>
              <div className="stepper">
                <button type="button" aria-label={`Less of ${item.label || 'item'}`} onClick={() => updateItem(index, { qty: Math.max(1, Number(item.qty || 1) - 1) })}>−</button>
                <input
                  aria-label="Quantity"
                  inputMode="numeric"
                  value={item.qty}
                  onChange={(event) => updateItem(index, { qty: event.target.value })}
                />
                <button type="button" aria-label={`More of ${item.label || 'item'}`} onClick={() => updateItem(index, { qty: Math.min(99, Number(item.qty || 0) + 1) })}>+</button>
              </div>
              <input
                aria-label="Item"
                value={item.label}
                maxLength={200}
                placeholder="Winter coat"
                onChange={(event) => updateItem(index, { label: event.target.value })}
              />
              <div className="icon-buttons">
                <button type="button" aria-label="Move up" disabled={index === 0} onClick={() => moveItem(index, -1)}>↑</button>
                <button type="button" aria-label="Move down" disabled={index === form.items.length - 1} onClick={() => moveItem(index, 1)}>↓</button>
                <button
                  type="button"
                  aria-label="Remove item"
                  onClick={() => setForm((current) => ({
                    ...current,
                    items: current.items.filter((_, rowIndex) => rowIndex !== index),
                  }))}
                >
                  ✕
                </button>
              </div>
            </div>
          ))}
          <button
            type="button"
            className="secondary"
            onClick={() => setForm((current) => ({
              ...current,
              items: [...current.items, { key: uid(), qty: 1, label: '' }],
            }))}
          >
            Add item
          </button>
        </div>

        <h2>Mission Rules</h2>
        <div className="stack">
          {form.rules.map((rule, index) => (
            <div className="edit-row" key={rule.key}>
              <input
                aria-label="Rule"
                value={rule.text}
                maxLength={300}
                onChange={(event) => {
                  const text = event.target.value;
                  setForm((current) => ({
                    ...current,
                    rules: current.rules.map((row, rowIndex) => (rowIndex === index ? { ...row, text } : row)),
                  }));
                }}
              />
              <button
                type="button"
                className="secondary"
                onClick={() => setForm((current) => ({
                  ...current,
                  rules: current.rules.filter((_, rowIndex) => rowIndex !== index),
                }))}
              >
                Remove
              </button>
            </div>
          ))}
          <button
            type="button"
            className="secondary"
            onClick={() => setForm((current) => ({
              ...current,
              rules: [...current.rules, { key: uid(), text: '' }],
            }))}
          >
            Add rule
          </button>
        </div>

        <div className="savebar">
          <button type="submit" className="primary" disabled={saving}>{saving ? 'Saving…' : 'Save plan'}</button>
          <Link className="secondary" to="/manage">Back to plans</Link>
        </div>
      </form>

      {creating ? null : (
        <section className="panel section-gap">
          <h2>Share links</h2>
          <p className="muted">Renaming the plan keeps these links. Press and hold a link if paste does not pick it up.</p>
          <label>
            Plan link
            <input className="link-field" readOnly value={planUrl(slug)} aria-label="Plan link" onFocus={(event) => event.target.select()} />
          </label>
          <ShareLinks slug={slug} version={shareVersion} onCopy={copy} />
          <div className="actions">
            <button
              type="button"
              className="secondary"
              onClick={() => downloadFile(`${slug}.md`, toMarkdown(exportPlan), 'text/markdown')}
            >
              Download Markdown
            </button>
            <button
              type="button"
              className="secondary"
              onClick={() => downloadFile(`${slug}.json`, `${JSON.stringify(exportPlan, null, 2)}\n`, 'application/json')}
            >
              Download JSON
            </button>
          </div>
          <form className="import-box" onSubmit={onReplace}>
            <h2>Replace this plan from a file</h2>
            <p className="muted">Checkmarks stay when an item name matches. The share link stays the same.</p>
            <label>
              Replacement file
              <textarea value={replaceText} onChange={(event) => setReplaceText(event.target.value)} aria-label="Replacement file" />
            </label>
            <button type="submit" className="secondary" disabled={saving}>Replace this plan</button>
          </form>
          <button type="button" className="danger" onClick={() => setConfirmDelete(true)}>Delete plan</button>
        </section>
      )}

      {confirmDelete ? (
        <ConfirmDialog
          title="Delete this plan?"
          body="The list and every checkmark go away."
          confirmLabel="Delete plan"
          cancelLabel="Cancel"
          onCancel={() => setConfirmDelete(false)}
          onConfirm={onDelete}
        />
      ) : null}
      <Toast message={toast} />
    </Shell>
  );
}

function ShareLinks({ slug, version, onCopy }) {
  const [people, setPeople] = useState([]);
  useEffect(() => {
    let cancel = false;
    getPlan(slug)
      .then((plan) => {
        if (!cancel) setPeople(plan.participants);
      })
      .catch(() => {});
    return () => {
      cancel = true;
    };
  }, [slug, version]);

  return (
    <div className="stack">
      <button type="button" className="primary" onClick={() => onCopy(planUrl(slug))}>Copy plan link</button>
      {people.map((person) => {
        const url = planUrl(slug, person.slug);
        return (
          <label key={person.id}>
            {person.name}&apos;s link
            <div className="edit-row">
              <input
                className="link-field"
                readOnly
                value={url}
                aria-label={`${person.name}'s link`}
                onFocus={(event) => event.target.select()}
              />
              <button type="button" className="secondary" onClick={() => onCopy(url)}>
                Copy {person.name}&apos;s link
              </button>
            </div>
          </label>
        );
      })}
    </div>
  );
}
