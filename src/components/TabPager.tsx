/** Корневые разделы переключаются только по команде приложения.
 *  Неактивные страницы за краем экрана сохраняют прокрутку и состояние.
 *  Жесты внутри страниц принадлежат их содержимому.
 */
import {
  Suspense,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { TabId } from './TabBar';
/** Через сколько после старта монтировать вкладки, где ещё не были, мс. */
const PREMOUNT_MS = 1500;
/**
 * Где живёт содержимое вкладки: её вертикальная прокрутка и слой для шапки
 * над ней. Экраны вкладок передают оба в LargeTitleHeader и меряют свою
 * прокрутку по `scroller`, а не по окну.
 */
export type TabFrame = { scroller: HTMLElement; headerHost: HTMLElement };

function prefersReducedMotion(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

/** Плавно, а при «Уменьшении движения» — сразу. */
function scrollBehavior(): ScrollBehavior {
  return prefersReducedMotion() ? 'instant' : 'smooth';
}

/**
 * Прокрутить вкладку к началу (двойной тап по «Корану» в нижнем меню).
 * Окно на вкладках не прокручивается — прокручивается страница.
 */
export function scrollTabToTop(id: TabId): void {
  document.querySelector<HTMLElement>(`[data-tab-scroller="${id}"]`)
    ?.scrollTo({ top: 0, behavior: scrollBehavior() });
}

export function TabPager({
  order,
  active,
  enabled,
  renderTab,
  fallback,
}: {
  /** Порядок вкладок — как в нижней панели, слева направо. */
  order: readonly TabId[];
  /** Принятая вкладка (App). */
  active: TabId;
  /** false — вкладки под экраном «поверх», запоминание прокрутки приостановлено. */
  enabled: boolean;
  renderTab: (id: TabId, isActive: boolean, frame: TabFrame | null) => ReactNode;
  /** Заглушка на время подгрузки чанка экрана. */
  fallback: ReactNode;
}) {
  const scrollerRefs = useRef<Partial<Record<TabId, HTMLDivElement | null>>>({});
  const hostRefs = useRef<Partial<Record<TabId, HTMLDivElement | null>>>({});
  const [mounted, setMounted] = useState<ReadonlySet<TabId>>(() => new Set([active]));
  const [frames, setFrames] = useState<Partial<Record<TabId, TabFrame>>>({});

  /** Прокрутка страниц — вернуть её, если под экраном «поверх» её что-то
   *  сбросило. Сейчас парковка — сдвиг за край (App, Shell) и прокрутку
   *  хранит; страховка — на случай возврата к скрытию (`display: none`
   *  сбрасывал её в 0, так было на iOS до 18 до 2026-10-05). */
  const savedTopRef = useRef<Partial<Record<TabId, number>>>({});
  useEffect(() => {
    if (mounted.has(active)) return;
    setMounted(prev => new Set([...prev, active]));
  }, [active, mounted]);

  useEffect(() => {
    // setTimeout, а не rAF/idle: в WKWebView нет requestIdleCallback, а rAF
    // не тикает в скрытой вкладке (CLAUDE.md, грабли № 5).
    const id = window.setTimeout(() => {
      setMounted(prev => (prev.size === order.length && order.every(id => prev.has(id)) ? prev : new Set(order)));
    }, PREMOUNT_MS);
    return () => window.clearTimeout(id);
  }, [order]);

  // Прокрутка и слой шапки каждой страницы — экранам. Ссылки появляются
  // после первого коммита; в этом же кадре (до отрисовки) отдаём их детям.
  useLayoutEffect(() => {
    const next: Partial<Record<TabId, TabFrame>> = {};
    let changed = false;
    for (const id of order) {
      const scroller = scrollerRefs.current[id];
      const headerHost = hostRefs.current[id];
      if (!scroller || !headerHost) continue;
      const prev = frames[id];
      next[id] = prev && prev.scroller === scroller && prev.headerHost === headerHost
        ? prev
        : { scroller, headerHost };
      if (next[id] !== prev) changed = true;
    }
    if (changed || Object.keys(frames).length !== Object.keys(next).length) setFrames(next);
  });

  // При первом чтении над списком появляется «Продолжить чтение».
  // Если список уже прокручен, сохраняем положение видимых строк, даже
  // когда над ними добавился новый блок. При нулевой прокрутке виден верх.
  const parkedAnchor = useRef<{ id: TabId; top: number } | null>(null);
  useLayoutEffect(() => {
    if (!enabled) {
      const el = scrollerRefs.current[active];
      const anchor = el?.querySelector<HTMLElement>('[data-tab-anchor]');
      parkedAnchor.current = el && anchor && el.scrollTop > 0 && el.scrollTop >= anchor.offsetTop
        ? { id: active, top: anchor.offsetTop } : null;
      return;
    }
    const parked = parkedAnchor.current;
    parkedAnchor.current = null;
    for (const id of order) {
      const el = scrollerRefs.current[id];
      let saved = savedTopRef.current[id];
      if (!el || saved == null) continue;
      if (parked?.id === id) {
        const anchor = el.querySelector<HTMLElement>('[data-tab-anchor]');
        if (anchor) saved += anchor.offsetTop - parked.top;
      }
      if (Math.abs(el.scrollTop - saved) > 1) el.scrollTop = saved;
      savedTopRef.current[id] = el.scrollTop;
    }
  }, [enabled, order, active]);

  return (
    <div
      data-tab-pager=""
      style={{ position: 'fixed', inset: 0, overflow: 'hidden' }}
    >
      {order.map(id => {
        const isActive = id === active;
        return (
          <div
            key={id}
            data-tab-page={id}
            // Признак скрытой вкладки: пауза анимаций плиток (index.css).
            data-tab-parked={isActive ? undefined : ''}
            // React 18 передаёт inert как строковый атрибут.
            aria-hidden={isActive ? undefined : true}
            {...(isActive ? {} : { inert: '' })}
            style={{
              position: 'absolute',
              inset: 0,
              transform: isActive ? undefined : 'translateX(-200%)',
            }}
          >
            <div
              ref={el => { scrollerRefs.current[id] = el; }}
              data-tab-scroller={id}
              onScroll={event => {
                if (enabled && isActive) savedTopRef.current[id] = event.currentTarget.scrollTop;
              }}
              style={{
                position: 'absolute',
                inset: 0,
                overflowX: 'hidden',
                overflowY: id === 'player' || id === 'feed' ? 'hidden' : 'auto',
                // Резинка страницы не передаётся окну.
                overscrollBehaviorY: 'contain',
                // Горизонтальный жест в корне не должен включать «назад» браузера.
                // Вложенная прокрутка фильтров остаётся самостоятельной.
                touchAction: 'pan-y pinch-zoom',
                WebkitOverflowScrolling: 'touch',
              }}
            >
              {(isActive || mounted.has(id)) && (
                // Своя граница на каждую вкладку: подгрузка чанка скрытой
                // вкладки не должна подменять заглушкой видимую.
                <Suspense fallback={fallback}>
                  {renderTab(id, isActive, frames[id] ?? null)}
                </Suspense>
              )}
            </div>
            {/* Слой шапки: над прокруткой страницы, на месте при вертикальной
                прокрутке. Касания
                пропускает — кнопки шапки включают их себе сами. */}
            <div
              ref={el => { hostRefs.current[id] = el; }}
              data-tab-header-host=""
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                right: 0,
                zIndex: 30,
                pointerEvents: 'none',
              }}
            />
          </div>
        );
      })}
    </div>
  );
}
