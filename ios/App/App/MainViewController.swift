import UIKit
import Capacitor

/// Подкласс моста Capacitor для нативной настройки WKWebView.
///
/// Проблема, которую он решает. Если оттянуть страницу у верхнего края,
/// WebKit сдвигает вместе с содержимым и элементы `position: fixed` —
/// верхняя панель уезжает вниз, а над ней открывается пустая полоса.
/// В вебе это лечится `overscroll-behavior: none`, но в WKWebView жест
/// перехватывает нативный `UIScrollView` раньше, чем он доходит до
/// страницы, и CSS до него не достаёт. Проверено на устройстве: одного
/// CSS оказалось мало.
///
/// Прокрутку саму по себе не трогаем — выключается только пружина на
/// границах документа.
///
/// Класс используется и в `Base.lproj/Main.storyboard`, и напрямую из
/// `SceneDelegate`. Если когда-нибудь `npx cap add ios` переигрывается с
/// нуля, обе нативные правки нужно будет повторить.
class MainViewController: CAPBridgeViewController {

    override func viewDidLoad() {
        super.viewDidLoad()
        webView?.scrollView.bounces = false
        webView?.scrollView.alwaysBounceVertical = false
        webView?.scrollView.alwaysBounceHorizontal = false
        // Масштабирование страницы жестами тоже ни к чему: размер текста
        // меняется настройками чтения. Meta viewport это уже запрещает,
        // здесь — страховка на уровне вьюшки.
        webView?.scrollView.bouncesZoom = false
        webView?.scrollView.maximumZoomScale = 1.0
        webView?.scrollView.minimumZoomScale = 1.0

        // Системные эффекты края iOS 26 выключены (владелец 2026-10-04: «снизу
        // это белое свечение… давай небольшое размытие»). Под панелью вкладок
        // эффект давал светлую дымку на тёмной теме и тёмно-красную — от фона
        // заставки. Кромки рисует страница сама: лёгкое размытие с тоном фона
        // темы (.tabbar-edge и .screen-header-edge в src/index.css).
        if #available(iOS 26.0, *) {
            webView?.scrollView.bottomEdgeEffect.isHidden = true
            webView?.scrollView.topEdgeEffect.isHidden = true
        }

