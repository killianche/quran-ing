import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { readFeedback } from './profile';

let lastImpact = -Infinity;

// A single gesture may both select an item and open a sheet.
export function interfaceFeedback() {
  if (!Capacitor.isNativePlatform() || !readFeedback()) return;
  const now = performance.now();
  if (now - lastImpact < 90) return;
  lastImpact = now;
  void Haptics.impact({ style: ImpactStyle.Light }).catch(() => undefined);
}
