/** Миниатюра на главной показывает число без верхнего предела. */
export function TasbihDial({count}: {count:number}) {
  const ticks = 24;
  const progress = (count % ticks) / ticks;
  return (
    <span className="az-dial">
      <svg viewBox="-120 -120 240 240" fill="none" stroke="currentColor" aria-hidden>
        {Array.from({length:ticks}, (_, i) =>
          <path key={i} transform={'rotate(' + i * 360 / ticks + ')'}
            d={i % 6 === 0 ? 'M0 -115v9' : 'M0 -115v4'}
            strokeWidth={4} strokeLinecap="round"
            opacity={i < ticks * progress || i % 6 === 0 ? 1 : .36}/>)}
        <circle r="97" strokeWidth="3" opacity=".15"/>
        <circle className="az-arc" r="97" pathLength="100" strokeDasharray="100"
          strokeDashoffset={100 - progress * 100} strokeWidth={7}
          strokeLinecap="round" transform="rotate(-90)"/>
        <circle cx="0" cy="-97" r={8} fill="currentColor"
          transform={'rotate(' + progress * 360 + ')'}/>
      </svg>
      <span className="az-digits" key={count}
        style={{fontSize: Math.min(31, 113 / String(count).length) + 'cqi'}}>
        {count}
      </span>
    </span>
  );
}
