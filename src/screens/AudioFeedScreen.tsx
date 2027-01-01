import {useLayoutEffect, useMemo, useRef, useState, type CSSProperties} from 'react';
import {AudioFeed} from '../components/AudioFeed';
import {TAB_CONTENT_PADDING} from '../components/TabBar';
import {playLesson, pausePodcast, resumePodcast, seekPodcast, cyclePodcastSpeed, usePodcast, openFeed} from '../lib/podcastPlayer';
import type {Podcast} from '../lib/podcastModel';
import {feedLists, type FeedList} from '../lib/feedLists';
import {useListens} from '../lib/lectureListens';
import {interests} from '../lib/lectureInterests';
import {suppressNativeTabBar} from '../lib/nativeTabBar';
import {FEED_ID} from '../lib/shortLectures';

export default function AudioFeedScreen({queue,active}:{queue:Podcast;active:boolean}){
  const player=usePodcast();
  const position=useRef({id:'',time:0});
  const {counts}=useListens();
  const lists=useMemo(()=>active?feedLists(queue.lessons,counts,interests()):[],[queue,counts,active]);
  const [selected,setSelected]=useState<FeedList>();
  const latest=useRef({queue,lists,selected});
  latest.current={queue,lists,selected};
  // The tab pager mounts neighbours speculatively. Only an active tab owns audio.
  // Keep the queue stable during a session if the server refreshes the catalog.
  useLayoutEffect(()=>{
    if(!active)return;
    const {queue,lists,selected}=latest.current;
    const choice=lists.find(l=>l.key===selected?.key && l.lessons.length)??lists.find(l=>l.lessons.length)!;
    setSelected(choice);
    const list={...queue,lessons:choice.lessons};
    const i=list.lessons.findIndex(l=>l.id===position.current.id);
    return openFeed(list,Math.max(i,0),i<0?0:position.current.time,(id,time)=>{
      position.current={id,time};
    });
  },[active]);
  if(!active || !selected || player.course?.id!==FEED_ID)return null;
  const course=player.course;
  return <div style={{'--feed-bar':TAB_CONTENT_PADDING, position:'absolute',inset:0,background:'#0a0a0c'} as CSSProperties}>
    <AudioFeed lists={lists} selected={selected} onMenuOpen={suppressNativeTabBar}
      onSelect={choice=>{
        setSelected(choice);
        playLesson({...queue,lessons:choice.lessons},0,0);
      }}
      tracks={course.lessons} index={player.index} time={player.time}
      duration={player.duration} speed={player.speed} playing={player.playing} error={player.error}
      loading={player.loading} onSeek={seekPodcast} onPlay={resumePodcast} onPause={pausePodcast}
      onChange={i=>playLesson(course,i,0)} onSpeed={cyclePodcastSpeed}/>
  </div>;
}
