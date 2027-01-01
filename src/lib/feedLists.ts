import {quickAuthor, type Lesson} from './podcastModel.ts';
import {recommend, subject, type Interest} from './lectureRecommendations.ts';
import {rankLessons, type Counts} from './listenModel.ts';

type FeedMode = 'stop' | 'next';
const modeKey='audioFeed.endMode';
let mode:FeedMode='next';
try { if(localStorage.getItem(modeKey)==='stop')mode='stop'; } catch { /* Session only. */ }
export const getFeedMode=()=>mode;
export function setFeedMode(value:FeedMode){
  mode=value;
  try { localStorage.setItem(modeKey,value); } catch { /* Playback remains available. */ }
}

export interface FeedList {
  key:string;
  title:string;
  group:'Подборки'|'Темы'|'Шейхи';
  lessons:Lesson[];
  detail?:string;
}

export function feedLists(lessons:Lesson[], counts?:Counts, profile:{history:Record<string,Interest>;hidden:string[]}={history:{},hidden:[]}):FeedList[]{
  // The selection tag is a routing flag, never a topic or a recommendation signal.
  const rows=lessons.map(l=>({l:{...l,tags:l.tags?.filter(t=>t.trim().toLowerCase()!=='аудиолента')}}));
  const personal=recommend(rows,{now:Date.now(),history:profile.history,excluded:profile.hidden})
    .map(p=>p.item.l);
  const week=rankLessons(rows,counts??{},'week').map(row=>row.l);
  const result:FeedList[]=[
    {key:'personal',title:'Для вас',group:'Подборки',lessons:personal,detail:personal.length?'С учётом прослушанного':'Пока нет рекомендаций'},
    {key:'all',title:'Все лекции',group:'Подборки',lessons,detail:'В порядке каталога'},
    {key:'week',title:'Тренды',group:'Подборки',lessons:week,detail:week.length?'За последние 7 дней':'Нет данных за 7 дней'},
  ];
  for(const field of ['topic','author'] as const){
    const groups=new Map<string,Lesson[]>();
    for(const {l} of rows){
      const label=field==='topic'?subject(l):quickAuthor(l.author);
      if(!label)continue;
      const entries=groups.get(label)??[];
      entries.push(l);
      groups.set(label,entries);
    }
    for(const [title,items] of [...groups].sort(([a],[b])=>a.localeCompare(b,'ru'))){
      result.push({key:field+':'+title,title,group:field==='topic'?'Темы':'Шейхи',lessons:items});
    }
  }
  return result;
}
