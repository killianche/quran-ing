/**
 * AzkarTypographySettings — text settings popover for the Azkar reading
 * screen.  Mirrors the Quran's TypographySettings "Text" pane visually
 * (same SettingsSheet shell, same LangBody, same Switch/Scale/FontChips
 * controls) so the two surfaces feel like one product.
 *
 * Differences vs the Quran-side TypographySettings:
 *   • Three language tabs instead of two — Azkar carries a 3rd block,
 *     the cyrillic transliteration of the Arabic (entry.header_label
 *     in the source JSON).
 *   • No "Reciter" pane — Azkar audio is a single OGG per entry, not a
 *     pickable list of reciters.
 *   • No "Auto-scroll" toggle — Azkar shows one entry per fullscreen
 *     card, there's no ayah-feed to follow during playback.
 *
 * State is owned by AzkarCategoryScreen and threaded down through props;
 * this component only renders and forwards setter calls.  Persistence
 * is the caller's responsibility (writeAzkarPref / writeAzkarScale /
 * writeAzkarFont in lib/azkarPrefs.ts).
 */

import { useState } from 'react';
import { SettingsSheet, Languages, LangBody } from './ReadingSettings';
import { AZKAR_FONTS, type AzkarFontId } from '../lib/azkarFonts';
import { LATIN_FONTS, type LatinFontId } from '../lib/typography';

type AzkarLangTab = 'arabic' | 'russian' | 'translit';

// Persist the last-active language tab so reopening the popover lands
// on whatever the user was tweaking last — same UX as the Quran-side
// typography menu.
const KEY_AZKAR_LANG_TAB = 'azkar.langTab';
function readLangTab(): AzkarLangTab {
  if (typeof window === 'undefined') return 'arabic';
  const v = window.localStorage.getItem(KEY_AZKAR_LANG_TAB);
  // Легаси-значение 'ingush' (из прежнего QuranIng) больше не существует —
  // предикат отправит такого пользователя на вкладку арабского.
  return v === 'arabic' || v === 'russian' || v === 'translit'
    ? v
    : 'arabic';
}
function writeLangTab(v: AzkarLangTab) {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(KEY_AZKAR_LANG_TAB, v);
}

export type AzkarTypographyProps = {
  showArabic: boolean;
  setShowArabic: (v: boolean) => void;
  showRussian: boolean;
  setShowRussian: (v: boolean) => void;
  showTranslit: boolean;
  setShowTranslit: (v: boolean) => void;

  arabicScale: number;
  setArabicScale: (v: number) => void;
  russianScale: number;
  setRussianScale: (v: number) => void;
  translitScale: number;
  setTranslitScale: (v: number) => void;

  arabicFont: AzkarFontId;
  setArabicFont: (v: AzkarFontId) => void;
  russianFont: LatinFontId;
  setRussianFont: (v: LatinFontId) => void;
  translitFont: LatinFontId;
  setTranslitFont: (v: LatinFontId) => void;

  onClose: () => void;
  anchorEl?: HTMLElement | null;
  /** Заголовок листа — подпись обязана называть то, на что попап
   *  реально влияет. */
  title?: string;
};

export function AzkarTypographySettings(p: AzkarTypographyProps) {
  const onlyOne = [p.showArabic, p.showRussian, p.showTranslit].filter(Boolean).length === 1;
  const [tab, setTabS] = useState<AzkarLangTab>(readLangTab);
  const setTab = (v: AzkarLangTab) => { setTabS(v); writeLangTab(v); };

  return (
    <SettingsSheet onClose={p.onClose} title={p.title ?? 'Текст азкара'} placement="top-popover" anchorEl={p.anchorEl}>
      <section className="ink-typography">
        <Languages value={tab} onChange={setTab} options={[
          ['arabic', 'Арабский'], ['russian', 'Русский'], ['translit', 'Транскрипция'],
        ]} />
        {tab === 'arabic' ? (
          <LangBody visible={p.showArabic} lockVisible={onlyOne && p.showArabic} onToggleVisible={() => p.setShowArabic(!p.showArabic)}
            font={p.arabicFont} onFont={p.setArabicFont} options={AZKAR_FONTS}
            scale={p.arabicScale} onScale={p.setArabicScale} preview="بسم الله" dir="rtl" />
        ) : tab === 'russian' ? (
          <LangBody visible={p.showRussian} lockVisible={onlyOne && p.showRussian} onToggleVisible={() => p.setShowRussian(!p.showRussian)}
            font={p.russianFont} onFont={p.setRussianFont} options={LATIN_FONTS}
            scale={p.russianScale} onScale={p.setRussianScale} preview="Благословен" />
        ) : (
          <LangBody visible={p.showTranslit} lockVisible={onlyOne && p.showTranslit} onToggleVisible={() => p.setShowTranslit(!p.showTranslit)}
            font={p.translitFont} onFont={p.setTranslitFont} options={LATIN_FONTS}
            scale={p.translitScale} onScale={p.setTranslitScale} preview="Аллахумма" />
        )}
      </section>
    </SettingsSheet>
  );
}
