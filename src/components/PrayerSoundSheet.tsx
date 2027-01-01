import { useCallback, useEffect, useRef, useState } from 'react';
import { useAudioActions, useAudioState } from '../hooks/AudioProvider';
import { pausePodcast, usePodcastActive } from '../lib/podcastPlayer';
import { PRAYER_SOUNDS, type PrayerSound } from '../lib/prayerNotifications';
import { SettingsSheet } from './ReadingSettings';
import { Pause, Play } from './icons';
import '../styles/prayer-sound.css';

export function PrayerSoundSheet({ label, value, onClose, onSave }: {
  label: string;
  value: PrayerSound;
  onClose: () => void;
  onSave: (sound: PrayerSound, all: boolean) => void;
}) {
  const [selected, setSelected] = useState(value);
  const [all, setAll] = useState(false);
  const [playing, setPlaying] = useState<PrayerSound | null>(null);
  const [failed, setFailed] = useState(false);
  const player = useRef<HTMLAudioElement | null>(null);
  const { pause } = useAudioActions();
  const { audioState } = useAudioState();
  const podcast = usePodcastActive();

  const stop = useCallback(() => {
    const audio = player.current;
    player.current = null;
    audio?.pause();
    setPlaying(null);
  }, []);
  useEffect(() => {
    const hide = () => { if (document.hidden) stop(); };
    document.addEventListener('visibilitychange', hide);
    return () => {
      document.removeEventListener('visibilitychange', hide);
      stop();
    };
  }, [stop]);

  function preview(id: PrayerSound) {
    stop();
    setFailed(false);
    if (playing === id) return;
    const { file } = PRAYER_SOUNDS[id];
    const audio = new Audio('/prayer-sounds/' + (id === 'standard' ? file : file.replace('.wav', '.mp3')));
    player.current = audio;
    setPlaying(id);
    if (podcast) pausePodcast();
    if (audioState === 'playing' || audioState === 'loading') pause();
    audio.onended = () => { if (player.current === audio) stop(); };
    void audio.play().catch(() => {
      if (player.current !== audio) return;
      stop();
      setFailed(true);
    });
  }

  return (
    <SettingsSheet title={`Звук · ${label}`} onClose={onClose}>
      <div className="prayer-sound">
        <div role="radiogroup" aria-label="Звук напоминания">
          {(Object.keys(PRAYER_SOUNDS) as PrayerSound[]).map(id => {
            const { name, duration } = PRAYER_SOUNDS[id];
            const active = id === playing;
            return (
              <div key={id} className="prayer-voice">
                <label>
                  <input type="radio" name="prayer-sound" checked={selected === id}
                    onChange={() => { stop(); setFailed(false); setSelected(id); }} />
                  <span>{name}<small>{id === 'standard' ? 'Сигнал' : 'Азан'} · {duration}</small></span>
                </label>
                <button type="button" aria-label={`${active ? 'Остановить' : 'Прослушать'}: ${name}`}
                  onClick={() => preview(id)}>
                  {active ? <Pause size={19} /> : <Play size={19} />}
                </button>
              </div>
            );
          })}
        </div>
        {failed && <p role="alert">Не удалось воспроизвести запись.</p>}
        <label><input type="checkbox" checked={all} onChange={e => setAll(e.target.checked)} />
          Применить ко всем намазам
        </label>
        <button type="button" onClick={() => onSave(selected, all)}>Сохранить</button>
      </div>
    </SettingsSheet>
  );
}
