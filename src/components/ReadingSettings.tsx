import { GLASS_BLUR } from '../lib/glass';
import { InPlayer, reducedMotion } from './PlayerMode';
import { createContext, useContext, useLayoutEffect, useState, useRef, useEffect, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ALL_THEMES, THEME_LABELS, isLightTheme, type Theme } from '../hooks/useTheme';
import {
  AURORA_COLOURS, readAuroraPalette, writeAuroraPalette,
  type AuroraColourId, type AuroraVariant,
} from '../lib/cosmic';
import {
  LATIN_FONTS, ARABIC_FONTS, SCALE_OPTIONS, SCALE_FONT_PX,
  type LatinFontId, type ArabicFontId,
} from '../lib/typography';
import { reciterById, type ReciterId } from '../lib/reciters';
import {
  getAutoScroll, setAutoScrollPref,
  getHighlightEnabled, setHighlightEnabled,
  getHighlightColor, setHighlightColorPref,
  HIGHLIGHT_COLORS, type HighlightColor,
  getGlowPalette, setGlowPalettePref, type GlowPalette,
  AURORA_PALETTES, GLOW_PALETTES_ORDER,
} from '../lib/audioPrefs';
// Раньше тут sync-импортился весь 10-МБ QURAN_SEGMENTS только ради
// проверки `!!QURAN_SEGMENTS[reciter]`.  Заменено на сет-константу
// в reciters.ts — тот же sync-чек, ноль bundle-overhead.
import { RECITERS_WITH_SEGMENTS, usesWholeAyahHighlight } from '../lib/reciters';
import { reciterInitials, ReciterList } from './ReciterList';
import { ChevronDown, Close, ICON_SIZE, CheckCircle } from './icons';
import { OfflineAudioCard } from './OfflineAudioCard';
import { AudioSpinner } from './BottomDock';
import { INH_FONT_OPTIONS, INH_SOURCE_APP, INH_SOURCE_TITLE } from '../lib/inhTranslation';
import { suppressNativeTabBar } from '../lib/nativeTabBar';

type SheetPlacement = 'bottom-sheet' | 'top-popover';

/** Отступ нижней шторки от краёв экрана и её верхний радиус (см. ниже). */
const SHEET_INSET = 8;
const SHEET_RADIUS = 32;

/**
 * Узкий экран — телефон.  Граница 640 px: до неё «привязанная к кнопке
 * карточка» занимает почти весь экран и перестаёт быть карточкой.
 */
