import { creditInterest } from './lectureInterests';
import { makeTrack, nativePlayback, stageRecording, type PlaybackTrack } from './iosPlayback';
import { breakListen, tickListen } from './lectureListens';
import { offline, readRecording, restoreFiles } from './podcastFiles';
import { useSyncExternalStore } from 'react';
import { FEED_ID } from './shortLectures';
import { getFeedMode } from './feedLists';
import { library } from './podcastLibrary';
import {
  endAction,
  podcastSpeed,
  nextPodcastSpeed,
  podcastMode,
  type EndMode,
  keyFor,
  playbackKey,
  position,
  type Journal,
  type Podcast,
} from './podcastModel';
import {
  clearMediaSessionMetadata,
  setMediaSessionMetadata,
  setMediaSessionPlaybackState,
  setMediaSessionPosition,
} from './mediaSession';

interface Saved {
  log: Journal;
  recent: Record<string, string>;
  active: string | null;
  lastLesson?: string;
  speed: number;
  seriesMode?: EndMode;
  singleMode?: EndMode;
}
const storage = 'podcasts.v1';
function load(): Saved {
  try {
    const data = JSON.parse(localStorage.getItem(storage) || 'null');
    if (data?.log && data?.recent) return { ...data, speed: podcastSpeed(data.speed) };
  } catch {
    /* Private mode or an interrupted write. */
  }
  return { log: {}, recent: {}, active: null, speed: 1 };
}
void restoreFiles().catch(() => {
  /* Streaming remains available. */
});
const saved = load();
function queue(key?: string | null) {
  const { podcasts } = library();
  const id = key?.split('/')[1];
  const course = podcasts.find(p => p.lessons.some(l => playbackKey(p, l) === key))
    ?? podcasts.find(p => p.lessons.some(l => l.id === id));
  return { course, index: course?.lessons.findIndex(l => l.id === id) ?? 0 };
}
const { course: restored, index: initialIndex } = queue(saved.active);
const initial = restored?.lessons[initialIndex];
let state = {
  showPodcasts: !!restored,
  preview: false,
  course: restored as Podcast | undefined,
  index: initialIndex,
  duration: initial?.seconds ?? 0,
  time: restored && initial ? position(saved.log[keyFor(restored, initial)], initial.seconds) : 0,
  playing: false,
  loading: false,
  error: '',
  speed: saved.speed,
  seriesMode: podcastMode(saved.seriesMode, false),
  singleMode: podcastMode(saved.singleMode, true),
  revision: 0,
};
const listeners = new Set<() => void>();
function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
function update(patch: Partial<typeof state>) {
  state = { ...state, ...patch };
  listeners.forEach((fn) => fn());
}
export function useJournalRevision() {
  return useSyncExternalStore(subscribe, () => state.revision);
}
export function usePodcast() {
  return useSyncExternalStore(subscribe, () => state);
}
export function usePodcastActive() {
  return useSyncExternalStore(subscribe, () => !!state.course && !state.preview);
}
// Browsing the other player must not steal playback or lock-screen controls.
export function usePodcastPage() {
  return useSyncExternalStore(subscribe, () => state.showPodcasts);
}
export function showPlayer(podcast: boolean) {
  if (!podcast || state.course) {
    update({ showPodcasts: podcast });
    return;
  }
  update({ ...lecturePreview(), showPodcasts: true });
}

// Read-only while the user peeks at a neighbouring page. No media session
// changes, even if the gesture is abandoned.
export function lecturePreview() {
  const last = saved.lastLesson;
  const { course = library().podcasts[0], index } = queue(last);
  if (!course) return undefined;
  const lesson = course.lessons[index];
  return {
    course,
    index,
    preview: true,
    duration: lesson.seconds,
    time: position(saved.log[keyFor(course, lesson)], lesson.seconds),
  };
}
export const journal = saved.log;
export const recent = saved.recent;
let element: PlaybackTrack | undefined;
let discardRecording: (() => void) | undefined;
let generation = 0;

