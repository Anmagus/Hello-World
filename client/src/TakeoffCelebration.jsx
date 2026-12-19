import { useEffect, useRef, useState } from 'react';

const FLIGHT_MS = 5200;

function destinationFor(plan) {
  const head = String(plan?.subtitle || '').split('·')[0].trim();
  if (head) return head;
  if (/texas/i.test(`${plan?.title || ''} ${plan?.banner || ''}`)) return 'Texas';
  return 'your next stop';
}

function planePose(progress) {
  const rollEnd = 0.28;
  if (progress <= rollEnd) {
    const t = progress / rollEnd;
    return {
      x: 22 + t * 30,
      y: 74,
      rotate: 0,
      scale: 1,
    };
  }
  const t = (progress - rollEnd) / (1 - rollEnd);
  const eased = 1 - (1 - t) ** 2;
  return {
    x: 52 + eased * 4,
    y: 74 - eased * 42,
    rotate: -10 - eased * 12,
    scale: 1 - eased * 0.1,
  };
}

export default function TakeoffCelebration({ name, plan, onClose }) {
  const destination = destinationFor(plan);
  const [progress, setProgress] = useState(0);
  const [flying, setFlying] = useState(false);
  const [bursts, setBursts] = useState([]);
  const [boosts, setBoosts] = useState(0);
  const frame = useRef(0);
  const autoLaunch = useRef(0);
  const startedAt = useRef(0);
  const boostUntil = useRef(0);
  const reduceMotion = typeof window !== 'undefined'
    && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  function launch() {
    clearTimeout(autoLaunch.current);
    cancelAnimationFrame(frame.current);
    setProgress(reduceMotion ? 1 : 0);
    setFlying(true);
    setBoosts(0);
    if (reduceMotion) return;
    startedAt.current = performance.now();
    boostUntil.current = 0;
    let last = startedAt.current;
    let traveled = 0;
    const tick = (now) => {
      const dt = now - last;
      last = now;
      const speed = now < boostUntil.current ? 1.85 : 1;
      traveled += dt * speed;
      const next = Math.min(1, traveled / FLIGHT_MS);
      setProgress(next);
      if (next < 1) frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
  }

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    autoLaunch.current = setTimeout(() => launch(), reduceMotion ? 0 : 700);
    const onKey = (event) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(autoLaunch.current);
      cancelAnimationFrame(frame.current);
      document.body.style.overflow = previous;
      window.removeEventListener('keydown', onKey);
    };
    // Launch once when this celebration opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function boost(event) {
    if (event.target.closest('button')) return;
    const stage = event.currentTarget.getBoundingClientRect();
    const id = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    setBursts((current) => [
      ...current.slice(-8),
      {
        id,
        x: ((event.clientX - stage.left) / stage.width) * 100,
        y: ((event.clientY - stage.top) / stage.height) * 100,
      },
    ]);
    setBoosts((count) => count + 1);
    if (flying && progress < 1) boostUntil.current = performance.now() + 700;
    window.setTimeout(() => {
      setBursts((current) => current.filter((burst) => burst.id !== id));
    }, 700);
  }

  const pose = planePose(progress);
  const arrived = progress >= 1;
  const phase = !flying ? 'ready' : arrived ? 'arrived' : progress < 0.28 ? 'rolling' : 'flying';

  return (
    <div className="takeoff" role="dialog" aria-modal="true" aria-labelledby="takeoff-title" data-testid="takeoff" data-phase={phase}>
      <div className="takeoff-stage" onPointerDown={boost}>
        <div className="takeoff-sun" aria-hidden="true" />
        <div className="cloud cloud-a" aria-hidden="true" />
        <div className="cloud cloud-b" aria-hidden="true" />
        <div className="cloud cloud-c" aria-hidden="true" />
        <div className="texas-mark" aria-hidden="true">
          <svg viewBox="0 0 180 120">
            <rect x="8" y="48" width="22" height="64" rx="3" fill="#1c4066" />
            <rect x="36" y="28" width="28" height="84" rx="3" fill="#16324f" />
            <rect x="70" y="40" width="18" height="72" rx="3" fill="#24527a" />
            <rect x="94" y="18" width="34" height="94" rx="3" fill="#10283d" />
            <rect x="134" y="36" width="30" height="76" rx="3" fill="#1c4066" />
            <polygon fill="#f4d27a" points="112,8 118,24 136,25 122,36 126,54 112,44 98,54 102,36 88,25 106,24" />
          </svg>
          <span>{destination}</span>
        </div>
        <div className="runway" aria-hidden="true">
          <span />
        </div>
        <div
          className={boosts ? 'plane boosted' : 'plane'}
          data-testid="takeoff-plane"
          style={{
            left: `${pose.x}%`,
            top: `${pose.y}%`,
            transform: `translate(-50%, -50%) rotate(${pose.rotate}deg) scale(${pose.scale})`,
          }}
          aria-hidden="true"
        >
          <svg viewBox="0 0 160 70">
            <ellipse cx="78" cy="40" rx="62" ry="14" fill="#f7fbff" />
            <path d="M28 40c8-16 28-24 52-24 18 0 34 6 46 16-10 4-24 6-40 6H40c-6 0-10-1-12 2z" fill="#eef5fb" />
            <path d="M70 28 L92 8 L104 28 Z" fill="#e25c2a" />
            <path d="M54 40 L18 58 L40 42 Z" fill="#16324f" />
            <path d="M96 40 L128 62 L112 42 Z" fill="#1c4066" />
            <circle cx="58" cy="36" r="4" fill="#7eb6e8" />
            <circle cx="74" cy="36" r="4" fill="#7eb6e8" />
            <circle cx="90" cy="36" r="4" fill="#7eb6e8" />
            <rect x="18" y="36" width="16" height="6" rx="3" fill="#e25c2a" />
            <circle cx="46" cy="54" r="5" fill="#1b2430" />
            <circle cx="108" cy="54" r="5" fill="#1b2430" />
            {boosts ? <path d="M8 40 C-6 34 -4 48 8 44" fill="#ffb703" /> : null}
          </svg>
        </div>
        <div className="confetti" aria-hidden="true">
          {Array.from({ length: 28 }, (_, index) => (
            <span key={index} style={{ '--i': index }} />
          ))}
        </div>
        {bursts.map((burst) => (
          <span
            key={burst.id}
            className="burst"
            style={{ left: `${burst.x}%`, top: `${burst.y}%` }}
            aria-hidden="true"
          />
        ))}
        <p className="boost-hint">Tap the sky to boost the plane!</p>
      </div>
      <div className="takeoff-panel">
        <p className="eyebrow">Packing complete</p>
        <h2 id="takeoff-title">Cleared for Takeoff, {name}!</h2>
        <p className="takeoff-stop">Next Stop: {destination}!</p>
        <p className="takeoff-note">
          {phase === 'arrived'
            ? 'You made it. Replay the takeoff or head back to your list.'
            : phase === 'flying'
              ? 'The plane is climbing toward Texas. Tap the sky for a turbo boost.'
              : phase === 'rolling'
                ? 'The plane is rolling down the runway. Tap the sky for a turbo boost.'
                : 'The plane takes off in a moment. Tap Launch Plane if you want to go now.'}
        </p>
        <div className="takeoff-actions">
          <button type="button" className="primary" onClick={launch}>
            {flying ? 'Replay Takeoff' : 'Launch Plane!'}
          </button>
          <button type="button" className="secondary" onClick={onClose}>See my list</button>
        </div>
      </div>
    </div>
  );
}
