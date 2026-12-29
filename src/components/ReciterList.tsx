import { RECITERS, soleSurah, reciterById, availableSurahCount, type ReciterId } from '../lib/reciters';
import { TOTAL_SURAHS } from '../lib/ayahNumbering';
import { CheckCircle, ICON_SIZE } from './icons';

/** Инициалы чтеца для кружка: «Ясир Ад-Даусари» → «ЯД». Приставка
 *  артикля (Аль-, Ад-, Аш-…) пропускается: «Ахмад Аль-Аджми» → «АА». */
export function reciterInitials(label: string): string {
  const words = label.replace(/\(.*?\)/g, '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '';
  const letter = (w: string) => w.replace(/^А[а-яё]{1,2}-/, '').charAt(0).toUpperCase();
  return words.length === 1 ? letter(words[0]) : letter(words[0]) + letter(words[words.length - 1]);
}

function surahWord(n: number): string {
  const two = n % 100, one = n % 10;
  if (two >= 11 && two <= 14) return 'сур';
  if (one === 1) return 'сура';
  if (one >= 2 && one <= 4) return 'суры';
  return 'сур';
}

/** «Махмуд Халиль Аль-Хусари (обучение)» → имя и пометка отдельно. */
function splitReciterNote(label: string): { name: string; note: string | null } {
  const m = /^(.*?)\s*\((.+)\)\s*$/.exec(label);
  return m ? { name: m[1], note: m[2] } : { name: label, note: null };
}

/** Сколько сур есть у чтеца — подпись в листе. */
function reciterCoverage(id: ReciterId): string {
  const only = soleSurah(id);
  if (only && reciterById(id).bundled?.[only]?.excerpt) return '1 фрагмент';
  const n = availableSurahCount(id);
  return n < TOTAL_SURAHS ? `${n} ${surahWord(n)} из ${TOTAL_SURAHS}` : `все ${TOTAL_SURAHS} сур`;
}

export function ReciterList({ current, onPick }: { current: ReciterId; onPick: (id: ReciterId) => void }) {
  return (
    <div
      role="radiogroup"
      aria-label="Чтец"
      className="reciter-list"
      onKeyDown={e => {
        const rows = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('.reciter-row')];
        const at = rows.indexOf(document.activeElement as HTMLButtonElement);
        const go = (i: number) => { e.preventDefault(); rows[(i + rows.length) % rows.length]?.focus(); };
        if (e.key === 'ArrowDown' || e.key === 'ArrowRight') go(at + 1);
        else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') go(at - 1);
        else if (e.key === 'Home') go(0);
        else if (e.key === 'End') go(rows.length - 1);
      }}
    >
      {RECITERS.map(r => {
        const on = r.id === current;
        return (
          <button
            key={r.id}
            role="radio"
            aria-checked={on}
            aria-label={`${r.label}, ${reciterCoverage(r.id)}`}
            tabIndex={on ? 0 : -1}
            onClick={() => onPick(r.id)}
            className="reciter-row"
            data-on={on || undefined}
          >
            <span aria-hidden className="reciter-mono" data-on={on || undefined}>{reciterInitials(r.label)}</span>
            <span className="reciter-row-text">
              {/* Пометка в скобках («обучение») — в подпись: иначе длинное
                  имя обрезается многоточием как раз на ней. */}
              <span className="reciter-row-name">{splitReciterNote(r.label).name}</span>
              <span className="reciter-row-detail">
                {[splitReciterNote(r.label).note, reciterCoverage(r.id)].filter(Boolean).join(' · ')}
              </span>
            </span>
            {on && <span aria-hidden className="reciter-row-check"><CheckCircle size={ICON_SIZE.md} /></span>}
          </button>
        );
      })}
    </div>
  );
}
