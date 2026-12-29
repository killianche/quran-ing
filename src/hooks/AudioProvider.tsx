import { PODCAST_JUMP } from '../lib/podcastModel';
import { usePodcastActive, stopPodcast, pausePodcast, resumePodcast, stepPodcast, seekPodcast, skipPodcast } from '../lib/podcastPlayer';
/**
 * AudioProvider — одно звучание на всё приложение.
 *
 * ── Зачем ─────────────────────────────────────────────────────────────
 *
 * Раньше `useAyahAudio` вызывали ЛЕНТА и МУСХАФ по отдельности, каждый со
 * своим состоянием и своим чтецом. Пока звук был принадлежностью экрана
 * чтения, это работало. Но плеер обязан пережить уход с экрана: включил
 * суру, свернул, пошёл в намаз или азкары — чтение продолжается. С аудио
 * внутри экрана это невозможно: экран размонтируется, звук обрывается, а с
 * главного экрана суру и вовсе нельзя было включить — там просто не было
 * никакого аудиосостояния.
 *
 * Побочно чинится расхождение: чтец жил двумя независимыми `useState` в
 * ленте и в мусхафе. Оба читали один ключ хранилища, но смена в одном месте
 * не доходила до другого до перемонтирования.
 *
 * ── 🔴 Три контекста, а не один ───────────────────────────────────────
 *
 * Это не любовь к слоям, а цена ошибки. Сначала контекстов было два:
 * действия и «состояние». В состояние попали и прогресс, и позиция слова —
 * а они меняются несколько раз в секунду. Из-за этого список из 114 сур на
 * главном экране перерисовывался на каждом тике воспроизведения, хотя
 * комментарий здесь утверждал обратное. Список не виртуализован, в каждой
 * строке арабское имя суры — цена заметная.
 *
 * Поэтому частое отделено от редкого:
 *   • `AudioActionsContext` — объект действий, созданный один раз и больше
 *     никогда не меняющийся. Действия ходят через ref к свежему хуку, так
 *     что замыкание не устаревает, а ссылка остаётся прежней.
 *   • `AudioSessionContext` — что звучит: сура, аят, состояние, скорость,
 *     чтец. Меняется на границе аята, то есть раз в десятки секунд.
 *   • `AudioTickContext` — прогресс и позиция слова. Меняется постоянно, и
 *     подписываются на него только двое: полоса плеера и караоке-подсветка.
 *
 * Компоненту, которому нужны кнопка «включить» и название суры, тик не
 * приходит вовсе.
 */

import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState,
  type ReactNode,
} from 'react';
import { useAyahAudio, type AudioFailure, type PlaybackMode, type PlaybackRate } from './useAyahAudio';
import type { AyahRepeatMode } from '../lib/ayahRepeat';
import type { SurahEndMode } from '../lib/surahEnd';
import {
  DEFAULT_RECITER, RECITERS, TIMELINE_SEEK_STEP_SECONDS, soleSurah, reciterHasSurah, usesTimelineSeek,
  type ReciterId,
} from '../lib/reciters';
import { SURAH_BY_NUMBER } from '../content/surahs';
import { bindMediaSessionHandlers } from '../lib/mediaSession';
import { readPref } from '../lib/typography';
import { writeLastPlayback } from '../lib/lastPlayback';
import { downloadWhilePlaying } from '../lib/playDownload';

const RECITER_IDS = RECITERS.map(r => r.id);

/** Что звучит. Меняется на границе аята — редко. */
export type AudioSession = {
  activeKey: string | null;
  audioState: 'idle' | 'loading' | 'playing' | 'paused';
  playbackRate: PlaybackRate;
  /** Повтор аята: 1 / 2 / 3 / 5 раз / один аят по кругу. */
  ayahRepeat: AyahRepeatMode;
  /** Повтор суры — что после последнего аята: стоп / дальше / заново. */
  surahEnd: SurahEndMode;
  /** Звучит сура целиком: только тогда действует «Повтор суры». */
  wholeSurah: boolean;
  currentSurah: number | null;
  currentAyah: number | null;
  reciter: ReciterId;
  /** Последний отказ воспроизведения, о котором надо сказать человеку. */
  failure: AudioFailure | null;
};

