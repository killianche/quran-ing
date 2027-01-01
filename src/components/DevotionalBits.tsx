import { useLayoutEffect, useRef } from 'react';
import { GLASS_BLUR } from '../lib/glass';
import type { AzkarReward } from '../lib/azkar';
import { BookOpen, Check, ChevronDown, ICON_SIZE } from './icons';

export function TasbihPill({
  current, target, onTap, onReset,
}: {
  current: number;
  target: number;
  onTap: () => void;
  onReset: () => void;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const previous = useRef(current);
  useLayoutEffect(() => {
    const increased = current > previous.current;
    previous.current = current;
    if (!increased || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const pulse = button.current?.animate(
      [{ scale: '1' }, { scale: '.94' }, { scale: '1.04' }, { scale: '1' }],
      { duration: 250, easing: 'ease-out' },
    );
    return () => pulse?.cancel();
  }, [current]);
  const done = current >= target;
  const single = target === 1;
  const beads = Math.min(target, 10);
  const label = single
    ? done ? 'Снять отметку о прочтении' : 'Отметить прочитанным'
    : done ? 'Сбросить счётчик' : 'Добавить повтор';
  return (
    <button ref={button} className="az-mark reader-pane" style={GLASS_BLUR} aria-pressed={done}
      data-no-count data-repeat={!single}
      aria-label={single ? label : `${current}/${target}, ${label}`}
      onClick={e => { e.stopPropagation(); done ? onReset() : onTap(); }}
      onContextMenu={e => { e.preventDefault(); if (!single) onReset(); }}>
      {single ? (
        <svg className="az-check" aria-hidden width="34" height="34" viewBox="0 0 32 32">
          <path d="M3.7 17.1a2.5 2.5 0 0 1 3.6-3.5l5.4 5.5L24.6 6.9a2.5 2.5 0 0 1 3.6 3.5L14.5 24.5a2.5 2.5 0 0 1-3.6 0Z"/>
        </svg>
      ) : (
        <>
          <span className="az-beads" data-many={beads>4 || undefined} aria-hidden>
            {Array.from({length:beads}, (_, i) =>
              <i key={i}
                data-filled={current * beads >= (i + 1) * target}/>)}
          </span>
          {done ? <Check size={32}/> :
            <span className="az-total">{current}<small>/{target}</small></span>}
        </>
      )}
    </button>
  );
}

export function SourceDisclosure({
  rewards, legacy, open, onToggle,
}: {
  rewards: AzkarReward[];
  legacy?: string | null;
  /** Controlled open/closed state — shared across every card in the
   *  carousel so the user only needs to expand once. */
  open: boolean;
  onToggle: (open: boolean) => void;
}) {
  return (
    <details
      className="azkar-source-disclosure"
      open={open}
      onToggle={e => {
        const next = (e.currentTarget as HTMLDetailsElement).open;
        if (next !== open) onToggle(next);
      }}
      style={{
        margin: '0 0 6px',
        border: '1px solid var(--hairline)',
        borderRadius: '12px',
        background: 'rgb(var(--ink-rgb) / 0.03)',
        overflow: 'hidden',
      }}
    >
      <summary
        style={{
          listStyle: 'none',
          cursor: 'pointer',
          padding: '12px 14px',
          display: 'flex',
          alignItems: 'center',
          gap: '10px',
          userSelect: 'none',
        }}
      >
        {/* Книга — знак «источник / наука».  Раньше здесь была вторая
            книга набора, нарисованная корешком; общая иконка «Коран»
            означает ровно то же и живёт в одном экземпляре. */}
        <span
          aria-hidden
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            flexShrink: 0,
            color: 'var(--text-tertiary)',
          }}
        >
          <BookOpen size={ICON_SIZE.sm} />
        </span>
        <span style={{
          flex: 1,
          fontSize: '12px',
          fontWeight: 600,
          color: 'var(--text-secondary)',
          letterSpacing: '0.04em',
          textTransform: 'uppercase',
        }}>
          Источник
        </span>
        {/* Шеврон набора.  Класс `chev` обязателен: правило
            `.azkar-source-disclosure[open] > summary svg.chev` в
            index.css поворачивает его на 180° при раскрытии. */}
        <ChevronDown
          size={ICON_SIZE.sm}
          className="chev"
          style={{
            color: 'var(--text-tertiary)',
            flexShrink: 0,
            transition: 'transform 180ms ease',
          }}
        />
      </summary>

      <SourceText rewards={rewards} legacy={legacy} />
    </details>
  );
}


export function SourceText({rewards, legacy}: {rewards: AzkarReward[]; legacy?: string | null}) {
  return (
      <div style={{
        padding: '0 14px 14px',
        display: 'flex',
        flexDirection: 'column',
        gap: '14px',
      }}>
        {rewards.map((reward, i) => (
          <div key={i} style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
            paddingTop: i === 0 ? '4px' : '14px',
            borderTop: i === 0 ? 'none' : '1px solid var(--hairline)',
          }}>
            <p style={{
              margin: 0,
              fontSize: '13px',
              lineHeight: 1.55,
              color: 'var(--text-secondary)',
              letterSpacing: '0.005em',
            }}>
              {reward.text}
            </p>
            {reward.hadiths.length > 0 && (
              <div style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: '6px',
                marginTop: '2px',
              }}>
                {reward.hadiths.map((h, j) => (
                  <span key={j} style={{
                    display: 'inline-block',
                    padding: '3px 9px',
                    borderRadius: '999px',
                    background: 'rgb(var(--ink-rgb) / 0.06)',
                    border: '1px solid var(--hairline)',
                    fontSize: '11px',
                    color: 'var(--text-tertiary)',
                    letterSpacing: '0.01em',
                    whiteSpace: 'nowrap',
                  }}>
                    {h}
                  </span>
                ))}
              </div>
            )}
          </div>
        ))}

        {/* Legacy `entry.source` (the attribution line из исходных данных)
            — shown quietly below the rewards block when both are present,
            so we don't lose the historical attribution. */}
        {legacy && (
          <p
            style={{
              margin: '4px 0 0',
              paddingTop: '12px',
              borderTop: '1px solid var(--hairline)',
              fontSize: '11px',
              lineHeight: 1.45,
              color: 'var(--text-tertiary)',
              opacity: 0.8,
            }}
          >
            {legacy}
          </p>
        )}
      </div>
  );
}
