import { BookOpen, Microphone } from './icons';

export function PlayerMode({ podcast, onSwitch }: { podcast: boolean; onSwitch: () => void }) {
  return (
    <div className="player-modes" role="group" aria-label="Режим плеера">
      <button
        type="button"
        aria-label="Плеер Корана"
        aria-pressed={!podcast}
        onClick={podcast ? onSwitch : undefined}
      >
        <BookOpen size={20} /> Коран
      </button>
      <button
        type="button"
        aria-label="Плеер подкастов"
        aria-pressed={podcast}
        onClick={!podcast ? onSwitch : undefined}
      >
        <Microphone size={20} /> Подкасты
      </button>
    </div>
  );
}