function useNarrowViewport(): boolean {
  const query = '(max-width: 639px)';
  const [narrow, setNarrow] = useState(
    () => typeof window !== 'undefined' && window.matchMedia(query).matches,
  );
  useEffect(() => {
    const mq = window.matchMedia(query);
    const update = () => setNarrow(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);
  return narrow;
}

const FinishSheetExit = createContext<(() => void) | null>(null);

// Keep the real panel (including its focus and history entry) until the
// transform finishes. Selection and playback are still immediate.
export function PlayerPanel({ show, children }: { show: boolean; children: ReactNode }) {
  const player = useContext(InPlayer);
  const [present, setPresent] = useState(show);
  const leaving = player && !show && present && !reducedMotion();
  useLayoutEffect(() => {
    if (!leaving) {
      setPresent(show);
      return;
    }
    // Safety net when the browser cancels the transition or the tab hides.
    const timeout = window.setTimeout(() => setPresent(false), 260);
    return () => window.clearTimeout(timeout);
  }, [show, leaving]);
  if (!show && !leaving) return null;
  return (
    <FinishSheetExit.Provider value={leaving ? () => setPresent(false) : null}>
      {children}
    </FinishSheetExit.Provider>
  );
}

export function SettingsSheet({
  onClose: closeNow,
  children,
  title,
  placement = 'bottom-sheet',
  anchorEl,
}: {
  onClose: () => void;
  children: ReactNode;
  /** Заголовок панели.  Раньше попап открывался вовсе без подписи, и
   *  единственным способом его закрыть был тап по невидимой подложке
   *  или повторный тап по той же кнопке в шапке — этого никто не
   *  угадывает.  Теперь у панели есть строка «название + ✕». */
  title?: string;
  /** 'bottom-sheet' (default) — full-width pull-up on the bottom edge.
   *  'top-popover' — anchored top-right under the chrome, narrow card.
   *   Use top-popover when the trigger lives in the header (palette icon)
   *   so the menu reads as belonging to that button rather than as a
   *   modal overlay. */
  placement?: SheetPlacement;
  /** When provided (top-popover only), the sheet anchors directly under
   *  this element instead of the default top:60px right:12px slot.
   *  Required for the picker screen, where the trigger lives mid-page in
   *  the search row, not in a sticky header. Captured once on mount;
   *  scroll/resize updates re-read the rect so the popover stays glued. */
  anchorEl?: HTMLElement | null;
}) {
  // Both placements share the same React-state-driven entrance animation;
  // bottom-sheet additionally supports swipe-down dismissal.
  const player = useContext(InPlayer);
  const finish = useContext(FinishSheetExit);
  const [leaving, setLeaving] = useState(false);
  const exit = finish ?? (leaving ? closeNow : null);
  const onClose = () => {
    if (player || reducedMotion()) closeNow();
    else setLeaving(true);
  };
  const latestClose = useRef(closeNow);
  latestClose.current = closeNow;
  useEffect(() => {
    if (!leaving) return;
    const timer = window.setTimeout(() => latestClose.current(), 255);
    return () => clearTimeout(timer);
  }, [leaving]);
  const [entered, setOpen] = useState(false);
  const open = entered && !exit;
  const [dragging, setDragging] = useState(false);
  const [dragY, setDragY]       = useState(0);
  const dragStartY              = useRef<number | null>(null);

  // На телефоне «привязанная к кнопке карточка» вырождается: панель
  // занимает почти весь экран, и закрыть её можно только крестиком или
  // тапом по узкой полоске подложки.  Системный «назад» тут не помогает
  // — WKWebView гасит edge-swipe, — поэтому на узком экране показываем
  // нижний шит: у него есть хваталка и привычный смах вниз.  На широком
  // карточка остаётся карточкой.
  const narrow = useNarrowViewport();
  const isBottom = placement === 'bottom-sheet' || narrow;

  useEffect(() => {
    // rAF so the first paint commits the offscreen position before we
    // flip to `open`, otherwise React batches and the slide animation
    // never plays.
    const id = requestAnimationFrame(() => setOpen(true));
    return () => cancelAnimationFrame(id);
  }, []);

  // Системный «назад» (edge-swipe на iOS, аппаратная кнопка на Android)
  // должен закрывать панель, а не уводить с экрана.  Кладём в историю
  // фиктивную запись и снимаем её при закрытии — так жест «назад»
  // тратится на попап, как и ожидает человек.
  //
  // Флаг closedByPop нужен, чтобы не вызвать history.back() второй раз
  // уже после того, как запись сняли самим жестом: иначе закрытие
  // попапа заодно уводило бы на предыдущий экран.
  const closedByPop = useRef(false);
  useEffect(() => {
    // StrictMode immediately cleans up the first effect. Only the live
    // instance should create a history entry or schedule a popstate.
    let disposed = false;
    let pushed = false;
    queueMicrotask(() => {
      if (disposed) return;
      history.pushState({ sheet: true }, '');
      pushed = true;
    });
    const onPop = () => { closedByPop.current = true; latestClose.current(); };
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
      disposed = true;
      if (pushed && !closedByPop.current && history.state?.sheet) history.back();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Системная панель вкладок iOS 26 лежит над веб-вью и закрыла бы низ
  // шторки — на время шторки она уходит (lib/nativeTabBar.ts).
  useEffect(() => suppressNativeTabBar(), []);

  // Esc — для десктопа и внешней клавиатуры.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Скорость последнего движения — чтобы короткий резкий смах закрывал
  // панель так же, как медленное протягивание на треть экрана.  Без
  // этого быстрый флик «не считается», и жест ощущается тугим.
  const lastMove = useRef<{ y: number; t: number } | null>(null);
  const velocity = useRef(0);

  const sheetRef = useRef<HTMLDivElement>(null);
  const backdrop = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const sheet = sheetRef.current!;
    const root = document.getElementById('root')!;
    const previous = document.activeElement as HTMLElement | null;
    const inert = root.inert;
    root.inert = true;
    root.setAttribute('inert', '');
    const selected = player ? sheet.querySelector<HTMLElement>('[aria-current=true],[aria-checked=true]') : null;
    (selected ?? sheet).focus({ preventScroll: true });
    if (selected) sheet.scrollTop = Math.max(0, selected.offsetTop - sheet.clientHeight / 2);
    return () => {
      root.inert = inert;
      if (!inert) root.removeAttribute('inert');
      previous?.focus({ preventScroll: true });
    };
  }, [player]);
  // dragY нужен и в обработчике конца жеста, и в нативном touchmove —
  // держим копию в ref, чтобы не пересоздавать слушатель на каждый кадр.
  const dragYRef = useRef(0);

  const resetDrag = () => {
    dragYRef.current = 0;
    dragStartY.current = null;
    lastMove.current = null;
    setDragging(false);
    setDragY(0);
  };
  const onTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!isBottom || exit || (e.target as Element).closest('input,select,textarea')) return;
    if (e.touches.length !== 1) return releaseDrag(true, e.timeStamp);
    if (e.currentTarget.scrollTop > 0) return;
    const y = e.touches[0].clientY;
    // Catch a panel during its entrance or its return from a short drag.
    const offset = player ? Math.max(0, new DOMMatrixReadOnly(getComputedStyle(e.currentTarget).transform).m42) : 0;
    dragYRef.current = offset;
    if (player) setDragY(offset);
    dragStartY.current = y - offset;
    lastMove.current = { y, t: e.timeStamp };
    velocity.current = 0;
    setDragging(true);
  };

  /**
   * touchmove вешаем вручную с `passive: false`.
   *
   * Почему не onTouchMove у React: React подписывается пассивно, а
   * панель — сама скролл-контейнер.  WebKit, увидев вертикальный жест,
   * решает, что это прокрутка (точнее — оверскролл, ведь мы уже
   * наверху), забирает касание себе и присылает touchcancel.  Смах
   * вниз просто не срабатывал: тапы внутри панели проходили, а
   * перетаскивание — нет.  Проверено на симуляторе.
   *
   * preventDefault на движении вниз оставляет жест нам.  Вверх не
   * перехватываем — там начинается обычная прокрутка содержимого.
   */
  useEffect(() => {
    const el = sheetRef.current;
    if (!el || !isBottom) return;

    const onMove = (e: TouchEvent) => {
      if (dragStartY.current == null || e.touches.length !== 1 || exit) return;
      const y = e.touches[0].clientY;
      const dy = y - dragStartY.current;

      if (dy <= 0) {
        // Палец пошёл вверх — отдаём жест прокрутке и забываем drag.
        if (dragYRef.current === 0) {
          dragStartY.current = null;
          setDragging(false);
        } else if (player) {
          dragYRef.current = 0;
          el.style.transform = 'translate(-50%, 0px)';
          if (backdrop.current) backdrop.current.style.opacity = '1';
        }
        return;
      }
      if (e.cancelable) e.preventDefault();

      const prev = lastMove.current;
      if (prev) {
        const dt = e.timeStamp - prev.t;
        if (dt > 0) velocity.current = (y - prev.y) / dt;   // px/ms, вниз > 0
      }
      lastMove.current = { y, t: e.timeStamp };
      dragYRef.current = dy;
      if (player) {
        // Keep long lists off React's render path while the finger is down.
        el.style.transform = `translate(-50%, ${dy}px)`;
        if (backdrop.current) backdrop.current.style.opacity = String(Math.max(0, 1 - dy / el.offsetHeight));
      } else setDragY(dy);
    };

    el.addEventListener('touchmove', onMove, { passive: false });
    return () => el.removeEventListener('touchmove', onMove);
  }, [isBottom, player, exit]);

  /**
   * Проглотить один клик после перетаскивания.
   *
   * WebKit после touchend с preventDefault всё равно синтезирует клик по
   * элементу под пальцем.  Поймано на симуляторе: смах вниз закрывал
   * панель и заодно переключал тему на ту карточку, над которой палец
   * оторвался.  Жест не должен ничего нажимать.
   *
   * Слушатель на фазе перехвата и одноразовый; таймер снимает его, если
   * клика так и не пришло (палец оторвали вне интерактивного элемента).
   */
  const swallowNextClick = () => {
    const swallow = (e: MouseEvent) => {
      e.stopPropagation();
      e.preventDefault();
      clear();
    };
    const clear = () => {
      window.clearTimeout(timer);
      document.removeEventListener('click', swallow, true);
      document.removeEventListener('touchstart', clear, true);
    };
    const timer = window.setTimeout(clear, 400);
    document.addEventListener('touchstart', clear, { capture: true, once: true, passive: true });
    document.addEventListener('click', swallow, { capture: true, once: true });
  };

  function releaseDrag(cancelled: boolean, time: number) {
    if (!isBottom || dragStartY.current == null || exit) return;
    const dy = dragYRef.current;
    if (dy > 6 && !cancelled) swallowNextClick();
    const recent = lastMove.current && time - lastMove.current.t < 100;
    const dismiss = !cancelled && (dy > 100 || (recent && velocity.current > 0.5 && dy > 12));
    resetDrag();
    if (player && sheetRef.current && backdrop.current) {
      // Return to declarative styles in the same frame as transition re-enables.
      const el = sheetRef.current;
      el.style.transition = 'transform var(--dur-base) var(--ease-panel)';
      backdrop.current.style.transition = 'opacity var(--dur-base) ease-out';
      if (!dismiss) {
        el.style.transform = 'translate(-50%, 0px)';
        backdrop.current.style.opacity = '1';
      }
    }
    if (dismiss) onClose();
  }

  // Track the anchor's viewport rect so the popover follows when the
  // user scrolls or rotates the device. We refresh on scroll/resize
  // rather than reading once on mount because mid-scroll close is fine
  // but a popover frozen 200px above its origin button is not.
  const [anchorRect, setAnchorRect] = useState<DOMRect | null>(() =>
    anchorEl ? anchorEl.getBoundingClientRect() : null,
  );
  useEffect(() => {
    if (!anchorEl) return;
    let frame: number | null = null;
    // Раньше setAnchorRect звался на КАЖДОЕ событие прокрутки, а новый
    // DOMRect никогда не равен предыдущему по ссылке — React перерисовывал
    // всю панель настроек десятки раз в секунду. Якорь при этом обычно
    // живёт в фиксированной шапке и вовсе не двигается. Теперь: одно
    // измерение на кадр и запись в state только при реальном сдвиге.
    const measure = () => {
      frame = null;
      const next = anchorEl.getBoundingClientRect();
      setAnchorRect(prev => (
        prev
        && prev.top === next.top
        && prev.left === next.left
        && prev.width === next.width
        && prev.height === next.height
      ) ? prev : next);
    };
    const update = () => {
      if (frame == null) frame = requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener('scroll', update, { passive: true, capture: true });
    window.addEventListener('resize', update);
    return () => {
      if (frame != null) cancelAnimationFrame(frame);
      window.removeEventListener('scroll', update, { capture: true } as EventListenerOptions);
      window.removeEventListener('resize', update);
    };
  }, [anchorEl]);

  // Per-placement positioning. Bottom-sheet centres horizontally and
  // slides up from below. Top-popover sits under its anchor (or under
  // the sticky-header right slot when no anchor was passed) and slides
  // down from above.
  const positionStyles: React.CSSProperties = isBottom
    ? {
        // Шторка iOS 26 на частичной высоте (владелец 2026-10-04, стиль
        // xtrud; docs/IOS26_DESIGN_GUIDE.md § 3): не прилипает к краям, а
        // висит над ними стеклянной карточкой, и нижние углы повторяют
        // скругление экрана. Числа Apple не публикует — отступ 8 и верхний
        // радиус 32 подобраны на глаз по системным шторкам.
        left: '50%',
        bottom: `${SHEET_INSET}px`,
        // Закрытая — уезжает целиком, вместе с отступом и тенью: сдвиг на
        // 100 % своей высоты оставил бы над краем полоску в 8 px.
        transform: `translate(-50%, ${!open ? `calc(100% + ${SHEET_INSET + 32}px)` : `${dragY}px`})`,
        width: `min(480px, calc(100vw - ${SHEET_INSET * 2}px))`,
        // 86dvh, а не 70vh: в панели чтения живут чтец, офлайн-загрузки
        // и шрифты — на 70 % экрана из них видно полтора блока, и панель
        // читается как «обрезанная».  dvh, чтобы адресная строка и
        // системные панели не отрезали низ.
        maxHeight: `calc(86dvh - ${SHEET_INSET}px)`,
        border: '1px solid var(--hairline)',
        // Нижние углы концентричны углам экрана. Радиус экрана из веба не
        // узнать; у iPhone с домашней полосой (зона 34) он около 47–62, без
        // полосы углы почти прямые — поэтому считаем от безопасной зоны.
        borderRadius: `${SHEET_RADIUS}px ${SHEET_RADIUS}px `
          + `max(${SHEET_RADIUS}px, calc(env(safe-area-inset-bottom) + 12px)) `
          + `max(${SHEET_RADIUS}px, calc(env(safe-area-inset-bottom) + 12px))`,
        padding: `8px 16px max(12px, calc(env(safe-area-inset-bottom) - ${SHEET_INSET}px)) 16px`,
        boxShadow: 'rgba(0,0,0,0.08) 0 2px 12px, rgba(0,0,0,0.18) 0 16px 48px',
      }
    : anchorRect
    ? (() => {
        // Anchored directly under the trigger element. 8 px gap.
        //
        // Strategy: centre the panel horizontally on the screen,
        // opening just below the trigger button. Screen-centred is
        // more predictable than button-centred (buttons sit at various
        // x-positions in the header pill depending on content).
        const panelWidth = Math.min(380, window.innerWidth - 24);
        const left       = Math.round((window.innerWidth - panelWidth) / 2);
        return {
          top: `${anchorRect.bottom + 8}px`,
          left: `${left}px`,
          opacity: open ? 1 : 0,
          transform: open ? 'translateY(0)' : 'translateY(-8px)',
          width: `${panelWidth}px`,
          maxHeight: `calc(100dvh - ${anchorRect.bottom + 24}px)`,
          border: '1px solid var(--hairline)',
          borderRadius: '16px',
          padding: '14px',
          boxShadow: 'rgba(0,0,0,0.06) 0 2px 8px, rgba(0,0,0,0.16) 0 16px 40px',
        };
      })()
    : {
        // Fallback: top-right slot under a presumed sticky header.
        top: '60px',
        right: '12px',
        opacity: open ? 1 : 0,
        transform: open ? 'translateY(0)' : 'translateY(-8px)',
        width: 'min(380px, calc(100vw - 24px))',
        maxHeight: 'calc(100dvh - 80px)',
        border: '1px solid var(--hairline)',
        borderRadius: '16px',
        padding: '14px',
        boxShadow: 'rgba(0,0,0,0.06) 0 2px 8px, rgba(0,0,0,0.16) 0 16px 40px',
      };

  // Render through a portal mounted on document.body. Critical because
  // the parent of <SurahPicker> in App.tsx wraps the picker/azkar pair
  // in a `transform: translateX(...)` slide container — and CSS spec
  // says any ancestor with a non-`none` transform becomes the
  // containing block for `position: fixed` descendants. Without the
  // portal the sheet's `top:60px right:12px` anchors to the 200%-wide
  // slide container instead of the viewport, landing entirely off-
  // screen to the right. The portal escapes that ancestry so fixed
  // positioning resolves against the viewport as expected.
  return createPortal(
    <>
      {/* Подложка.  Раньше была полностью прозрачной — «чтобы видеть
          изменения на живом тексте».  Идея верная, но невидимая
          подложка не подсказывает, что тап мимо панели её закроет, и
          вообще не отделяет панель от страницы.  Компромисс: едва
          заметное затемнение — текст под ней по-прежнему читается и
          смена шрифта видна, но панель теперь явно «поверх». */}
      <div
        ref={backdrop}
        className={player ? 'ink-shade dusk-backdrop' : 'ink-shade'}
        onClick={exit ? undefined : onClose}
        aria-hidden
        style={{
          position: 'fixed', inset: 0, zIndex: player ? 80 : 39,
          background: player ? '#0009' : 'rgba(0,0,0,0.18)',
          // Пока шит тянут вниз, подложка светлеет: движение пальца
          // сразу видно на всём экране, и понятно, что жест «сработает».
          opacity: open ? Math.max(0, 1 - dragY / 240) : 0,
          transition: dragging ? 'none' : player ? 'opacity var(--dur-base) ease-out' : 'opacity 200ms ease',
        }}
      />

      <div
        ref={sheetRef}
        data-reading-sheet=""
        role="dialog"
        aria-modal="true"
        tabIndex={-1}
        aria-label={title ?? 'Выбор суры'}
        data-layout={isBottom ? 'sheet' : 'popover'}
        data-moving={dragging || undefined}
        className={player ? 'dusk-sheet ink-sheet' : 'ink-sheet'}
        onClick={e => e.stopPropagation()}
        onTouchStart={onTouchStart}
        data-leaving={exit ? '' : undefined}
        onClickCapture={exit ? e => { e.preventDefault(); e.stopPropagation(); } : undefined}
        onTransitionEnd={e => {
          if (exit && e.target === e.currentTarget && e.propertyName === 'transform') exit();
        }}
        onTouchEnd={e => releaseDrag(false, e.timeStamp)}
        onTouchCancel={e => releaseDrag(true, e.timeStamp)}
        style={{
          position: 'fixed',
          zIndex: player ? 81 : 40,
          // Материал, грань, блик и тени приходят классом `.ink-sheet`;
          // размытие — инлайном оттуда же, где и у остальных панелей: из CSS
          // его съедает минификатор (см. `src/lib/glass.ts`).
          ...GLASS_BLUR,
          overflowY: 'auto',
          touchAction: 'pan-y',
          transition: dragging
            ? 'none'
            : player ? (exit ? 'transform var(--dur-base) cubic-bezier(.32,0,.67,0)' : 'transform var(--dur-slow) var(--ease-panel)')
            : 'transform 240ms cubic-bezier(0.32, 0.72, 0, 1), opacity 200ms ease',
          ...positionStyles,
        }}
      >
        {/* Хваталка.  Без неё смах вниз — тайное знание: человек видит
            панель, но не видит, что её можно стянуть.  Полоска и есть
            подсказка, поэтому она рисуется только там, где жест
            работает. */}
        {isBottom && (
          <div className="ink-grip"
            aria-hidden
            style={{
              display: 'flex', justifyContent: 'center',
              padding: '2px 0 10px',
            }}
          >
            <span style={{
              width: '38px', height: '5px', borderRadius: '3px',
              background: 'var(--hairline-strong, var(--hairline))',
              opacity: dragging ? 1 : 0.75,
              transition: 'opacity 140ms ease',
            }} />
          </div>
        )}

        {title && (
          <header className="ink-head">
            <h2>{title}</h2>
            <SheetCloseButton onClose={onClose} />
          </header>
        )}
        {children}
      </div>
    </>,
    document.body,
  );
}

/**
 * Кнопка закрытия панели.
 *
 * Была квадратом 32×32 без фона — почти невидимая и мимо неё легко
 * промахнуться.  Apple просит минимум 44×44 pt на касание, и это не
 * придирка: палец накрывает пятно около 9 мм, а 32 px — это 8.5 мм,
 * то есть попадание «впритык» даже когда целишься.
 *
 * Разведены зона нажатия и вид: кликается весь квадрат 44×44, а рисуется
 * круг 34×34 с мягкой подложкой — так кнопка читается как кнопка, но не
 * перетягивает внимание с заголовка.  Круг, а не скруглённый квадрат:
 * это стандартная форма закрытия в системных панелях iOS, глаз узнаёт
 * её без чтения.
 */
export function SheetCloseButton({ onClose }: { onClose: () => void }) {
  const [pressed, setPressed] = useState(false);
  return (
    <button
      onClick={onClose}
      className="ink-close"
      onPointerDown={() => setPressed(true)}
      onPointerUp={() => setPressed(false)}
      onPointerLeave={() => setPressed(false)}
      onPointerCancel={() => setPressed(false)}
      aria-label="Закрыть"
      title="Закрыть"
      style={{
        // Зона нажатия — вся кнопка; отрицательный правый отступ
        // возвращает круг на оптическую границу панели, чтобы
        // увеличенная зона не сдвинула его внутрь.
        width: '44px', height: '44px', flexShrink: 0,
        marginRight: '-6px',
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        border: 'none', background: 'transparent', padding: 0,
        cursor: 'pointer',
        WebkitTapHighlightColor: 'transparent',
      }}
    >
      <span
        aria-hidden
        style={{
          width: '34px', height: '34px',
          display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
          borderRadius: '9999px',
          background: pressed
            ? 'rgb(var(--ink-rgb) / 0.16)'
            : 'rgb(var(--ink-rgb) / 0.08)',
          color: pressed ? 'var(--text-primary)' : 'var(--text-secondary)',
          transform: pressed ? 'scale(0.92)' : 'scale(1)',
          transition: 'background 140ms ease, transform 140ms ease, color 140ms ease',
        }}
      >
        <Close size={ICON_SIZE.md} />
      </span>
    </button>
  );
}

// ─── ThemeSettings — palette button (⊙) ───────────────────────────────────
//
// Выбор одной из трёх тем + настройка подсветки читаемого слова.
// В прежнем QuranIng здесь дополнительно жили панели «бумажные паттерны» для
// светлых тем и «атмосфера» для космических; вместе с самими темами
// они сняты — тема теперь не конструктор, а готовый вид.

type ThemeProps = {
  theme: Theme;
  setTheme: (t: Theme) => void;
  onClose: () => void;
  /** Trigger button element — popover anchors directly under it.
   *  Required on screens where the trigger isn't in a sticky-header
   *  top-right slot (e.g. SurahPicker has the palette button mid-page
   *  in the search row). */
  anchorEl?: HTMLElement | null;
  /** Current reciter — needed by HighlightCard to gate the highlight
   *  controls behind reciters that ship word-level timing segments.
   *  Optional so callers that don't have an audio context (e.g. the
   *  picker's palette button) can omit it; HighlightCard is hidden in
   *  that case. */
  reciter?: ReciterId;
};

export function ThemeSettings(p: ThemeProps) {
  return (
    <SettingsSheet onClose={p.onClose} title="Оформление" placement="top-popover" anchorEl={p.anchorEl}>
      <div style={{ display: 'grid', gap: '10px' }}>
        {/* Шрифт страницы переехал в поповер «Чтение» под кнопкой «Аа»:
            там же теперь и выбор чтеца, а здесь остался только вид. */}
        <ThemePicker theme={p.theme} setTheme={p.setTheme} />
        {/* Цвет сияния есть только у «Авроры 2». */}
        {p.theme === 'aurora2' && (
          <AuroraColourCard variant={p.theme} />
        )}
        {p.reciter && <HighlightCard reciter={p.reciter} />}
      </div>
    </SettingsSheet>
  );
}

function ReciterCard({ reciter, onPick }: {
  reciter: ReciterId;
  onPick: (id: ReciterId) => void;
}) {
  const [expanded, expand] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const { label } = reciterById(reciter);
  useLayoutEffect(() => {
    if (expanded) trigger.current?.scrollIntoView({ block: 'start', behavior: reducedMotion() ? 'instant' : 'smooth' });
  }, [expanded]);
  return (
    <section className="ink-reader">
      <button className="ink-reader-toggle" aria-expanded={expanded} ref={trigger}
        onClick={() => expand(!expanded)}>
        {!expanded && <span aria-hidden className="reciter-mono">{reciterInitials(label)}</span>}
        <span className="ink-current">{expanded ? 'Выберите чтеца' : <><small>Чтец</small>{label}</>}</span>
        <ChevronDown size={19} />
      </button>
      {expanded && <ReciterList current={reciter} onPick={id => {
        onPick(id);
        expand(false);
        trigger.current?.focus({ preventScroll: true });
      }} />}
    </section>
  );
}

/**
 * Цвет сияния «Авроры».
 *
 * Кружки, а не подписи: цвет выбирают глазами.  Подпись всё равно есть —
 * в `aria-label` и `title`, чтобы работали и скринридер, и наведение.
 *
 * Изменение применяется сразу: CosmicLayer слушает событие и
 * перерисовывает сияние, не дожидаясь закрытия попапа, — иначе цвет
 * приходилось бы выбирать вслепую.
 */
function AuroraColourCard({ variant }: { variant: AuroraVariant }) {
  const [current, setCurrent] = useState(() => readAuroraPalette(variant));
  useEffect(() => setCurrent(readAuroraPalette(variant)), [variant]);

  const pick = (id: AuroraColourId) => {
    writeAuroraPalette(variant, id);
    setCurrent(id);
  };

  return (
    <section style={settingCard}>
      <p style={cardTitle}>Цвет сияния</p>
      <div style={{
        display: 'flex', gap: '10px', flexWrap: 'wrap',
        paddingTop: '2px',
      }}>
        {AURORA_COLOURS.map(({ id, spec, swatch }) => {
          const on = id === current;
          return (
            <button
              key={id}
              onClick={() => pick(id)}
              aria-label={spec.label}
              aria-pressed={on}
              title={spec.label}
              style={{
                width: '44px', height: '44px', borderRadius: '9999px',
                display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                border: `2px solid ${on ? 'var(--text-primary)' : 'transparent'}`,
                background: 'transparent',
                cursor: 'pointer', padding: 0, flexShrink: 0,
                WebkitTapHighlightColor: 'transparent',
              }}
            >
              <span
                aria-hidden
                style={{
                  width: '26px', height: '26px', borderRadius: '9999px',
                  // Свечение вокруг кружка — чтобы образец показывал не
                  // просто цвет, а то, как он светит.
                  background: swatch,
                  boxShadow: `0 0 12px ${swatch}`,
                }}
              />
            </button>
          );
        })}
      </div>
    </section>
  );
}

/** Все семь тем. Однотонные карточки показывают контраст текста,
 *  пейзажные используют те же изображения, что и фон приложения. */
const THEME_PREVIEW: Record<Theme,
  { canvas: string; ink: string; glow?: string; glowSize?: string }> = {
  light:  { canvas: '#ffffff', ink: '#111111' },
  dark:   { canvas: '#000000', ink: '#ececec' },
  pixels: { canvas: '#0c1729', ink: '#86efcf', glow: 'var(--pixels-scene)', glowSize: 'cover' },
  tokyo:  { canvas: '#191322', ink: '#ffaccb', glow: 'var(--tokyo-scene)', glowSize: 'cover' },
  aurora: {
    canvas: '#f7f4ec',
    ink: '#1f1b17',
    glow: 'radial-gradient(circle, rgba(116,106,92,0.20) 1.15px, transparent 1.4px)',
    glowSize: '20px 20px',
  },
  cosmos: {
    canvas: '#000000',
    ink: '#f4f4f5',
    // Звёзды разной величины: на карточке 96×64 движение не показать, а
    // «россыпь на чёрном» отличает эту тему от «Тёмной» и от «Авроры 2»
    // с одного взгляда.
    glow:
      'radial-gradient(circle, rgba(255,255,255,0.90) 1.1px, transparent 1.4px),'
      + ' radial-gradient(circle, rgba(255,255,255,0.55) 0.7px, transparent 1.0px),'
      + ' radial-gradient(circle, rgba(190,215,255,0.70) 0.9px, transparent 1.2px)',
    glowSize: '37px 29px, 19px 23px, 53px 41px',
  },
  aurora2: {
    canvas: '#000000',
    ink: '#f4f4f5',
    // Занавес снизу вверх, а не сияние сверху: превью должно показывать
    // именно то, чем эта тема отличается от первой «Авроры».  Два луча
    // разной высоты плюс общий подъём — на карточке 96×64 больше не
    // помещается, а суть передаётся.
    glow:
      'radial-gradient(ellipse 30% 95% at 32% 100%, rgba(90,210,150,0.50) 0%, transparent 68%),' +
      ' radial-gradient(ellipse 26% 75% at 70% 100%, rgba(150,225,175,0.42) 0%, transparent 68%),' +
      ' linear-gradient(to top, rgba(90,210,150,0.34) 0%, rgba(90,210,150,0.10) 40%, transparent 92%)',
  },
};

function ThemePicker({ theme, setTheme }: Pick<ThemeProps, 'theme' | 'setTheme'>) {
  const plain: Theme[] = ['aurora', 'light', 'dark'];
  return (
    <div className="ink-themes" role="group" aria-label="Выбор темы">
      {[...plain, ...ALL_THEMES.filter(t => !plain.includes(t))].map(id => {
        const preview = THEME_PREVIEW[id];
        const active = theme === id;
        return (
          <button key={id} className={plain.includes(id) ? 'ink-paper' : 'ink-land'}
            aria-pressed={active} aria-label={THEME_LABELS[id]} onClick={() => setTheme(id)}>
            <span className="ink-tile" aria-hidden style={{
              backgroundColor: preview.canvas, color: preview.ink,
              backgroundImage: preview.glow, backgroundSize: preview.glowSize,
            }}>
              {plain.includes(id) && <b className="display-serif">Аа</b>}
              {active && <i><CheckCircle size={21} /></i>}
            </span>
            {THEME_LABELS[id]}
          </button>
        );
      })}
    </div>
  );
}

// ─── TypographySettings — `[A]` button ────────────────────────────────────
//
// Reciter picker + per-language tabs (Arabic / Ingush / Russian) with
// visibility toggle, scale and font.  Each translation has its own
// settings — they are read side by side and tuned separately.

type TypographyProps = {
  reciter: ReciterId;
  setReciter: (v: ReciterId) => void;
  /** Открыто с экрана суры — тогда в секции «Офлайн» первой строкой
   *  идёт именно она.  На других экранах не передаётся. */
  surahNumber?: number;

  showArabic: boolean;
  setShowArabic: (v: boolean) => void;
  showRu: boolean;
  setShowRu: (v: boolean) => void;

  arabicScale: number;
  setArabicScale: (v: number) => void;
  ruScale: number;
  setRuScale: (v: number) => void;

  ruFont: LatinFontId;
  setRuFont: (v: LatinFontId) => void;

  showInh: boolean;
  setShowInh: (v: boolean) => void;
  inhScale: number;
  setInhScale: (v: number) => void;
  inhFont: LatinFontId;
  setInhFont: (v: LatinFontId) => void;

  arabicFont: ArabicFontId;
  setArabicFont: (v: ArabicFontId) => void;
  tajweedStatus?: 'idle' | 'loading' | 'ready' | 'failed';
  onClose: () => void;
  /** Trigger button element — popover anchors directly under it. */
  anchorEl?: HTMLElement | null;
};

type LangTab = 'arabic' | 'ingush' | 'russian';

const KEY_LANG_TAB = 'typography.langTab';
function readLangTab(): LangTab {
  const v = localStorage.getItem(KEY_LANG_TAB);
  return v === 'arabic' || v === 'ingush' || v === 'russian' ? v : 'arabic';
}
function writeLangTab(v: LangTab) {
  localStorage.setItem(KEY_LANG_TAB, v);
}

export function TypographySettings(p: TypographyProps) {
  // Вкладка языка внутри блока «Текст и шрифты».
  // См. readLangTab() — почему выбор запоминается.
  const [tab, setTabS] = useState<LangTab>(readLangTab);
  const setTab = (v: LangTab) => { setTabS(v); writeLangTab(v); };

  return (
    // Same top-popover treatment as ThemeSettings — anchored under the
    // [A] button in the header. Keeps the menu visually paired with its
    // trigger and leaves the lower portion of the surah uncovered for
    // live preview of font / size changes.
    //
    // В прежнем QuranIng попап был разбит на две внешние вкладки «Текст / Чтец»,
    // потому что восемь чтецов в сетке 2×4 не помещались рядом с
    // типографикой на 4.7" экране.  Чтецов теперь два — они занимают
    // одну строку, и весь попап снова читается одним куском без
    // переключения вкладок.
    <SettingsSheet onClose={p.onClose} title="Чтение" placement="top-popover" anchorEl={p.anchorEl}>
      <section className="ink-typography">
        <Languages value={tab} onChange={setTab} options={[
          ['arabic', 'Арабский'], ['ingush', 'Ингушский'], ['russian', 'Русский'],
        ]} />
        {tab === 'arabic' && (
          <LangBody
            visible={p.showArabic}
            onToggleVisible={() => p.setShowArabic(!p.showArabic)}
            scale={p.arabicScale}
            onScale={p.setArabicScale}
            font={p.arabicFont}
            onFont={p.setArabicFont}
            fontStatus={p.arabicFont === 'qpc-v4-tajweed' ? p.tajweedStatus : undefined}
            options={ARABIC_FONTS}
            preview="بسم الله"
            dir="rtl"
          />
        )}
        {tab === 'ingush' && (
          <>
            <LangBody
              visible={p.showInh}
              onToggleVisible={() => p.setShowInh(!p.showInh)}
              scale={p.inhScale}
              onScale={p.setInhScale}
              font={p.inhFont}
              onFont={p.setInhFont}
              options={INH_FONT_OPTIONS}
              preview="ГӀалгӀай"
            />
            {/* Источник перевода — подписью, как его называет сам автор.
                Атрибуция обязательна для любого перевода смыслов. */}
            <p style={{
              margin: '12px 0 0',
              fontSize: 'var(--font-caption2)',
              lineHeight: 1.4,
              color: 'var(--text-tertiary)',
            }}>
              {INH_SOURCE_TITLE}
              <br />
              Источник: приложение {INH_SOURCE_APP}
            </p>
          </>
        )}
        {tab === 'russian' && (
          <LangBody
            visible={p.showRu}
            onToggleVisible={() => p.setShowRu(!p.showRu)}
            scale={p.ruScale}
            onScale={p.setRuScale}
            font={p.ruFont}
            onFont={p.setRuFont}
            options={LATIN_FONTS}
            preview="Благословен"
          />
        )}
      </section>

      <ReciterCard reciter={p.reciter} onPick={p.setReciter} />
      <AutoScrollToggleRow />
      <OfflineAudioCard reciter={p.reciter} surahNumber={p.surahNumber} />
    </SettingsSheet>
  );
}

/** Mirror the live data-theme attribute on :root into React state so
 *  components inside the settings sheet can react to theme changes
 *  without prop-drilling. Updates synchronously on each attribute
 *  mutation via MutationObserver. */
function useRootDataTheme(): string {
  const [t, setT] = useState<string>(() =>
    document.documentElement.getAttribute('data-theme') ?? '',
  );
  useEffect(() => {
    const obs = new MutationObserver(() => {
      const next = document.documentElement.getAttribute('data-theme') ?? '';
      setT(prev => (prev === next ? prev : next));
    });
    obs.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });
    return () => obs.disconnect();
  }, []);
  return t;
}

