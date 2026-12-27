'use strict';
const by = (id) => document.getElementById(id),
  form = by('editor'),
  f = form.elements;
const names = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
let auth = '',
  today = '',
  archive = false,
  current,
  preview,
  pending = false;
const say = (text) => {
  by('message').textContent = text;
};
const show = (id) => {
  for (const name of ['login', 'journal', 'editor']) by(name).hidden = name !== id;
  by('logout').hidden = id === 'login';
  say('');
  window.scrollTo(0, 0);
};
const shift = (day, n) => new Date(Date.parse(day) + 86400000 * n).toISOString().slice(0, 10);
const format = (day) => new Date(day).toLocaleDateString('ru-RU', { timeZone: 'UTC' });
function button(text, run, kind = '') {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = text;
  b.onclick = run;
  b.className = kind;
  return b;
}
async function api(path, body) {
  const res = await fetch('./' + path, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: 'Bearer ' + auth, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
    signal: AbortSignal.timeout(25000),
  });
  if (res.ok && path.startsWith('preview/')) return res.blob();
  if (!res.headers.get("content-type")?.includes("application/json")) throw Error("Сервер не ответил. Проверьте соединение.");
  const result = await res.json();
  if (!res.ok) throw Error(result.error || 'Не удалось загрузить афишу.');
  return result;
}
async function run(fn) {
  if (pending) return;
  pending = true;
  say('');
  try {
    await fn();
  } catch (err) {
    say(err.message);
  } finally {
    pending = false;
  }
}
function displayPhoto(blob) {
  if (preview) URL.revokeObjectURL(preview);
  by('preview').hidden = !blob;
  if (blob) {
    preview = URL.createObjectURL(blob);
    by('preview').src = preview;
  }
}
async function list() {
  const data = await api('manage');
  today = data.today;
  show('journal');
  displayPhoto();
  const box = by('items');
  box.replaceChildren();
  by('archive').textContent = archive ? 'К списку' : 'Архив';
  by('archive').setAttribute('aria-pressed', String(archive));
  for (const e of data.events.filter((e) => (e.status === 'archived') === archive)) {
    const card = document.createElement('article'),
      caption = document.createElement('h2'),
      meta = document.createElement('p'),
      actions = document.createElement('div');
    caption.textContent = e.title;
    const status =
      e.status === 'paused'
        ? 'Выключено'
        : archive
          ? 'В архиве'
          : today < e.start
            ? 'Запланировано'
            : 'Включено';
    meta.textContent = [
      status,
      e.speaker,
      e.city,
      e.date ? format(e.date) : e.days.map((n) => names[n - 1]).join(', '),
      e.time === 'isha' ? 'После Иша-намаза' : e.time,
      'Показ до ' + format(shift(e.until, -1)) + ' включительно',
    ].join(' · ');
    const change = (status) =>
      run(async () => {
        await api('manage', { ...e, status });
        await list();
      });
    actions.append(button(archive ? 'Изменить и восстановить' : 'Изменить', () => run(() => edit(e))));
    if (!archive)
      actions.append(
        button(e.status === 'active' ? 'Отключить' : 'Включить', () =>
          change(e.status === 'active' ? 'paused' : 'active'),
        ),
        button('В архив', () => change('archived')),
      );
    actions.append(
      button(
        'Удалить',
        () =>
          run(async () => {
            if (confirm('Удалить «' + e.title + '» вместе с фотографией?')) {
              await api('delete', { id: e.id, revision: e.revision });
              await list();
            }
          }),
        'danger',
      ),
    );
    card.append(caption, meta, actions);
    box.append(card);
  }
  if (!box.children.length) box.textContent = archive ? 'В архиве пока нет лекций.' : 'Объявлений пока нет.';
}
function adjust() {
  function visible(id, yes) {
    const group = by(id);
    group.hidden = !yes;
    group.querySelectorAll('input').forEach((el) => (el.disabled = !yes));
  }
  visible('weekly', f.frequency.value === 'week');
  visible('once', f.frequency.value === 'once');
  visible('exact', f.clock.value === 'exact');
  visible('last', !f.duration.value);
  const d = f.start.value,
    p = f.duration.value;
  let last = f.last.value;
  if (d && p) {
    if (p === 'week') last = shift(d, 6);
    else {
      const t = new Date(d),
        m = t.getUTCMonth() + (p === 'month' ? 1 : 3),
        y = t.getUTCFullYear();
      const end = Math.min(t.getUTCDate(), new Date(Date.UTC(y, m + 1, 0)).getUTCDate());
      last = shift(new Date(Date.UTC(y, m, end)).toISOString().slice(0, 10), -1);
    }
  }
  by('range').textContent = d && last ? 'В архив с ' + format(shift(last, 1)) + ' в 00:00 по Москве.' : '';
}
async function edit(e) {
  form.reset();
  current = e;
  displayPhoto();
  if (e)
    for (const k of ['title', 'speaker', 'place', 'city', 'address', 'topic', 'description', 'start'])
      f[k].value = e[k];
  f.frequency.value = e?.days.length ? 'week' : 'once';
  f.date.value = e?.date || today;
  f.clock.value = e?.time === 'isha' ? 'isha' : 'exact';
  f.time.value = e && e.time !== 'isha' ? e.time : '17:00';
  f.start.value = e?.start || today;
  f.duration.value = e ? '' : 'week';
  f.last.value = e ? shift(e.until, -1) : shift(today, 6);
  f.status.value = e?.status === 'paused' ? 'paused' : 'active';
  f.poster.required = !e;
  by('days').replaceChildren(
    ...names.map((name, i) => {
      const b = button(name, () =>
        b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true')),
      );
      b.setAttribute('aria-pressed', String(e ? e.days.includes(i + 1) : false));
      return b;
    }),
  );
  show('editor');
  adjust();
  if (e) displayPhoto(await api('preview/' + e.photo));
}
form.onchange = adjust;
f.poster.onchange = () => displayPhoto(f.poster.files[0]);
by('login').onsubmit = (ev) => {
  ev.preventDefault();
  auth = by('login').elements.key.value.trim();
  run(async () => {
    await list();
    by('login').reset();
  });
};
by('logout').onclick = () => location.reload();
by('cancel').onclick = () => run(list);
by('archive').onclick = () =>
  run(async () => {
    archive = !archive;
    await list();
  });
by('create').onclick = () => run(() => edit());
form.onsubmit = (ev) => {
  ev.preventDefault();
  run(async () => {
    const item = Object.fromEntries(new FormData(form));
    delete item.poster;
    if (current) {
      item.id = current.id;
      item.revision = current.revision;
    }
    item.days = [];
    if (item.frequency === 'week') {
      item.date = '';
      item.days = Array.from(by('days').children).flatMap((b, i) =>
        b.getAttribute('aria-pressed') === 'true' ? [i + 1] : [],
      );
      if (!item.days.length) throw Error('Выберите хотя бы один день недели.');
    }
    if (!item.duration) {
      item.until = shift(item.last, 1);
      if (item.status === 'active' && item.until <= today)
        throw Error('Для восстановления укажите новый срок показа.');
    }
    if (item.clock === 'isha') item.time = 'isha';
    const file = f.poster.files[0];
    if (file) {
      if (file.size > 8 * 1024 * 1024) throw Error('Выберите изображение до 8 МБ.');
      item.image = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(Error('Не удалось прочитать файл.'));
        reader.onload = () => resolve(reader.result.split(',')[1]);
        reader.readAsDataURL(file);
      });
    }
    await api('manage', item);
    archive = item.status === 'archived';
    await list();
    say('Лекция сохранена');
  });
};
