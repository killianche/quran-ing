import { useInterfaceEffects } from './hooks/useInterfaceEffects';
import { useListenSync } from './lib/lectureListens';
import { PlayerMode } from './components/PlayerMode';
import { shortLectures } from './lib/shortLectures';
import { useLibrary, useCatalogSync } from './lib/podcastLibrary';
import { showPlayer, usePodcastPage, usePodcastActive } from './lib/podcastPlayer';
import {
  useState, useEffect, useMemo, useSyncExternalStore, useLayoutEffect, useRef, lazy, Suspense,
  type ReactNode,
} from 'react';
import { Capacitor } from '@capacitor/core';
import { useTheme, themeMode } from './hooks/useTheme';
import { flushSync } from 'react-dom';
import { QuranSearchScreen, type SearchPosition } from './screens/QuranSearchScreen';
import { SurahPicker } from './screens/SurahPicker';
import type { DocumentId } from './screens/DocumentScreen';

import { CosmicLayer } from './components/CosmicLayer';
import { StatusBarScrim } from './components/StatusBarScrim';
import { AudioErrorPlate } from './components/AudioErrorPlate';
import { MiniPlayer } from './components/MiniPlayer';
import {
  IosEdgeBackGesture,
  type IosBackPreview,
} from './components/IosEdgeBackGesture';
import { ErrorBoundary } from './components/ErrorBoundary';
import { TabBar, visibleTabOrder, type TabId } from './components/TabBar';
import { TabPager, scrollTabToTop } from './components/TabPager';
import { applyHighlightVars } from './lib/audioPrefs';
import { applyPaletteToDocument } from './lib/tajweedPalette';
import { syncStatusBarToTheme } from './lib/nativeStatusBar';
import { runLaunchReveal } from './lib/launchReveal';
import { onProfileChange, readTabPreference } from './lib/profile';
import { textileTheme } from './lib/textile';
import { syncNativeTabs } from './lib/nativeTabBar';
import { runNavTransition } from './lib/navTransition';
import { wireAndroidBackButton } from './lib/androidBack';
import { warmQuranSources } from './content/quran-sources-lazy';
import { readActiveId, readCities } from './lib/prayerCities';
import { startPrayerAlarmScheduler } from './lib/prayerNotifications';
import type { AzkarCategoryId } from './lib/azkar';
import { takeReaderRecovery } from './lib/recents';
import { SURAH_BY_NUMBER } from './content/surahs';
import { reconcile, stepsToQuranHome } from './lib/screenStack';

/*
 * Экраны, кроме списка сур, грузятся отдельными чанками.
 *
 * Раньше все 11 экранов лежали в главном бандле, и WKWebView разбирал их
 * до первого кадра вместе с 3.7 МБ текста Корана. Список сур — первое, что
 * человек видит, поэтому он остаётся обычным импортом; всё остальное
 * приезжает по факту перехода. Экспорты именованные, поэтому default
 * подставляем вручную.
 */
/** Загрузчик модуля суры отдельно от lazy: его же зовёт прогрев после
 *  запуска (warmReading), и первое открытие суры не ждёт сеть/разбор. */
const loadSurahScreen = () => import('./screens/SurahScreen');
const SurahScreen = lazy(() => loadSurahScreen().then(m => ({ default: m.SurahScreen })));
const AzkarScreen = lazy(() => import('./screens/AzkarScreen').then(m => ({ default: m.AzkarScreen })));
const TasbihScreen = lazy(() => import('./screens/TasbihScreen'));
const AzkarCategoryScreen = lazy(() => import('./screens/AzkarCategoryScreen').then(m => ({ default: m.AzkarCategoryScreen })));
const Questions = lazy(() => import('./screens/Questions'));
const Afisha = lazy(() => import('./screens/Afisha'));
const AudioFeedScreen = lazy(() => import('./screens/AudioFeedScreen'));
const Podcasts = lazy(() => import('./screens/Podcasts').then(m => ({ default:m.Podcasts })));
const LessonPlayer = lazy(() => import('./screens/Podcasts').then(m => ({ default:m.LessonPlayer })));
const PlayerScreen = lazy(() => import('./screens/PlayerScreen').then(m => ({ default: m.PlayerScreen })));
const BookmarksScreen = lazy(() => import('./screens/BookmarksScreen').then(m => ({ default: m.BookmarksScreen })));
const PrayerTimesScreen = lazy(() => import('./screens/PrayerTimesScreen').then(m => ({ default: m.PrayerTimesScreen })));
const QiblaScreen = lazy(() => import('./screens/QiblaScreen').then(m => ({ default: m.QiblaScreen })));
const AccountScreen = lazy(() => import('./screens/AccountScreen').then(m => ({ default: m.AccountScreen })));
const DocumentScreen = lazy(() => import('./screens/DocumentScreen').then(m => ({ default: m.DocumentScreen })));

/**
 * Навигация приложения — два уровня.
 *
 *   • `tabs` — корневые разделы, переключает нижняя панель.
 *   • Экраны «поверх» (сура, закладки, лента азкаров) — панель вкладок
 *     скрыта, назад ведёт плавающий хедер самого экрана.
 *
 * Каждая вкладка хранит свою вертикальную прокрутку в TabPager.
 */
