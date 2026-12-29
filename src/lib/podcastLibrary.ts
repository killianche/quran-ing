import { useEffect, useSyncExternalStore } from 'react';
import { lectures, podcasts as series } from '../content/podcasts';
import art from '../content/podcastArt.json';
import { buildCatalog, searchText, keyFor, type SearchButton, type Podcast } from './podcastModel';
import { catalogRoot, readManifest } from './podcastManifest';

const cacheKey = 'lectures.catalog.v1';
const bundled = buildCatalog(series, lectures);
const existingArt: Record<string, string> = art;
// Keep old history keys even if the owner moves a lecture to a different series.
const historyKeys = new Map(bundled.flatMap(p => p.lessons.map(l => [l.id, keyFor(p, l)] as const)));
function localCover(url: string) {
  return existingArt[url.slice(catalogRoot.length, -4)] ?? url;
}
function index(podcasts: Podcast[], revision = '', searchButtons: SearchButton[] = []) {
  const recordings = podcasts.flatMap(p =>
    p.lessons.map((l, index) => ({ p, l, index, text: searchText(p, l) })));
  return { podcasts, recordings, revision, searchButtons };
}
function decode(raw: string, revision: string) {
  const catalog = readManifest(raw);
  const podcasts = buildCatalog(catalog.series, catalog.lectures);
  for (const p of podcasts) {
    p.cover = localCover(p.cover);
    for (const l of p.lessons) {
      l.cover = localCover(l.cover);
      l.historyKey = historyKeys.get(l.id) ?? 'single:' + l.id + '/' + l.id;
    }
  }
  return index(podcasts, revision, catalog.searchButtons);
}
function restore() {
  try {
    const cached = localStorage.getItem(cacheKey);
    if (cached && /^[a-f0-9]{64}\n/.test(cached)) return decode(cached.slice(65), cached.slice(0, 64));
  } catch { /* Use the installed snapshot if storage is unavailable or corrupt. */ }
  return index(bundled);
}

let current = restore();
export const library = () => current;
const listeners = new Set<() => void>();
function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
export function useLibrary() {
  return useSyncExternalStore(subscribe, library);
}

let pending = false;
async function refresh() {
  if (pending || document.hidden) return;
  pending = true;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const get = async (path: string, limit: number) => {
      const response = await fetch(catalogRoot + path, {
        signal: controller.signal, credentials: 'omit', cache: 'no-store', redirect: 'error',
      });
      if (response.status !== 200 || Number(response.headers.get('content-length')) > limit)
        throw Error('Catalog unavailable');
      const raw = await response.text();
      if (raw.length > limit) throw Error('Oversized response');
      return raw;
    };
    const { revision } = JSON.parse(await get('latest.json?t=' + Date.now(), 256));
    if (typeof revision !== 'string' || !/^[a-f0-9]{64}$/.test(revision) || revision === current.revision) return;
    const raw = await get(revision + '.json', 2_000_000);
    // Older WKWebViews may not expose Web Crypto to a custom Capacitor origin.
    if (globalThis.crypto?.subtle) {
      const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
      if (Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, '0')).join('') !== revision) return;
    }
    const next = decode(raw, revision);
    try { localStorage.setItem(cacheKey, revision + '\n' + raw); } catch { /* Full: keep the old offline snapshot. */ }
    current = next;
    listeners.forEach(fn => fn());
  } catch { /* Offline, timeout or invalid data. Retry the next time the library becomes visible. */ }
  finally {
    clearTimeout(timeout);
    pending = false;
  }
}

export function useCatalogSync(visible: boolean) {
  useEffect(() => {
    void refresh();
    window.addEventListener('online', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.removeEventListener('online', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);
  useEffect(() => {
    if (!visible) return;
    void refresh();
    const timer = window.setInterval(refresh, 60000);
    return () => clearInterval(timer);
  }, [visible]);
}
