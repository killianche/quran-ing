import { completed, useAzkarDay } from '../hooks/useAzkarDay';
import { loadTasbih } from '../lib/tasbih';
import { TasbihDial } from '../components/TasbihDial';
import '../styles/azkar.css';
import { useEffect, useId, useRef, useState } from 'react';
import type { Theme } from '../hooks/useTheme';
import { Appearance, ArrowRight, ChevronRight, ICON_SIZE } from '../components/icons';
import { ThemeSettings } from '../components/ReadingSettings';
import { LargeTitleHeader } from '../components/ScreenHeader';
import { TAB_BAR_SPACE } from '../components/TabBar';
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

/** Склонение слова «азкар». */
function azkarWord(n: number): string {
  const two = n % 100, one = n % 10;
  if (two >= 11 && two <= 14) return 'азкаров';
  if (one === 1) return 'азкар';
  if (one >= 2 && one <= 4) return 'азкара';
  return 'азкаров';
}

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
    <div style={{
      minHeight: '100dvh',
      maxWidth: 'min(100%, 720px)',
      margin: '0 auto',
      padding: `0 var(--space-margin) calc(${TAB_BAR_SPACE} + var(--space-cozy) + var(--mini-player-space, 0px) + env(safe-area-inset-bottom))`,
      boxSizing: 'border-box',
      display: 'flex',
      flexDirection: 'column',
      position: 'relative',
      zIndex: 1,
    }}>
      {themeOpen && (
        <ThemeSettings
          theme={theme}
          setTheme={setTheme}
          onClose={() => setThemeOpen(false)}
          anchorEl={themeBtnRef.current}
        />
      )}

      {/* Шапка — один в один с главной Корана. */}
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

      {error && <p role="alert">Не удалось загрузить азкары. {error}</p>}
      {!data && !error && <p role="status">Загружаем азкары…</p>}
      {total > 0 && (
        <div className="az-day">
          <strong>Сегодня</strong>
          <span>Прочитано {done} из {total}</span>
        </div>
      )}
      <div className="az-pair">
        {groups.map(g => {
          const evening = g.id === 'evening';
          const label = evening ? 'Вечерние' : g.id === 'morning' ? 'Утренние' : g.title_ru;
          return <button key={g.id} className="az-time" data-period={g.id}
            onClick={() => onOpenCategory(g.id, g.started && g.done < g.total)}>
            <Landscape evening={evening}/>
            <span className="az-time-name">{label}</span>
            <span>{g.started ? g.done + ' из ' + g.total : g.total + ' ' + azkarWord(g.total)}</span>
            <span className="az-track" aria-hidden><i style={{width: g.done / g.total * 100 + '%'}}/></span>
            <span className="az-action">
              {g.done === g.total ? 'Перечитать' : g.started ? 'Продолжить' : 'Начать'}
              <ArrowRight size={18}/>
            </span>
          </button>;
        })}
      </div>
      <button className="az-counter" onClick={onOpenTasbih}>
        <TasbihDial count={tasbih.count}/>
        <span><strong>Тасбих</strong>Счётчик зикра</span>
        <ChevronRight size={21}/>
      </button>
    </div>
  );
}

/** Два склона одной долины. Рисуем локально, в том числе без сети. */
function Landscape({ evening }: { evening: boolean }) {
  const id = useId();
  const colors = evening
    ? ['#101c44', '#536aa6', '#e19895', '#6c6388', '#434873', '#2c345d', '#141e3d']
    : ['#ee9c65', '#ffd793', '#ffefb6', '#eaac6e', '#c97853', '#8e5044', '#422d35'];
  return <svg width="100%" height="100%" aria-hidden>
    <defs>
      <linearGradient id={id} x2="0" y2="1">
        <stop stopColor={colors[0]}/><stop offset=".34" stopColor={colors[1]}/>
        <stop offset=".58" stopColor={colors[2]}/>
      </linearGradient>
      <radialGradient id={id+'glow'}>
        <stop stopColor="#fffcdd" stopOpacity=".7"/><stop offset="1" stopColor="#fff5bd" stopOpacity="0"/>
      </radialGradient>
    </defs>
    <rect width="100%" height="100%" fill={'url(#'+id+')'}/>
    <svg x="0" y="0" width="100%" height="54%" viewBox="0 0 180 208" fill="#fffee2">
      {evening ? <>
        {[[30,68],[63,37],[126,71],[147,118],[34,104],[93,18],[158,42],[52,149],[118,125],[15,28],[131,27],[88,134],[12,124]].map(([x,y],i) =>
          <path key={i} transform={'translate('+x+' '+y+') scale('+(i%3 ? .34 : .85)+')'} d="M0 -4 Q0 0 3 0 Q0 0 0 4 Q0 0 -3 0 Q0 0 0 -4"/>)}
        <circle cx="84" cy="91" r="56" fill={'url(#'+id+'glow)'} opacity=".3"/>
        <path d="M93 70a23 23 0 1 0 12 35 22 22 0 0 1-12-35"/>
      </> : <>
        <circle cx="99" cy="123" r="84" fill={'url(#'+id+'glow)'}/>
        <circle cx="99" cy="123" r="25"/>
        <path d="M39 73q5 0 8 4 3-6 11-7-7 3-10 10-4-5-9-7m23-14q4 0 6 2 2-4 8-5-5 2-7 7z" fill="#905336"/>
      </>}
    </svg>
    <svg width="100%" height="100%" viewBox="0 0 180 380" preserveAspectRatio="none">
    <g transform={evening ? 'translate(180 0) scale(-1 1)' : undefined}>
      <path fill={colors[3]} d="M0 120l24 15 11-2 30 16 15-4 22 11 32-27 8 1 16-14 22 11v120H0Z"/>
      <path fill={colors[4]} d="M0 140l18 5 24 16 21 1 31 11 33-10 22-18 31-9v110H0Z"/>
      <path fill={colors[5]} d="M0 211l30-14 35-4 32-9 35-4 48-20v105H0Z"/>
      <g fill={colors[6]}>
        <path d="M0 153l14 12 13 2 17 10 23 8 10 13 15 3 28 16 17 1 43-12v174H0Z"/>
        {[26,48,60].map((x,i)=><g key={x} transform={'translate('+x+' '+(i===0?122:151+i*3)+') scale('+(i===0?1:.65)+')'}>
          <path d="M-7 58 -4 9h8l3 49ZM-6 9l6-9 6 9Z"/>
          <path d="M-1 19v-4a1 1 0 0 1 2 0v4Z" fill="#ffe89e"/>
        </g>)}
      </g>
    </g>
    </svg>
  </svg>;
}