type Screen =
  | { name: 'tabs'; tab: TabId }
  | { name: 'azkar-category'; category: AzkarCategoryId; resume?: boolean }
  | { name: 'tasbih' }
  | { name: 'quran-search' }
  | { name: 'bookmarks' }
  | { name: 'account' }
  | { name: 'surah'; number: number; initialAyah?: number }
  // Кибла ушла из вкладок: открывается с экрана намаза и имеет свою
  // запись в истории, поэтому системная «назад» возвращает к намазу.
  // Намаз — отдельный экран по кнопке на главной, со своей записью в истории.
  | { name: 'prayer' }
  | { name: 'qibla' }
  // Плеер — отдельный экран, а не лист поверх: слушают Коран иначе, чем
  // читают, и у слушания своя запись в истории. Что именно звучит, экран
  // не хранит — это состояние общего аудио, иначе оно разошлось бы с
  // полоской на вкладках.
  | { name: 'player' }
  // Юридические документы — вложенный экран, а не ссылка наружу: они
  // лежат в пакете и обязаны открываться без интернета.
  | { name: 'document'; doc: DocumentId };

/**
 * Заглушка на время подгрузки чанка экрана.
 *
 * Пустой блок в полную высоту, без спиннера: чанки лежат в пакете
 * приложения и приезжают за десятки миллисекунд, а мелькнувший индикатор
 * читается как сбой. Высоту держим, чтобы фон темы не схлопывался.
 */
function ScreenFallback() {
  return <div style={{ minHeight: '100dvh' }} aria-hidden="true" />;
}

const INITIAL_SCREEN: Screen = { name: 'tabs', tab: 'quran' };

/** Припаркованные вкладки — живой экран под жестом «назад» (см. navigate). */
const liveTabsScreen = () => document.querySelector<HTMLElement>('[data-app-screen="parked"]');

/**
 * Где стоят вкладки под экраном «поверх»: за левым краем, на две ширины.
 * Сдвиг, а не `content-visibility`/`visibility` — см. комментарий у Shell.
 */
const PARKED_SHIFT = 'translateX(-200%)';

