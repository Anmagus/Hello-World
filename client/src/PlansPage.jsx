import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { deletePlan, importPlan, listPlans } from './api';
import { ConfirmDialog, Shell, Toast, useToast } from './App';
import { Cactus } from './icons';
import { copyText, planUrl } from './share';

const SAMPLE = `# Movie Night
Friday on the couch

Banner: Blankets ready

Participants: Noah, Mason

Outfit tip: Pajamas are the uniform.

When done: ALL SET! Tell Dad when you're ready.

## Checklist
- 1 — Blanket
- 2 — Pillows

## Mission Rules
- One movie pick each.
`;

export default function PlansPage({ chooser = false }) {
  const [plans, setPlans] = useState(null);
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [text, setText] = useState('');
  const [importing, setImporting] = useState(false);
  const [pendingDelete, setPendingDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [toast, showToast] = useToast();
  const navigate = useNavigate();

  async function refresh() {
    const next = await listPlans();
    setPlans(next);
    setLoadError('');
    return next;
  }

  useEffect(() => {
    let cancel = false;
    refresh().catch((err) => {
      if (!cancel) setLoadError(err.message);
    });
    const timer = setInterval(() => {
      if (document.hidden) return;
      refresh().catch(() => {});
    }, 4000);
    return () => {
      cancel = true;
      clearInterval(timer);
    };
  }, []);

  async function copy(url) {
    const ok = await copyText(url);
    showToast(ok ? 'Link copied. Paste it into iMessage.' : 'Select the link and copy it.');
  }

  async function onImport(source) {
    const payload = (source ?? text).trim();
    if (!payload) {
      setError('Paste a Markdown checklist or JSON plan first.');
      return;
    }
    setImporting(true);
    setError('');
    try {
      const plan = await importPlan(payload);
      setText('');
      const person = plan.participants[0]?.slug;
      navigate(person ? `/p/${plan.slug}/${person}` : `/p/${plan.slug}`);
    } catch (err) {
      setError(err.message);
      setImporting(false);
    }
  }

  async function onFile(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > 200_000) {
      setError('That file is too big.');
      return;
    }
    const contents = await file.text();
    setText(contents);
    await onImport(contents);
  }

  async function confirmDelete() {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      await deletePlan(pendingDelete.slug);
      setPendingDelete(null);
      await refresh();
      showToast('Plan deleted.');
    } catch (err) {
      setError(err.message);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <Shell>
      <section className="panel">
        <h1>{chooser ? 'Pick a plan' : 'Plans'}</h1>
        <p className="intro">
          {chooser
            ? 'Open a list, then text that link to Noah or Mason.'
            : 'Create a list, import one, or copy a link to text from your iPhone.'}
        </p>
        {error || loadError ? <p className="alert" role="alert">{error || loadError}</p> : null}
        {!plans ? <p className="loading">Loading plans…</p> : null}
        {plans && plans.length === 0 ? (
          <div className="empty">
            <Cactus size={84} />
            <h2>No plans yet</h2>
            <p>Create a checklist, then text the link to the boys.</p>
          </div>
        ) : null}
        <div className="plan-grid">
          {(plans || []).map((plan) => (
            <article className="plan-card" key={plan.id} data-testid={`plan-${plan.slug}`}>
              <h2>{plan.title}</h2>
              {plan.subtitle ? <p className="muted">{plan.subtitle}</p> : null}
              <ul className="people">
                {plan.participants.map((person) => (
                  <li key={person.slug}>
                    <div className="who">
                      <span>{person.name}</span>
                      <span>{person.packed} of {person.total} packed</span>
                    </div>
                    <div className="mini" aria-hidden="true">
                      <span style={{ width: person.total ? `${(person.packed / person.total) * 100}%` : '0%' }} />
                    </div>
                  </li>
                ))}
              </ul>
              <div className="actions">
                <Link className="primary" to={`/p/${plan.slug}`}>Open</Link>
                {plan.participants.map((person) => (
                  chooser ? (
                    <Link key={person.slug} className="secondary" to={`/p/${plan.slug}/${person.slug}`}>
                      {person.name}
                    </Link>
                  ) : (
                    <button
                      key={person.slug}
                      type="button"
                      className="secondary"
                      onClick={() => copy(planUrl(plan.slug, person.slug))}
                    >
                      Copy {person.name}&apos;s link
                    </button>
                  )
                ))}
                {chooser ? null : (
                  <>
                    <button type="button" className="secondary" onClick={() => copy(planUrl(plan.slug))}>
                      Copy plan link
                    </button>
                    <Link className="secondary" to={`/manage/${plan.slug}`}>Edit</Link>
                    <button type="button" className="danger" onClick={() => setPendingDelete(plan)}>
                      Delete
                    </button>
                  </>
                )}
              </div>
            </article>
          ))}
        </div>
        {chooser ? (
          <p className="intro"><Link className="top-link" to="/manage">Manage plans</Link></p>
        ) : (
          <>
            <div className="actions section-gap">
              <Link className="primary" to="/manage/new">New plan</Link>
            </div>
            <form
              className="import-box"
              onSubmit={(event) => {
                event.preventDefault();
                onImport();
              }}
            >
              <h2>Upload or paste a plan</h2>
              <p className="muted">
                Use a Markdown checklist or JSON. If you leave people out, the plan uses Noah and Mason.
              </p>
              <label>
                Plan file text
                <textarea
                  value={text}
                  onChange={(event) => setText(event.target.value)}
                  placeholder={SAMPLE}
                  aria-label="Plan file text"
                />
              </label>
              <div className="actions">
                <button type="submit" className="primary" disabled={importing}>
                  {importing ? 'Importing…' : 'Import plan'}
                </button>
                <label className="secondary file-button">
                  Choose a file
                  <input
                    type="file"
                    accept=".md,.markdown,.json,.txt,text/markdown,application/json"
                    onChange={onFile}
                  />
                </label>
              </div>
            </form>
          </>
        )}
      </section>
      {pendingDelete ? (
        <ConfirmDialog
          title={`Delete ${pendingDelete.title}?`}
          body="The list and every checkmark for this plan go away."
          confirmLabel="Delete plan"
          cancelLabel="Cancel"
          busy={deleting}
          onCancel={() => setPendingDelete(null)}
          onConfirm={confirmDelete}
        />
      ) : null}
      <Toast message={toast} />
    </Shell>
  );
}