function HighlightCard({ reciter }: { reciter: ReciterId }) {
  const [on, setOnS]       = useState<boolean>(getHighlightEnabled);
  const [color, setColorS] = useState<HighlightColor>(getHighlightColor);
  const [glow,  setGlowS]  = useState<GlowPalette>(getGlowPalette);
  // Живая тема: при смене светлой на тёмную карточка показывает свои
  // образцы — цвета на светлых, палитры свечения на тёмных.
  const themeAttr = useRootDataTheme();
  // Светлых тем две — «Светлая» и «Мусхаф».  Сравнение с одной строкой
  // тут уже приводило к багу: на «Мусхафе» показывались вкладки
  // «Цвет / Свечение», хотя свечение на бумаге сводится к 'color'
  // в audioPrefs и выбор был мёртвым.
  const isLight = isLightTheme(themeAttr as Theme);

  const onToggle = () => {
    const next = !on;
    setOnS(next);
    setHighlightEnabled(next);
  };

  // Some reciters (Maher Al-Muaiqly) aren't on quran.com so we have no
  // word-level segments for them — show a notice instead of dead
  // controls. Detection is just "is the reciter bucket present in the
  // generated segments map?"
  const hasSegments = RECITERS_WITH_SEGMENTS.has(reciter);
  if (!hasSegments) {
    if (usesWholeAyahHighlight(reciter)) {
      return (
        <section style={{
          paddingTop: '10px',
          borderTop: '1px solid var(--hairline)',
        }}>
          <div
            onClick={onToggle}
            role="button"
            aria-label="Подсветка читаемого аята"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
              cursor: 'pointer',
              userSelect: 'none',
            }}
          >
            <span style={{
              fontSize: 'var(--font-caption2)',
              fontWeight: 'var(--weight-semibold)',
              color: 'var(--text-tertiary)',
              letterSpacing: '0.12em',
              textTransform: 'uppercase',
            }}>
              Подсветка аята
            </span>
            <Switch on={on} />
          </div>
          <p style={{
            margin: '8px 0 0',
            fontSize: 'var(--font-caption1)',
            fontWeight: 'var(--weight-regular)',
            color: 'var(--text-secondary)',
            lineHeight: 1.5,
          }}>
            У этого чтеца нет пословных таймингов, поэтому читаемый аят
            аккуратно подсвечивается целиком.
          </p>
        </section>
      );
    }
    return (
      <section style={settingCard}>
        <p style={{
          margin: 0,
          fontSize: 'var(--font-caption1)',
          fontWeight: 'var(--weight-regular)',
          color: 'var(--text-secondary)',
          lineHeight: 1.5,
        }}>
          У этого чтеца подсветка слов недоступна — quran.com не отдаёт
          тайминги для него. Выбери другого чтеца, чтобы включить подсветку.
        </p>
      </section>
    );
  }

  const onPickColor = (c: HighlightColor) => {
    setColorS(c);
    setHighlightColorPref(c);
  };
  const onPickGlow = (p: GlowPalette) => {
    setGlowS(p);
    setGlowPalettePref(p);
  };
  return (
    // Секция-«футер»: никакого card-chrome (border / fill / большой
    // padding) — темы остаются основной площадью, подсветка
    // второстепенный регулятор.  Только hairline-разделитель сверху
    // для визуальной отбивки от грида пресетов.
    <section style={{
      paddingTop: '10px',
      borderTop: '1px solid var(--hairline)',
    }}>
      <div
        onClick={onToggle}
        role="button"
        aria-label="Подсветка читаемого слова"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px',
          cursor: 'pointer',
          userSelect: 'none',
          marginBottom: on ? '8px' : 0,
        }}
      >
        {/* Uppercase eyebrow-label — даёт понять что это вспомогательная
            секция, не пункт первого уровня. */}
        <span style={{
          fontSize: 'var(--font-caption2)',
          fontWeight: 'var(--weight-semibold)',
          color: 'var(--text-tertiary)',
          letterSpacing: '0.12em',
          textTransform: 'uppercase',
        }}>
          Подсветка слова
        </span>
        <Switch on={on} />
      </div>

      {on && (
        <>
          {/* На тёмных темах — только свечение и выбор его палитры, на
              светлых — только цвет (владелец 2026-11-15: «уберём цвета,
              только свечение»; audioPrefs.getEffectiveHighlightStyle).
              Переключателя «Цвет / Свечение» больше нет. */}
          {isLight && (
            // 6 colour swatches — same compact row as before.
            <div style={{
              display: 'grid',
              gridTemplateColumns: `repeat(${HIGHLIGHT_COLORS.length}, 1fr)`,
              gap: '6px',
            }}>
              {HIGHLIGHT_COLORS.map(c => {
                const active = color === c.id;
                return (
                  <button
                    key={c.id}
                    onClick={() => onPickColor(c.id)}
                    aria-label={c.label}
                    title={c.label}
                    style={{
                      minHeight: '24px',
                      height: '24px',
                      border: `1px solid ${active ? 'var(--text-primary)' : 'rgba(0,0,0,0.18)'}`,
                      background: c.swatch,
                      borderRadius: '8px',
                      cursor: 'pointer',
                      padding: 0,
                      boxShadow: active
                        ? 'inset 0 0 0 2px var(--text-primary)'
                        : 'none',
                      position: 'relative',
                      overflow: 'hidden',
                    }}
                  />
                );
              })}
            </div>
          )}

          {!isLight && (
            // 6 glow-palette swatches. Each chip is taller (32px) than
            // the colour swatches so the radial-gradient inside can
            // breathe — a 24px flat-paint square is enough for a hue,
            // but a glow halo needs a bit more canvas to read as one.
            // The chip preview is the palette's own ayahGlow gradient
            // on a dark backdrop so the user sees the actual visual,
            // not just the swatch hex. Hidden on light themes where
            // glow is force-resolved to color.
            <div style={{
              display: 'grid',
              // От длины списка, а не жёстко шесть: после снятия золота
              // палитр стало пять, и фиксированная шестая колонка оставляла
              // справа пустоту.
              gridTemplateColumns: `repeat(${GLOW_PALETTES_ORDER.length}, 1fr)`,
              gap: '6px',
            }}>
              {GLOW_PALETTES_ORDER.map(id => {
                const pal = AURORA_PALETTES[id];
                const active = glow === id;
                return (
                  <button
                    key={id}
                    onClick={() => onPickGlow(id)}
                    aria-label={pal.label}
                    title={pal.label}
                    style={{
                      minHeight: '32px',
                      height: '32px',
                      border: `1px solid ${active ? 'var(--text-primary)' : 'rgba(0,0,0,0.18)'}`,
                      // Dark backdrop with the palette's own
                      // radial-gradient layered on top — closest
                      // miniature of how the glow reads at runtime.
                      background: `${pal.ayahGlow}, #14141c`,
                      borderRadius: '8px',
                      cursor: 'pointer',
                      padding: 0,
                      boxShadow: active
                        ? 'inset 0 0 0 2px var(--text-primary)'
                        : 'none',
                      position: 'relative',
                      overflow: 'hidden',
                    }}
                  />
                );
              })}
            </div>
          )}
        </>
      )}
    </section>
  );
}