let lastSaved = 0;
function save(done = false) {
  const p = state.course;
  // Feed sessions never replace the regular lesson, speed or its saved position.
  if (p?.id === FEED_ID) { lastSaved = Date.now(); return; }
  saved.speed = state.speed;
  saved.seriesMode = state.seriesMode;
  saved.singleMode = state.singleMode;
  if (p) {
    const key = keyFor(p, p.lessons[state.index]);
    const context = playbackKey(p, p.lessons[state.index]);
    saved.active = state.preview ? null : context;
    if (!state.preview) {
      saved.lastLesson = context;
      recent[p.id] = key;
    }
    journal[key] = { ...journal[key], seconds: state.time, done: done || !!journal[key]?.done };
  } else saved.active = null;
  lastSaved = Date.now();
  try {
    localStorage.setItem(storage, JSON.stringify(saved));
  } catch {
    /* Playback stays available. */
  }
}
function release() {
  breakListen();
  const old = element;
  element = undefined;
  if (!old) return;
  old.pause();
  if (old.src.startsWith('blob:')) URL.revokeObjectURL(old.src);
  old.removeAttribute('src');
  old.load();
  discardRecording?.();
  discardRecording = undefined;
}
export function stopPodcast() {
  if (!state.course) return;
  save();
  release();
  if (!state.preview) {
    clearMediaSessionMetadata();
    setMediaSessionPlaybackState('none');
  }
  update({
    showPodcasts: false,
    preview: false,
    course: undefined,
    playing: false,
    loading: false,
    error: '',
  });
  save();
}
export function pausePodcast() {
  if (state.preview || !state.course) return;
  if (element?.readyState) update({ time: element.currentTime });
  breakListen();
  element?.pause();
  update({ playing: false, loading: false });
  setMediaSessionPlaybackState('paused');
  save();
}
function fail(a: PlaybackTrack) {
  if (a !== element) return;
  pausePodcast();
  release();
  update({ error: 'Не удалось воспроизвести урок. Проверьте подключение и повторите.' });
}
export function openFeed(course: Podcast, index: number, start: number, leave: (id:string,time:number)=>void) {
  const previous = state;
  playLesson(course,index,start);
  return () => {
    if (state.course?.id !== FEED_ID) return;
    const lesson = state.course.lessons[state.index];
    const time = element?.readyState ? element.currentTime : state.time;
    leave(lesson.id, time >= state.duration ? 0 : time);
    release();
    clearMediaSessionMetadata();
    setMediaSessionPlaybackState('none');
    update({...previous, playing:false, loading:false, revision:state.revision + 1});
  };
}
export function playLesson(course: Podcast, index: number, start?: number) {
  loadLesson(course, index, start);
}

