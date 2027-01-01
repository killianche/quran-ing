#!/usr/bin/env python3
"""Generate every Quran Ing app icon and splash image from ``logo.png``.

The source is intentionally kept as a regular opaque PNG: App Store icons
must not contain an alpha channel, and using one file prevents Web, iOS and
Android branding from drifting apart.
"""

from __future__ import annotations

import argparse
import json
import re
from pathlib import Path

from PIL import Image, ImageFilter


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "logo.png"
RESAMPLE = Image.Resampling.LANCZOS

WORDMARK = ROOT / "logo-wordmark.png"
BRAND = ROOT / "brand.json"


def brand() -> dict:
    """Параметры знака из brand.json — его пишет scripts/brand/design-logo.py."""
    if not BRAND.is_file():
        raise SystemExit(f"Missing {BRAND.name}: run scripts/brand/design-logo.py --variant <id>")
    data = json.loads(BRAND.read_text(encoding="utf-8"))
    background = data.get("background", "")
    if not re.fullmatch(r"#[0-9a-fA-F]{6}", background):
        raise SystemExit(f"{BRAND.name}: background must be #RRGGBB, got {background!r}")
    return data


def brand_background() -> str:
    """Цвет плитки: фон заставок и адаптивной иконки Android."""
    return brand()["background"]


def opaque_rgb(image: Image.Image) -> Image.Image:
    """Return an opaque RGB image, flattening alpha onto white if needed."""
    if image.mode in {"RGBA", "LA"} or "transparency" in image.info:
        rgba = image.convert("RGBA")
        background = Image.new("RGBA", rgba.size, "white")
        background.alpha_composite(rgba)
        return background.convert("RGB")
    return image.convert("RGB")


def save_square(source: Image.Image, target: Path, size: int) -> None:
    target.parent.mkdir(parents=True, exist_ok=True)
    source.resize((size, size), RESAMPLE).save(target, "PNG", optimize=True)


def load_wordmark() -> Image.Image:
    """Знак для заставки — готовый файл от design-logo.py.

    У an-Nur знак вырезался из logo.png по контуру, подогнанному под ту
    картинку; у Quran Ing исходник логотипа — код, и знак он отдаёт сам.
    """
    if not WORDMARK.is_file():
        raise SystemExit(f"Missing {WORDMARK.name}: run scripts/brand/design-logo.py --variant <id>")
    return Image.open(WORDMARK).convert("RGBA")


def splash_background(size: tuple[int, int]) -> Image.Image:
    """Фон заставки — цвет плитки логотипа (brand.json)."""
    return Image.new("RGB", size, brand_background())


LAUNCH_ASPECT = 9 / 16  # фото заставки, ширина / высота


def launch_photo() -> Image.Image:
    """Фото заставки в тонировке (scripts/brand/qalb-recolor.py)."""
    name = brand().get("launchPhoto")
    if not name or not (ROOT / name).is_file():
        raise SystemExit("Missing launch photo: run scripts/brand/qalb-recolor.py")
    return Image.open(ROOT / name).convert("RGB")


def wordmark_lift(height: int) -> int:
    """Середина прописных QALB в мастер-знаке — строка 639 из 1088."""
    return round(height * (float(brand().get("wordmarkCenterY", 0.5)) - 0.5))


def launch_mark(wordmark: Image.Image) -> Image.Image:
    """Знак заставки: wordmark с мягкой тенью и прозрачными полями.

    Поля — 8 % ширины знака с каждой стороны, под тень. Один и тот же файл
    кладётся в нативную заставку iOS и в её веб-копию #launch
    (public/brand/launch-mark.webp), поэтому размеры совпадают пиксель в
    пиксель: ширина картинки = launchMarkScale × ширина фото после cover.
    """
    pad = round(wordmark.width * 0.08)
    width, height = wordmark.width + 2 * pad, wordmark.height + 2 * pad
    # Дополнительное поле снизу совмещает оптический центр с якорем 50%.
    height += 2 * wordmark_lift(wordmark.height)
    canvas = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    shadow = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    shadow_alpha = wordmark.getchannel("A").point(lambda v: int(v * 0.6))
    shadow.paste((12, 8, 4, 255), (pad, pad + round(wordmark.height * 0.012)), shadow_alpha)
    shadow = shadow.filter(ImageFilter.GaussianBlur(wordmark.width * 0.018))
    canvas.alpha_composite(shadow)
    canvas.alpha_composite(wordmark, (pad, pad))
    return canvas