/** Как идёт текущий аят. Меняется несколько раз в секунду. */
export type AudioTick = {
  progress: number;
  /** Длина звучащего файла в секундах, 0 — неизвестна. Для ползунка
   *  чтеца без границ аятов: там `progress` идёт по всей записи суры. */
  duration: number;
  currentWordPos: number | null;
};

/** Неизменная часть: ссылка на этот объект живёт всё время работы. */
export type AudioActions = {
  /** `startAtSeconds` — продолжить с секунды записи (повтор после сбоя у
   *  чтеца без границ аятов). */
  handlePlay: (surah: number, ayah: number, lastAyah?: number, startAtSeconds?: number) => void;
  playFrom: (surah: number, fromAyah: number, lastAyah: number, mode?: PlaybackMode, startAtSeconds?: number) => void;
  /** Включить суру целиком с начала — непрерывной записью, без швов. */
  playSurah: (surah: number, ayahCount: number) => void;
  /** Следующий аят; у чтеца без границ аятов — вперёд на 10 с. */
  next: () => void;
  /** Предыдущий аят; у чтеца без границ аятов — назад на 10 с. */
  prev: () => void;
  /** Перемотка по времени — только у чтеца без границ аятов. */
  seekTo: (seconds: number) => void;
  seekBy: (deltaSeconds: number) => void;
  pause: () => void;
  /** Продолжить с места паузы. */
  resume: () => void;
  stopAll: () => void;
  cyclePlaybackRate: () => void;
  setAyahRepeat: (mode: AyahRepeatMode) => void;
  setSurahEnd: (mode: SurahEndMode) => void;
  dismissFailure: () => void;
  currentMode: () => PlaybackMode;
  getRemainingSeconds: () => number;
  setReciter: (id: ReciterId) => void;
};

const AudioSessionContext = createContext<AudioSession | null>(null);
const AudioTickContext = createContext<AudioTick | null>(null);
const AudioActionsContext = createContext<AudioActions | null>(null);