        // Убираем системную полосу над клавиатурой с кнопками перехода
        // между полями и галочкой «Готово». Саму клавиатуру, подсказки и
        // работу поля поиска это не меняет.
        disableKeyboardShortcutBar()
        DispatchQueue.main.async { [weak self] in
            self?.disableKeyboardShortcutBar()
        }
    }

    /// Тема приложения → оформление системных элементов (Quran Ing,
    /// 2026-10-04).
    ///
    /// Системная панель вкладок iOS 26 (`@capawesome/capacitor-tab-bar`)
    /// берёт материал и цвет невыбранных вкладок из `userInterfaceStyle`, то
    /// есть из темы СИСТЕМЫ. Тема приложения своя: тёмная «Аврора» на
    /// светлом iPhone дала бы светлую панель под тёмным экраном. Отдельного
    /// моста для темы нет, но приложение и так выставляет стиль статус-бара
    /// под свою тему (src/lib/nativeStatusBar.ts → плагин StatusBar →
    /// `bridge.statusBarStyle` → этот метод). Светлый текст статус-бара
    /// значит тёмную тему, тёмный — светлую.
    ///
    /// Заодно клавиатура в поле поиска следует теме приложения.
    /// `prefers-color-scheme` страница для темы не использует (только мета
    /// theme-color, которая в приложении ни на что не влияет).
    ///
    /// 🔴 Стиль ставится на ОКНО, а не только на этот контроллер (исправлено
    /// 15.11.2026, жалоба владельца «нижнее меню неправильно в обеих темах»).
    /// `CAPBridgeViewController.loadView` делает `view = webView`, а плагин
    /// панели кладёт `UITabBar` в `webView.superview` — то есть прямо в окно,
    /// мимо иерархии контроллера. Переопределение на контроллере до панели не
    /// доходило: она брала тему системы, и на светлом iPhone под тёмной темой
    /// приложения оставалась светлой (и наоборот). Окно наследуют все его
    /// вьюшки, включая панель.
    override func setStatusBarStyle(_ statusBarStyle: UIStatusBarStyle) {
        super.setStatusBarStyle(statusBarStyle)
        switch statusBarStyle {
        case .lightContent:
            appInterfaceStyle = .dark
        case .darkContent:
            appInterfaceStyle = .light
        default:
            appInterfaceStyle = .unspecified
        }
        applyAppInterfaceStyle()
    }

    /// Оформление по теме приложения; применяется к окну, как только оно есть.
    private var appInterfaceStyle: UIUserInterfaceStyle = .unspecified

    private func applyAppInterfaceStyle() {
        overrideUserInterfaceStyle = appInterfaceStyle
        viewIfLoaded?.window?.overrideUserInterfaceStyle = appInterfaceStyle
    }

    /// Тема могла прийти раньше, чем контроллер попал в окно, — тогда окно
    /// получает стиль здесь.
    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        applyAppInterfaceStyle()
    }

    /// Плагины самого приложения (не из npm) регистрируются здесь —
    /// документированный путь Capacitor для локального нативного кода.
    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        bridge?.registerPluginInstance(AppIconsPlugin())
        bridge?.registerPluginInstance(ThemeBackgroundPlugin())
        bridge?.registerPluginInstance(TabBarOffsetPlugin())
        bridge?.registerPluginInstance(LockAudioPlugin())
    }

    private func disableKeyboardShortcutBar() {
        inputAssistantItem.leadingBarButtonGroups = []
        inputAssistantItem.trailingBarButtonGroups = []
        webView?.inputAssistantItem.leadingBarButtonGroups = []
        webView?.inputAssistantItem.trailingBarButtonGroups = []
    }
}

/// Фон веб-вью цветом темы приложения (Quran Ing, 2026-10-04).
///
/// `ios.backgroundColor` в capacitor.config.ts — тёмное поле #221a11
/// заставки, чтобы запуск был без вспышки. Но эффект края системной панели
/// вкладок iOS 26 растворяет контент в фон прокрутки веб-вью: под панелью
/// шла тёмно-красная полоса поверх списка сур (скриншот владельца, сборка 2).
/// После заставки JS присылает сюда точный цвет страницы темы (`--canvas`,
/// src/lib/themeBackground.ts) — у тем он разный (белый, бежевый, чёрный),
/// и по стилю статус-бара его не угадать.
@objc(ThemeBackgroundPlugin)
public class ThemeBackgroundPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ThemeBackgroundPlugin"
    public let jsName = "ThemeBackground"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "setColor", returnType: CAPPluginReturnPromise)
    ]

    @objc func setColor(_ call: CAPPluginCall) {
        guard let hex = call.getString("color"), let color = ThemeBackgroundPlugin.color(fromHex: hex) else {
            call.reject("Ожидается цвет в виде #RRGGBB")
            return
        }
        DispatchQueue.main.async {
            self.bridge?.webView?.backgroundColor = color
            self.bridge?.webView?.scrollView.backgroundColor = color
            call.resolve()
        }
    }

    static func color(fromHex hex: String) -> UIColor? {
        var digits = hex.trimmingCharacters(in: .whitespacesAndNewlines)
        guard digits.hasPrefix("#") else { return nil }
        digits.removeFirst()
        guard digits.count == 6, let value = UInt32(digits, radix: 16) else { return nil }
        return UIColor(
            red: CGFloat((value >> 16) & 0xFF) / 255,
            green: CGFloat((value >> 8) & 0xFF) / 255,
            blue: CGFloat(value & 0xFF) / 255,
            alpha: 1
        )
    }
}

