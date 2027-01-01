import {useLayoutEffect, useRef, type ReactNode, type PointerEvent} from 'react';
import {destination, gestureAxis} from '../lib/feedGesture';

interface Props {
  index: number;
  count: number;
  render: (i: number) => ReactNode;
  onChange: (i: number) => void;
  onTap: () => void;
  onSeek: (ratio: number | null, done: boolean) => void;
}
interface Drag {
  id: number; x: number; y: number; time: number; base: number;
  axis?: ReturnType<typeof gestureAxis>;
  range?: DOMRect; button: HTMLButtonElement | null;
  samples: {y:number; time:number}[];
}

// The track holds only the current scene and its two immediate neighbours.
// No React renders or audio changes on pointermove.
export function VerticalFeed({index, count, render, onChange, onTap, onSeek}: Props) {
  const track = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag>();
  const previous = useRef(index);
  const animation = useRef<Animation>();
  const wheelTime = useRef(0);
  const offset = () => new DOMMatrixReadOnly(getComputedStyle(track.current!).transform).m42;
  function settle(from: number) {
    animation.current?.cancel();
    const el = track.current!;
    el.style.transform = 'translateY(0px)';
    if (Math.abs(from) < 1 || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    animation.current = el.animate([{transform:'translateY('+from+'px)'},{transform:'translateY(0px)'}],
      {duration: Math.min(350, 195 + Math.abs(from)*.19), easing:getComputedStyle(el).getPropertyValue('--ease-panel').trim() || 'ease-out'});
  }
  useLayoutEffect(() => {
    const step = index - previous.current;
    if (step) {
      drag.current=undefined;
      settle(offset() + Math.sign(step) * track.current!.clientHeight);
      previous.current = index;
    }
  }, [index]);
  function down(e: PointerEvent<HTMLDivElement>) {
    if (!e.isPrimary || e.button !== 0 || drag.current) return;
    const target=e.target as Element;
    const range=target.closest('[role=slider]')?.getBoundingClientRect();
    const button=target.closest('button');
    const base = offset();
    animation.current?.cancel();
    track.current!.style.transform = 'translateY('+base+'px)';
    drag.current = {id:e.pointerId,x:e.clientX,y:e.clientY,time:e.timeStamp,base,range,button,
      samples:[{y:e.clientY,time:e.timeStamp}]};
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function seek(g:Drag,e:PointerEvent<HTMLDivElement>,done:boolean){
    if (!g.range?.width) return;
    onSeek((e.clientX - g.range.left) / g.range.width, done);
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    const g = drag.current;
    if (!g || g.id !== e.pointerId) return;
    const dy=e.clientY-g.y, dx=e.clientX-g.x;
    g.axis ??= gestureAxis(dx, dy, !!g.range);
    if (g.axis==='x') return seek(g,e,false);
    if (g.axis!=='y') return;
    g.samples.push({y:e.clientY,time:e.timeStamp});
    while (g.samples.length>2 && e.timeStamp-g.samples[0].time>95) g.samples.shift();
    const raw = g.base+dy;
    const edge = (index===0 && raw>0) || (index===count-1 && raw<0);
    const y = edge ? 40*Math.tanh(raw/230) : raw;
    track.current!.style.transform = 'translateY('+y+'px)';
  }
  function release(e: PointerEvent<HTMLDivElement>, cancel=false) {
    const g = drag.current;
    if (!g || e.pointerId!==g.id) return;
    drag.current=undefined;
    const dy=e.clientY-g.y, sample=g.samples[0];
    const velocity=(e.clientY-sample.y)/Math.max(1,e.timeStamp-sample.time);
    const next=cancel || g.axis!=='y' ? index :
      destination(index,count,e.currentTarget.clientHeight,dy,velocity);
    if (next!==index) onChange(next);
    else {
      settle(offset());
      if (cancel && g.axis==='x') onSeek(null,true);
      else if (!cancel && g.axis==='x') seek(g,e,true);
      else if (!cancel && !g.axis && e.timeStamp-g.time<420 && Math.hypot(e.clientX-g.x,dy)<9) {
        if (g.range) seek(g,e,true);
        else if (g.button) g.button.click();
        else onTap();
      }
    }

  }
  return <div role="region" aria-label="Аудиолента" className="vertical-feed"
    style={{position:'absolute',inset:0,overflow:'hidden',touchAction:'pinch-zoom',userSelect:'none'}}
    onClickCapture={e=>{if(e.detail>0){e.preventDefault();e.stopPropagation()}}}
    onPointerDown={down} onPointerMove={move} onPointerUp={e=>release(e)}
    onPointerCancel={e=>release(e,true)} onLostPointerCapture={e=>release(e,true)}
    onWheel={e=>{
      if (e.ctrlKey || drag.current || Math.abs(e.deltaY)<4 || Math.abs(e.deltaX)>Math.abs(e.deltaY)) return;
      const last=wheelTime.current; wheelTime.current=e.timeStamp;
      if (!last || e.timeStamp-last>240) {
        const n=index+Math.sign(e.deltaY);
        if(n>=0 && n<count) onChange(n);
      }
    }}>
    <div ref={track} style={{height:'100%',position:'relative',transform:'translateY(0px)'}}>
      {[index-1,index,index+1].filter(i=>i>=0 && i<count).map(i=>
        <section key={i} aria-hidden={i!==index} ref={el=>{if(el) el.inert=i!==index}}
          style={{position:'absolute',inset:0,top:(i-index)*100+'%',height:'100%'}}>{render(i)}</section>)}
    </div>
  </div>;
}
