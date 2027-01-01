import {interfaceFeedback} from '../lib/interfaceFeedback';
import {useEffect, useRef, useState, type CSSProperties} from 'react';
import {FeedPicker, type FeedSelection} from './FeedPicker';
import {getFeedMode, setFeedMode} from '../lib/feedLists';
import {surahEndShort} from '../lib/surahEnd';
import {ChevronDown, ArrowRightCircle, NoEntry, ICON_SIZE} from './icons';
import {VerticalFeed} from './VerticalFeed';
import {seekPoint} from '../lib/feedGesture';
import '../styles/audio-feed.css';

export interface FeedTrack {
  id:string;
  title:string;
  author:string;
  narrator?:string;
  seconds:number;
  cover:string;
  wave?:number[];
}
interface Props extends FeedSelection {
  tracks: FeedTrack[];
  index:number;
  time:number;
  duration:number;
  playing:boolean;
  speed:number;
  error:string;
  loading:boolean;
  onPlay:()=>void;
  onPause:()=>void;
  onSeek:(position:number)=>void;
  onChange:(index:number)=>void;
  onSpeed:()=>void;
}
const format=(n:number)=>Math.floor(n/60)+':'+String(Math.floor(n%60)).padStart(2,'0');
const waveFallback=[4,7,6,3,9,8,3,6,7,5,4,3,6,7,5,2,6,8,1,6,9,4,6,8,9,3,5,3,6,7,4,9,6,8,2,3,9,5,3,4];
export function AudioFeed({tracks,index,time,duration,playing,speed,error,loading,onPlay,onPause,onSeek,onChange,onSpeed,...selection}:Props){
  const [menu,setMenu]=useState(false);
  const [auto,setAuto]=useState(()=>getFeedMode()==='next');
  const scrub=useRef<{resume:boolean}>();
  const [preview,setPreview]=useState<number>();
  const current=tracks[index];
  function toggle(){
    if(scrub.current)return;
    interfaceFeedback();
    (playing||loading?onPause:onPlay)();
  }
  function change(i:number){
    interfaceFeedback();
    onChange(i);
  }
  useEffect(()=>{scrub.current=undefined;setPreview(undefined)},[current.id]);
  function seek(ratio:number|null, done:boolean){
    if (!scrub.current) {
      scrub.current={resume:playing||loading};
      if (scrub.current.resume) onPause();
    }
    const {resume}=scrub.current;
    const position=ratio===null ? undefined : seekPoint(duration,ratio);
    if (!done) {setPreview(position);return}
    scrub.current=undefined;
    setPreview(undefined);
    if (position!==undefined) onSeek(Math.min(position,Math.max(0,duration-.1)));
    if (resume) onPlay();
  }
  function scene(i:number){
    const track=tracks[i], active=i===index;
    const elapsed=active?preview??time:0;
    const total=active?duration:track.seconds;
    const wave=track.wave?.length?track.wave:waveFallback;
    const p=Math.min(1,elapsed/Math.max(1,total));
    return <div className="af-scene" data-bg={i%4} data-index={i} data-playing={active&&playing&&!loading&&!menu}>
      <div className="af-header">
        <button className="af-list" aria-haspopup="dialog" aria-expanded={menu} onClick={()=>{interfaceFeedback();setMenu(true)}}>
          <i className="af-levels" aria-hidden="true"><i/><i/><i/><i/><i/></i><span>{selection.selected.title}</span><ChevronDown size={18}/>
        </button>
        <div className="af-position" aria-hidden="true">{String(i+1).padStart(2,'0')}<span> / {String(tracks.length).padStart(2,'0')}</span></div>
      </div>
      <div className="af-transport">
        {active && (preview!==undefined?<div className="af-feedback">{format(preview)} / {format(total)}</div>:
          error?<button className="af-feedback" onClick={onPlay}>Не удалось загрузить. Нажмите для повтора</button>:
          loading?<div className="af-loading" role="status">Загрузка…</div>:null)}
      </div>
      <div className="af-info">
        <img className="af-cover" data-crop={track.id==='CSEy4F_A__E'?'top':undefined} src={track.cover} alt="" draggable={false}/>
        <h1 data-long={track.title.length>25}>{track.title}</h1>
        <div className="af-credit">
          <div><p>{track.author}</p>{track.narrator && <small>Озвучил {track.narrator}</small>}</div>
        </div>
        <div className="af-actions" role="group" aria-label="Воспроизведение">
          <button className="af-auto" role="switch" aria-checked={auto}
            aria-label="Автопереход к следующей лекции" onClick={()=>{
              interfaceFeedback();
              setFeedMode(auto?'stop':'next');
              setAuto(!auto);
            }}>
            {auto?<ArrowRightCircle size={ICON_SIZE.lg}/>:<NoEntry size={ICON_SIZE.lg}/>}
            {surahEndShort(auto?'next':'stop')}
          </button>
          <button className="af-speed" aria-label={'Скорость воспроизведения '+speed} onClick={()=>{interfaceFeedback();onSpeed()}}>{speed}×</button>
        </div>
      </div>
      <div className="af-seek" role="slider" tabIndex={0} aria-label="Перемотка" aria-valuemin={0}
        aria-valuemax={total} aria-valuenow={Math.min(elapsed,total)} aria-valuetext={format(elapsed)+' из '+format(total)}
        onKeyDown={e=>{
          const next=({ArrowRight:elapsed+5,ArrowLeft:elapsed-5,Home:0,End:total-.1} as Record<string,number>)[e.key];
          if(next===undefined)return;
          e.preventDefault();e.stopPropagation();
          onSeek(Math.max(0,Math.min(total-.1,next)));
        }}>
        <div className="af-wave" style={{'--progress':p*100+'%'} as CSSProperties}>
          {wave.map((v,j)=><i key={j} style={{height:(Math.max(.13,v/10)*100)+'%'}}
            data-done={j/wave.length<p}/>)}
        </div>
        <div className="af-time"><span>{format(elapsed)}</span><span>{format(total)}</span></div>
      </div>
    </div>;
  }
  return <div className="audio-feed" tabIndex={0} role="group" aria-label="Короткие лекции"
    onKeyDown={e=>{
      if(menu || (e.target as Element).closest('button'))return;
      if(e.key==='ArrowDown' && index+1<tracks.length)change(index+1);
      else if(e.key==='ArrowUp' && index>0)change(index-1);
      else if(e.key===' ')toggle();
      else return;
      e.preventDefault();
    }}>
    <VerticalFeed index={index} count={tracks.length} render={scene} onTap={toggle} onSeek={seek} onChange={change}/>
    {menu && <FeedPicker {...selection} close={()=>setMenu(false)}/>}
    <div className="af-sr" aria-live="polite">{current.title}. {index+1} из {tracks.length}</div>
    <div className="af-buttons">
      <button disabled={!index} onClick={()=>change(index-1)}>Предыдущая</button>
      <button onClick={toggle}>{playing||loading?'Пауза':duration>0 && time>=duration?'Повторить':'Слушать'}</button>
      <button disabled={index+1>=tracks.length} onClick={()=>change(index+1)}>Следующая</button>
    </div>
  </div>;
}
