import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { getPlan, resetChecks, setCheck } from './api';
import { Shell, Toast, ConfirmDialog, useToast } from './App';
import { Cactus, CheckMark, LoneStar, SunCloud } from './icons';
import { copyText, planUrl } from './share';
import TakeoffCelebration from './TakeoffCelebration';

function withCheck(plan, participantSlug, itemId, desired) {
  const next = new Set(plan.checks?.[participantSlug] || []);
  if (desired) next.add(itemId);
  else next.delete(itemId);
  return {
    ...plan,
    checks: { ...plan.checks, [participantSlug]: [...next] },
  };
}

export default function ChecklistPage() {
  const { slug, participant: participantParam } = useParams();
  const navigate = useNavigate();
  const [plan, setPlan] = useState(null);
  const [error, setError] = useState('');
  const [sync, setSync] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [toast, showToast] = useToast();
  const [celebrate, setCelebrate] = useState(false);
  const planRef = useRef(null);
  const seenComplete = useRef(new Map());
  const pendingRef = useRef(new Map());
  const inflightRef = useRef(new Set());
  const savesRef = useRef(0);
  const failedRef = useRef(false);
  const viewRef = useRef(0);
  const epochRef = useRef(0);
  const readGenRef = useRef(0);
  const errorKindRef = useRef('');

  function commit(next) {
    planRef.current = next;
    setPlan(next);
  }

  function applyRemote(remote) {
    for (const [key, desired] of [...pendingRef.current]) {
      const [personSlug, itemId] = key.split('::');
      const stillThere = remote.items.some((item) => item.id === itemId);
      const has = (remote.checks?.[personSlug] || []).includes(itemId);
      if (!stillThere || has === desired) pendingRef.current.delete(key);
    }
    const checks = {};
    for (const person of remote.participants) {
      checks[person.slug] = new Set(remote.checks?.[person.slug] || []);
    }
    for (const [key, desired] of pendingRef.current) {
      const [personSlug, itemId] = key.split('::');
      if (!checks[personSlug]) continue;
      if (desired) checks[personSlug].add(itemId);
      else checks[personSlug].delete(itemId);
    }
    const out = {};
    for (const [key, set] of Object.entries(checks)) out[key] = [...set];
    return { ...remote, checks: out };
  }

  useEffect(() => {
    const token = ++viewRef.current;
    pendingRef.current.clear();
    let cancel = false;
    planRef.current = null;
    errorKindRef.current = '';
    setError('');
    setPlan(null);

    async function load() {
      const gen = readGenRef.current;
      try {
        const remote = await getPlan(slug);
        if (cancel || viewRef.current !== token || readGenRef.current !== gen) return;
        commit(applyRemote(remote));
        if (errorKindRef.current === 'load') {
          errorKindRef.current = '';
          setError('');
        }
        setSync('Saved');
      } catch (err) {
        if (!cancel && viewRef.current === token) {
          errorKindRef.current = 'load';
          setError(err.message);
        }
      }
    }

    load();
    const timer = setInterval(async () => {
      if (document.hidden) return;
      const started = epochRef.current;
      const gen = readGenRef.current;
      try {
        const remote = await getPlan(slug);
        if (cancel || viewRef.current !== token || epochRef.current !== started || readGenRef.current !== gen) return;
        commit(applyRemote(remote));
        if (errorKindRef.current === 'load') {
          errorKindRef.current = '';
          setError('');
        }
        if (pendingRef.current.size === 0 && savesRef.current === 0) setSync('Saved');
      } catch {
        if (!cancel && viewRef.current === token && savesRef.current === 0) setSync('Not saved');
      }
    }, 3000);
    const onVisible = () => {
      if (!document.hidden) load();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancel = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [slug]);

  const participant = useMemo(() => {
    if (!plan) return null;
    return plan.participants.find((person) => person.slug === participantParam) || plan.participants[0] || null;
  }, [plan, participantParam]);

  useEffect(() => {
    if (!plan || !participant) return;
    if (participantParam !== participant.slug) {
      navigate(`/p/${plan.slug}/${participant.slug}`, { replace: true });
    }
    document.title = `${participant.name} · ${plan.title} · Family Missions`;
  }, [plan, participant, participantParam, navigate]);

  useEffect(() => {
    if (!plan || !participant) return;
    const key = `${plan.slug}:${participant.slug}`;
    const ids = new Set(plan.items.map((item) => item.id));
    const packedNow = (plan.checks?.[participant.slug] || []).filter((id) => ids.has(id)).length;
    const complete = plan.items.length > 0 && packedNow === plan.items.length;
    const previous = seenComplete.current.get(key);
    if (previous === undefined) {
      seenComplete.current.set(key, complete);
      return;
    }
    if (complete && !previous) setCelebrate(true);
    if (!complete) setCelebrate(false);
    seenComplete.current.set(key, complete);
  }, [plan, participant]);

  function beginSave() {
    savesRef.current += 1;
    setSync('Saving…');
  }

  function endSave(ok, token) {
    savesRef.current = Math.max(0, savesRef.current - 1);
    if (!ok) failedRef.current = true;
    if (savesRef.current === 0 && viewRef.current === token) {
      setSync(failedRef.current ? 'Not saved' : 'Saved');
      failedRef.current = false;
    }
  }

  async function pump(key, personSlug, itemId, token) {
    if (inflightRef.current.has(key)) return;
    inflightRef.current.add(key);
    beginSave();
    let ok = true;
    try {
      let guard = 0;
      while (pendingRef.current.has(key) && guard < 6 && viewRef.current === token) {
        const want = pendingRef.current.get(key);
        await setCheck(slug, personSlug, itemId, want);
        guard += 1;
        if (pendingRef.current.get(key) === want) {
          pendingRef.current.delete(key);
          readGenRef.current += 1;
          break;
        }
      }
    } catch {
      ok = false;
      pendingRef.current.delete(key);
      try {
        const fresh = await getPlan(slug);
        if (viewRef.current === token) commit(applyRemote(fresh));
      } catch {
        /* the sync label tells them it did not save */
      }
    } finally {
      inflightRef.current.delete(key);
      endSave(ok, token);
    }
  }

  function toggle(itemId) {
    if (!planRef.current || !participant) return;
    const personSlug = participant.slug;
    const key = `${personSlug}::${itemId}`;
    const has = (planRef.current.checks?.[personSlug] || []).includes(itemId);
    const desired = pendingRef.current.has(key) ? !pendingRef.current.get(key) : !has;
    pendingRef.current.set(key, desired);
    commit(withCheck(planRef.current, personSlug, itemId, desired));
    pump(key, personSlug, itemId, viewRef.current);
  }

  async function confirmResetNow() {
    if (!participant || !planRef.current) return;
    setResetting(true);
    const personSlug = participant.slug;
    const planSlug = planRef.current.slug;
    const token = viewRef.current;
    epochRef.current += 1;
    const epoch = epochRef.current;
    for (const key of [...pendingRef.current.keys()]) {
      if (key.startsWith(`${personSlug}::`)) pendingRef.current.delete(key);
    }
    commit({
      ...planRef.current,
      checks: { ...planRef.current.checks, [personSlug]: [] },
    });
    try {
      while ([...inflightRef.current].some((key) => key.startsWith(`${personSlug}::`))) {
        await new Promise((resolve) => setTimeout(resolve, 40));
      }
      await resetChecks(planSlug, personSlug);
      const remote = await getPlan(planSlug);
      readGenRef.current += 1;
      if (epochRef.current === epoch && viewRef.current === token) {
        commit(applyRemote(remote));
        setSync('Saved');
        errorKindRef.current = '';
        setError('');
      }
      setConfirmReset(false);
    } catch (err) {
      errorKindRef.current = 'reset';
      setError(err.message);
    } finally {
      setResetting(false);
    }
  }

  async function copyLink(personSlug) {
    if (!plan) return;
    const url = planUrl(plan.slug, personSlug);
    const ok = await copyText(url);
    showToast(ok ? 'Link copied. Paste it into iMessage.' : 'Select the link and copy it.');
  }

  async function shareCurrent() {
    if (!plan || !participant || !navigator.share) return;
    try {
      await navigator.share({
        title: `${participant.name}'s ${plan.title}`,
        url: planUrl(plan.slug, participant.slug),
      });
    } catch (err) {
      if (err?.name !== 'AbortError') showToast('Could not open the share sheet.');
    }
  }

  if (error && !plan) {
    return (
      <Shell>
        <p className="alert" role="alert">{error} <Link to="/manage">See the plans</Link></p>
      </Shell>
    );
  }

  if (!plan || !participant) {
    return (
      <Shell>
        <p className="loading">Loading the list…</p>
      </Shell>
    );
  }

  const checked = new Set(plan.checks?.[participant.slug] || []);
  const packed = plan.items.filter((item) => checked.has(item.id)).length;
  const total = plan.items.length;
  const done = total > 0 && packed === total;
  const shareValue = planUrl(plan.slug, participant.slug);

  return (
    <Shell>
      <article className="mission">
        <header className="mission-head">
          <p className="eyebrow">Packing mission</p>
          <h1>{plan.title}</h1>
          {plan.subtitle ? <p className="lede">{plan.subtitle}</p> : null}
          <p className={sync === 'Not saved' ? 'sync bad' : 'sync'} data-testid="sync-state">{sync}</p>
        </header>
        <div className="accent-bar" />
        <div className="mission-body">
          {error ? <p className="alert" role="alert">{error}</p> : null}
          {plan.banner ? (
            <div className="banner">
              <SunCloud />
              <p data-testid="banner">{plan.banner}</p>
            </div>
          ) : null}

          <div className="tabs" role="tablist" aria-label="Whose list">
            {plan.participants.map((person) => {
              const ids = new Set(plan.items.map((item) => item.id));
              const count = (plan.checks?.[person.slug] || []).filter((id) => ids.has(id)).length;
              const selected = person.slug === participant.slug;
              return (
                <button
                  key={person.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  className={selected ? 'tab on' : 'tab'}
                  onClick={() => navigate(`/p/${plan.slug}/${person.slug}`)}
                >
                  <span>{person.name}</span>
                  <small>{count}/{total}</small>
                </button>
              );
            })}
          </div>

          <p className="whose">This link is {participant.name}&apos;s list.</p>
          <div
            className="bar"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={total}
            aria-valuenow={packed}
            aria-label={`${packed} of ${total} packed`}
          >
            <span style={{ width: total ? `${(packed / total) * 100}%` : '0%' }} />
          </div>
          <p className="count" aria-live="polite" data-testid="progress-count">
            {packed} of {total} packed
          </p>

          {done ? (
            <div className="done" role="status" data-testid="done-banner">
              <LoneStar size={48} />
              <p>{plan.completionMessage || 'All packed!'}</p>
            </div>
          ) : null}
          {done ? (
            <button
              type="button"
              className="primary replay-takeoff"
              data-testid="replay-takeoff"
              onClick={() => setCelebrate(true)}
            >
              Replay Takeoff
            </button>
          ) : null}

          <ul className="list">
            {plan.items.map((item) => {
              const on = checked.has(item.id);
              return (
                <li key={item.id}>
                  <div
                    className={on ? 'item on' : 'item'}
                    role="checkbox"
                    aria-checked={on}
                    aria-label={`${item.qty} ${item.label}`}
                    tabIndex={0}
                    onClick={() => toggle(item.id)}
                    onKeyDown={(event) => {
                      if (event.key === ' ' || event.key === 'Enter') {
                        event.preventDefault();
                        toggle(item.id);
                      }
                    }}
                  >
                    <span className="qty">{item.qty}</span>
                    <span className="label">
                      <span className="dash" aria-hidden="true">—</span>
                      {item.label}
                    </span>
                    <span className="box">{on ? <CheckMark /> : null}</span>
                  </div>
                </li>
              );
            })}
          </ul>

          {plan.outfitTip ? (
            <aside className="tip">
              <Cactus size={54} />
              <div>
                <h2>Outfit tip</h2>
                <p data-testid="outfit-tip">{plan.outfitTip}</p>
              </div>
            </aside>
          ) : null}

          {plan.rules.length > 0 ? (
            <section className="rules">
              <h2>Mission Rules</h2>
              <ol>
                {plan.rules.map((rule) => <li key={rule.id}>{rule.text}</li>)}
              </ol>
            </section>
          ) : null}

          <div className="actions">
            <button type="button" className="secondary" onClick={() => setConfirmReset(true)}>
              Start over
            </button>
            {plan.participants.map((person) => (
              <button
                key={person.id}
                type="button"
                className="primary"
                onClick={() => copyLink(person.slug)}
              >
                Copy {person.name}&apos;s link
              </button>
            ))}
            {typeof navigator !== 'undefined' && navigator.share ? (
              <button type="button" className="secondary" onClick={shareCurrent}>Share…</button>
            ) : null}
          </div>
          <label className="link-label">
            Shareable link
            <input
              className="link-field"
              readOnly
              value={shareValue}
              aria-label="Shareable link"
              onFocus={(event) => event.target.select()}
            />
          </label>
        </div>
      </article>
      {celebrate ? (
        <TakeoffCelebration
          name={participant.name}
          plan={plan}
          onClose={() => setCelebrate(false)}
        />
      ) : null}
      {confirmReset ? (
        <ConfirmDialog
          title={`Start ${participant.name}'s list over?`}
          body={`This clears ${participant.name}'s checkmarks. The packing list stays.`}
          confirmLabel="Reset checks"
          cancelLabel="Keep checks"
          busy={resetting}
          onCancel={() => setConfirmReset(false)}
          onConfirm={confirmResetNow}
        />
      ) : null}
      <Toast message={toast} />
    </Shell>
  );
}
