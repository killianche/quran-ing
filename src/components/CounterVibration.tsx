import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle } from '@capacitor/haptics';

const native = Capacitor.isNativePlatform();
export const hasVibration = native || typeof navigator.vibrate === 'function';

export function feedback() {
  if (native) {
    void Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
  } else {
    navigator.vibrate?.(12);
  }
}

export function VibrationIcon({ enabled }: { enabled: boolean }) {
  return (
    <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
      strokeLinecap="round" aria-hidden>
      <rect x="8" y="4" width="8" height="16" rx="2" />
      <path d="M4.5 8v8M1 10v4M19.5 8v8M23 10v4" />
      {!enabled && <path d="M3 3l18 18" />}
    </svg>
  );
}
