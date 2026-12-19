import { useEffect, useState } from 'react';
import { Link, Navigate, Route, Routes } from 'react-router-dom';
import { listPlans } from './api';
import ChecklistPage from './ChecklistPage';
import EditPage from './EditPage';
import { Cactus, CowboyBoot, CowboyHat, LoneStar } from './icons';
import PlansPage from './PlansPage';

export function useToast() {
  const [toast, setToast] = useState('');
  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(''), 2400);
    return () => clearTimeout(timer);
  }, [toast]);
  return [toast, setToast];
}

export function Toast({ message }) {
  if (!message) return null;
  return <div className="toast" role="status">{message}</div>;
}

export function ConfirmDialog({
  title,
  body,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
  busy,
}) {
  useEffect(() => {
    const onKey = (event) => {
      if (event.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);

  return (
    <div className="modal-back" onMouseDown={onCancel}>
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="dialog-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <h2 id="dialog-title">{title}</h2>
        <p>{body}</p>
        <div className="actions">
          <button type="button" className="secondary" onClick={onCancel} autoFocus>
            {cancelLabel}
          </button>
          <button type="button" className="danger" onClick={onConfirm} disabled={busy}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export function Shell({ children }) {
  return (
    <div className="page">
      <header className="topbar">
        <Link to="/" className="brand">
          <LoneStar size={32} />
          <span>Family Missions</span>
        </Link>
        <Link to="/manage" className="top-link">Plans</Link>
      </header>
      <div className="sticker-row" aria-hidden="true">
        <span className="sticker rot-a"><CowboyHat size={58} /></span>
        <span className="sticker rot-b"><LoneStar size={48} /></span>
        <span className="sticker rot-c"><CowboyBoot size={58} /></span>
        <span className="sticker rot-d"><Cactus size={58} /></span>
      </div>
      <div className="stage">
        <div className="sides" aria-hidden="true">
          <span className="sticker rot-a"><CowboyHat size={84} /></span>
          <span className="sticker rot-d"><Cactus size={84} /></span>
        </div>
        <div className="stage-main">{children}</div>
        <div className="sides" aria-hidden="true">
          <span className="sticker rot-b"><LoneStar size={78} /></span>
          <span className="sticker rot-c"><CowboyBoot size={84} /></span>
        </div>
      </div>
    </div>
  );
}

function HomeGate() {
  const [plans, setPlans] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancel = false;
    listPlans()
      .then((next) => {
        if (!cancel) setPlans(next);
      })
      .catch((err) => {
        if (!cancel) setError(err.message);
      });
    return () => {
      cancel = true;
    };
  }, []);

  if (error) {
    return (
      <Shell>
        <p className="alert" role="alert">{error}</p>
      </Shell>
    );
  }
  if (!plans) {
    return (
      <Shell>
        <p className="loading">Loading plans…</p>
      </Shell>
    );
  }
  if (plans.length === 1) return <Navigate to={`/p/${plans[0].slug}`} replace />;
  return <PlansPage chooser />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<HomeGate />} />
      <Route path="/p/:slug/:participant" element={<ChecklistPage />} />
      <Route path="/p/:slug" element={<ChecklistPage />} />
      <Route path="/manage" element={<PlansPage />} />
      <Route path="/manage/new" element={<EditPage creating />} />
      <Route path="/manage/:slug" element={<EditPage />} />
      <Route path="*" element={<Shell><p className="alert">That page is not here. <Link to="/manage">See the plans</Link>.</p></Shell>} />
    </Routes>
  );
}
