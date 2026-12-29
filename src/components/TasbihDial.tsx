import type { Tasbih } from '../lib/tasbih';

type Dial = Pick<Tasbih, 'count' | 'goal'> & { compact?: boolean };

export function TasbihDial({ count, goal, compact }: Dial) {
  const ticks = compact ? 24 : 60;
  const progress = goal ? Math.min(count / goal, 1) : (count % ticks) / ticks;
  return (
    <span className="az-dial" aria-hidden={compact ? undefined : true}>
      <svg viewBox="-120 -120 240 240" fill="none" stroke="currentColor" aria-hidden>
        {Array.from({length:ticks}, (_, i) =>
          <path key={i} transform={'rotate(' + i * 360 / ticks + ')'}
            d={i % 5 === 0 || compact ? 'M0 -115v9' : 'M0 -115v4'}
            strokeWidth={compact ? 4 : 2} strokeLinecap="round"
            opacity={i < ticks * progress || i % 5 === 0 ? 1 : .36}/>)}
        <circle r="97" strokeWidth="3" opacity=".15"/>
        <circle className="az-arc" r="97" pathLength="100" strokeDasharray="100"
          strokeDashoffset={100 - progress * 100} strokeWidth={compact ? 7 : 4}
          strokeLinecap="round" transform="rotate(-90)"/>
        <circle cx="0" cy="-97" r={compact ? 8 : 5} fill="currentColor"
          transform={'rotate(' + progress * 360 + ')'}/>
      </svg>
      <span className="az-digits" key={count}
        style={{fontSize: Math.min(compact ? 31 : 26, 113 / String(count).length) + 'cqi'}}>
        {count}
      </span>
      {!compact && <span className="az-goal">
        {!goal ? 'Без цели' : count >= goal ? 'Цель достигнута' : 'из ' + goal}
      </span>}
    </span>
  );
}