export function AudioProvider({ children }: { children: ReactNode }) {
  const [reciter, setReciterState] = useState<ReciterId>(
    () => readPref<ReciterId>('reciter', DEFAULT_RECITER, RECITER_IDS),
  );
  const audio = useAyahAudio(reciter);

  // ── Последнее прослушивание (lib/lastPlayback.ts) ──────────────────────
  // Пишем сразу — на смене суры, аята, чтеца и на паузе; у чтеца без границ
  // аятов секунду записи ещё и по ходу, но не чаще раза в 5 с: тик идёт
  // каждый кадр, а запись в хранилище на каждом кадре — лишняя работа ровно
  // во время звука.
  //
  // «Дочитана» — по ПЕРЕХОДУ, а не по тику (ревью 2026-10-05): ядро ставит
  // progress=1 и обнуляет очередь в одном обработчике, и кадр «последний аят
  // дослушан» не рендерится вовсе. Поэтому помним последний живой кадр, и
  // когда звук пропал без ошибки, а звучал последний аят (у чтеца без
  // границ аятов — последние 3 % записи), сура дочитана. Остановка
  // крестиком посреди суры — не «дочитана», а место, с которого продолжить.
  const lastWriteAt = useRef(0);
  const lastKey = useRef('');
  const liveRec = useRef<{ surah: number; ayah: number; reciter: ReciterId; seconds?: number; duration?: number; progress: number } | null>(null);
  // Секунды сразу после смены чтеца — ещё от старой записи: их не пишем.
  const secondsMutedUntil = useRef(0);
  const recordedReciter = useRef(reciter);
  useEffect(() => {
    const now = Date.now();
    if (recordedReciter.current !== reciter) {
      recordedReciter.current = reciter;
      secondsMutedUntil.current = now + 1500;
    }
    const surah = audio.currentSurah;
    if (!surah) {
      const prev = liveRec.current;
      if (!prev) return;
      liveRec.current = null;
      lastKey.current = '';
      const total = SURAH_BY_NUMBER[prev.surah]?.ayahs ?? 0;
      const done = !audio.failure && (usesTimelineSeek(prev.reciter)
        ? prev.progress >= 0.97
        : total > 0 && prev.ayah >= total);
      writeLastPlayback({ surah: prev.surah, ayah: prev.ayah, reciter: prev.reciter, seconds: prev.seconds, duration: prev.duration, done });
      return;
    }
    const timeline = usesTimelineSeek(reciter);
    const ayah = audio.currentAyah ?? 1;
    const secondsValid = timeline && audio.duration > 0 && now >= secondsMutedUntil.current;
    const seconds = secondsValid ? audio.progress * audio.duration : undefined;
    liveRec.current = {
      surah, ayah, reciter,
      seconds: seconds ?? (liveRec.current?.reciter === reciter && liveRec.current.surah === surah ? liveRec.current.seconds : undefined),
      duration: secondsValid ? audio.duration : (liveRec.current?.reciter === reciter && liveRec.current.surah === surah ? liveRec.current.duration : undefined),
      progress: audio.progress,
    };
    const key = `${reciter}:${surah}:${ayah}:${audio.audioState === 'paused' ? 'p' : 'r'}`;
    const boundary = lastKey.current !== key;
    if (!boundary && now - lastWriteAt.current < 5000) return;
    lastKey.current = key;
    lastWriteAt.current = now;
    const rec = liveRec.current;
    writeLastPlayback({ surah: rec.surah, ayah: rec.ayah, reciter: rec.reciter, seconds: rec.seconds, duration: rec.duration, done: false });
  }, [audio.currentSurah, audio.currentAyah, audio.progress, audio.duration, audio.audioState, audio.failure, reciter]);

  // Сура заиграла — пусть сразу и скачивается (lib/playDownload.ts).
  // Именно «заиграла», а не «выбрана»: при загрузке потока или отказе сети
  // качать нечего и незачем.
  useEffect(() => {
    if (audio.audioState === 'playing' && audio.currentSurah) {
      downloadWhilePlaying(reciter, audio.currentSurah);
    }
  }, [audio.audioState, audio.currentSurah, reciter]);

  // Свежий хук под стабильными действиями: сами функции `useAyahAudio`
  // меняют ссылку при каждом обновлении состояния, и без этого объект
  // действий перестал бы быть неизменным.
  const live = useRef(audio);
  live.current = audio;

  /**
   * Смена чтеца на ходу перезапускает текущий аят новым голосом.
   *
   * 🔴 Без этого подпись и голос расходились: в полоске и на экране плеера
   * сразу появлялось новое имя, а звучал прежний чтец до конца аята. Человек
   * видел одно, слышал другое — и это тот же класс ошибки, что «показано не
   * то, что звучит».
   *
   * Перезапуск делается эффектом, а не прямо в `setReciter`: там состояние
   * ещё не применилось, и хук взял бы прежнего чтеца.
   */
  const prevReciter = useRef(reciter);
  useEffect(() => {
    if (prevReciter.current === reciter) return;
    const previous = prevReciter.current;
    prevReciter.current = reciter;
    const a = live.current;
    // Плашка «у этого чтеца нет записи» относится к прежнему чтецу. Если у
    // нового сура есть, она стала неправдой — снимаем.
    if (a.failure?.unavailable && reciterHasSurah(reciter, a.failure.surah)) {
      a.dismissFailure();
    }
    // 🔴 Смена режима перемотки на паузе — сессия закрывается.
    //
    // Очередь и звучащий элемент принадлежат прежнему чтецу, а кнопки и
    // подсветка уже следуют новому. Пауза у Ясира на 50-м аяте плюс выбор
    // чтеца без границ аятов давали бы «±10 с» по чужой записи с поаятной
    // очередью; обратный случай — очередь из одного «аята» у обычного чтеца,
    // где «следующий аят» не делает ничего. Возобновлять такую смесь нечем,
    // честнее остановить: следующий запуск начнётся уже новым голосом.
    if (a.audioState === 'paused'
      && (usesTimelineSeek(previous) !== usesTimelineSeek(reciter) || soleSurah(previous) || soleSurah(reciter))) {
      a.stopAll();
      return;
    }
    if (a.audioState !== 'playing' && a.audioState !== 'loading') return;
    if (!a.currentSurah || !a.currentAyah) return;
    const only = soleSurah(reciter);
    if (only && only !== a.currentSurah) {
      a.playFrom(only, 1, SURAH_BY_NUMBER[only].ayahs, 'surah');
      return;
    }
    const meta = SURAH_BY_NUMBER[a.currentSurah];
    a.playFrom(a.currentSurah, a.currentAyah, meta?.ayahs ?? 9999, a.currentMode());
  }, [reciter]);

  /**
   * Кнопки на заблокированном экране и в пункте управления.
   *
   * 🔴 Их НЕ БЫЛО ВООБЩЕ. Модуль `mediaSession.ts` умеет их привязывать с
   * самого начала, но `bindMediaSessionHandlers` не вызывался ни из одного
   * места — я проверил поиском по всему `src`. Поэтому карточка «сейчас
   * играет» на замке появлялась (её рисует система, раз звучит аудио), а
   * кнопки были мертвы: нажать паузу или перейти к следующему аяту с
   * заблокированного телефона было невозможно. Владелец 09.09.2026 описал
   * это дословно: «им невозможно управлять».
   *
   * Привязка живёт здесь, а не в экране: экраны монтируются и исчезают, а
   * звук продолжается — обработчики обязаны пережить любой переход.
   * Обращаемся через `live.current`, поэтому привязка одноразовая и не
   * пересоздаётся на каждом обновлении состояния.
   */
  //
  // У чтеца без границ аятов на замке перемотка по времени, как у
  // музыкального плеера: «±10 с» и ползунок. Перепривязка — по смене этого
  // признака, а не каждого чтеца.
  const podcastActive = usePodcastActive();
  useEffect(() => {
    const interrupt = () => live.current.stopAll();
    window.addEventListener('podcast-start', interrupt);
    return () => window.removeEventListener('podcast-start', interrupt);
  }, []);
  const timeline = usesTimelineSeek(reciter);
  useEffect(() => {
    if (podcastActive) {
      bindMediaSessionHandlers({
        onPlay: resumePodcast, onPause: pausePodcast,
        onNext: () => stepPodcast(1), onPrev: () => stepPodcast(-1),
        onSeekTo: seekPodcast, onSeekBackward: () => skipPodcast(-PODCAST_JUMP), onSeekForward: () => skipPodcast(PODCAST_JUMP),
      });
      return;
    }
    const step = TIMELINE_SEEK_STEP_SECONDS;
    bindMediaSessionHandlers({
      // Продолжаем с места паузы, а не с начала аята: это делает `resume`.
      onPlay: () => live.current.resume(),
      onPause: () => live.current.pause(),
      ...(timeline
        ? {
          onSeekTo: (sec: number) => live.current.seekTo(sec),
          onSeekBackward: (offset?: number) => live.current.seekBy(-(offset ?? step)),
          onSeekForward: (offset?: number) => live.current.seekBy(offset ?? step),
        }
        : {
          onPrev: () => live.current.prev(),
          onNext: () => live.current.next(),
        }),
    });
  }, [timeline, podcastActive]);

  const setReciter = useCallback((id: ReciterId) => {
    setReciterState(id);
    localStorage.setItem('reciter', id);
  }, []);

  const actions = useMemo<AudioActions>(() => ({
    handlePlay: (surah, ayah, lastAyah, startAt) => { stopPodcast(); live.current.handlePlay(surah, ayah, lastAyah, startAt); },
    playFrom: (surah, from, last, mode, startAt) => { stopPodcast(); live.current.playFrom(surah, from, last, mode, startAt); },
    playSurah: (surah, ayahCount) => { stopPodcast(); live.current.playFrom(surah, 1, ayahCount, 'surah'); },
    next: () => live.current.next(),
    prev: () => live.current.prev(),
    seekTo: (seconds) => live.current.seekTo(seconds),
    seekBy: (delta) => live.current.seekBy(delta),
    pause: () => live.current.pause(),
    resume: () => { stopPodcast(); live.current.resume(); },
    stopAll: () => live.current.stopAll(),
    cyclePlaybackRate: () => live.current.cyclePlaybackRate(),
    setAyahRepeat: (mode) => live.current.setAyahRepeat(mode),
    setSurahEnd: (mode) => live.current.setSurahEnd(mode),
    dismissFailure: () => live.current.dismissFailure(),
    currentMode: () => live.current.currentMode(),
    getRemainingSeconds: () => live.current.getRemainingSeconds(),
    setReciter,
  }), [setReciter]);

  const session = useMemo<AudioSession>(() => ({
    activeKey: audio.activeKey,
    audioState: audio.audioState,
    failure: audio.failure,
    playbackRate: audio.playbackRate,
    ayahRepeat: audio.ayahRepeat,
    surahEnd: audio.surahEnd,
    wholeSurah: audio.wholeSurah,
    currentSurah: audio.currentSurah,
    currentAyah: audio.currentAyah,
    reciter,
  }), [
    audio.activeKey, audio.audioState, audio.playbackRate, audio.ayahRepeat, audio.surahEnd, audio.wholeSurah, audio.failure,
    audio.currentSurah, audio.currentAyah, reciter,
  ]);

  const tick = useMemo<AudioTick>(() => ({
    progress: audio.progress,
    duration: audio.duration,
    currentWordPos: audio.currentWordPos,
  }), [audio.progress, audio.duration, audio.currentWordPos]);

  return (
    <AudioActionsContext.Provider value={actions}>
      <AudioSessionContext.Provider value={session}>
        <AudioTickContext.Provider value={tick}>
          {children}
        </AudioTickContext.Provider>
      </AudioSessionContext.Provider>
    </AudioActionsContext.Provider>
  );
}

/** Действия. Подписка на них НЕ вызывает перерисовок. */
export function useAudioActions(): AudioActions {
  const v = useContext(AudioActionsContext);
  if (!v) throw new Error('useAudioActions вызван вне AudioProvider');
  return v;
}

/**
 * Что звучит: сура, аят, состояние, скорость, чтец.
 *
 * Перерисовывает подписчика на границе аята, а не на каждом тике. Это то,
 * что нужно почти всем — спискам, полоске, экрану плеера.
 */
export function useAudioState(): AudioSession {
  const v = useContext(AudioSessionContext);
  if (!v) throw new Error('useAudioState вызван вне AudioProvider');
  return v;
}

/**
 * Прогресс и позиция слова.
 *
 * 🔴 Подписываться только там, где это правда нужно: полоса плеера и
 * караоке-подсветка. Значения меняются несколько раз в секунду, и лишний
 * подписчик означает перерисовку своего поддерева с той же частотой.
 */
export function useAudioTick(): AudioTick {
  const v = useContext(AudioTickContext);
  if (!v) throw new Error('useAudioTick вызван вне AudioProvider');
  return v;
}