/// Сдвиг системной панели вкладок вниз (владелец 2026-10-04: «кнопки Коран
/// и Азкары сделать ниже, ближе к краю»).
///
/// Панель — `UITabBar` из плагина @capawesome/capacitor-tab-bar; её место
/// задаёт система, отдельной настройки нет. Сдвигаем готовую панель
/// преобразованием: касания и стекло работают как прежде, а плагин при
/// следующей раскладке пересчитывает нижнюю безопасную зону веб-вью по
/// фактическому положению панели (convert учитывает transform), так что
/// отступ списка под ней остаётся верным. Вызывается из
/// src/lib/nativeTabBar.ts после каждого показа панели.
@objc(TabBarOffsetPlugin)
public class TabBarOffsetPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "TabBarOffsetPlugin"
    public let jsName = "TabBarOffset"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "apply", returnType: CAPPluginReturnPromise)
    ]

    @objc func apply(_ call: CAPPluginCall) {
        let offset = CGFloat(call.getInt("y") ?? 0)
        let covered = call.getBool("covered") ?? false
        DispatchQueue.main.async {
            if let window = self.bridge?.viewController?.view.window {
                for bar in TabBarOffsetPlugin.tabBars(in: window) {
                    // Retain the system bar across modal and detail transitions.
                    // Its frame also controls the web view's bottom safe area.
                    // On return reveal only the actual bar, at its final geometry.
                    let fadeIn = !covered && bar.alpha == 0 && !UIAccessibility.isReduceMotionEnabled
                    UIView.performWithoutAnimation {
                        bar.alpha = covered || fadeIn ? 0 : 1
                        let distance = max(window.bounds.width, window.bounds.height)
                        bar.transform = CGAffineTransform(translationX: 0, y: covered ? distance : offset)
                        bar.isUserInteractionEnabled = !covered
                        bar.accessibilityElementsHidden = covered
                        bar.setNeedsLayout()
                        bar.layoutIfNeeded()
                    }
                    if fadeIn {
                        UIView.animate(withDuration: 0.16, delay: 0,
                                       options: [.beginFromCurrentState, .allowUserInteraction, .curveEaseOut],
                                       animations: { bar.alpha = 1 })
                    }
                }
            }
            call.resolve()
        }
    }

    static func tabBars(in view: UIView) -> [UITabBar] {
        var found: [UITabBar] = []
        if let bar = view as? UITabBar { found.append(bar) }
        for sub in view.subviews { found += tabBars(in: sub) }
        return found
    }
}

/// Список разрешённых иконок берём из скомпилированного каталога Xcode.
@objc(AppIconsPlugin)
public class AppIconsPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "AppIconsPlugin"
    public let jsName = "AppIcons"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "list", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "select", returnType: CAPPluginReturnPromise)
    ]

    // iOS uses nil when restoring the primary icon. Keep the artwork names
    // stable so previously selected alternatives still refer to the same art.
    private let primaryIcon = "AppIcon"

    private func alternatives() -> [String] {
        let info = Bundle.main.infoDictionary
        let icons = (UIDevice.current.userInterfaceIdiom == .pad ? info?["CFBundleIcons~ipad"] : nil)
            ?? info?["CFBundleIcons"]
        let names = (icons as? [String: Any])?["CFBundleAlternateIcons"] as? [String: Any]
        return names?.keys.sorted() ?? []
    }

    @objc public func list(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let app = UIApplication.shared
            call.resolve([
                "names": app.supportsAlternateIcons ? self.alternatives() : [],
                "primary": self.primaryIcon,
                "selected": app.alternateIconName ?? self.primaryIcon
            ])
        }
    }

    @objc public func select(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let app = UIApplication.shared
            guard app.supportsAlternateIcons, let name = call.getString("name"),
                  name == self.primaryIcon || self.alternatives().contains(name) else {
                call.reject("Icon unavailable")
                return
            }
            let alternate = name == self.primaryIcon ? nil : name
            if app.alternateIconName == alternate {
                call.resolve()
                return
            }
            app.setAlternateIconName(alternate) { error in
                if let error = error {
                    call.reject(error.localizedDescription)
                } else {
                    call.resolve()
                }
            }
        }
    }
}
