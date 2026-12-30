import { useRef, type RefObject } from 'react';
import { looks, lookLabels, type Look } from '../lib/tasbih';

export function TasbihLookSheet({
  dialog,
  selected,
  onSelect,
}: {
  dialog: RefObject<HTMLDialogElement>;
  selected: Look;
  onSelect: (look: Look) => void;
}) {
  const drag = useRef<number | null>(null);
  const close = () => dialog.current?.close();
  return (
    <dialog
      ref={dialog}
      className="tasbih-picker"
      aria-labelledby="tasbih-picker-title"
      onClick={(e) => {
        if (e.target !== e.currentTarget) return;
        const { top, left, right } = e.currentTarget.getBoundingClientRect();
        if (e.clientY < top || e.clientX < left || e.clientX > right) close();
      }}
    >
      <div
        className="tasbih-picker-head"
        onPointerDown={(e) => {
          if (!e.isPrimary || (e.target as Element).closest('button')) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = e.clientY;
        }}
        onPointerCancel={() => {
          drag.current = null;
        }}
        onPointerUp={(e) => {
          if (drag.current !== null && e.clientY - drag.current > 45) close();
          drag.current = null;
        }}
      >
        <h2 id="tasbih-picker-title">Оформление</h2>
        <button type="button" aria-label="Закрыть" onClick={close}>
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            aria-hidden
          >
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </div>
      <div className="tasbih-options">
        {looks.map((look) => (
          <button
            type="button"
            key={look}
            data-option={look}
            aria-pressed={selected === look}
            onClick={() => {
              onSelect(look);
              close();
            }}
          >
            <span className="tasbih-swatch" aria-hidden>
              <img src={'/tasbih/' + look + '.jpg'} alt="" />
              {selected === look && (
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="m6 12 4 4 8-8" />
                </svg>
              )}
            </span>
            {lookLabels[look]}
          </button>
        ))}
      </div>
    </dialog>
  );
}
