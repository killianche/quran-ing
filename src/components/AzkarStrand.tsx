import { memo } from 'react';
import type { Theme } from '../hooks/useTheme';
import '../styles/azkar-themes.css';

// The progress cord follows the reading order. Repeat counts belong to TasbihPill.
type Point = [number, number];
type Track = (t: number) => Point;
const jade: Point[] = [[35,107],[36,86],[41,66],[52,48],[68,34],[87,25],[108,21],[129,21],[150,24],
  [171,29],[192,35],[213,41],[234,46],[255,49],[276,49],[297,46],[318,41]];
const arc = (base: number, height: number): Track =>
  t => [5 + 90*t, base + height*Math.sin(Math.PI*t)];
const tracks: Record<Theme, Track> = {
  suzani: t => {
    const [x,y] = jade[Math.round(t*(jade.length-1))];
    return [100*x/393,100*y/218];
  },
  light: t => [50+42.5*Math.sin(t*32*Math.PI/17),50-42.5*Math.cos(t*32*Math.PI/17)],
  tide: t => [4.5+91*t, (20+102*Math.pow(Math.abs(2*t-1),1.82))*100/165],
  carpet: arc(30,37),
  titan: t => [50,3+94*t],
  dark: arc(18,52),
  aurora: arc(16,36),
  aurora2: arc(69,14),
  cosmos: t => [5+90*t,59+24*(2*t-1)**2],
  pixels: t => [5+90*t,72],
  tokyo: arc(60,24),
  neon: t => [5+90*t,78],
  grove: arc(77,-35),
  saf: t => [100*(.5+16*t)/17,65],
};

type Props = {theme: Theme; position: number; total: number; active: boolean};

export const AzkarStrand = memo(function AzkarStrand({theme, position, total, active}: Props) {
  const track = tracks[theme];
  const points = Array.from({length:total}, (_, i) => track(total <= 1 ? .5 : i/(total-1)));
  return (
    <div aria-hidden="true" className={active ? 'az-strand reader-scale' : 'az-strand'}>
      <div className="az-string">
        {points.map(([x,y],i) =>
          <i key={i} data-current={position===i+1 || undefined} data-past={position>i+1 || undefined}
            style={{left:x+'%', top:y+'%'}} />)}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none">
          <polyline points={points.map(p => p.join(',')).join(' ')} fill="none" stroke="currentColor"
            vectorEffect="non-scaling-stroke" strokeWidth="1.3"/>
        </svg>
      </div>
      <span>{position} <span>/ {total}</span></span>
    </div>
  );
});
