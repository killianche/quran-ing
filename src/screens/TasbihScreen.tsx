import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { TasbihDial } from '../components/TasbihDial';
import { ScreenHeader, screenHeaderOffset } from '../components/ScreenHeader';
import { goals, insidePad, isTap, loadTasbih, storageKey, type TouchStart } from '../lib/tasbih';
import '../styles/azkar.css';

const native = Capacitor.isNativePlatform();

function feedback() {
  if (native) {
    void Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
  } else {
    navigator.vibrate?.(12);
  }
}

function VibrationIcon({ enabled }: { enabled: boolean }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
      strokeLinecap="round" aria-hidden style={{ color: enabled ? 'var(--brand)' : undefined }}>
      <rect x="8" y="4" width="8" height="16" rx="2" />
      <path d="M4.5 8v8M1 10v4M19.5 8v8M23 10v4" />
      {!enabled && <path d="M3 3l18 18" />}
    </svg>
  );
}

export default function TasbihScreen({ onBack }: { onBack: () => void }) {
  const [state, setState] = useState(loadTasbih);
  const { count, vibration } = state;
  const [unsaved, setUnsaved] = useState(false);
  const start = useRef<TouchStart | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(state));
      setUnsaved(false);
    } catch { setUnsaved(true); }
  }, [state]);

  // Второй палец отменяет жест, даже если он коснулся края вне кнопки.
  useEffect(() => {
    const cancel = () => { start.current = null; };
    window.addEventListener('pointerdown', cancel, true);
    window.addEventListener('blur', cancel);
    return () => {
      window.removeEventListener('pointerdown', cancel, true);
      window.removeEventListener('blur', cancel);
    };
  }, []);

  function increment() {
    if (count >= Number.MAX_SAFE_INTEGER) return;
    setState(s => ({ ...s, count: Math.min(Number.MAX_SAFE_INTEGER, s.count + 1) }));
    if (vibration) feedback();
  }

  function inside(e: PointerEvent<HTMLButtonElement>) {
    return insidePad(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect(), innerWidth, innerHeight);
  }
  function begin(e: PointerEvent<HTMLButtonElement>) {
    if (!e.isPrimary || e.button !== 0 || !inside(e)) return;
    start.current = { id: e.pointerId, x: e.clientX, y: e.clientY, time: e.timeStamp };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function track(e: PointerEvent<HTMLButtonElement>) {
    const p = start.current;
    if (!p || p.id !== e.pointerId) return;
    if (!inside(e) || !isTap(p, e.clientX, e.clientY, e.timeStamp)) {
      start.current = null;
    } else if (e.type === 'pointerup') {
      start.current = null;
      increment();
    }
  }

  return (
    <main className="tasbih" style={{ paddingTop: screenHeaderOffset(8) }}>
      <ScreenHeader title="Тасбих" onBack={onBack}
        actions={native || typeof navigator.vibrate === 'function' ? [{
          key: 'vibration',
          label: vibration ? 'Выключить вибрацию' : 'Включить вибрацию',
          icon: <VibrationIcon enabled={vibration} />,
          active: vibration,
          onClick: () => {
            setState(s => ({ ...s, vibration: !s.vibration }));
            // На iOS шапка уже даёт отклик на нажатие кнопки.
            if (!vibration && Capacitor.getPlatform() !== 'ios') feedback();
          },
        }] : []}
      />
      <div className="az-goals" role="group" aria-label="Цель">
        {goals.map(goal => <button key={goal} aria-pressed={state.goal === goal}
          aria-label={goal ? 'Цель ' + goal : 'Без цели'}
          onClick={() => setState(s => ({ ...s, goal }))}>{goal || '∞'}</button>)}
      </div>
      <button className="tasbih-pad" aria-label="Добавить одно повторение"
        onPointerDown={begin} onPointerMove={track} onPointerUp={track}
        onPointerCancel={() => { start.current = null; }}
        onLostPointerCapture={() => { start.current = null; }}
        onContextMenu={e => e.preventDefault()}
        onKeyDown={e => { if (e.repeat) e.preventDefault(); }}
        onClick={e => { if (e.detail === 0) increment(); }}>
        <TasbihDial {...state} />
      </button>
      <span role="status" className="az-sr">{count}{count === state.goal && count > 0 ? ', цель достигнута' : ''}</span>
      <span className="az-tip">Нажимайте на круг для счёта</span>
      {unsaved && <small role="alert">Не удалось сохранить счёт на устройстве</small>}
      <div className="az-corrections">
      <button disabled={!count} aria-label="Убавить на один"
        onClick={() => setState(s => ({ ...s, count: Math.max(0, s.count - 1) }))}>
        <span aria-hidden>−1</span> Убавить
      </button>
      <button className="tasbih-reset" disabled={!count} onClick={() => dialog.current?.showModal()}>
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor"
          strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 5v6h6M3.4 11a9 9 0 1 1 2.1 7" />
        </svg>
        Сброс
      </button>
      </div>
      <dialog ref={dialog} aria-labelledby="tasbih-reset">
        <h2 id="tasbih-reset">Обнулить счёт?</h2>
        <p>Сейчас на счётчике {count}.</p>
        <form method="dialog">
          <button>Отмена</button>
          <button onClick={() => setState(s => ({ ...s, count: 0 }))}>Обнулить</button>
        </form>
      </dialog>
    </main>
  );
}
