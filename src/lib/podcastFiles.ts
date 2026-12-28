import { useSyncExternalStore } from 'react';
import type { Lesson } from './podcastModel';

let database: Promise<IDBDatabase> | undefined;
function open() {
  return (database ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('podcast-files', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('audio');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }));
}
const sources = new Set<string>();
const listeners = new Set<() => void>();
let version = 0;
function notify() {
  version++;
  listeners.forEach((fn) => fn());
}
function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
export function useFiles() {
  useSyncExternalStore(subscribe, () => version);
}
export function offline(l: Lesson) {
  return l.src.startsWith('/') || sources.has(l.src);
}
// Read only the selected recording. Loading the entire library on launch
// would keep hundreds of megabytes allocated in the WebView.
export async function readRecording(l: Lesson) {
  const db = await open();
  const data = await new Promise<ArrayBuffer | Blob | undefined>((resolve, reject) => {
    const req = db.transaction('audio').objectStore('audio').get(l.src);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  if (!data) throw new Error('Recording missing');
  return new Blob([data], { type: 'audio/mp4' });
}
export async function restoreFiles(lessons: Lesson[]) {
  const db = await open();
  const keys = await new Promise<IDBValidKey[]>((resolve, reject) => {
    const req = db.transaction('audio').objectStore('audio').getAllKeys();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  for (const lesson of lessons) if (keys.includes(lesson.src)) sources.add(lesson.src);
  notify();
}
const pending = new Map<string, { percent: number; task: Promise<void> }>();
export const downloading = (lesson: Lesson) => pending.get(lesson.src)?.percent;

export function downloadLesson(l: Lesson): Promise<void> {
  if (offline(l)) return Promise.resolve();
  const existing = pending.get(l.src);
  if (existing) return existing.task;
  const task = storeLesson(l).finally(() => {
    pending.delete(l.src);
    notify();
  });
  pending.set(l.src, { percent: 0, task });
  notify();
  return task;
}

async function storeLesson(l: Lesson) {
  const res = await fetch(l.src);
  if (!res.ok || res.status === 206) throw new Error('Incomplete response');
  // WebKit can reject Blob writes to an ephemeral IndexedDB store.
  let bytes: ArrayBuffer;
  if (!res.body || !l.bytes) bytes = await res.arrayBuffer();
  else {
    const buffer = new Uint8Array(l.bytes);
    const reader = res.body.getReader();
    let offset = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (offset + value.length > buffer.length) {
        await reader.cancel();
        throw new Error('Unexpected recording size');
      }
      buffer.set(value, offset);
      offset += value.length;
      const entry = pending.get(l.src);
      const percent = Math.min(99, Math.floor(100 * offset / buffer.length));
      if (entry && percent !== entry.percent) { entry.percent = percent; notify(); }
    }
    if (offset !== l.bytes) throw new Error('Incomplete recording');
    bytes = buffer.buffer;
  }
  if (bytes.byteLength !== l.bytes || res.headers.get('content-type')?.includes('text/html'))
    throw new Error('Expected audio');
  const db = await open();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('audio', 'readwrite');
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
    tx.objectStore('audio').put(bytes, l.src);
  });
  sources.add(l.src);
  notify();
}
export async function removeFile(l: Lesson) {
  if (!sources.has(l.src)) return;
  const db = await open();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('audio', 'readwrite');
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
    tx.objectStore('audio').delete(l.src);
  });
  sources.delete(l.src);
  notify();
}
