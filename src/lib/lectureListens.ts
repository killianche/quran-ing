import type { PlaybackTrack } from './iosPlayback';
import { useEffect, useSyncExternalStore } from 'react';
import { mediaRoot } from './podcastManifest';
import { credit, ListenMeter, moscowDay, type Counts, type ListenEvent, type Session } from './listenModel';

const url = new URL('/v1/listens', mediaRoot).href;
const key = 'lectures.listens.v1';
const id = /^[a-zA-Z0-9_-]{11}$/;
type Data = { pending: ListenEvent[]; sessions: Record<string, Session> };

function restore(): Data {
  try {
    const data: Data = JSON.parse(localStorage.getItem(key) || 'null');
    if (data && Array.isArray(data.pending) && data.sessions && typeof data.sessions === 'object') {
      const cutoff = moscowDay(Date.now() - 30 * 86400000);
      const pending = data.pending.filter(e => e && id.test(e.lesson) && /^[a-f0-9]{32}$/.test(e.event)
        && /^\d{4}-\d\d-\d\d$/.test(e.day) && e.day >= cutoff)
        .map(({lesson, day, event}) => ({lesson, day, event}));
      const sessions = Object.fromEntries(Object.entries(data.sessions).filter(([name,s]) =>
        id.test(name) && s && Number.isFinite(s.last) && Date.now() - s.last < 1800000 &&
        Number.isFinite(s.seconds) && s.seconds >= 0 && s.seconds <= 30));
      return { pending, sessions };
    }
  } catch { /* A broken cache must not affect playback. */ }
  return { pending: [], sessions: {} };
}
let data = restore();
let lastSaved = 0;
let enabled = true;
try { enabled = localStorage.getItem('lectures.countOff') !== '1'; } catch { enabled = false; }
function save() {
  lastSaved = Date.now();
  try { localStorage.setItem(key, JSON.stringify(data)); } catch { /* Keep the queue in memory. */ }
}
const meter = new ListenMeter();
let writing: AbortController | undefined;
function reset() {
  meter.reset();
  writing?.abort();
  data = { pending: [], sessions: {} };
  try { localStorage.removeItem(key); } catch { /* Storage unavailable. */ }
}
window.addEventListener('podcast-reset', reset);
export function countEnabled() { return enabled; }
export function setCountEnabled(active: boolean) {
  enabled = active;
  if (!active) reset();
  try { localStorage.setItem('lectures.countOff', active ? '0' : '1'); } catch { /* In-memory preference. */ }
}
export function breakListen() {
  meter.reset();
  if (enabled && Object.keys(data.sessions).length) save();
}

export function tickListen(lesson: string, audio: PlaybackTrack) {
  const seconds = meter.sample(performance.now(), audio.currentTime, audio.playbackRate,
    !audio.seeking && !audio.paused && !audio.muted && audio.volume > 0 && audio.readyState >= 2);
  if (!enabled || !seconds) return seconds;
  const now = Date.now();
  const { session, qualified } = credit(data.sessions[lesson], seconds, now);
  data.sessions[lesson] = session;
  if (qualified) {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    const event = Array.from(bytes,b => b.toString(16).padStart(2,'0')).join('');
    data.pending.push({lesson, day: moscowDay(now), event});
    save();
    void flush();
  } else if (now - lastSaved > 5000) save();
  return seconds;
}

type Snapshot = { counts?: Counts; unavailable?: boolean; day?: string };
let snapshot: Snapshot = {};
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
};
export function useListens() { return useSyncExternalStore(subscribe, () => snapshot); }
const options = { cache: 'no-store', redirect: 'error', credentials: 'omit', referrerPolicy: 'no-referrer' } as const;
let reading: AbortController | undefined;
async function refresh() {
  reading?.abort();
  const controller = reading = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(url, {...options, signal: controller.signal});
    if (!res.ok) throw Error();
    const { counts, day } = await res.json();
    if (reading !== controller) return;
    if (!counts || typeof counts !== 'object' || Array.isArray(counts) || !/^\d{4}-\d\d-\d\d$/.test(day)) throw Error();
    for (const [name, row] of Object.entries(counts as Counts)) {
      const values = [row.today, row.week, row.month, row.total];
      if (!id.test(name) || !values.every((n,i) => Number.isSafeInteger(n) && n >= (values[i-1] ?? 0))) throw Error();
    }
    snapshot = { counts, day };
  } catch {
    if (reading !== controller) return;
    snapshot = { ...snapshot, unavailable: true };
  } finally {
    clearTimeout(timeout);
    if (reading === controller) reading = undefined;
  }
  listeners.forEach(fn => fn());
}

async function flush() {
  if (!enabled || writing || !data.pending.length) return;
  let delivered = false;
  const controller = writing = new AbortController();
  try {
    // Reuse event IDs on retries, even after a restart or an interrupted response.
    for (let n = 0; n < 10 && data.pending.length && !controller.signal.aborted; n++) {
      const first = data.pending[0];
      const timeout = setTimeout(() => controller.abort(), 12000);
      try {
        const res = await fetch(url, { ...options, method: 'POST', signal: controller.signal,
          headers: {'Content-Type':'application/json'}, body: JSON.stringify(first) });
        if (first !== data.pending[0] || (!res.ok && ![409,422].includes(res.status))) break;
        delivered ||= res.ok;
        data.pending.shift();
        save();
      } finally { clearTimeout(timeout); }
    }
  } catch { /* Retry on reconnect, foreground or next polling cycle. */ }
  finally { writing = undefined; }
  if (delivered) void refresh();
}

export function useListenSync(visible: boolean) {
  useEffect(() => {
    function sync() {
      if (document.hidden) { if (enabled && Object.keys(data.sessions).length) save(); return; }
      void flush();
      if (visible) void refresh();
    }
    sync();
    const timer = setInterval(() => { if (visible || data.pending.length) sync(); }, 60000);
    window.addEventListener('online', sync);
    document.addEventListener('visibilitychange', sync);
    return () => {
      clearInterval(timer);
      window.removeEventListener('online', sync);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [visible]);
}
