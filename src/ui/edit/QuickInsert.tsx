import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { storageKey } from '../../config';
import {
  QUICK_LIMIT,
  addCustom,
  allItems,
  chosenItems,
  defaultQuick,
  editCustom,
  initialsOf,
  moveQuick,
  toggleQuick,
  type QuickConfig,
  type QuickItem,
} from '../../edit/quick';
import { todayText } from '../../edit/text';
import { currentLanguage } from '../../i18n';
import { useBackdropClose } from '../backdrop';
import { buzz } from '../motion';
import { strings } from '../strings';
import { loadMyData, setMyData } from '../TemplateSheet';

const KEY = storageKey('duckfix-quick');
export function loadQuick(): QuickConfig {
  try {
    return { ...defaultQuick(), ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<QuickConfig>) };
  } catch {
    return defaultQuick();
  }
}
function saveQuick(c: QuickConfig) {
  try {
    localStorage.setItem(KEY, JSON.stringify(c));
  } catch {
    // private mode: for this visit only
  }
}

const Line = ({ d, size = 20 }: { d: string; size?: number }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d={d} />
  </svg>
);
const BOLT = 'M13 2L4 14h7l-1 8 9-12h-7z';
const ICON: Record<string, string> = {
  date: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  initials: 'M3 17c3-6 5-9 6-7s-2 7 0 7 3-5 5-5 1 4 3 4',
  name: 'M15 7a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM5 21v-1a7 7 0 0 1 14 0v1',
  placeDate: 'M12 21s-7-6-7-11a7 7 0 0 1 14 0c0 5-7 11-7 11zM12 10h.01',
  stamp: 'M9.5 3h5v5l-1 3h4.5a2 2 0 0 1 2 2v3H4v-3a2 2 0 0 1 2-2h4.5l-1-3zM4 20h16',
  text: 'M5 6V4h14v2M12 4v16M9 20h6',
};

/** What an item puts on the page, as text (null: a mark or a stamp, or a name still unknown). */
export function quickText(i: QuickItem, now = new Date()): string | null {
  const me = loadMyData();
  const today = todayText(currentLanguage(), now);
  if (i.kind === 'date') return today;
  if (i.kind === 'initials') return me.name ? initialsOf(me.name) : null;
  if (i.kind === 'name') return me.name ?? null;
  if (i.kind === 'placeDate') return strings.quickPlaceLine(me.city ?? '', today);

  if (i.kind === 'text') return i.text ?? null;
  return null;
}

/** The name of an item in the list and on its tile. */
function quickLabel(i: QuickItem): { main: string; sub: string } {
  if (i.kind === 'check') return { main: '✓', sub: strings.quickMark };
  if (i.kind === 'cross') return { main: '✗', sub: strings.quickMark };
  if (i.kind === 'stamp') return { main: strings.quickStamps[i.stamp!], sub: strings.quickStamp };
  const text = quickText(i);
  const sub = {
    date: strings.quickToday,
    initials: strings.quickInitials,
    name: strings.quickName,
    placeDate: strings.quickPlaceDate,
    text: strings.quickOwn,
  }[i.kind as 'date' | 'initials' | 'name' | 'placeDate' | 'text'];
  return { main: text ?? strings.quickNoName, sub };
}

const TileIcon = ({ i }: { i: QuickItem }) =>
  i.kind === 'check' || i.kind === 'cross' ? (
    <b className="quick-glyph" aria-hidden="true">
      {i.kind === 'check' ? '✓' : '✗'}
    </b>
  ) : (
    <Line d={ICON[i.kind]} />
  );

/**
 * "Szybko wstaw" in Edytuj: folded, a small pill over the tool row; pulled up (or tapped), a card
 * floating above it with room around, holding the chosen things (at most 8). A tap puts one on the
 * page; the card folds again. "Dostosuj" chooses what is there.
 */
