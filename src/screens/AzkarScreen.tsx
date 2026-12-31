import { completed, useAzkarDay } from '../hooks/useAzkarDay';
import { textileTheme } from '../lib/textile';
import { loadTasbih } from '../lib/tasbih';
import '../styles/azkar.css';
import { useEffect, useRef, useState } from 'react';
import type { Theme } from '../hooks/useTheme';
import { Appearance, ChevronRight, ICON_SIZE } from '../components/icons';
import { ThemeSettings } from '../components/ReadingSettings';
import { LargeTitleHeader } from '../components/ScreenHeader';
import { TAB_CONTENT_PADDING } from '../components/TabBar';
import type { TabFrame } from '../components/TabPager';
import { cachedAzkarData, loadAzkarData, type AzkarCategoryId, type AzkarData } from '../lib/azkar';

type Props = {
  /** false — вкладка припаркована под экраном «поверх» (App.tsx). */
  active?: boolean;
  /** Своя прокрутка вкладки и слой шапки (TabPager); null — первый кадр. */
  frame?: TabFrame | null;
  theme: Theme;
  setTheme: (t: Theme) => void;
  // onBack убран: возврат к Корану — это переключение вкладки в
  // нижней панели, отдельная ссылка в шапке была бы вторым путём.
  onOpenCategory: (category: AzkarCategoryId, resume?: boolean) => void;
  onOpenTasbih: () => void;
};

export function AzkarScreen({ theme, setTheme, onOpenCategory, onOpenTasbih, active = true, frame }: Props) {
  const [data, setData] = useState<AzkarData | null>(cachedAzkarData);
  const [error, setError] = useState<string | null>(null);
  const [themeOpen, setThemeOpen] = useState(false);
  // Попап — портал в body: у припаркованной вкладки он висел бы над лентой.
  useEffect(() => { if (!active) setThemeOpen(false); }, [active]);
  const themeBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let alive = true;
    loadAzkarData()
      .then(d => { if (alive) setData(d); })
      .catch(e => { if (alive) setError(e?.message ?? String(e)); });
    return () => { alive = false; };
  }, []);


  const { counts } = useAzkarDay();
  const [tasbih, setTasbih] = useState(loadTasbih);
  useEffect(() => { if (active) setTasbih(loadTasbih()); }, [active]);

  const groups = data?.categories.flatMap(cat => {
    const items = data.entries.filter(e => e.category === cat.id);
    if (!items.length) return [];
    const done = items.filter(e => completed(e, counts)).length;
    const started = items.some(e => counts[e.id] > 0);
    return [{ ...cat, total: items.length, done, started }];
  }) ?? [];
  const total = groups.reduce((sum, g) => sum + g.total, 0);
  const done = groups.reduce((sum, g) => sum + g.done, 0);

  return (
    <div className="az-home" style={{
      paddingBottom: `calc(${TAB_CONTENT_PADDING} + var(--space-cozy) + var(--mini-player-space, 0px))`,
    }}>
      {themeOpen && (
        <ThemeSettings
          theme={theme}
          setTheme={setTheme}
          onClose={() => setThemeOpen(false)}
          anchorEl={themeBtnRef.current}
        />
      )}

      <div className="az-hero">
        <div key={theme} className="az-panorama" aria-hidden>
          {textileTheme(theme) && total > 0 && (
            <svg className="az-thread" viewBox="-50 -50 100 100">
              {Array.from({ length: total }, (_, i) => (
                <circle key={i} cx="0" cy="-43" r="2.8"
                  transform={`rotate(${i * 360 / total})`}
                  fill={i < done ? 'var(--brand)' : 'var(--hairline-strong)'} />
              ))}
              <text y="1" textAnchor="middle" dominantBaseline="central" fill="var(--thread)"
                fontSize="28" className="display-serif">{Math.round(100 * done / total)}%</text>
            </svg>
          )}
        </div>
        <LargeTitleHeader
          active={active}
          frame={frame}
          title="Азкары"
          actions={[{
            key: 'theme', label: 'Оформление', ref: themeBtnRef, active: themeOpen,
            icon: <Appearance size={ICON_SIZE.md} />,
            onClick: () => setThemeOpen(v => !v),
          }]}
        />
      </div>
      <div className="az-menu">
        {error && <p role="alert">Не удалось загрузить азкары. {error}</p>}
        {!data && !error && <p role="status">Загружаем азкары…</p>}
        {total > 0 && (
          <div className="az-day">
            <strong>Сегодня</strong>
            <span><span className="az-sr">Прочитано </span>{done} из {total}</span>
            <div className="az-scale" aria-hidden>
              {Array.from({ length: total }, (_, i) => <i key={i} data-read={i < done} />)}
            </div>
          </div>
        )}
        {groups.map(g => {
          const label = g.id === 'evening' ? 'Вечерние' : g.id === 'morning' ? 'Утренние' : g.title_ru;
          const resume = g.started && g.done < g.total;
          return (
            <button key={g.id} className="az-time" data-period={g.id}
              onClick={() => onOpenCategory(g.id, resume)}>
              <AzkarIcon kind={g.id === 'evening' ? 'moon' : 'sun'} pixel={theme === 'pixels'}/>
              <strong>{label}</strong>
              <span className="az-value">{g.done} / {g.total}</span>
              <span className="az-sr">{resume ? 'Продолжить' : g.done ? 'Перечитать' : 'Начать'}</span>
              <ChevronRight size={21}/>
            </button>
          );
        })}
        <button className="az-counter" onClick={onOpenTasbih}>
          <AzkarIcon kind="beads" pixel={theme === 'pixels'}/>
          <strong>Тасбих</strong>
          <span className="az-value az-digits">{tasbih.count}</span>
          <ChevronRight size={21}/>
        </button>
      </div>
    </div>
  );
}

function AzkarIcon({ kind, pixel }: { kind: 'sun' | 'moon' | 'beads'; pixel: boolean }) {
  const steps = kind === 'sun' ? 8 : 12;
  return (
    <svg className="az-icon" data-kind={kind} viewBox="-12 -12 24 24" fill="currentColor" aria-hidden
      shapeRendering={pixel ? 'crispEdges' : undefined}>
      {kind === 'moon' ? (
        <path d={pixel
          ? 'M-2-10h6v2H0v4h-2v6h2v2h4v2h4V4h2v2H8v2H6v2H-4V8h-3V6h-2V3h-2v-6h2v-3h2v-2h5Z'
          : 'M2-10a10.2 10.2 0 1 0 8 14A9.2 9.2 0 0 1 2-10'}/>
      ) : <>
        {kind === 'sun' && (pixel
          ? <path d="M-3-7h6v2h2v2h2v6H5v2H3v2h-6V5h-2V3h-2v-6h2v-2h2Z"/>
          : <circle r="6.5"/>)}
        {Array.from({ length: steps }, (_, i) => {
          const a = i * Math.PI * 2 / steps;
          const r = kind === 'sun' ? 10 : 9;
          return pixel
            ? <rect key={i} x={Math.round(r * Math.cos(a)) - 1} y={Math.round(r * Math.sin(a)) - 1} width="2" height="2"/>
            : <g key={i} transform={'rotate(' + 360 * i / steps + ')'}>
                {kind === 'sun' ? <rect x="-1" y="-11.5" width="2" height="3.5" rx="1"/>
                  : <circle cy="-9" r={i === 6 ? 2.4 : 1.85}/>}
              </g>;
        })}
      </>}
    </svg>
  );
}
