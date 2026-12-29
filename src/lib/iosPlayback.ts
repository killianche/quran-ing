import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import type { MediaSessionHandlers, MediaSessionMetadata } from './mediaSession';

const events = ['durationchange','loadedmetadata','ended','pause','playing','waiting','error',
  'seeking','seeked','timeupdate','ratechange','volumechange'] as const;
type Handlers = Partial<Record<`on${typeof events[number]}`, ((event: Event) => void) | null>>;
export type PlaybackTrack = EventTarget & Handlers & Pick<HTMLAudioElement,
  'src'|'duration'|'currentTime'|'readyState'|'playbackRate'|'defaultPlaybackRate'|'preload'|
  'paused'|'ended'|'muted'|'volume'|'seeking'|'load'|'removeAttribute'|'play'|'pause'> & {
  error: Pick<MediaError,'message'|'code'> | null;
};
interface Update { id: string; kind: string; time: number; duration: number }
const bridge = registerPlugin<{
  control(options: Record<string,unknown>): Promise<void>;
  addListener(event: 'state', callback: (state: Update) => void): Promise<PluginListenerHandle>;
}>('LockAudio');
export const nativePlayback = Capacitor.getPlatform() === 'ios' && Capacitor.isPluginAvailable('LockAudio');

let metadata: MediaSessionMetadata | undefined;
let controls: MediaSessionHandlers = {};
let owner: NativeTrack | undefined;
let sequence = 0;
let listening: Promise<PluginListenerHandle> | undefined;
export function nativeMetadata(info?: MediaSessionMetadata) {
  metadata = info;
  if (!info) owner?.release();
}
export function nativeControls(next: MediaSessionHandlers) { controls = next; }
export function makeTrack(timeline: boolean): PlaybackTrack {
  return nativePlayback ? new NativeTrack(timeline) : new Audio();
}

// A single native player owns the audio session. Cached Quran tracks remain
// inert until play(), and late notifications cannot take over a new source.
interface NativeTrack extends Handlers {}
class NativeTrack extends EventTarget implements PlaybackTrack {
  private timeline: boolean;
  private id = '';
  private position = 0;
  private speed = 1;
  private pending?: { resolve: () => void; reject: (error: Error) => void };
  private source = '';
  preload: HTMLAudioElement['preload'] = 'metadata';
  defaultPlaybackRate = 1;
  readyState = 0;
  duration = NaN;
  paused = true;
  ended = false;
  muted = false;
  volume = 1;
  seeking = false;
  error: PlaybackTrack['error'] = null;

  constructor(timeline: boolean) {
    super();
    this.timeline = timeline;
    for (const name of events) this.addEventListener(name, event => this[`on${name}`]?.(event));
  }
  get src() { return this.source; }
  set src(value: string) {
    this.release();
    this.source = value;
    this.position = 0;
    this.load();
  }
  removeAttribute(name: string) { if (name === 'src') this.src = ''; }
  load() {
    this.release();
    this.error = null;
    this.ended = false;
    this.seeking = false;
    this.readyState = 0;
    this.duration = NaN;
  }
  get currentTime() { return this.position; }
  set currentTime(seconds: number) {
    if (!Number.isFinite(seconds)) return;
    this.position = Math.max(0,seconds);
    this.ended = false;
    if (owner === this) {
      this.seeking = true;
      this.dispatchEvent(new Event('seeking'));
      this.send('seek');
    }
  }
  get playbackRate() { return this.speed; }
  set playbackRate(rate: number) {
    if (rate === this.speed) return;
    this.speed = rate;
    if (owner === this) this.send('speed');
    this.dispatchEvent(new Event('ratechange'));
  }
  private cancel() {
    this.pending?.reject(new DOMException('Interrupted','AbortError'));
    this.pending = undefined;
  }
  release() {
    this.cancel();
    this.paused = true;
    if (owner !== this) return;
    owner = undefined;
    void bridge.control({action:'stop',id:this.id}).catch(()=>{});
    this.id = '';
  }
  pause() {
    if (this.paused) return;
    this.paused = true;
    this.cancel();
    if (owner === this) this.send('pause');
  }
  play(): Promise<void> {
    if (this.ended) this.currentTime = 0;
    this.cancel();
    const fresh = owner !== this;
    if (fresh) {
      owner?.release();
      owner = this;
      this.id = String(++sequence);
    }
    this.paused = false;
    const result = new Promise<void>((resolve,reject)=>{this.pending = {resolve,reject};});
    this.send(fresh ? 'start' : 'play');
    return result;
  }
  private send(action: string) {
    const id = this.id;
    listening ??= bridge.addListener('state', e=>owner?.receive(e));
    void listening.then(()=>{
      if (owner !== this || id !== this.id) return;
      return bridge.control({action,id,time:this.position,speed:this.speed,
        ...(action==='start' ? {src:this.src,timeline:this.timeline,...metadata} : {})});
    }).catch(()=>{
      if (owner===this && id===this.id) this.receive({id,kind:'error',time:this.position,duration:0});
    });
  }
  private receive(e: Update) {
    if (e.id !== this.id || owner !== this) return;
    if (e.kind === 'prev') return controls.onPrev?.();
    if (e.kind === 'next') return controls.onNext?.();
    if (e.kind === 'error') {
      this.error = {code:2,message:'iOS playback failed'};
      this.cancel();
      this.dispatchEvent(new Event('error'));
      return;
    }
    if (!this.seeking || e.kind==='seeked') this.position = e.time;
    if (e.duration>0 && this.duration!==e.duration) {
      this.duration=e.duration;
      this.dispatchEvent(new Event('durationchange'));
    }
    switch(e.kind) {
      case 'ready':
        this.readyState=1;
        this.dispatchEvent(new Event('loadedmetadata'));
        return;
      case 'playing':
        this.readyState=4;
        this.paused=this.ended=false;
        this.pending?.resolve();
        this.pending=undefined;
        break;
      case 'paused':
        this.paused=true;
        this.cancel();
        this.dispatchEvent(new Event('pause'));
        return;
      case 'seeked':
        this.seeking=false;
        this.dispatchEvent(new Event('timeupdate'));
        break;
      case 'waiting': this.readyState=1; break;
      case 'ended': this.ended=this.paused=true; break;
      case 'time':
        if (!this.seeking) this.dispatchEvent(new Event('timeupdate'));
        return;
      default: return;
    }
    this.dispatchEvent(new Event(e.kind));
  }
}

// WKWebView blob: URLs aren't readable by AVPlayer. Copy only the selected
// lecture, with bounded bridge payloads, and keep it available across pauses.
export async function stageRecording(blob: Blob, current: () => boolean) {
  const { Filesystem, Directory } = await import('@capacitor/filesystem');
  const name = crypto.getRandomValues(new Uint32Array(4)).join('-');
  const file = { directory: Directory.Cache, path: 'lock-audio/' + name + '.m4a' };
  const dispose = () => { void Filesystem.deleteFile(file).catch(() => {}); };
  let uri = '';
  try {
    const size = 512 * 1024;
    for (let at = 0; at < blob.size; at += size) {
      const data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(reader.error);
        reader.onload = () => resolve(String(reader.result).split(',')[1]);
        reader.readAsDataURL(blob.slice(at, at + size));
      });
      if (!current()) break;
      if (!at) uri = (await Filesystem.writeFile({ ...file, data, recursive: true })).uri;
      else await Filesystem.appendFile({ ...file, data });
    }
    if (uri && current()) return { uri, dispose };
  } catch {
    // The original network source is still usable if staging failed.
  }
  dispose();
}
