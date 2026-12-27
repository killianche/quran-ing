import { BookOpen, Microphone } from './icons';

// The wave identifies the visible player, independently of playback state.
function ModeLine() {
  return (
    <span aria-hidden className="mode-line">
      <svg width="65" height="18" viewBox="0 0 65 18" fill="none">
        <path
          d="M0 9h7m4-1v2m4-4v6m4-8v10m4-7v4m4-8v12m4-14v16m4-11v6m4-8v10m4-12v14m4-10v6m4-5v4m4-3v2m4-1h6"
          stroke="currentColor"
          strokeWidth="2.25"
          strokeLinecap="round"
        />
      </svg>
    </span>
  );
}

export function PlayerMode({ podcast, onSwitch }: { podcast: boolean; onSwitch: () => void }) {
  return (
    <div className="player-modes" role="group" aria-label="Режим плеера">
      <button
        type="button"
        aria-label="Плеер Корана"
        aria-pressed={!podcast}
        onClick={podcast ? onSwitch : undefined}
      >
        <BookOpen size={21} /> Коран
        {!podcast && <ModeLine />}
      </button>
      <button
        type="button"
        aria-label="Плеер подкастов"
        aria-pressed={podcast}
        onClick={!podcast ? onSwitch : undefined}
      >
        <Microphone size={21} /> Подкасты
        {podcast && <ModeLine />}
      </button>
    </div>
  );
}