function AutoScrollToggleRow() {
  const [on, setOn] = useState<boolean>(getAutoScroll);
  const onToggle = () => {
    const next = !on;
    setOn(next);
    setAutoScrollPref(next);
  };
  return (
    <button className="ink-toggle ink-auto" role="switch" aria-checked={on} onClick={onToggle}>
      Автопрокрутка при чтении <Switch on={on} />
    </button>
  );
}

export const settingCard: CSSProperties = {
  border: '1px solid var(--hairline)',
  borderRadius: '14px',
  background: 'rgb(var(--ink-rgb) / 0.03)',
  padding: '14px',
};

export const cardTitle: CSSProperties = {
  margin: '0 0 10px',
  fontSize: 'var(--font-caption2)',
  fontWeight: 'var(--weight-semibold)',
  color: 'var(--text-tertiary)',
  textTransform: 'uppercase',
  letterSpacing: '0.10em',
};

// ─── Internal helper components ───────────────────────────────────────────

export function Switch({ on }: { on: boolean }) {
  return <span className="ink-switch" aria-hidden data-on={on} />;
}

export function Languages<T extends string>({ value, onChange, options }: {
  value: T;
  onChange: (next: T) => void;
  options: [T, string][];
}) {
  const index = options.findIndex(([id]) => id === value);
  return (
    <div className="ink-tabs" role="group" aria-label="Язык текста">
      <i aria-hidden style={{ transform: 'translateX(' + index * 100 + '%)' }} />
      {options.map(([id, label]) => (
        <button key={id} onClick={() => onChange(id)} aria-pressed={id === value}>{label}</button>
      ))}
    </div>
  );
}

