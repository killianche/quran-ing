import { useEffect, useState } from 'react';
import type { AzkarEntry } from '../lib/azkar';
import { changeCount, readDay } from '../lib/azkarDay';
export { completed } from '../lib/azkarDay';

export function useAzkarDay() {
  const [day, setDay] = useState(readDay);
  useEffect(() => {
    const midnight = new Date();
    midnight.setHours(24, 0, 0, 0);
    const refresh = () => setDay(readDay());
    // Вкладка остаётся под карточкой. Событие storage приходит только в другие окна.
    window.addEventListener('azkar-day-change', refresh);
    const timer = window.setTimeout(refresh, midnight.getTime() - Date.now() + 50);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('storage', refresh);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('azkar-day-change', refresh);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('storage', refresh);
    };
  }, [day.date]);

  function change(entry: AzkarEntry, reset = false) {
    changeCount(entry, reset);
    window.dispatchEvent(new Event('azkar-day-change'));
  }
  return { counts: day.counts, change };
}
