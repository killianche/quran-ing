import { hasVibration, VibrationIcon } from './CounterVibration';
import { ChevronLeft, Appearance } from './icons';
import { GLASS_BLUR } from '../lib/glass';
import '../styles/azkar-reader.css';

type Props = {
  title: string;
  position: number;
  total: number;
  onBack: () => void;
  onText: () => void;
  active?: 'text';
  onTheme: () => void;
  vibration: boolean;
  onVibration: () => void;
};

export function ReaderHeader({title, position, total, onBack, onText, active, onTheme, vibration, onVibration}: Props) {
  return <header className="reader-head">
    <button className="reader-pane" style={GLASS_BLUR} aria-label="Назад" onClick={onBack}><ChevronLeft size={21}/></button>
    <div className="reader-title" aria-live="polite">{title}
      {total > 0 && <small>{position} из {total}</small>}
    </div>
    <div className="reader-tools reader-pane" style={GLASS_BLUR}>
      {hasVibration && <button aria-label="Вибрация" aria-pressed={vibration} onClick={onVibration}>
        <VibrationIcon enabled={vibration} />
      </button>}
      <button aria-label="Текст и шрифты Аа" aria-pressed={active === 'text'} onClick={onText}>Аа</button>
      <button aria-label="Оформление" onClick={onTheme}><Appearance size={20}/></button>
    </div>
  </header>;
}
