/** Переход от системного кадра к оформлению темы. Сцена и тайминг в index.html. */
import { hideSplashNow } from './nativeSplash';
import { releaseLaunchStatusBar } from './nativeStatusBar';
import { markLaunchFaded } from './nativeTabBar';

// Первый кадр важнее декора. У сети и зависшего декодера нет права задержать запуск.
const DECODE_TIMEOUT_MS = 350;
const REVEAL_FALLBACK_MS = 1500;
// 58 % от 1080 мс. Если переход отключён, панели возвращаются сразу.
const FADE_START_MS = 626;

let started = false;

function afterTwoFrames(fn: () => void): void {
  // setTimeout, а не только rAF: в скрытой вкладке rAF не тикает
  // (CLAUDE.md, грабли № 5), и заставка осталась бы навсегда.
  let done = false;
  const run = () => { if (!done) { done = true; fn(); } };
  requestAnimationFrame(() => requestAnimationFrame(run));
  window.setTimeout(run, 120);
}

function decoded(images: HTMLImageElement[]): Promise<void> {
  const decodes = images.map(img => (img.decode ? img.decode().catch(() => undefined) : Promise.resolve()));
  const timeout = new Promise<void>(resolve => window.setTimeout(resolve, DECODE_TIMEOUT_MS));
  return Promise.race([Promise.all(decodes).then(() => undefined), timeout]);
}

/** Запустить появление. Вызывается один раз, после монтирования App. */
export function runLaunchReveal(): void {
  if (started || typeof document === 'undefined') return;
  started = true;

  const overlay = document.getElementById('launch');
  if (!overlay) {
    releaseLaunchStatusBar();
    markLaunchFaded();
    afterTwoFrames(() => { void hideSplashNow(); });
    return;
  }
  const images = Array.from(overlay.querySelectorAll<HTMLImageElement>('.launch-mark, .launch-photo'));

  void decoded(images).then(() => {
    afterTwoFrames(() => {
      void hideSplashNow();
      const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      reveal(overlay, Boolean(reduce));
    });
  });
}

/** Анимация ухода #launch и его удаление. */
function reveal(overlay: HTMLElement, reduce: boolean): void {
  overlay.classList.add(reduce ? 'launch--quick' : 'launch--reveal');
  // Возвращаем статус-бар и вкладки iOS вместе с первым видимым кадром приложения.
  const showChrome = () => {
    releaseLaunchStatusBar();
    markLaunchFaded();
  };
  const chromeTimer = window.setTimeout(showChrome, reduce ? 0 : FADE_START_MS);

  let removed = false;
  const remove = () => {
    if (removed) return;
    removed = true;
    window.clearTimeout(chromeTimer);
    overlay.remove();
    showChrome();
  };
  overlay.addEventListener('animationend', event => {
    if (event.target === overlay) remove();
  });
  window.setTimeout(remove, REVEAL_FALLBACK_MS);
}
