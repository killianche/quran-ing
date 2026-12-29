import { nativeControls, nativeMetadata, nativePlayback } from './iosPlayback';
/**
 * MediaSession — Lock Screen / Control Center / system media controls.
 *
 * Для iOS с LockAudio системные команды исполняются в Swift. Веб-резерв:
 *  • в Safari iOS из коробки в браузере (если страница играет audio)
 *  • в Capacitor iOS WebView (после Info.plist:UIBackgroundModes=audio)
 *  • в Capacitor Android (после foreground service + WAKE_LOCK)
 *
 * Без вызова setMediaSessionMetadata Lock Screen покажет дефолтную
 * иконку Safari/«Quran Ing» без обложки — это и так работает, но
 * пользователь не видит, какая сура играет.  С полным metadata + artwork
 * получаем proper Now Playing card с обложкой, названием суры, ayah'ем.
 *
 * Action handlers (play/pause/prev/next) пропагируются в наш аудио-стейт
 * — без этого Lock Screen кнопки серые и неактивные.
 */

export type MediaSessionMetadata = {
  /** Сура — название, напр. «Аль-Бакара». */
  title: string;
  /** Что-то типа «Аят 5 / 286». */
  album?: string;
  /** Имя чтеца. */
  artist?: string;
  /** Прямой URL обложки (PNG / JPG / SVG).  Apple Music Lock Screen
   *  использует это поле. */
  artworkUrl: string;
};

export type MediaSessionHandlers = {
  onPlay?: () => void;
  onPause?: () => void;
  onPrev?: () => void;
  onNext?: () => void;
  onSeekTo?: (positionSec: number) => void;
  /** Перемотка назад/вперёд на шаг; система может прислать свой шаг. */
  onSeekBackward?: (offsetSec?: number) => void;
  onSeekForward?: (offsetSec?: number) => void;
};

let handlersBound = false;

/** Установить metadata Now Playing card. */
export function setMediaSessionMetadata(meta: MediaSessionMetadata) {
  if (nativePlayback) return nativeMetadata(meta);
  if (typeof navigator === 'undefined' || !navigator.mediaSession) return;
  navigator.mediaSession.metadata = new MediaMetadata({
    title: meta.title,
    artist: meta.artist ?? 'Quran Ing',
    album: meta.album ?? '',
    artwork: meta.artworkUrl.endsWith('.jpg') ? [{ src: meta.artworkUrl, type: 'image/jpeg' }] : [
      // Несколько размеров — система подберёт лучшую под Lock Screen.
      { src: meta.artworkUrl, sizes: '96x96',   type: 'image/png' },
      { src: meta.artworkUrl, sizes: '192x192', type: 'image/png' },
      { src: meta.artworkUrl, sizes: '512x512', type: 'image/png' },
    ],
  });
}

/** Очистить metadata (когда аудио не играет, чтобы card исчез). */
export function clearMediaSessionMetadata() {
  if (nativePlayback) return nativeMetadata();
  if (typeof navigator === 'undefined' || !navigator.mediaSession) return;
  navigator.mediaSession.metadata = null;
  navigator.mediaSession.playbackState = 'none';
}

/** Установить состояние playback — system'у нужно для UI. */
export function setMediaSessionPlaybackState(
  state: 'playing' | 'paused' | 'none',
) {
  if (nativePlayback || typeof navigator === 'undefined' || !navigator.mediaSession) return;
  navigator.mediaSession.playbackState = state;
}

/**
 * Привязать наши play/pause/prev/next handlers к Lock Screen controls.
 * Вызывается один раз при mount'е App.tsx; handlers'ы можно re-bind на
 * лету.  Без этого Lock Screen кнопки не работают.
 */
export function bindMediaSessionHandlers(h: MediaSessionHandlers) {
  if (nativePlayback) { handlersBound = true; return nativeControls(h); }
  if (typeof navigator === 'undefined' || !navigator.mediaSession) return;
  const ms = navigator.mediaSession;

  ms.setActionHandler('play',  h.onPlay  ? () => h.onPlay!()  : null);
  ms.setActionHandler('pause', h.onPause ? () => h.onPause!() : null);
  ms.setActionHandler('previoustrack', h.onPrev ? () => h.onPrev!() : null);
  ms.setActionHandler('nexttrack',     h.onNext ? () => h.onNext!() : null);

  // Перемотка по времени. Привязка повторная (смена чтеца), поэтому
  // отсутствующий обработчик явно снимается — иначе на замке осталась бы
  // перемотка от прошлого чтеца. iOS показывает «±10 с» вместо «трек
  // назад/вперёд», когда заданы seekbackward/seekforward, а
  // previoustrack/nexttrack сняты.
  //
  // Каждое действие в своём try: старый WebKit бросает на незнакомом имени,
  // и одно неподдержанное действие не должно отменять остальные.
  const bindSafe = (
    action: MediaSessionAction,
    handler: MediaSessionActionHandler | null,
  ) => {
    try { ms.setActionHandler(action, handler); } catch { /* не поддержано */ }
  };
  bindSafe('seekto', h.onSeekTo
    ? (details) => { if (details.seekTime != null) h.onSeekTo!(details.seekTime); }
    : null);
  bindSafe('seekbackward', h.onSeekBackward
    ? (details) => h.onSeekBackward!(details.seekOffset ?? undefined)
    : null);
  bindSafe('seekforward', h.onSeekForward
    ? (details) => h.onSeekForward!(details.seekOffset ?? undefined)
    : null);
  handlersBound = true;
}

/** Обновить только position info — для прогресс-бара в Now Playing. */
export function setMediaSessionPosition(
  positionSec: number,
  durationSec: number,
  playbackRate = 1.0,
) {
  if (nativePlayback) return;
  if (typeof navigator === 'undefined' || !navigator.mediaSession) return;
  if (!('setPositionState' in navigator.mediaSession)) return;
  try {
    navigator.mediaSession.setPositionState({
      duration: durationSec || 0,
      playbackRate,
      position: Math.min(positionSec, durationSec || 0),
    });
  } catch {
    // setPositionState может бросать на старых WebKit — игнор.
  }
}

export function areMediaSessionHandlersBound(): boolean {
  return handlersBound;
}
