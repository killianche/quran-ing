import { recentInterest, visit, type Interest, type Visit } from './lectureRecommendations';
import { moscowDay } from './listenModel';

const key = 'lectures.interests.v1';
type Profile = { history: Record<string, Interest>; visit?: Visit; hidden: string[] };
function load(): Profile {
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? 'null');
    const history = Object.fromEntries(Object.entries<Interest>(data.history).filter(([, entry]) =>
      recentInterest(entry, Date.now()) && entry.seconds >= 0 && Number.isFinite(entry.seconds) &&
      typeof entry.done === 'boolean'));
    const hidden = Array.isArray(data.hidden) ? data.hidden.filter((id: unknown) => typeof id === 'string') : [];
    return { history, hidden, visit: Number.isSafeInteger(data.visit?.days) ? data.visit : undefined };
  } catch { return { history: {}, hidden: [] }; }
}
let profile = load();
let lastWrite = 0;
function save() {
  lastWrite = Date.now();
  for (const [id, entry] of Object.entries(profile.history)) {
    if (!recentInterest(entry, lastWrite)) delete profile.history[id];
  }
  try { localStorage.setItem(key, JSON.stringify(profile)); } catch { /* In-memory only. */ }
}
window.addEventListener('podcast-reset', () => {
  profile = { history: {}, hidden: [] };
  try { localStorage.removeItem(key); } catch { /* Storage disabled. */ }
});
export function interests() { return profile; }
export function homeVisit() {
  const next = visit(profile.visit, moscowDay(Date.now()));
  if (next !== profile.visit) {
    profile.visit = next;
    save();
  }
  return next.days;
}
export function hideLecture(id: string, hide: boolean) {
  profile.hidden = profile.hidden.filter(x => x !== id);
  if (hide) profile.hidden.push(id);
  save();
  return profile.hidden;
}

// Only credit measured playback of a manually selected recording. An old resume
// position, a seek to the end or an automatic queue change is not a listening event.
export function creditInterest(id: string, seconds: number, finished = false, duration = Infinity) {
  if (!seconds && !finished) return;
  const at = Date.now();
  const old = profile.history[id];
  const prev = recentInterest(old, at) ? old : undefined;
  const total = Math.min(120, (prev?.seconds ?? 0) + seconds);
  const done = !!prev?.done || (finished && total >= Math.min(120, duration * 0.8));
  if (finished && !done) return;
  profile.history[id] = { at, seconds: total, done };
  if (finished || (total >= 120 && (prev?.seconds ?? 0) < 120) || at - lastWrite >= 5000) save();
}
