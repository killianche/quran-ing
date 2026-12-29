import { useLayoutEffect, useRef, useState } from 'react';
import { hasVibration, VibrationIcon } from './CounterVibration';
import { ChevronLeft, Appearance } from './icons';
import { GLASS_BLUR } from '../lib/glass';
import '../styles/azkar-reader.css';

type Props = {
  title: string;
  subtitle?: string;
  onBack: () => void;
  onText: () => void;
  active?: 'text';
  onTheme: () => void;
  vibration: boolean;
  onVibration: () => void;
};

export function ReaderHeader({title, subtitle, onBack, onText, active, onTheme, vibration, onVibration}: Props) {
  const [scrolled, setScrolled] = useState(false);
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const scroll = (e?: Event) => {
      const target = e?.target;
      if (target instanceof HTMLElement && !target.matches('[data-azkar-card][aria-current]')) return;
      // A revisited azkar card may already be scrolled. Its scroll event
      // fired on the earlier visit, so read it once on a page change.
      const card = !e ? ref.current?.parentElement?.querySelector('[data-azkar-card][aria-current]') : null;
      setScrolled((target instanceof HTMLElement ? target.scrollTop : card?.scrollTop ?? window.scrollY) > 12);
    };
    scroll();
    document.addEventListener('scroll', scroll, true);
    return () => document.removeEventListener('scroll', scroll, true);
  }, [subtitle]);
  return <header ref={ref} className="reader-head" data-compact={scrolled && !active}>
    <button className="reader-pane" style={GLASS_BLUR} aria-label="Назад" onClick={onBack}><ChevronLeft size={21}/></button>
    <div className="reader-title" aria-live="polite">{title}{subtitle && <small>{subtitle}</small>}</div>
    <div className="reader-tools reader-pane" style={GLASS_BLUR}>
      {hasVibration && <button aria-label="Вибрация" aria-pressed={vibration} onClick={onVibration}>
        <VibrationIcon enabled={vibration} />
      </button>}
      <button aria-label="Текст и шрифты Аа" aria-pressed={active === 'text'} onClick={onText}>Аа</button>
      <button aria-label="Оформление" onClick={onTheme}><Appearance size={20}/></button>
    </div>
  </header>;
}