type Face<T extends string> = { id: T; label: string; stack: string; weight?: number };

export function LangBody<T extends string>({
  visible, onToggleVisible, scale, onScale, font, onFont, options, preview, dir = 'ltr', fontStatus,
}: {
  visible: boolean;
  onToggleVisible: () => void;
  scale: number;
  onScale: (v: number) => void;
  font: T;
  onFont: (v: T) => void;
  options: Face<T>[];
  preview: string;
  dir?: 'ltr' | 'rtl';
  fontStatus?: 'idle' | 'loading' | 'ready' | 'failed';
}) {
  const face = options.find(o => o.id === font) ?? options[0];
  const index = SCALE_OPTIONS.reduce((best, step, i) =>
    Math.abs(step.value - scale) < Math.abs(SCALE_OPTIONS[best].value - scale) ? i : best, 0);
  const last = SCALE_OPTIONS.length - 1;
  const go = (i: number) => onScale(SCALE_OPTIONS[i].value);
  const percent = Math.round(SCALE_OPTIONS[index].value * 100) + '%';
  return (
    <div className="ink-lang" key={preview}>
      <button role="switch" aria-checked={visible} className="ink-toggle" onClick={onToggleVisible}>
        Показывать текст <Switch on={visible} />
      </button>
      <div className="ink-preview">
        <bdi key={font} dir={dir} style={{
          fontFamily: face.stack, fontWeight: face.weight ?? 400,
          fontSize: SCALE_FONT_PX[index] * (dir === 'rtl' ? 1.34 : 1),
        }}>{preview}</bdi>
      </div>
      <div className="ink-scale">
        <div className="ink-scale-title">Размер текста <output>{percent}</output></div>
        <div className="ink-range">
          <button aria-label="Уменьшить размер" disabled={index === 0} onClick={() => go(index - 1)}>−</button>
          <div className="ink-track" style={{ '--fill': (index / last * 100) + '%' } as CSSProperties}>
            <input type="range" min={0} max={last} step={1} value={index} aria-label="Размер текста"
              aria-valuetext={percent} onChange={e => go(e.currentTarget.valueAsNumber)} />
          </div>
          <button aria-label="Увеличить размер" disabled={index === last} onClick={() => go(index + 1)}>+</button>
        </div>
      </div>
      <div className="ink-fonts" role="group" aria-label="Шрифт">
        {options.map(opt => (
          <button key={opt.id} onClick={() => onFont(opt.id)} aria-pressed={opt.id === font}>
            <span style={dir === 'ltr' ? { fontFamily: opt.stack, fontWeight: opt.weight } : undefined}>
              {opt.label}
            </span>
            {opt.id === font && <CheckCircle size={17} />}
          </button>
        ))}
      </div>
      {fontStatus === 'loading' && <span role="status"><AudioSpinner size={14} /> Загрузка шрифта…</span>}
      {fontStatus === 'failed' && <span role="alert">Ошибка загрузки шрифта</span>}
    </div>
  );
}
