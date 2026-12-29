'use strict';
// The standalone editor uses a server key. The packaged form exchanges a code for a short session.
export function mountAdmin(root, base, close) {
  const embedded = root !== document;
  const by = (id) => root.getElementById(id),
    form = by('editor'),
    f = form.elements;
  const names = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
  let auth = '',
    today = '',
    archive = false,
    current,
    preview,
    pending = false;
  let removePhoto = false, dirty = false;
  const thumbs = new Set();
  function clearThumbs() {
    for (const url of thumbs) URL.revokeObjectURL(url);
    thumbs.clear();
  }
  let expiry,
    disposed = false;
  const key = by('login').elements.key;
  if (embedded) {
    by('key-label').textContent = 'Код доступа';
    by('logout').hidden = false;
    by('logout').setAttribute('aria-label', 'Закрыть управление');
    key.inputMode = 'numeric';
    key.autocomplete = 'off';
    key.maxLength = 12;
    key.pattern = '(?:[0-9]{6}|[0-9]{8,12})';
    key.placeholder = '6 или 8–12 цифр';
  }
  function logout() {
    clearTimeout(expiry);
    clearThumbs();
    if (embedded && auth)
      void fetch(base + '/logout', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + auth },
        keepalive: true,
        redirect: 'error',
      }).catch(() => {});
    auth = '';
    displayPhoto();
  }
  const say = (text) => {
    by('message').textContent = text;
  };
  const show = (id) => {
    if (id !== 'journal') {
      clearThumbs();
      by('items').replaceChildren();
    }
    for (const name of ['login', 'journal', 'editor']) by(name).hidden = name !== id;
    const editing = id === 'editor';
    by('admin').dataset.screen = id;
    by('cancel').hidden = by('save').hidden = !editing;
    by('heading').textContent = editing ? (current ? 'Изменить лекцию' : 'Новая лекция') : 'Редактор афиши';
    by('logout').hidden = editing || (!embedded && id === 'login');
    by('logout').setAttribute('aria-label', id === 'login' ? 'Закрыть управление' : 'Выйти из редактора');
    if (id !== 'login') by('heading').focus({ preventScroll: true });
    else key.focus({ preventScroll: true });
    dirty = false;
    say('');
    if (embedded) root.host.scrollTop = 0;
    else window.scrollTo(0, 0);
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
    if (disposed) throw Error('Управление закрыто.');
    const controller = new AbortController();
    const limit = setTimeout(() => controller.abort(), 25000);
    let res;
    try {
      res = await fetch(base + '/' + path, {
        method: body ? 'POST' : 'GET',
        headers: {
          ...(auth ? { Authorization: 'Bearer ' + auth } : {}),
          ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
        cache: 'no-store',
        signal: controller.signal,
        redirect: 'error',
      });
    } catch {
      throw Error(
        body && path !== 'session'
          ? 'Ответ не получен. Проверьте список перед повторным сохранением.'
          : 'Не удалось связаться с сервером.',
      );
    } finally {
      clearTimeout(limit);
    }
    if (disposed) throw Error('Управление закрыто.');
    if (res.status === 401 && embedded && path !== 'session') {
      logout();
      show('login');
    }
    if (res.ok && path.startsWith('preview/')) return res.blob();
    if (!res.headers.get('content-type')?.includes('application/json'))
      throw Error('Сервер не ответил. Проверьте соединение.');
    const result = await res.json();
    if (!res.ok) throw Error(result.error || 'Не удалось загрузить афишу.');
    return result;
  }
  async function run(fn) {
    if (pending || disposed) return;
    pending = true;
    by('admin').setAttribute('aria-busy', 'true');
    say('');
    try {
      await fn();
    } catch (err) {
      if (!disposed) say(err.message);
    } finally {
      pending = false;
      if (!disposed) by('admin').removeAttribute('aria-busy');
    }
  }
  function displayPhoto(blob) {
    if (preview) URL.revokeObjectURL(preview);
    if (disposed) return;
    by('preview').hidden = !blob;
    by('formats').hidden = !!blob;
    by('drop-photo').hidden = !blob;
    by('poster-caption').textContent = blob ? 'Заменить фото' : 'Добавить фото';
    if (blob) {
      preview = URL.createObjectURL(blob);
      by('preview').src = preview;
    }
  }
  function confirmAction(question, action) {
    const box = by('confirmation');
    by('question').textContent = question;
    by('remove').textContent = action;
    return new Promise((resolve) => {
      box.onclose = () => resolve(box.returnValue === 'remove');
      by('keep').onclick = () => box.close('keep');
      by('remove').onclick = () => box.close('remove');
      box.returnValue = '';
      box.showModal();
    });
  }
  const symbols = {
    edit: 'M15 5l4 4M4 20l5-1L21 7a2.8 2.8 0 0 0-4-4L5 15Z',
    archive: 'M3 4h18v4H3zM5 8v12h14V8M10 12h4',
    trash: 'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7',
    date: 'M4 5h16v16H4zM4 10h16M8 3v4m8-4v4',
    pin: 'M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Zm-5 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  };
  function icon(name) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(svg.namespaceURI, 'path');
    path.setAttribute('d', symbols[name]);
    svg.append(path);
    return svg;
  }
  function node(tag, cls, text = '') {
    const el = document.createElement(tag);
    el.className = cls;
    el.textContent = text;
    return el;
  }
  function summaryLine(name, text) {
    const row = node('p', 'meta', text);
    row.prepend(icon(name));
    return row;
  }
  async function thumbnail(img, photo) {
    try {
      const blob = await api('preview/' + photo);
      if (!img.isConnected || disposed || !auth) return;
      const url = URL.createObjectURL(blob);
      thumbs.add(url);
      img.src = url;
    } catch {
      img.remove();
    }
  }
  async function list() {
    const data = await api('manage');
    today = data.today;
    show('journal');
    displayPhoto();
    clearThumbs();
    const box = by('items');
    box.replaceChildren();
    by('published').setAttribute('aria-pressed', String(!archive));
    by('archive').setAttribute('aria-pressed', String(archive));
    for (const e of data.events.filter((e) => (e.status === 'archived') === archive)) {
      const card = node('article', 'listing');
      const change = (status) =>
        run(async () => {
          await api('manage', { ...e, status });
          await list();
        });
      const active = e.status === 'active';
      const status = archive
        ? 'В архиве'
        : !active
          ? 'Выключено'
          : today < e.start
            ? 'Запланировано'
            : 'Включено';
      const top = node('div', 'visibility');
      if (!archive) {
        const toggle = button(status, () => change(active ? 'paused' : 'active'), 'toggle');
        toggle.setAttribute('role', 'switch');
        toggle.setAttribute('aria-label', 'Показ в афише · ' + e.title);
        toggle.setAttribute('aria-checked', String(active));
        top.append(toggle);
      } else top.append(node('span', '', status));
      top.append(node('small', '', 'До ' + format(shift(e.until, -1))));
      const info = node('div', 'headline'),
        text = node('div', 'title');
      text.append(node('h2', '', e.title));
      if (e.speaker) text.append(node('p', 'speaker', e.speaker));
      if (e.photo) {
        const img = node('img', 'thumbnail');
        img.alt = '';
        info.append(img);
        void thumbnail(img, e.photo);
      }
      info.append(text);
      const when = e.date
        ? format(e.date)
        : e.days.length
          ? e.days.map((n) => names[n - 1]).join(', ')
          : 'Дата уточняется';
      card.append(
        top,
        info,
        summaryLine(
          'date',
          [when, e.time === 'isha' ? 'После Иша-намаза' : e.time].filter(Boolean).join(' · '),
        ),
      );
      const place = [e.city, e.place || e.address].filter(Boolean).join(' · ');
      if (place) card.append(summaryLine('pin', place));
      const actions = node('div', 'actions');
      const editButton = button(
        archive ? 'Изменить и восстановить' : 'Изменить',
        () => run(() => edit(e)),
        'modify',
      );
      editButton.prepend(icon('edit'));
      actions.append(editButton);
      if (!archive) {
        const store = button('В архив', () => change('archived'), 'store');
        store.prepend(icon('archive'));
        actions.append(store);
      }
      const remove = button(
        '',
        () =>
          run(async () => {
            if (await confirmAction('Удалить «' + e.title + '»' + (e.photo ? ' вместе с фотографией?' : '?'), 'Удалить')) {
              await api('delete', { id: e.id, revision: e.revision });
              await list();
            }
          }),
        'danger',
      );
      remove.append(icon('trash'));
      remove.setAttribute('aria-label', 'Удалить · ' + e.title);
      actions.append(remove);
      card.append(actions);
      box.append(card);
    }
    if (!box.children.length)
      box.textContent = archive ? 'В архиве пока нет лекций.' : 'Объявлений пока нет.';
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
    f.date.value = e?.date || '';
    f.clock.value = e?.time === 'isha' ? 'isha' : 'exact';
    f.time.value = e && e.time !== 'isha' ? e.time : '';
    f.start.value = e?.start || today;
    f.duration.value = e ? '' : 'week';
    f.last.value = e ? shift(e.until, -1) : shift(today, 6);
    f.status.value = e?.status === 'paused' ? 'paused' : 'active';
    removePhoto = false;
    by('days').replaceChildren(
      ...names.map((name, i) => {
        const b = button(name, () => {
          dirty = true;
          b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true'));
        });
        b.setAttribute('aria-pressed', String(e ? e.days.includes(i + 1) : false));
        return b;
      }),
    );
    show('editor');
    adjust();
    if (e?.photo) {
      const original = await api('preview/' + e.photo);
      if (current === e && !removePhoto && !f.poster.files.length) displayPhoto(original);
    }
  }
  form.oninput = () => { dirty = true; };
  form.onchange = () => { dirty = true; adjust(); };
  function checkFile(file) {
    if (file.size > 8 * 1024 * 1024) throw Error('Выберите изображение до 8 МБ.');
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type))
      throw Error('Выберите JPEG, PNG или WebP.');
    const url = URL.createObjectURL(file);
    const im = new Image();
    im.src = url;
    return im
      .decode()
      .catch(() => {
        throw Error('Не удалось прочитать изображение.');
      })
      .then(() => {
        const { naturalWidth: w, naturalHeight: h } = im;

        if (w * h > 20000000) throw Error('Размер фотографии превышает 20 Мп.');
      })
      .finally(() => URL.revokeObjectURL(url));
  }
  by('drop-photo').onclick = () => {
    dirty = true;
    removePhoto = true;
    f.poster.value = '';
    displayPhoto();
    say('');
  };
  f.poster.onchange = async () => {
    const file = f.poster.files[0];
    if (!file) return;
    try {
      await checkFile(file);
      if (file === f.poster.files[0]) {
        removePhoto = false;
        displayPhoto(file);
        say('');
      }
    } catch (err) {
      if (file === f.poster.files[0]) {
        f.poster.value = '';
        displayPhoto();
        if (current?.photo && !removePhoto)
          run(async () => displayPhoto(await api('preview/' + current.photo)));
        if (!disposed) say(err.message);
      }
    }
  };
  by('login').onsubmit = (ev) => {
    ev.preventDefault();
    run(async () => {
      const value = key.value.trim();
      key.value = '';
      if (embedded) {
        const session = await api('session', { code: value });
        if (disposed) return;
        auth = session.token;
        expiry = setTimeout(() => {
          logout();
          close();
        }, session.expiresIn * 1000);
      } else auth = value;
      try { await list(); } catch (error) {
        if (!disposed) logout();
        throw error;
      }
    });
  };
  async function leaveForm(next) {
    if (!dirty || await confirmAction('Выйти без сохранения изменений?', 'Выйти')) await next();
  }
  by('logout').onclick = () => {
    if (!form.hidden) return run(() => leaveForm(list));
    if (embedded) close();
    else location.reload();
  };
  by('cancel').onclick = () => run(() => leaveForm(list));
  function selectArchive(next) {
    if (archive === next) return;
    run(async () => {
      archive = next;
      try { await list(); } catch (error) {
        archive = !next;
        throw error;
      }
    });
  }
  by('published').onclick = () => selectArchive(false);
  by('archive').onclick = () => selectArchive(true);
  by('create').onclick = () => run(() => edit());
  form.onsubmit = (ev) => {
    ev.preventDefault();
    run(async () => {
      const item = Object.fromEntries(new FormData(form));
      delete item.poster;
      item.removePhoto = removePhoto;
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
        await checkFile(file);
        item.image = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onerror = () => reject(Error('Не удалось прочитать файл.'));
          reader.onload = () => resolve(reader.result.split(',')[1]);
          reader.readAsDataURL(file);
        });
      }
      await api('manage', item);
      dirty = false;
      archive = item.status === 'archived';
      await list();
      say('Лекция сохранена');
    });
  };

  return () => {
    disposed = true;
    logout();
    key.value = '';
    root.replaceChildren();
  };
}
if (document.body.hasAttribute('data-standalone-afisha')) mountAdmin(document, '.');