export default function App() {
  const podcastActive = usePodcastActive();
  const [inlinePlayerVisible, setInlinePlayerVisible] = useState(false);
  const podcastPage = usePodcastPage();
  function switchPlayer(podcast: boolean) {
    showPlayer(podcast);
    scrollTabToTop('player');
  }
  useInterfaceEffects();
  const { theme, setTheme } = useTheme();
  const tabPreference = useSyncExternalStore(onProfileChange, readTabPreference);
  const {recordings} = useLibrary();
  const feed = useMemo(()=>shortLectures(recordings),[recordings]);
  const hasFeed = !!feed;
  const tabOrder = useMemo(() => visibleTabOrder(tabPreference,hasFeed), [tabPreference,hasFeed]);
  /**
   * Стек экранов — источник истины. History API от него производен.
   *
   * Раньше в состоянии жил ровно один `screen`, а история была
   * единственной памятью о том, откуда пришли. Из этого следовали три
   * дефекта:
   *
   *   • стрелка «назад» из режимов чтения делала `pushState`, а не возврат
   *     (она обязана вести к выбору суры, а не по истории), поэтому цикл
   *     «вошёл в суру → вышел» добавлял ДВЕ записи и стек рос без предела;
   *   • метка «мы в корне» оставалась только на записи 0, и аппаратная
   *     «назад» на Android с главного экрана проваливалась обратно в суру
   *     вместо сворачивания приложения;
   *   • жест возврата и кнопка вели себя по-разному на внешне одинаковых
   *     экранах: у части `goBack`, у части `goQuranHome`.
   *
   * Со стеком всё три уходят структурно. В историю кладётся только глубина;
   * `popstate` приводит стек к ней идемпотентно, поэтому флаги «не
   * реагировать на собственный переход» не нужны — главный источник ошибок
   * в таких схемах снимается дизайном.
   */
  const [stack, setStack] = useState<Screen[]>([INITIAL_SCREEN]);
  const screen = stack[stack.length - 1];
  const searchPosition = useRef<SearchPosition | null>(null);
  /**
   * Синхронное зеркало стека.
   *
   * Нужно потому, что `history.pushState` — побочный эффект, а обновляющая
   * функция `setStack` обязана быть чистой: в строгом режиме React вызывает
   * её дважды, и запись истории добавилась бы два раза. Ref даёт актуальную
   * длину прямо в обработчике события, до того как React перерисует.
   * Переходы снимками (lib/navTransition.ts) откладывают перерисовку на
   * кадр, поэтому зеркало обновляется сразу, а `setStack` — внутри
   * перехода.
   */
  const stackRef = useRef<Screen[]>([INITIAL_SCREEN]);
  const [backPreview, setBackPreview] = useState<IosBackPreview | null>(null);
  /**
   * Проигрывать ли короткое появление у следующего экрана.
   *
   * Только на переходах ВПЕРЁД. Возврат — свайпом, кнопкой или системной
   * «назад» — не анимируется: экран, к которому вернулись, уже был виден
   * человеку, и повторное проявление читается как мигание. На первом кадре
   * приложения тоже не анимируем: там ещё стоит нативная заставка.
   *
   * Раньше это решалось атрибутом `data-ios-edge-back-commit` на <html> и
   * правилом `animation: none` в CSS. Приём давал ровно тот дефект, от
   * которого защищал: снятие атрибута меняло вычисленное `animation-name`
   * с `none` на имя, и по спецификации CSS Animations запускалась НОВАЯ
   * анимация — через пару кадров после жеста экран гас до 72% и проявлялся
   * заново.
   */
  const [animateEnter, setAnimateEnter] = useState(false);
  const isCosmic = themeMode(theme) === 'cosmic';
  const cosmicVariant = theme === 'cosmos'
    ? 'cosmos' as const
    : theme === 'aurora2' ? 'aurora2' as const : 'aurora' as const;
  const isDotted = theme === 'aurora';

  // ── History-API routing ──────────────────────────────────────────────────
  // Каждый переход вперёд кладёт в history запись со следующим Screen.
  // Системный «назад» (edge-swipe на iOS, аппаратная кнопка на Android,
  // кнопка браузера) прилетает как popstate и превращается обратно в
  // setScreen — отдельной проводки не нужно.  Кнопки «назад» внутри
  // экранов обычно зовут goBack() (= history.back()). Исключение — экран
  // суры: его стрелка всегда ведёт к выбору суры.
  //
  // Переключение вкладки — тоже переход вперёд: системный «назад»
  // возвращает на предыдущую вкладку, а не выбрасывает из приложения
  // сразу.  На Android это ожидаемое поведение.
  /**
   * Переход между экранами.
   *
   * Всегда вперёд: кладёт экран на вершину стека и добавляет запись в
   * историю. Возвраты идут через `goBack` и `goQuranHome` — они не
   * добавляют записей, а снимают их.
   */
  const navigate = (next: Screen) => {
    // Тот же экран уже наверху — второй тап по той же строке (двойной тап,
    // дребезг) не открывает суру второй раз поверх первой.
    const top = stackRef.current[stackRef.current.length - 1];
    if (JSON.stringify(top) === JSON.stringify(next)) return;

    // Для интерактивного iOS edge-pop сохраняем настоящий DOM уходящего
    // экрана. Во время жеста он будет виден под текущим — как предыдущий
    // UIViewController под верхним экраном UINavigationController.
    // Клонируем узел, а не сериализуем в outerHTML: строка потом заново
    // разбиралась WebKit'ом в первом кадре жеста, и это была самая дорогая
    // часть свайпа назад. Атрибут data-app-screen с копии снимаем, иначе
    // следующий querySelector нашёл бы клон вместо настоящего экрана.
    //
    // Клон нужен только экранам «поверх»: у корневых вкладок нет жеста
    // возврата от края, и preview им показывать негде. Раньше клонировали
    // всегда — и выход из суры к списку тратил длинную синхронную задачу
    // ровно в кадре перехода, копируя сотни статей с span'ом на каждое
    // слово. Это и ощущалось как рывок при нажатии «назад».
    // Снять фокус с клавиатуры перед открытием чтения.
    const focused = document.activeElement;
    if (focused instanceof HTMLElement && focused !== document.body) focused.blur();

    // 🔴 Возврат к вкладкам показывает под жестом ЖИВЫЕ вкладки, а не клон
    // (владелец, iPhone, 2026-10-05: «Азкары → Вечерние, свайп назад — под
    // экраном полностью тёмный экран, и только потом появляются заголовок и
    // плитки»). Клон вкладок не уносил положений прокрутки, лента в нём
    // теряла опору и схлопывалась в ноль — под жестом был голый фон темы.
    // А после отпускания вкладки проявлялись с задержкой: парковка была
    // `content-visibility: hidden`, и WebKit рисовал их заново. Теперь
    // вкладки паркуются за краем экрана (Shell ниже) и на время жеста
    // выезжают из-под уходящего экрана сами — со своей прокруткой, шапкой и
    // меню. Из поиска возвращаемся к выдаче, из остальных мест — к вкладкам.
    const returnsToTabs = screen.name === 'tabs' || (next.name === 'surah' && screen.name !== 'quran-search');
    const needsPreview = next.name !== 'tabs' && !returnsToTabs;
    const node = needsPreview
      ? document.querySelector<HTMLElement>('[data-app-screen="current"]')
      : null;
    let captured: IosBackPreview | null = next.name !== 'tabs' && returnsToTabs
      ? { live: liveTabsScreen, parkedTransform: PARKED_SHIFT }
      : null;
    if (node) {
      const clone = node.cloneNode(true) as HTMLElement;
      clone.removeAttribute('data-app-screen');
      // Класс анимации появления с копии тоже снимаем. Вставка элемента с
      // непустым animation-name запускает анимацию заново — и preview под
      // пальцем гас до 72% и проявлялся. Тот самый дефект, от которого
      // избавились на самом экране, переезжал в его копию.
      clone.classList.remove('app-screen-enter');
      // cloneNode не переносит прокрутку вложенного списка.
      const hits = clone.querySelector<HTMLElement>('.qs-content');
      if (hits) hits.style.transform = `translateY(-${node.querySelector('.qs-results')?.scrollTop ?? 0}px)`;
      captured = { node: clone, scrollY: window.scrollY };
    }
    setBackPreview(captured);

    edgeBackRef.current = false;
    const current = stackRef.current;
    history.pushState({ depth: current.length }, '');
    // Экран «поверх» выезжает справа, как в UINavigationController
    // (lib/navTransition.ts). Смена вкладки — без выезда, коротким
    // проявлением, как и там, где View Transitions нет.
    // Зеркало стека — сразу, перерисовка — внутри перехода (она там
    // откладывается на кадр). Иначе второй тап в том же кадре прочитал бы
    // старую глубину и записал в историю ту же.
    const nextStack = [...current, next];
    stackRef.current = nextStack;
    // В колбэке — текущее зеркало, а не замкнутое значение: если до
    // колбэка успел прийти popstate, побеждает самое свежее состояние,
    // в каком бы порядке браузер ни вызвал колбэки.
    const animated = runNavTransition(next.name === 'tabs' || next.name === 'quran-search' ? 'none' : 'push', () => {
      setAnimateEnter(false);
      setStack(stackRef.current);
    });
    if (!animated) setAnimateEnter(true);
  };

  /**
   * Возврат свайпом от края уже показан жестом. Метка говорит обработчику
   * popstate не проигрывать его второй раз снимками.
   */
  const edgeBackRef = useRef(false);
  const edgeBack = () => { edgeBackRef.current = true; goBack(); };
  const edgeQuranHome = () => { edgeBackRef.current = true; goQuranHome(); };

  /** Шаг назад: снимаем одну запись истории, стек выровняет popstate. */
  const goBack = () => {
    setAnimateEnter(false);
    history.back();
  };

  /**
   * Возврат к выбору суры из режимов чтения.
   *
   * Не переход вперёд: ищем в стеке ближайшую снизу запись «вкладка Коран»
   * и снимаем ровно столько записей истории, сколько до неё. Раньше здесь
   * был `pushState`, и выход из суры добавлял запись вместо того, чтобы
   * её снять.
   */
  const goQuranHome = () => {
    setAnimateEnter(false);
    // Открыт попап — его запись лежит сверху. Один шаг назад закроет его,
    // а не уведёт с экрана; арифметику по глубине в этот момент применять
    // нельзя, она считает только экраны.
    if (history.state?.sheet) {
      history.back();
      return;
    }
    // Обратный цикл, а не findLastIndex: цель сборки — ES2020, где его нет.
    if (stackRef.current[stackRef.current.length - 2]?.name === 'quran-search') {
      goBack();
      return;
    }
    const steps = stepsToQuranHome(stackRef.current);
    if (steps > 0) {
      history.go(-steps);
      return;
    }
    // steps === 0 — либо мы уже на выборе суры, либо его нет в стеке
    // (состояние восстановилось из чужой истории). Во втором случае идём
    // вперёд, в первом делать нечего.
    if (screen.name !== 'tabs' || screen.tab !== 'quran') {
      navigate({ name: 'tabs', tab: 'quran' });
    }
  };

  useEffect(() => {
    // Привязываем текущую запись истории к стартовому экрану, чтобы
    // последующие history.back() не откатились в состояние, оставшееся
    // от прошлой перезагрузки или hot-reload'а.
    // `root: true` помечает самую первую запись истории.  По ней
    // обработчик аппаратной «назад» на Android отличает «мы в корне,
    // выходить» от «есть куда возвращаться» — см. lib/androidBack.ts.
    // Глубина 0 помечает корень. По ней обработчик аппаратной «назад» на
    // Android отличает «мы в корне, сворачиваться» от «есть куда
    // возвращаться» — см. lib/androidBack.ts. Раньше признаком был флаг
    // `root`, и он оставался только на записи 0, хотя корневым экраном
    // приложение считало любую вкладку.
    history.replaceState({ depth: 0 }, '');
    const onPop = (e: PopStateEvent) => {
      setAnimateEnter(false);
      const fromEdge = edgeBackRef.current;
      edgeBackRef.current = false;
      // Запись попапа не несёт глубины и экраном не является: её обработает
      // сам попап, он закроется и снимет запись.
      if (e.state?.sheet) return;
      const depth = typeof e.state?.depth === 'number' ? e.state.depth : 0;
      const current = stackRef.current;
      const next = reconcile(current, depth, INITIAL_SCREEN);
      // Приведение идемпотентно: тот же массив означает «менять нечего».
      // На этом держится отсутствие флагов «это мой собственный переход» —
      // главного источника ошибок в подобных схемах.
      if (next === current) return;
      // Глубина оказалась больше стека — человек нажал «вперёд» в браузере
      // либо страница перезагрузилась поверх чужой истории. reconcile
      // свернул нас в корень; чиним и историю, чтобы дальше стек и глубина
      // снова совпадали.
      if (depth + 1 > current.length) history.replaceState({ depth: 0 }, '');
      // Возврат кнопкой «назад», системной «назад» Android или браузера —
      // экран уезжает вправо; свайп от края свою анимацию уже показал.
      stackRef.current = next;
      runNavTransition(fromEdge ? 'none' : 'pop', () => setStack(stackRef.current));
    };
    window.addEventListener('popstate', onPop);
    const unwireBack = wireAndroidBackButton();
    const recover = requestAnimationFrame(() => {
      const last = takeReaderRecovery();
      if (!last || stackRef.current.length !== 1 || stackRef.current[0] !== INITIAL_SCREEN) return;
      if (Number.isInteger(last.ayah) && last.ayah >= 1 && last.ayah <= SURAH_BY_NUMBER[last.surah]?.ayahs) {
        navigate({ name: 'surah', number: last.surah, initialAyah: last.ayah });
      }
    });
    return () => {
      window.removeEventListener('popstate', onPop);
      cancelAnimationFrame(recover);
      unwireBack();
    };
  }, []);

  // Обновляем <style id="tajweed-palette">. В нём только реально
  // запрошенные в этой сессии постраничные семейства, не все 604.
  // Пересобирается на смену темы: базовая палитра переключается между
  // тёмной и светлой, иначе на светлой странице каллиграфия рисовалась
  // бы белым по белому.
  useEffect(() => { applyPaletteToDocument(); }, [theme]);

  // Переменные подсветки — на первый кадр и на каждую смену темы.
  // Светлая тема принудительно сводит стиль подсветки к 'color'
  // независимо от сохранённого выбора, поэтому результат зависит от
  // темы и пересчитывается вместе с ней.
  useEffect(() => { applyHighlightVars(theme); }, [theme]);

  // Нативный статус-бар (iOS + Android) под тему.  В вебе no-op.
  useEffect(() => { syncStatusBarToTheme(theme); }, [theme]);

  // Снять нативный сплэш после первого отрисованного кадра.  Конфиг
  // держит заставку до явного вызова (launchAutoHide: false), поэтому
  // без этого эффекта приложение зависло бы на ней — ровно та ошибка,
  // что осталась незамеченной в прежнем QuranIng.
  // Снятие заставки и анимация появления — lib/launchReveal.ts.
  useEffect(() => { runLaunchReveal(); }, []);

  // Системная панель вкладок iOS 26 (lib/nativeTabBar.ts): выяснить режим и
  // подготовить вкладки, пока экран закрыт заставкой.
  const tabIcons = textileTheme(theme);
  useEffect(() => { void syncNativeTabs(tabOrder, tabIcons); }, [tabOrder, tabIcons]);

  // Прогрев чтения (2026-10-04, плавность открытия суры). Замер: первое
  // открытие Аль-Бакары — 835 мс до первого аята, повторное — 203: разница
  // — модуль экрана суры и карта аятов verses.json (1,4 МБ разбора). Берём
  // их заранее, когда заставка уже ушла и главная отрисована, — а не в
  // момент тапа. Таймер, а не rAF/idle: в WKWebView нет
  // requestIdleCallback, а rAF не тикает в фоне.
  useEffect(() => {
    const id = window.setTimeout(() => {
      // Модуль — только в нативной сборке: там он лежит в пакете. На сайте
      // неудачная загрузка чанка (плохая сеть) могла бы запомниться
      // браузером и сломать и настоящее открытие суры.
      if (Capacitor.isNativePlatform()) void loadSurahScreen().catch(() => undefined);
      // Динамически: qcf4 живёт в чанке чтения и не должен утяжелять главный.
      void import('./lib/qcf4').then(m => m.loadVersesJson()).catch(() => undefined);
    }, 1800);
    return () => window.clearTimeout(id);
  }, []);

  // Переводы Корана лежат отдельным чанком, чтобы не задерживать первый
  // кадр. Прогреваем их в простое сразу после него: к моменту, когда
  // человек откроет суру или начнёт искать, словарь обычно уже готов.
  useEffect(() => { warmQuranSources(); }, []);

  // Локальные напоминания живут независимо от вкладки «Намаз»: при каждом
  // запуске и возврате приложения обновляем ближайшие даты по основному
  // расписанию. Разрешение здесь не запрашивается — только после явного тапа
  // человека по колокольчику на экране намаза.
  useEffect(() => {
    let stop = () => {};
    let disposed = false;
    void startPrayerAlarmScheduler(() => {
      const list = readCities();
      const id = readActiveId(list);
      return list.find(city => city.id === id) ?? list[0] ?? null;
    }).then(unwire => {
      if (disposed) unwire();
      else stop = unwire;
    });
    return () => {
      disposed = true;
      stop();
    };
  }, []);

  // ── Позиция прокрутки вкладок ────────────────────────────────────────────
  // У каждой вкладки своя прокрутка (TabPager), и позиция хранится в ней
  // сама — прежняя ручная память (`tabScrollRef`) не нужна. Окно на
  // вкладках стоит в начале: экран «поверх» мог оставить его прокрученным,
  // а под вкладками ему прокручивать нечего.
  const onTabs = screen.name === 'tabs';
  useCatalogSync(screen.name === 'tabs' && (screen.tab === 'podcasts' || screen.tab === 'feed'));
  useListenSync(screen.name === 'tabs' && (screen.tab === 'podcasts' || screen.tab === 'feed' || screen.tab === 'player'));
  useLayoutEffect(() => {
    if (onTabs && window.scrollY !== 0) window.scrollTo(0, 0);
  }, [onTabs]);

  // Экраны «поверх» всегда открываются с начала.  Исключение — сура:
  // она сама восстанавливает позицию чтения, и сброс здесь гонялся бы
  // с её эффектом.
  //
  // Ключ зависимости — не только имя экрана. Раньше стояло `screen.name`, и
  // переход «документ → другой документ» сбросом не считался: имя то же,
  // эффект не срабатывал, и второй документ открывался на прокрутке
  // первого. То же касается двух разных лент азкаров.
  const overlayKey = screen.name === 'document' ? `document:${screen.doc}`
    : screen.name === 'azkar-category' ? `azkar:${screen.category}`
    : screen.name;
  useLayoutEffect(() => {
    if (screen.name === 'tabs' || screen.name === 'surah') return;
    window.scrollTo(0, 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [overlayKey]);

  // ── Экраны «поверх» ──────────────────────────────────────────────────────
  //
  // Экран «поверх» рисуется НАД припаркованной вкладкой (см. ниже), а не
  // вместо неё.
  let overlay: ReactNode = null;
  if (screen.name === 'quran-search') {
    overlay = (
      <Shell key="quran-search" fullBleed isCosmic={isCosmic} isDotted={isDotted}
        onEdgeBack={edgeBack} edgeBackPreview={{ live: liveTabsScreen, parkedTransform: PARKED_SHIFT }}>
        <ErrorBoundary name="QuranSearchScreen" onReset={goBack}>
          <QuranSearchScreen
            initial={searchPosition.current}
            onCancel={goBack}
            onOpen={(number, initialAyah, position) => {
              searchPosition.current = position;
              navigate({ name: 'surah', number, initialAyah });
            }}
          />
        </ErrorBoundary>
      </Shell>
    );
  }

  if (screen.name === 'surah') {
    overlay = (
      <Shell key="surah" isCosmic={isCosmic} isDotted={isDotted} animateEnter={animateEnter} onEdgeBack={edgeQuranHome} edgeBackPreview={backPreview}>
        <Suspense fallback={<ScreenFallback />}>
        <ErrorBoundary name="SurahScreen" onReset={goQuranHome}>
          <SurahScreen
            key={screen.number}
            onPickSurah={number => {
              // Keep the original back target even after many chapters.
              const stack = stackRef.current;
              const top = stack[stack.length - 1];
              if (top.name !== 'surah' || top.number === number) return;
              stackRef.current = [...stack.slice(0, -1), { name: 'surah', number, initialAyah: 1 }];
              setAnimateEnter(false);
              setStack(stackRef.current);
            }}
            surahNumber={screen.number}
            initialAyah={screen.initialAyah}
            theme={theme}
            setTheme={setTheme}
            onBack={goQuranHome}
          />
        </ErrorBoundary>
        </Suspense>
        {/* Та же капсула звука, что на вкладках (владелец 2026-10-04): тап
            или свайп вверх открывает полный плеер. Панели вкладок здесь
            нет — капсула над домашней полосой. */}
        <MiniPlayer placement="screen" onOpen={() => {switchPlayer(podcastActive);navigate(podcastActive ? {name:'tabs',tab:'player'} : { name: 'player' });}} />
        <AudioErrorPlate placement="screen" />
      </Shell>
    );
  }

  if (screen.name === 'qibla') {
    overlay = (
      <Shell key="qibla" isCosmic={isCosmic} isDotted={isDotted} animateEnter={animateEnter} onEdgeBack={edgeBack} edgeBackPreview={backPreview}>
        <Suspense fallback={<ScreenFallback />}>
        <ErrorBoundary name="QiblaScreen" onReset={goBack}>
          <QiblaScreen theme={theme} setTheme={setTheme} onBack={goBack} />
        </ErrorBoundary>
        </Suspense>
      </Shell>
    );
  }

  if (screen.name === 'player') {
    overlay = (
      <Shell key="player" isCosmic={isCosmic} isDotted={isDotted} animateEnter={animateEnter} onEdgeBack={edgeBack} edgeBackPreview={backPreview}>
        <Suspense fallback={<ScreenFallback />}>
        <ErrorBoundary name="PlayerScreen" onReset={goBack}>
          <PlayerScreen onBack={goBack} />
        </ErrorBoundary>
        </Suspense>
      </Shell>
    );
  }

  if (screen.name === 'document') {
    overlay = (
      <Shell key="document" isCosmic={isCosmic} isDotted={isDotted} animateEnter={animateEnter} onEdgeBack={edgeBack} edgeBackPreview={backPreview}>
        <Suspense fallback={<ScreenFallback />}>
        <ErrorBoundary name="DocumentScreen" onReset={goBack}>
          <DocumentScreen doc={screen.doc} onBack={goBack} />
        </ErrorBoundary>
        </Suspense>
      </Shell>
    );
  }

  // Аккаунт — обычный экран-пуш, а не вкладка: с ним работают редко, и место
  // в нижней панели ему не по чину. Открывается кнопкой в шапке главной.
  if (screen.name === 'account') {
    overlay = (
      <Shell key="account" isCosmic={isCosmic} isDotted={isDotted} animateEnter={animateEnter} onEdgeBack={edgeBack} edgeBackPreview={backPreview}>
        <Suspense fallback={<ScreenFallback />}>
        <ErrorBoundary name="AccountScreen" onReset={goBack}>
          <AccountScreen
            tabOrder={tabOrder}
            hasFeed={hasFeed}
            theme={theme}
            setTheme={setTheme}
            onBack={goBack}
            onOpenDocument={doc => navigate({ name: 'document', doc })}
          />
        </ErrorBoundary>
        </Suspense>
      </Shell>
    );
  }

  if (screen.name === 'prayer') {
    overlay = (
      <Shell key="prayer" isCosmic={isCosmic} isDotted={isDotted} animateEnter={animateEnter} onEdgeBack={edgeBack} edgeBackPreview={backPreview}>
        <Suspense fallback={<ScreenFallback />}>
        <ErrorBoundary name="PrayerTimesScreen" onReset={goBack}>
          <PrayerTimesScreen
            theme={theme}
            setTheme={setTheme}
            onBack={goBack}
            onOpenQibla={() => navigate({ name: 'qibla' })}
          />
        </ErrorBoundary>
        </Suspense>
        {/* Намаз ушёл из нижнего меню в отдельный экран, и полоска звучащей
            суры пропала вместе с меню. Возвращаем её: включённую суру надо
            уметь остановить и здесь. Панели вкладок нет — полоска над
            домашней полосой. */}
        <MiniPlayer placement="screen" onOpen={() => {switchPlayer(podcastActive);navigate(podcastActive ? {name:'tabs',tab:'player'} : { name: 'player' });}} />
        <AudioErrorPlate placement="screen" />
      </Shell>
    );
  }

  if (screen.name === 'bookmarks') {
    overlay = (
      <Shell key="bookmarks" fullBleed isCosmic={isCosmic} isDotted={isDotted} animateEnter={animateEnter} onEdgeBack={edgeBack} edgeBackPreview={backPreview}>
        <Suspense fallback={<ScreenFallback />}>
        <ErrorBoundary name="BookmarksScreen" onReset={goBack}>
          <BookmarksScreen
            onBack={goBack}
            onOpen={(number, ayah) => navigate({ name: 'surah', number, initialAyah: ayah })}
          />
        </ErrorBoundary>
        </Suspense>
      </Shell>
    );
  }

  if (screen.name === 'tasbih') {
    overlay = (
      <Shell key="tasbih" fullBleed isCosmic={isCosmic} isDotted={isDotted} animateEnter={animateEnter} onEdgeBack={edgeBack} edgeBackPreview={backPreview}>
        <Suspense fallback={<ScreenFallback />}>
        <ErrorBoundary name="TasbihScreen" onReset={goBack}>
          <TasbihScreen onBack={goBack} theme={theme} />
        </ErrorBoundary>
        </Suspense>
      </Shell>
    );
  }

  if (screen.name === 'azkar-category') {
    overlay = (
      <Shell key="azkar-category" isCosmic={isCosmic} isDotted={isDotted} animateEnter={animateEnter} onEdgeBack={edgeBack} edgeBackPreview={backPreview}>
        <Suspense fallback={<ScreenFallback />}>
        <ErrorBoundary name="AzkarCategoryScreen" onReset={goBack}>
          <AzkarCategoryScreen
            category={screen.category} resume={screen.resume}
            theme={theme}
            setTheme={setTheme}
            onBack={goBack}
          />
        </ErrorBoundary>
        </Suspense>
      </Shell>
    );
  }

  // ── Корневые вкладки ─────────────────────────────────────────────────────
  //
  // 🔴 Вкладка под экраном «поверх» не размонтируется, а паркуется
  // (Quran Ing, 2026-10-04, плавность закрытия суры).
  //
  // Замер: закрытие суры упиралось в перерисовку главной — смонтировать 114
  // строк, разложить их с арабским шрифтом заново (~100 мс без замедления
  // процессора, ×4 — 330). Теперь вкладка остаётся в DOM и паркуется за
  // краем экрана (Shell, PARKED_SHIFT; до 2026-10-05 — `content-visibility:
  // hidden`, почему ушли от него — там же): браузер её не рисует, но хранит
  // раскладку, и возврат — это снять сдвиг. Лента недавних обновляется при возврате.
  //
  // Что припаркованная вкладка НЕ держит: мини-плеер и плашку звука (у
  // экранов «поверх» свои). Слой космической темы у неё и не свой — он
  // один на приложение (ниже). Нижняя веб-панель остаётся: жест «назад»
  // показывает её вместе с вкладками. Системную панель iOS 26 TabBar при
  // парковке прячет, и под жестом её нет: она лежит над веб-вью и ехать
  // вместе со страницей не может — появляется после возврата. Атрибут
  // `data-app-screen` у неё `parked`: по нему жест «назад» находит живые
  // вкладки (liveTabsScreen).
  //
  // Постоянный ключ Shell сохраняет страницы при переключении кнопками.
  const baseTabEntry = [...stack].reverse().find(s => s.name === 'tabs');
  const tab: TabId = baseTabEntry?.name === 'tabs' && tabOrder.includes(baseTabEntry.tab) ? baseTabEntry.tab : 'quran';
  const hideMiniPlayer = tab === 'feed' || tab === 'player' || (tab === 'podcasts' && podcastActive && inlinePlayerVisible);
  const parked = overlay != null;
  const selectTab = (next: TabId) => {
    if (next === tab) {
      // TabBar вызывает этот путь только после двух быстрых тапов
      // по активной вкладке «Коран» — прокручиваем её к началу.
      scrollTabToTop(next);
      return;
    }
    navigate({ name: 'tabs', tab: next });
  };
  return (
    <>
    {/* Слой космической темы — один на всё приложение, под всеми экранами.
        Раньше он был у каждого экрана свой и у припаркованных вкладок
        выключался: под жестом «назад» вкладки стояли без неба, а после
        отпускания слой монтировался рывком, и звёзды стартовали заново
        (ревью 2026-10-05). Экраны на космических темах прозрачны и видят
        его сквозь себя; уезжающий под жестом экран на это время
        непрозрачен (IosEdgeBackGesture). Работы на кадр не прибавилось:
        слой и раньше крутился ровно один — у видимого экрана. */}
    {isCosmic && (
      // Своя изоляция и уровень ниже экранов: внутренние уровни слоя (у
      // первой «Авроры» плёнка 900) не выходят за него и не накрывают
      // экраны и порталы — шторки, меню, листы (39–60). Раньше эту границу
      // давал изолированный Shell, в котором слой жил.
      <div aria-hidden="true" style={{ position: 'fixed', inset: 0, zIndex: 0, isolation: 'isolate', pointerEvents: 'none' }}>
        <CosmicLayer variant={cosmicVariant} />
      </div>
    )}
    <Shell key="tabs" parked={parked} isCosmic={isCosmic} isDotted={isDotted} animateEnter={false}>
      {/* TabBar снаружи пейджера: иначе панель вкладок пропадала бы на
          время подгрузки чанка экрана. */}
      <TabPager
        order={tabOrder}
        active={tab}
        enabled={!parked}
        fallback={<ScreenFallback />}
        renderTab={(id, isActive, frame) => (id === 'player'
          ? (
            <ErrorBoundary name="PlayerScreen">
              <PlayerMode podcast={podcastPage} active={isActive && !parked} onSwitch={switchPlayer}
                quran={<PlayerScreen placement="tab" active={!podcastPage && isActive && !parked} />}
                lectures={<LessonPlayer active={podcastPage && isActive && !parked} />}
              />
            </ErrorBoundary>
          )
          : id === 'feed' && feed ? (
            <ErrorBoundary name="AudioFeed">
              <AudioFeedScreen queue={feed} active={isActive && !parked}/>
            </ErrorBoundary>
          )
          : id === 'podcasts' ? (
            <ErrorBoundary name="Podcasts">
              <Podcasts onInlinePlayer={setInlinePlayerVisible} frame={frame} active={isActive && !parked} openPlayer={() => { switchPlayer(true); selectTab('player'); }} />
            </ErrorBoundary>
          )
          : id === 'questions' ? (
            <ErrorBoundary name="Questions">
              <Questions frame={frame} active={isActive && !parked} />
            </ErrorBoundary>
          )
          : id === 'afisha' ? (
            <ErrorBoundary name="Afisha">
              <Afisha frame={frame} active={isActive && !parked} />
            </ErrorBoundary>
          )
          : id === 'quran'
          ? (
            <ErrorBoundary name="SurahPicker">
              <SurahPicker
                frame={frame}
                active={isActive && !parked}
                onSearch={() => {
                  // WebKit открывает клавиатуру в рамках исходного касания.
                  searchPosition.current = null;
                  flushSync(() => navigate({ name: 'quran-search' }));
                }}
                onSelectSurah={(n, ayah) => navigate({ name: 'surah', number: n, initialAyah: ayah })}
                onBookmarks={() => navigate({ name: 'bookmarks' })}
                onPrayer={() => navigate({ name: 'prayer' })}
                onAccount={() => navigate({ name: 'account' })}
                theme={theme}
                setTheme={setTheme}
              />
            </ErrorBoundary>
          )
          : (
            <ErrorBoundary name="AzkarScreen">
              <AzkarScreen
                frame={frame}
                active={isActive && !parked}
                theme={theme}
                setTheme={setTheme}
                onOpenCategory={(category, resume) => navigate({ name: 'azkar-category', category, resume })}
                onOpenTasbih={() => navigate({ name: 'tasbih' })}
              />
            </ErrorBoundary>
          ))}
      />
      {/* При свайпе назад видна живая вкладка вместе с мини-плеером.
          Оставляем его в inert-слое и сохраняем отступ списка под ним. */}
      <div
        data-tab-chrome="quran podcasts questions afisha azkar"
        data-chrome-off={hideMiniPlayer ? '' : undefined}
        style={{ display: 'contents' }}
      >
        <MiniPlayer onOpen={() => {switchPlayer(podcastActive);selectTab('player');}} hidden={hideMiniPlayer} />
      </div>
      {!parked && <AudioErrorPlate />}
      {/* Под шторкой и во время возврата веб-панель остаётся частью вкладок. */}
      <TabBar
        order={tabOrder}
        active={tab}
        theme={theme}
        onSelect={selectTab}
        parked={parked}
      />
    </Shell>
    {overlay}
    </>
  );
}

/** Общая обёртка: фон темы под контентом, контент над ним.
 *  Космос и бумага взаимоисключающи — это разные темы, — но проверки
 *  независимы, чтобы добавление третьего фона не требовало правки
 *  условий. */
function Shell({
  isCosmic,
  isDotted,
  onEdgeBack,
  edgeBackPreview,
  animateEnter,
  parked = false,
  fullBleed = false,
  children,
}: {
  /**
   * Вкладка под экраном «поверх»: в DOM, за краем экрана.
   *
   * 🔴 Сдвигом, а не `content-visibility: hidden` и не `visibility`, как
   * было до 2026-10-05. Скрытую так вкладку нельзя показать под жестом
   * «назад», а после возврата WebKit рисовал её заново с задержкой — под
   * уезжающим экраном был голый фон темы, потом проявлялись шапка и плитки
   * (владелец, iPhone). `visibility` вдобавок наследуется, и Blink терял его
   * смену у анимируемых потомков (TabPager, 2026-10-05). За кадром браузер
   * вкладку не рисует; раскладка при этом живая, поэтому возврат — снять
   * сдвиг, без раскладки 114 строк заново.
   */
  parked?: boolean;
  fullBleed?: boolean;
  isCosmic: boolean;
  isDotted: boolean;
  onEdgeBack?: () => void;
  edgeBackPreview?: IosBackPreview | null;
  /** Проигрывать короткое появление. Только на переходах вперёд. */
  animateEnter?: boolean;
  children: ReactNode;
}) {
  const currentScreenRef = useRef<HTMLDivElement>(null);

  return (
    <>
      <div
        ref={currentScreenRef}
        data-app-screen={parked ? 'parked' : 'current'}
        className={parked ? 'app-screen-parked' : (animateEnter ? 'app-screen-enter' : undefined)}
        aria-hidden={parked || undefined}
        // inert: припаркованная вкладка не ловит фокус и касания.
        // React 18 атрибута не знает — передаём пустой строкой. 🔴 При
        // переходе на React 19 заменить на `inert={parked}`: там пустая
        // строка значит false, и парковка молча перестанет блокировать.
        {...(parked ? { inert: '' } : {})}
        style={{
          // Парковка — экран во весь вьюпорт за левым краем (PARKED_SHIFT):
          // вне потока документа, не рисуется (за кадром), но раскладка,
          // прокрутка ленты и страниц — живые. Жест «назад» выводит его
          // из-под уходящего экрана, сдвигая `transform` (IosEdgeBackGesture).
          ...(parked
            ? { position: 'fixed' as const, inset: 0, overflow: 'hidden', transform: PARKED_SHIFT }
            : { position: 'relative' as const, minHeight: '100dvh' }),
          zIndex: 1,
          isolation: 'isolate',
          background: isDotted
            ? 'radial-gradient(circle, rgba(116, 106, 92, 0.16) 1.45px, transparent 1.7px) 18px 9px / 60px 60px, var(--surface)'
            : (isCosmic ? 'transparent' : 'var(--surface)'),
        }}
      >
        <div style={{ position: 'relative', zIndex: 1 }}>
          {children}
        </div>
        {/* Крышка под системной строкой входит в уходящий экран и движется
            вместе с ним во время интерактивного edge-pop. */}
        {!parked && !fullBleed && <StatusBarScrim />}
      </div>
      {onEdgeBack && (
        <IosEdgeBackGesture
          onBack={onEdgeBack}
          currentScreenRef={currentScreenRef}
          preview={edgeBackPreview}
        />
      )}
    </>
  );
}
