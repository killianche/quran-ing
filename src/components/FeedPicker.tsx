import {useEffect, useRef} from 'react';
import type {FeedList} from '../lib/feedLists';
import {Check, Close} from './icons';

export interface FeedSelection {
  lists:FeedList[];
  selected:FeedList;
  onSelect:(list:FeedList)=>void;
  onMenuOpen?:()=>()=>void;
}

export function FeedPicker({lists,selected,onSelect,onMenuOpen,close}:FeedSelection & {close:()=>void}){
  // A touch that opened the sheet may dispatch its trailing click on the backdrop.
  const backdrop=useRef(false);
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const dialog=ref.current!;
    dialog.showModal();
    const restore=onMenuOpen?.();
    return ()=>{dialog.close();restore?.()};
  },[onMenuOpen]);
  return <dialog ref={ref} className="af-picker" aria-label="Настроить ленту" onCancel={close}
    onPointerDown={e=>{backdrop.current=e.target===ref.current}}
    onClick={e=>{if(backdrop.current && e.target===ref.current)close()}}>
    <div>
      <header><h2>Настроить ленту</h2><button aria-label="Закрыть" onClick={close}><Close/></button></header>
      {(['Подборки','Темы','Шейхи'] as const).map(group=>{
        const options=lists.filter(l=>l.group===group);
        if(!options.length)return null;
        return <section key={group} aria-label={group}>
          {group!=='Подборки' && <h3>{group}</h3>}
          {options.map(list=><button key={list.key} aria-pressed={list.key===selected.key}
            disabled={!list.lessons.length} onClick={()=>{
              close();
              if(list.key!==selected.key)onSelect(list);
            }}>
            <span>{list.title}{list.detail && <small>{list.detail}</small>}</span>
            {list.key===selected.key?<Check size={21}/>:list.lessons.length||null}
          </button>)}
        </section>;
      })}
    </div>
  </dialog>;
}
