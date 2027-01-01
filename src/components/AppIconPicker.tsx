import { useEffect, useState } from 'react';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { ALL_THEMES, THEME_LABELS } from '../hooks/useTheme';
import { Check } from './icons';
import './AppIconPicker.css';

type IconList = { primary: string; names: string[]; selected: string };
const icons = registerPlugin<{
  list(): Promise<IconList>;
  select(options: { name: string }): Promise<void>;
}>('AppIcons');

export function AppIconPicker() {
  const [catalog, setCatalog] = useState<IconList>();
  const [pending, setPending] = useState<string>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!Capacitor.isPluginAvailable('AppIcons')) return;
    let live = true;
    void icons.list().then(result => {
      if (live) setCatalog(result);
    }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, []);

  if (!catalog) return failed ? <p role="alert">Не удалось загрузить иконки приложения.</p> : null;
  const available = ALL_THEMES.filter(id => id !== 'saf' && catalog.names.includes(id));
  if (!available.length) return null;
  const choices = [
    { name: catalog.primary, label: THEME_LABELS.saf, src: '/icons/icon-180.png' },
    ...available.map(name => ({ name, label: THEME_LABELS[name], src: '/app-icons/' + name + '.png' })),
  ];
  if (catalog.names.includes('book')) {
    choices.push({ name: 'book', label: 'Книга', src: '/app-icons/book.png' });
  }

  async function select(name: string) {
    if (pending || name === catalog?.selected) return;
    setPending(name);
    setFailed(false);
    try {
      await icons.select({ name });
      setCatalog(await icons.list());
    } catch {
      setFailed(true);
    } finally {
      setPending(undefined);
    }
  }

  return (
    <section aria-labelledby="icon-picker-title">
      <h2 className="ink-caption" id="icon-picker-title">Иконка приложения</h2>
      <div className="ink-card">
        <div className="app-icons" aria-busy={Boolean(pending)}>
          {choices.map(({name, label, src}) => {
            const chosen = name === catalog.selected;
            return (
              <button key={name} type="button" aria-pressed={chosen}
                aria-disabled={Boolean(pending)} onClick={() => void select(name)}>
                <span className="app-icon-art">
                  <img src={src} width="64" height="64" alt="" />
                  {chosen && <span className="app-icon-check" aria-hidden><Check size={15} /></span>}
                </span>
                {label}
              </button>
            );
          })}
        </div>
        <p className="ink-hint" role="status">
          {failed ? 'Не удалось сменить иконку. Попробуйте ещё раз.'
            : pending ? 'Меняем иконку…'
            : 'Исходная иконка — «Ряды». Иконку можно менять отдельно от темы.'}
        </p>
      </div>
    </section>
  );
}
