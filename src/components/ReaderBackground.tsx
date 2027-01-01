import { useId, useSyncExternalStore } from 'react';
import type { Theme } from '../hooks/useTheme';
import { onProfileChange, readBackground, setBackground } from '../lib/profile';
import { CheckCircle } from './icons';
import linen from '../assets/reading/suzani-2.webp';
import auroraV1 from '../assets/reading/aurora-1.webp';
import auroraV2 from '../assets/reading/aurora-2.webp';
import lightV1 from '../assets/reading/light-1.webp';
import lightV2 from '../assets/reading/light-2.webp';
import darkV1 from '../assets/reading/dark-1.webp';
import darkV2 from '../assets/reading/dark-2.webp';
import aurora2V1 from '../assets/reading/aurora2-1.webp';
import aurora2V2 from '../assets/reading/aurora2-2.webp';
import cosmosV1 from '../assets/reading/cosmos-1.webp';
import cosmosV2 from '../assets/reading/cosmos-2.webp';
import pixelsV1 from '../assets/reading/pixels-1.webp';
import pixelsV2 from '../assets/reading/pixels-2.webp';
import tokyoV1 from '../assets/reading/tokyo-1.webp';
import tokyoV2 from '../assets/reading/tokyo-2.webp';
import neonV1 from '../assets/reading/neon-1.webp';
import neonV2 from '../assets/reading/neon-2.webp';
import titanV1 from '../assets/reading/titan-1.webp';
import titanV2 from '../assets/reading/titan-2.webp';
import groveV1 from '../assets/reading/grove-1.webp';
import groveV2 from '../assets/reading/grove-2.webp';
import safV1 from '../assets/reading/saf-1.webp';
import safV2 from '../assets/reading/saf-2.webp';
import tideV1 from '../assets/reading/tide-1.webp';
import tideV2 from '../assets/reading/tide-2.webp';
import carpetV1 from '../assets/reading/carpet-1.webp';
import carpetV2 from '../assets/reading/carpet-2.webp';

// Положение выреза для образца. При чтении фон заполняет экран.
function background(name: string, src: string, y: number) {
  return { name, image: `url("${src}")`, position: `center ${y}%` };
}

type Pattern = ReturnType<typeof background> | { name: string; image?: undefined; position?: undefined };
const patterns: Record<Theme, [Pattern, Pattern]> = {
  aurora: [background('Бумага ручного литья', auroraV1, 26), background('Песчаные дюны', auroraV2, 49)],
  light: [background('Каррарский мрамор', lightV1, 23), background('Белый рельеф', lightV2, 11)],
  dark: [background('Карбон', darkV1, 13), background('Обсидиан', darkV2, 45)],
  aurora2: [background('Северное сияние', aurora2V1, 7), background('Призма', aurora2V2, 21)],
  cosmos: [background('Орбиты', cosmosV1, 84), background('Туманность', cosmosV2, 52)],
  pixels: [background('Восьмибитные холмы', pixelsV1, 56), background('Мозаика', pixelsV2, 73)],
  tokyo: [background('Волны сэйгайха', tokyoV1, 43), background('Цветущая слива', tokyoV2, 10)],
  neon: [background('Микросхема', neonV1, 25), background('Сетка в перспективе', neonV2, 66)],
  titan: [background('Шлифованный металл', titanV1, 20), background('Рельеф высот', titanV2, 44)],
  grove: [background('Папоротник', groveV1, 10), background('Годовые кольца', groveV2, 57)],
  saf: [background('Золотая нить', safV1, 30), background('Своды', safV2, 9)],
  tide: [background('Синие течения', tideV1, 78), background('Под водой', tideV2, 4)],
  carpet: [background('Килим', carpetV1, 15), background('Восточный огурец', carpetV2, 13)],
  suzani: [{ name: 'Вышивка в тон' }, background('Тканый лён', linen, 50)],
};

function useVariant(theme: Theme) {
  return useSyncExternalStore(onProfileChange, () => readBackground(theme));
}

export function ReaderBackground({ theme }: { theme: Theme }) {
  const variant = useVariant(theme);
  const pattern = patterns[theme][variant - 1];
  return <div aria-hidden="true" className="reader-background" data-variant={variant}
    style={{ backgroundImage: pattern.image }} />;
}

export function ReaderBackgroundPicker({ theme }: { theme: Theme }) {
  const group = useId();
  const current = useVariant(theme);
  return (
    <fieldset className="reading-choices">
      <legend>Фон чтения</legend>
      <div>
        {([1, 2] as const).map(variant => {
          const pattern = patterns[theme][variant - 1];
          return (
            <label key={variant}>
              <input type="radio" name={group} checked={current === variant}
                aria-label={`Вариант ${variant}. ${pattern.name}`}
                onChange={() => setBackground(theme, variant)} />
              <span className="reading-sample" data-embroidery={!pattern.image || undefined} aria-hidden="true"
                style={{ backgroundImage: pattern.image, backgroundPosition: pattern.position }}>
                <b>{variant}</b>
                {current === variant && <CheckCircle size={20} />}
              </span>
              <span>{pattern.name}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