def compose_launch(photo: Image.Image, mark: Image.Image, size: tuple[int, int]) -> Image.Image:
    """Заставка size: фото по правилу aspectFill/cover + знак по центру.

    Ровно та же геометрия, что у storyboard (scaleAspectFill) и у #launch
    (object-fit: cover; ширина знака считается в index.html).
    """
    width, height = size
    scale = max(width / photo.width, height / photo.height)
    cover = photo.resize((round(photo.width * scale), round(photo.height * scale)), RESAMPLE)
    left, top = (cover.width - width) // 2, (cover.height - height) // 2
    canvas = cover.crop((left, top, left + width, top + height)).convert("RGBA")
    mark_width = round(float(brand()["launchMarkScale"]) * cover.width)
    mark_height = round(mark.height * mark_width / mark.width)
    sized = mark.resize((mark_width, mark_height), RESAMPLE)
    canvas.alpha_composite(sized, ((width - mark_width) // 2, (height - mark_height) // 2))
    return canvas.convert("RGB")


def save_adaptive_foreground(wordmark: Image.Image, target: Path, size: int) -> None:
    """Передний слой адаптивной иконки Android: только знак, прозрачный фон.

    Лаунчер показывает центральные 72 из 108 dp (66,7%) и режет их маской —
    часто кругом. Целая плитка с крупным словом теряла бы края букв: углы
    рамки слова выходили за круг. Знак вписывается так, чтобы его
    полудиагональ была не больше 30% стороны — с запасом внутри круга
    радиуса 33,3%. Фон даёт отдельный слой цвета плитки.
    """
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    limit = 0.30 * size
    half_diagonal = (wordmark.width ** 2 + wordmark.height ** 2) ** 0.5 / 2
    scale = limit / half_diagonal
    mark = wordmark.resize(
        (max(1, round(wordmark.width * scale)), max(1, round(wordmark.height * scale))), RESAMPLE,
    )
    # Тот же оптический подъём, что и в logo.png, — иначе адаптивная иконка
    # отличалась бы от обычной.
    lift = round(size * float(brand().get("opticalLift", 0)))
    canvas.paste(mark, ((size - mark.width) // 2, (size - mark.height) // 2 - lift), mark)
    target.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(target, "PNG", optimize=True)


def save_launch_adaptive(photo: Image.Image, mark: Image.Image, folder: Path, size: int) -> None:
    """Адаптивная иконка Android из заставки: фон — фото, передний слой — знак.

    Лаунчер показывает центральные 72 из 108 dp (2/3 слоя). Чтобы иконка
    выглядела как iOS-плитка, знак занимает 0,56 видимой части — то есть
    0,56 × 2/3 слоя; полудиагональ знака при этом ~0,24 стороны, внутри
    круглой маски (0,33) с запасом. Фон — квадрат фото по cover без знака.
    """
    folder.mkdir(parents=True, exist_ok=True)
    background = compose_launch(photo, Image.new("RGBA", (1, 1), (0, 0, 0, 0)), (size, size))
    background.save(folder / "ic_launcher_background.png", "PNG", optimize=True)
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    width = round(float(brand()["launchMarkScale"]) * size * 2 / 3)
    sized = mark.resize((width, round(mark.height * width / mark.width)), RESAMPLE)
    canvas.alpha_composite(sized, ((size - sized.width) // 2, (size - sized.height) // 2))
    canvas.save(folder / "ic_launcher_foreground.png", "PNG", optimize=True)


def save_splash(wordmark: Image.Image, target: Path, size: tuple[int, int]) -> None:
    width, height = size
    canvas = splash_background(size)
    # Storyboard показывает квадрат через aspectFill: на высоком iPhone
    # остаётся примерно 42% ширины исходника. Поэтому wordmark занимает 24%
    # квадрата и выглядит уверенно, но не превращается в огромную плитку.
    # Доля экрана под знак — из brand.json (design-logo.py): у медальона
    # ковра своё разрешение, крупнее он мылится.
    logo_width = max(150, round(min(width, height) * float(brand().get("splashScale", 0.24))))
    logo_height = round(wordmark.height * logo_width / wordmark.width)
    logo = wordmark.resize((logo_width, logo_height), RESAMPLE)
    canvas.paste(
        logo,
        ((width - logo_width) // 2, (height - logo_height) // 2 - wordmark_lift(logo_height)),
        logo,
    )
    target.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(target, "PNG", optimize=True)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--ios-splash-only",
        action="store_true",
        help="Generate only the iOS splash and shared splash previews",
    )
    args = parser.parse_args()

    if not SOURCE.is_file():
        raise SystemExit(f"Missing canonical logo: {SOURCE}")

    wordmark = load_wordmark()

    photo = launch_photo()
    mark = launch_mark(wordmark)

    # Иконка = квадрат из середины заставки (решение владельца 2026-11-15:
    # «заставку обрежь квадратно и сделай из неё иконку»). Та же геометрия,
    # что у заставки: фото по cover, знак 0,56 ширины. Результат пишется в
    # logo.png, чтобы канонический файл иконки всегда совпадал с выданной.
    icon_from_launch = brand().get("icon") == "launch"
    if icon_from_launch:
        compose_launch(photo, mark, (1024, 1024)).save(SOURCE, "PNG", optimize=True)

    source = opaque_rgb(Image.open(SOURCE))
    if source.width != source.height:
        raise SystemExit(f"Logo must be square, got {source.size}")

    # Предпросмотр заставки (ничем не читается, только для глаз).
    for stale in ("assets/splash.png", "assets/splash-dark.png"):
        (ROOT / stale).unlink(missing_ok=True)
    compose_launch(photo, mark, (1440, 2560)).save(ROOT / "assets/splash.jpg", "JPEG", quality=90, optimize=True)

    # iOS: LaunchScreen.storyboard показывает картинку "Splash" через
    # scaleAspectFill. Портретная 9:16 в трёх масштабах, JPEG: фото в PNG
    # весило бы ~5 МБ на файл. Тёмного варианта нет — заставка одна.
    ios_splash = ROOT / "ios/App/App/Assets.xcassets/Splash.imageset"
    for old_file in ios_splash.glob("Default@*"):
        old_file.unlink()
    images = []
    for scale in (1, 2, 3):
        name = f"Default@{scale}x~universal~anyany.jpg"
        compose_launch(photo, mark, (480 * scale, round(480 * scale / LAUNCH_ASPECT))).save(
            ios_splash / name, "JPEG", quality=88, optimize=True, progressive=False,
        )
        images.append({"idiom": "universal", "filename": name, "scale": f"{scale}x"})
    (ios_splash / "Contents.json").write_text(
        json.dumps({"images": images, "info": {"author": "xcode", "version": 1}}, indent=2) + "\n",
        encoding="utf-8",
    )

    # Веб-копия заставки #launch (index.html): то же фото и тот же знак.
    brand_dir = ROOT / "public/brand"
    brand_dir.mkdir(parents=True, exist_ok=True)
    photo.resize((1080, 1920), RESAMPLE).save(brand_dir / "launch-photo.webp", "WEBP", quality=80, method=6)
    web_mark = mark.resize((900, round(mark.height * 900 / mark.width)), RESAMPLE)
    web_mark.save(brand_dir / "launch-mark.webp", "WEBP", quality=90, method=6)

    if args.ios_splash_only:
        print("Generated iOS splash from logo-wordmark.png")
        return

    save_square(source, ROOT / "assets/icon.png", 1024)
    save_square(
        source,
        ROOT / "ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png",
        1024,
    )

    for size in (16, 32, 48, 72, 96, 128, 180, 192, 256, 512):
        save_square(source, ROOT / f"public/icons/icon-{size}.png", size)

    android_scales = {
        "ldpi": (36, 81),
        "mdpi": (48, 108),
        "hdpi": (72, 162),
        "xhdpi": (96, 216),
        "xxhdpi": (144, 324),
        "xxxhdpi": (192, 432),
    }
    for density, (legacy_size, adaptive_size) in android_scales.items():
        folder = ROOT / f"android/app/src/main/res/mipmap-{density}"
        save_square(source, folder / "ic_launcher.png", legacy_size)
        save_square(source, folder / "ic_launcher_round.png", legacy_size)
        if brand().get("icon") == "saf":
            # Those layers already include the 108dp adaptive-icon margins.
            for layer in ("background", "foreground"):
                path = ROOT / f"scripts/brand/source/saf-{layer}.png"
                with Image.open(path) as master:
                    master.resize((adaptive_size, adaptive_size), RESAMPLE).save(
                        folder / f"ic_launcher_{layer}.png", "PNG", optimize=True
                    )
        elif icon_from_launch:
            save_launch_adaptive(photo, mark, folder, adaptive_size)
        else:
            save_adaptive_foreground(wordmark, folder / "ic_launcher_foreground.png", adaptive_size)
            background = Image.new("RGB", (adaptive_size, adaptive_size), brand_background())
            background.save(folder / "ic_launcher_background.png", "PNG", optimize=True)

    # Цвет фонового слоя адаптивной иконки (mipmap-anydpi-v26 ссылается на
    # @color/ic_launcher_background). У an-Nur он оставался белым шаблонным:
    # его закрывал непрозрачный передний слой. Теперь передний слой
    # прозрачный, и фон обязан быть цветом плитки.
    (ROOT / "android/app/src/main/res/values/ic_launcher_background.xml").write_text(
        '<?xml version="1.0" encoding="utf-8"?>\n'
        '<resources>\n'
        f'    <color name="ic_launcher_background">{brand_background().upper()}</color>\n'
        '</resources>\n',
        encoding="utf-8",
    )

    # Стартовая заставка Android: плагин Capacitor 8 всегда идёт через
    # системный SplashScreen API (Android 12+, на старых — библиотека
    # совместимости): фон + иконка по центру, а не картинка drawable/splash
    # на весь экран. Иконка без подложки — холст 288 dp, содержимое обязано
    # вписаться в круг 192 dp; знак вписан в него по диагонали. Фото
    # системная заставка Android показать не умеет — фото появляется в копии
    # #launch (index.html), где знак сначала того же размера, что здесь.
    for density, scale in {"mdpi": 1, "hdpi": 1.5, "xhdpi": 2, "xxhdpi": 3, "xxxhdpi": 4}.items():
        canvas_px = round(288 * scale)
        mark_px = round(192 * scale)
        canvas = Image.new("RGBA", (canvas_px, canvas_px), (0, 0, 0, 0))
        # Знак QALB широкий: вписываем по диагонали в круг 192 dp — так
        # маска системной заставки не срежет углы букв.
        fit = mark_px / (wordmark.width ** 2 + wordmark.height ** 2) ** 0.5
        icon = wordmark.resize((round(wordmark.width * fit), round(wordmark.height * fit)), RESAMPLE)
        canvas.paste(icon, ((canvas_px - icon.width) // 2, (canvas_px - icon.height) // 2 - wordmark_lift(icon.height)), icon)
        target = ROOT / f"android/app/src/main/res/drawable-{density}/splash_icon.png"
        target.parent.mkdir(parents=True, exist_ok=True)
        canvas.save(target, "PNG", optimize=True)
    (ROOT / "android/app/src/main/res/values/splash_colors.xml").write_text(
        '<?xml version="1.0" encoding="utf-8"?>\n'
        '<resources>\n'
        f'    <color name="splash_background">{brand_background().upper()}</color>\n'
        '</resources>\n',
        encoding="utf-8",
    )

    # Полноэкранные картинки ниже — для старого пути плагина (без API
    # Android 12). Сейчас он не используется, но ресурс drawable/splash
    # остаётся валидным — на него ссылается тема запуска.
    android_splashes = {
        "drawable/splash.png": (320, 480),
        "drawable-night/splash.png": (320, 240),
        "drawable-port-ldpi/splash.png": (240, 320),
        "drawable-port-mdpi/splash.png": (320, 480),
        "drawable-port-hdpi/splash.png": (480, 800),
        "drawable-port-xhdpi/splash.png": (720, 1280),
        "drawable-port-xxhdpi/splash.png": (960, 1600),
        "drawable-port-xxxhdpi/splash.png": (1280, 1920),
        "drawable-land-ldpi/splash.png": (320, 240),
        "drawable-land-mdpi/splash.png": (480, 320),
        "drawable-land-hdpi/splash.png": (800, 480),
        "drawable-land-xhdpi/splash.png": (1280, 720),
        "drawable-land-xxhdpi/splash.png": (1600, 960),
        "drawable-land-xxxhdpi/splash.png": (1920, 1280),
    }
    android_res = ROOT / "android/app/src/main/res"
    for relative, size in android_splashes.items():
        save_splash(wordmark, android_res / relative, size)
        if relative.startswith("drawable-port-"):
            night = relative.replace("drawable-port-", "drawable-port-night-")
            save_splash(wordmark, android_res / night, size)
        elif relative.startswith("drawable-land-"):
            night = relative.replace("drawable-land-", "drawable-land-night-")
            save_splash(wordmark, android_res / night, size)

    print("Generated Web, PWA, iOS and Android brand assets from logo.png")


if __name__ == "__main__":
    main()
