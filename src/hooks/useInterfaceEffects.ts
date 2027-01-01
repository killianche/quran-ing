import { useEffect, useLayoutEffect } from 'react';
import { interfaceFeedback } from '../lib/interfaceFeedback';

export function useInterfaceEffects() {
  useLayoutEffect(() => {
    const root = document.documentElement;
    const network = (navigator as Navigator & { connection?: EventTarget & {saveData?: boolean} }).connection;
    const sync = () => {
      root.toggleAttribute('data-save-data', !!network?.saveData);
      root.toggleAttribute('data-backgrounded', document.hidden);
    };
    sync();
    network?.addEventListener('change', sync);
    document.addEventListener('visibilitychange', sync);
    return () => {
      network?.removeEventListener('change', sync);
      document.removeEventListener('visibilitychange', sync);
    };
  }, []);

  useEffect(() => {
    // Counter vibrations and native tab selections have their own handlers.
    const click = (e: MouseEvent) => {
      if (!e.isTrusted || !(e.target instanceof Element)) return;
      const control = e.target.closest('button,[role="tab"],[role="switch"]');
      if (!control || control.matches(':disabled,[aria-disabled=true],.ios-tab-item')) return;
      if (control.matches('[role="tab"],[role="switch"],[aria-haspopup],.player-press,.pod-icon,.picker-row,.choice-opt') ||
          control.closest('dialog,[data-reading-sheet],.dusk-switch')) interfaceFeedback();
    };
    document.addEventListener('click', click, true);
    return () => document.removeEventListener('click', click, true);
  }, []);
}
