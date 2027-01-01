/**
 * profile — имя пользователя и удаление своих данных.
 *
 * ── Почему имя локальное ──────────────────────────────────────────────
 *
 * У приложения нет ни сервера, ни авторизации: всё, что человек
 * настроил, лежит у него на устройстве.  Поэтому «имя пользователя»
 * здесь — подпись на этом устройстве, а не аккаунт: без входа, без
 * пароля, без синхронизации.  Экран говорит это прямым текстом, чтобы
 * никто не ждал, что его список дуа переедет на новый телефон.
 *
 * Настоящий аккаунт со входом — отдельная большая работа с бэкендом, и
 * начинать её без запроса нельзя.
 *
 * ── Почему удаление данных перечисляет ключи, а не чистит всё ──────────
 *
 * `localStorage.clear()` короче, но он молча унёс бы и то, что появится
 * в приложении завтра, включая чужие ключи, если их однажды добавит
 * библиотека.  Явный список — это ещё и документация: видно, что
 * приложение вообще о человеке помнит.
 *
 * Apple требует, чтобы данные можно было удалить (App Review 5.1.1).
 * Аккаунтов у нас нет, поэтому удалять нечего кроме локальных
 * настроек — но кнопка обязана быть и обязана работать честно.
 */

import type { Theme } from '../hooks/useTheme';

const BACKGROUNDS_KEY = 'profile.readingBackgrounds';
const FEEDBACK_KEY = 'profile.interfaceFeedback';

export function readFeedback() {
  try { return localStorage.getItem(FEEDBACK_KEY) !== 'off'; }
  catch { return true; }
}
export function setFeedback(enabled: boolean) {
  if (enabled) localStorage.removeItem(FEEDBACK_KEY);
  else localStorage.setItem(FEEDBACK_KEY, 'off');
  window.dispatchEvent(new Event(PROFILE_EVENT));
}

const NAME_KEY = 'profile.name';
const HIDDEN_TABS_KEY = 'profile.hiddenTabs';
export const PROFILE_EVENT = 'profile-changed';

/** Длиннее не нужно: имя показывается одной строкой. */
export const MAX_NAME_LENGTH = 40;

// Строка — стабильный снимок для useSyncExternalStore при изменении имени.
export function readTabPreference(): string | null {
  return localStorage.getItem(HIDDEN_TABS_KEY);
}

export function saveHiddenTabs(ids: readonly string[]) {
  localStorage.setItem(HIDDEN_TABS_KEY, JSON.stringify(ids));
  window.dispatchEvent(new Event(PROFILE_EVENT));
}

export function readUserName(): string {
  if (typeof window === 'undefined') return '';
  return (localStorage.getItem(NAME_KEY) ?? '').slice(0, MAX_NAME_LENGTH);
}

export function writeUserName(name: string) {
  if (typeof window === 'undefined') return;
  const trimmed = name.slice(0, MAX_NAME_LENGTH);
  if (trimmed.trim()) localStorage.setItem(NAME_KEY, trimmed);
  else localStorage.removeItem(NAME_KEY);
  window.dispatchEvent(new Event(PROFILE_EVENT));
}

// Храним только исключения из первого варианта, отдельно по темам.
function secondBackgrounds(): Set<string> {
  try {
    const ids = JSON.parse(localStorage.getItem(BACKGROUNDS_KEY) ?? '[]');
    return new Set(Array.isArray(ids) ? ids.filter(id => typeof id === 'string') : []);
  } catch {
    return new Set();
  }
}

export function readBackground(theme: Theme): 1 | 2 {
  return secondBackgrounds().has(theme) ? 2 : 1;
}

export function setBackground(theme: Theme, variant: 1 | 2) {
  const ids = secondBackgrounds();
  if (variant === 2) ids.add(theme);
  else ids.delete(theme);
  if (ids.size) localStorage.setItem(BACKGROUNDS_KEY, JSON.stringify([...ids]));
  else localStorage.removeItem(BACKGROUNDS_KEY);
  window.dispatchEvent(new Event(PROFILE_EVENT));
}

export function onProfileChange(fn: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(PROFILE_EVENT, fn);
  return () => window.removeEventListener(PROFILE_EVENT, fn);
}

/**
 * Всё, что приложение помнит о человеке.
 *
 * Список сгруппирован по смыслу, чтобы при добавлении новой настройки
 * было видно, куда её дописать.  Если что-то забыть — кнопка «удалить
 * мои данные» соврёт, а это хуже, чем её отсутствие.
 */
export const LOCAL_DATA_KEYS: readonly string[] = [
  // Кто я
  NAME_KEY, HIDDEN_TABS_KEY, BACKGROUNDS_KEY, FEEDBACK_KEY,
  // Что читал
  'recentReads', 'ayahBookmarks', 'ayahBookmarkTimes', 'bookmarks',
  // `mushaf.page` / `mushaf.font` — наследие: полноэкранного мусхафа в
  // Quran Ing нет, но установка поверх an-Nur (пока bundle ID общий)
  // принесёт эти ключи, и «удалить мои данные» обязано вычистить и их.
  'mushaf.page', 'mushaf.font',
  // Как читаю Коран
  'theme', 'reciter', 'arabicFont', 'ruFont', 'arabicScale', 'ruScale',
  // Что и где слушал (lib/lastPlayback.ts).
  'player.last',
  'podcasts.v1',
  'showArabic', 'showRu', 'fontScale', 'quran.feedMode',
  'showInh', 'inhFont', 'inhScale',
  // Азкары
  'azkar.showArabic', 'azkar.showRussian', 'azkar.showTranslit',
  'azkar.arabicFont', 'azkar.russianFont', 'azkar.translitFont',
  'azkar.arabicScale', 'azkar.russianScale', 'azkar.translitScale',
  'azkar.langTab',
  // `dua.*` — наследие: раздела «Дуа» в Quran Ing нет с 2026-10-04, но у
  // тестировщиков сборки 1 ключи остались в памяти телефона. Приложение их
  // не читает, а «удалить мои данные» обязано вычистить и их.
  'dua.list', 'dua.hidden', 'dua.hidden.v1',
  'dua.showArabic', 'dua.showRussian', 'dua.showTranslit',
  'dua.arabicFont', 'dua.russianFont', 'dua.translitFont',
  'dua.arabicScale', 'dua.russianScale', 'dua.translitScale',
  // Намаз и кибла
  'prayer.cities', 'prayer.activeCity', 'prayer.settings', 'place',
  'prayer.primary-source.v1', 'prayer.alarms.v1',
];

/**
 * Удалить всё локальное.  Возвращает, сколько записей реально было —
 * экрану есть что показать вместо молчания.
 */
export function wipeLocalData(): number {
  if (typeof window === 'undefined') return 0;
  window.dispatchEvent(new Event('podcast-reset'));
  let removed = 0;
  for (const key of LOCAL_DATA_KEYS) {
    if (localStorage.getItem(key) !== null) removed++;
    localStorage.removeItem(key);
  }
  window.dispatchEvent(new Event(PROFILE_EVENT));
  return removed;
}

/** Сколько записей о человеке лежит сейчас — для подписи под кнопкой. */
export function countLocalData(): number {
  if (typeof window === 'undefined') return 0;
  return LOCAL_DATA_KEYS.filter(k => localStorage.getItem(k) !== null).length;
}
