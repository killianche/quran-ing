export type Answer = {
  id: number;
  question: string;
  topic: string;
  answer: string | null;
  signature: string | null;
  replies?: { answer: string; signature: string; voiceId?: number }[];
  published?: number;
  created?: number;
  taken?: number;
  closed?: number;
};

const api = (import.meta.env.VITE_QUESTIONS_URL ??
  'https://quraning-audio.98-159-103-13.sslip.io/questions/api').replace(/\/$/, '');
const storage = 'questions.inbox.v1';

export function randomId(bytes = 16) {
  return Array.from(crypto.getRandomValues(new Uint8Array(bytes)), n => n.toString(16).padStart(2,'0')).join('');
}

function key(create: boolean) {
  try {
    let saved = localStorage.getItem(storage);
    if (!saved && create) {
      saved = randomId(32);
      localStorage.setItem(storage, saved);
      if (localStorage.getItem(storage) !== saved) throw new Error();
    }
    return saved;
  } catch {
    throw new Error('Не удалось открыть хранилище устройства. Без него вы не получите ответ.');
  }
}

async function request<T>(path: string, token: string | null, body?: object): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(api + '/' + path, {
      method: body ? 'POST' : 'GET', credentials: 'omit', referrerPolicy: 'no-referrer',
      headers: { ...(token ? { 'X-Question-Key': token } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined, signal: controller.signal,
    });
    if (path === 'voice' && response.ok && response.headers.get('content-type')?.startsWith('audio/mpeg')) {
      return await response.blob() as T;
    }
    const result = await response.json().catch(() => null);
    if (response.status === 429) throw new Error(result?.error || 'Слишком много запросов. Попробуйте позже.');
    if (response.status === 422 || response.status === 409) throw new Error(result?.error || 'Проверьте вопрос.');
    if (!response.ok || !result) throw new Error('Сервис временно недоступен. Повторите позже.');
    return result;
  } catch (error) {
    if (error instanceof TypeError || controller.signal.aborted)
      throw new Error('Проверьте подключение и повторите попытку.');
    throw error;
  } finally {
    window.clearTimeout(timer);
  }
}

export const feed = () => request<{ items: Answer[]; topics: string[] }>('feed', null);

export async function inbox() {
  const token = key(false);
  return token ? (await request<{ items: Answer[] }>('mine',token)).items : [];
}

export async function ask(topic: string, text: string, requestId: string) {
  return request<{id:number}>('ask', key(true), { topic, text, requestId });
}

export function loadVoice(id: number, personal: boolean) {
  const token = personal ? key(false) : null;
  if (personal && !token) throw new Error('Откройте личный ответ на устройстве, с которого задали вопрос.');
  return request<Blob>('voice', token, { action: 'listen', id });
}