// Keep the same media element for automatic playback on iOS. Advancing a
// series in the background must not switch the visible player or stop Quran.
function loadLesson(course: Podcast, index: number, start?: number, continuing?: PlaybackTrack) {
  const lesson = course.lessons[index];
  if (!lesson) return;
  if (state.course) save();
  if (!continuing) {
    release();
    window.dispatchEvent(new Event('podcast-start'));
  } else if (continuing.src.startsWith('blob:')) {
    URL.revokeObjectURL(continuing.src);
  }
  const seconds = start ?? position(journal[keyFor(course, lesson)], lesson.seconds);
  update({
    course,
    showPodcasts: continuing ? state.showPodcasts : true,
    preview: false,
    index,
    time: seconds,
    duration: lesson.seconds,
    playing: false,
    loading: true,
    error: '',
  });
  save();
  const a = continuing ?? makeTrack(true);
  element = a;
  discardRecording?.();
  discardRecording = undefined;
  const ticket = ++generation;
  const current = () => a === element && ticket === generation;
  a.onloadedmetadata = () => {
    if (!current()) return;
    if (Number.isFinite(a.duration) && a.duration > 0) update({ duration: a.duration });
    if (!nativePlayback && state.time > 0) a.currentTime = Math.min(state.time, state.duration);
    a.playbackRate = state.speed;
  };
  const sample = () => {
    if (!current() || !state.playing || state.loading) return;
    const seconds = tickListen(lesson.id, a);
    if (!continuing) creditInterest(lesson.id, seconds);
  };
  a.onseeking = () => { if (current()) breakListen(); };
  a.onratechange = a.onvolumechange = () => {
    if (current()) { breakListen(); sample(); }
  };
  a.onplaying = () => {
    if (!current()) return;
    update({ playing: true, loading: false });
    sample();
    setMediaSessionPlaybackState('playing');
  };
  a.onpause = () => {
    if (current() && !a.ended && a.paused) pausePodcast();
  };
  a.onseeked = () => {
    if (!current()) return;
    breakListen();
    if (a.paused) update({ loading: false });
    else sample();
  };
  a.onwaiting = () => {
    if (current() && !a.paused) {
      breakListen();
      update({ loading: true });
    }
  };
  a.ontimeupdate = () => {
    if (!current() || !a.readyState) return;
    sample();
    update({ time: a.currentTime });
    if (Date.now() - lastSaved > 4000) {
      save();
      setMediaSessionPosition(state.time, state.duration, state.speed);
    }
  };
  a.onended = () => {
    if (!current()) return;
    breakListen();
    // WebKit can resume after a seek and reach the end while still reporting
    // "waiting". An explicit pause clears both flags and must not advance.
    const action =
      state.playing || state.loading
        ? endAction(course.id === FEED_ID ? getFeedMode() : course.single ? state.singleMode : state.seriesMode, index, course.lessons.length)
        : 'stop';
    update({ playing: false, loading: false, time: state.duration });
    if (!continuing) creditInterest(lesson.id, 0, true, state.duration);
    save(true);
    update({ revision: state.revision + 1 });
    if (action === 'next') {
      loadLesson(course, index + 1, 0, a);
    } else if (action === 'repeat') {
      a.currentTime = 0;
      update({ time: 0, loading: true });
      save();
      setMediaSessionPosition(0, state.duration, state.speed);
      void a.play().catch((err) => {
        if (err.name !== 'AbortError') fail(a);
      });
    } else {
      setMediaSessionPlaybackState('paused');
    }
  };
  a.onerror = () => fail(a);

  setMediaSessionMetadata({
    title: lesson.title,
    artist: lesson.author,
    album: course.title,
    artworkUrl: new URL(lesson.cover, location.href).href,
  });
  async function startAudio(blob?: Blob) {
    if (!current()) return;
    const staged = blob && nativePlayback ? await stageRecording(blob, current).catch(() => undefined) : undefined;
    if (!current()) {
      staged?.dispose();
      return;
    }
    discardRecording = staged?.dispose;
    a.src = staged?.uri ?? (blob && !nativePlayback ? URL.createObjectURL(blob) : lesson.src);
    if (nativePlayback) a.currentTime = state.time;
    a.defaultPlaybackRate = a.playbackRate = state.speed;
    if (!state.loading) return;
    void a.play().catch((err) => {
      if (err.name !== 'AbortError') fail(a);
    });
  }
  if (offline(lesson)) void readRecording(lesson).then(startAudio, () => startAudio());
  else void startAudio();
}
export function resumePodcast() {
  const a = element;
  if (!state.course) return;
  if (!a || !a.src || a.ended) {
    playLesson(state.course, state.index, state.time >= state.duration ? 0 : state.time);
    return;
  }
  void a.play().catch((err) => {
    if (err.name !== 'AbortError') fail(a);
  });
}
export function togglePodcast() {
  if (state.playing || state.loading) pausePodcast();
  else resumePodcast();
}
export function stepPodcast(delta: number) {
  if (state.course) playLesson(state.course, state.index + delta, state.course.id === FEED_ID ? 0 : undefined);
}
export function seekPodcast(seconds: number) {
  if (!state.course || !Number.isFinite(seconds)) return;
  const time = Math.min(state.duration, Math.max(0, seconds));
  breakListen();
  if (element?.readyState) element.currentTime = time;
  update({ time });
  save();
  if (!state.preview) setMediaSessionPosition(time, state.duration, state.speed);
}
export function skipPodcast(delta: number) {
  seekPodcast(state.time + delta);
}
export function cyclePodcastSpeed() {
  const speed = nextPodcastSpeed(state.speed);
  if (element) element.defaultPlaybackRate = element.playbackRate = speed;
  if (state.course && !state.preview) setMediaSessionPosition(state.time, state.duration, speed);
  update({ speed });
  save();
}
export function setPodcastMode(mode: EndMode) {
  if (state.course?.single) update({ singleMode: podcastMode(mode, true) });
  else update({ seriesMode: mode });
  save();
}
export function markPodcast() {
  if (!state.course) return;
  save();
  const entry = journal[keyFor(state.course, state.course.lessons[state.index])];
  entry.bookmark = entry.bookmark === undefined ? state.time : undefined;
  save();
  update({ revision: state.revision + 1 });
}
window.addEventListener('podcast-reset', () => {
  stopPodcast();
  saved.lastLesson = undefined;
  Object.keys(journal).forEach((key) => delete journal[key]);
  Object.keys(recent).forEach((key) => delete recent[key]);
  update({ speed: 1, seriesMode: 'next', singleMode: 'stop', revision: state.revision + 1 });
});
window.addEventListener('pagehide', () => {
  if (state.course) save();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && state.course) save();
});

// Keep the catalog subscribed only to identity, not the media clock.
export function useCurrentLessonId() {
  return useSyncExternalStore(subscribe, () =>
    state.preview ? undefined : state.course?.lessons[state.index]?.id,
  );
}

// A replay remains pinned even when the lesson was completed in an earlier session.
export function useLessonFinished() {
  return useSyncExternalStore(subscribe, () => {
    const p = state.course;
    return !!p && !state.playing && !state.loading && (state.time === 0 || state.time >= state.duration)
      && !!journal[keyFor(p, p.lessons[state.index])]?.done;
  });
}

export function useRecordingTime(p: Podcast, index: number) {
  return useSyncExternalStore(subscribe, () =>
    !state.preview && p.lessons[index].id === state.course?.lessons[state.index].id ? state.time : undefined,
  );
}
export function playingRecording(p: Podcast, index: number) {
  return p.lessons[index].id === state.course?.lessons[state.index].id && (state.playing || state.loading);
}
