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
const sources = new Map<string, string>();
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
export function source(l: Lesson) {
  return sources.get(l.src) ?? l.src;
}

async function load(src: string) {
  const db = await open();
  const blob = await new Promise<Blob | undefined>((resolve, reject) => {
    const req = db.transaction('audio').objectStore('audio').get(src);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  if (blob && !sources.has(src)) {
    sources.set(src, URL.createObjectURL(blob));
    notify();
  }
}
export async function restoreFiles(lessons: Lesson[]) {
  for (const l of lessons) if (!offline(l)) await load(l.src);
}
export async function downloadLesson(l: Lesson) {
  if (offline(l)) return;
  const res = await fetch(l.src);
  if (!res.ok || res.status === 206) throw new Error('Incomplete response');
  const blob = await res.blob();
  if (blob.size !== l.bytes || blob.type.includes('text/html')) throw new Error('Expected audio');
  const db = await open();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('audio', 'readwrite');
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
    tx.objectStore('audio').put(blob, l.src);
  });
  await load(l.src);
}
export async function removeFile(l: Lesson) {
  const url = sources.get(l.src);
  if (!url) return;
  const db = await open();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('audio', 'readwrite');
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
    tx.objectStore('audio').delete(l.src);
  });
  URL.revokeObjectURL(url);
  sources.delete(l.src);
  notify();
}