export function QuickInsert({ onPick }: { onPick(i: QuickItem): void }) {
  const [cfg, setCfg] = useState(loadQuick);
  const [customizing, setCustomizing] = useState(false);
  const change = (c: QuickConfig) => {
    setCfg(c);
    saveQuick(c);
  };
  const setOpen = (open: boolean) => change({ ...cfg, open });
  const items = chosenItems(cfg);

  const card = useRef<HTMLDivElement>(null);

  /** A finger pulling the pill up opens the card (it may leave the small pill on the way). */
  const pullUp = (e: ReactPointerEvent<HTMLElement>) => {
    const y0 = e.clientY;
    const move = (ev: PointerEvent) => {
      if (ev.clientY - y0 < -16) {
        stop();
        setOpen(true);
      }
    };
    const stop = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
  };

  /**
   * The open card is pulled down from anywhere on it and follows the finger. Let go far enough (or
   * flicked down) it slides away and folds; let go early it springs back. A tap on a tile still taps.
   */
  const pullDown = (e: ReactPointerEvent<HTMLElement>) => {
    const el = card.current;
    if (!el || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const y0 = e.clientY;
    const t0 = performance.now();
    let dy = 0;
    let dragging = false;
    const move = (ev: PointerEvent) => {
      dy = ev.clientY - y0;
      if (!dragging) {
        if (dy < 8) return;
        dragging = true;
        el.style.transition = 'none';
      }
      // upwards it barely gives; downwards it follows the finger
      el.style.transform = `translateY(${dy > 0 ? dy : dy / 4}px)`;
    };
    const stop = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
      if (!dragging) return;
      // the click that follows the finger must not put a tile on the page
      const swallow = (ev: Event) => ev.stopPropagation();
      el.addEventListener('click', swallow, { capture: true, once: true });
      window.setTimeout(() => el.removeEventListener('click', swallow, { capture: true }), 400);
      const speed = dy / Math.max(1, performance.now() - t0);
      const far = dy > Math.max(48, Math.min(90, el.offsetHeight * 0.3)) || (dy > 24 && speed > 0.6);
      if (far) {
        el.style.transition = 'transform 0.18s ease-in';
        el.style.transform = `translateY(${el.offsetHeight + 60}px)`;
        window.setTimeout(() => setOpen(false), 180);
      } else {
        el.style.transition = 'transform 0.22s cubic-bezier(0.3, 1.3, 0.5, 1)';
        el.style.transform = '';
        window.setTimeout(() => (el.style.transition = ''), 240);
      }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
  };

  return (
    <>
      {cfg.open ? (
        <div ref={card} className="quick-card" role="group" aria-label={strings.quickTitle} onPointerDown={pullDown}>
          <div className="quick-grab" aria-hidden="true" />
          <div className="quick-head">
            <button type="button" className="quick-title" aria-label={strings.quickFold} onClick={() => setOpen(false)}>
              <Line d={BOLT} size={17} />
              {strings.quickTitle}
            </button>
            <button type="button" className="quick-custom" onClick={() => setCustomizing(true)}>
              {strings.quickCustomize}
            </button>
          </div>
          <div className="quick-grid">
            {items.map((i) => {
              const l = quickLabel(i);
              return (
                <button
                  key={i.id}
                  type="button"
                  className="quick-tile"
                  aria-label={`${l.sub}: ${l.main}`}
                  onClick={() => {
                    // initials or a name not known yet: asked for in "Dostosuj"
                    if ((i.kind === 'initials' || i.kind === 'name') && !quickText(i)) return setCustomizing(true);
                    buzz(8);
                    onPick(i);
                    setOpen(false);
                  }}
                >
                  <TileIcon i={i} />
                  {i.kind !== 'check' && i.kind !== 'cross' && <span className="quick-main">{l.main}</span>}
                  <span className="quick-sub">{l.sub}</span>
                </button>
              );
            })}
            {items.length === 0 && <p className="quick-empty">{strings.quickEmpty}</p>}
          </div>
        </div>
      ) : (
        <button type="button" className="quick-pill" onPointerDown={pullUp} onClick={() => setOpen(true)}>
          <Line d={BOLT} size={17} />
          {strings.quickTitle}
          <span className="quick-pill-up" aria-hidden="true">
            ▴
          </span>
        </button>
      )}
      {/* on <body>: over the whole preview, its zoom panel included */}
      {customizing && createPortal(<QuickCustomize cfg={cfg} onChange={change} onClose={() => setCustomizing(false)} />, document.body)}
    </>
  );
}

/** Height of one row of the chosen list (px): rows are dragged by whole rows. */
const ROW = 56;

/** "Dostosuj": what is on the card (at most 8), in which order, own texts, and the name for initials. */
function QuickCustomize({ cfg, onChange, onClose }: { cfg: QuickConfig; onChange(c: QuickConfig): void; onClose(): void }) {
  const backdrop = useBackdropClose(onClose);
  const [name, setName] = useState(() => loadMyData().name ?? '');
  const [drag, setDrag] = useState<{ from: number; dy: number } | null>(null);
  const cfgRef = useRef(cfg);
  cfgRef.current = cfg;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const chosen = chosenItems(cfg);
  const rest = allItems(cfg).filter((i) => !cfg.on.includes(i.id));
  const full = cfg.on.length >= QUICK_LIMIT;

  /** ≡ held: the row follows the finger and lands where it is let go. */
  const onHandle = (from: number) => (e: ReactPointerEvent<HTMLElement>) => {
    e.preventDefault();
    const y0 = e.clientY;
    const el = e.currentTarget;
    try {
      el.setPointerCapture?.(e.pointerId);
    } catch {
      // not tracked
    }
    setDrag({ from, dy: 0 });
    const move = (ev: PointerEvent) => setDrag({ from, dy: ev.clientY - y0 });
    const up = (ev: PointerEvent) => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      const to = from + Math.round((ev.clientY - y0) / ROW);
      setDrag(null);
      if (to !== from) onChange(moveQuick(cfgRef.current, from, to));
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  };

  const row = (i: QuickItem, on: boolean, index = -1) => {
    const l = quickLabel(i);
    const lifted = drag && drag.from === index;
    const label = i.kind === 'check' || i.kind === 'cross' ? `${l.main} ${l.sub}` : l.main;
    return (
      <div
        key={i.id}
        className={lifted ? 'quick-row lifted' : 'quick-row'}
        style={lifted ? { transform: `translateY(${drag.dy}px)` } : undefined}
      >
        {on && (
          <span className="quick-handle" aria-label={strings.quickMove(label)} role="button" tabIndex={-1} onPointerDown={onHandle(index)}>
            ≡
          </span>
        )}
        <span className="quick-row-text">
          <strong>{label}</strong>
          <span>{l.sub}</span>
        </span>
        {i.kind === 'text' && (
          <button
            type="button"
            className="quick-edit"
            aria-label={strings.quickEditText(i.text ?? '')}
            onClick={() => {
              const t = window.prompt(strings.quickTextPrompt, i.text ?? '');
              if (t !== null) onChange(editCustom(cfg, i.id, t));
            }}
          >
            ✎
          </button>
        )}
        <input
          type="checkbox"
          className="ios-switch"
          aria-label={label}
          checked={on}
          disabled={!on && full}
          onChange={() => onChange(toggleQuick(cfg, i.id))}
        />
      </div>
    );
  };

  return (
    <div className="sheet-backdrop" {...backdrop}>
      <div className="sheet quick-sheet" role="dialog" aria-modal="true" aria-label={strings.quickTitle}>
        <div className="sheet-grabber" aria-hidden="true" />
        <div className="settings-sheet-head sheet-title">
          <h2>{strings.quickTitle}</h2>
          <button type="button" className="settings-done" onClick={onClose}>
            {strings.settingsDone}
          </button>
        </div>
        <div className="quick-sheet-body">
          <label className="quick-name">
            <span>{strings.quickYourName}</span>
            <input
              type="text"
              value={name}
              placeholder={strings.quickNamePlaceholder}
              autoComplete="name"
              onChange={(e) => {
                setName(e.target.value);
                setMyData({ name: e.target.value.trim() || undefined });
              }}
            />
          </label>
          <h3 className="ios-group-title">
            {strings.quickOnCard} · {cfg.on.length}/{QUICK_LIMIT}
          </h3>
          <div className="ios-rows quick-rows">{chosen.map((i, n) => row(i, true, n))}</div>
          <p className="ios-note">{full ? strings.quickFull : strings.quickOrderHint}</p>
          {rest.length > 0 && (
            <>
              <h3 className="ios-group-title">{strings.quickCanAdd}</h3>
              <div className="ios-rows quick-rows">{rest.map((i) => row(i, false))}</div>
            </>
          )}
          <button
            type="button"
            className="quick-add"
            onClick={() => {
              const t = window.prompt(strings.quickTextPrompt, '');
              if (t) onChange(addCustom(cfg, t));
            }}
          >
            + {strings.quickAddText}
          </button>
        </div>
      </div>
    </div>
  );
}
