import { useRef, useState } from 'react';
import { capture } from '../lib/analytics.js';

const CLIPS = [
  { id: 'carl-thompson', title: 'A daily reset', creator: 'Carl Thompson', duration: '1:00' },
  { id: 'creator-first-look', title: 'First impressions', duration: '0:51' },
  { id: 'angelos-morning', title: 'Morning routine', creator: 'Angelos', duration: '0:41' },
  { id: 'angelos-after-training', title: 'After training', creator: 'Angelos', duration: '0:33' },
  { id: 'angelos-kit', title: 'Inside the kit', creator: 'Angelos', duration: '0:28' },
  { id: 'fabullier-unboxing', title: 'Unboxing and first shower', creator: 'Fabullier', duration: '1:02' },
  { id: 'fabullier-routine', title: 'The routine step by step', creator: 'Fabullier', duration: '1:02' },
  { id: 'fabullier-after-shower', title: 'After the routine', creator: 'Fabullier', duration: '1:05' },
];

const clipLabel = ({ title, creator }) => creator ? `${creator} · ${title}` : title;
const assetBase = '/video/creators/';

export default function KitCreatorVideos() {
  const [selected, setSelected] = useState(CLIPS[0]);
  const [requested, setRequested] = useState(false);
  const [failed, setFailed] = useState(false);
  const video = useRef(null);
  const playback = useRef(null);

  function play(clip) {
    const player = video.current;
    if (!player) return;
    if (playback.current?.id !== clip.id || player.error) {
      playback.current = { id: clip.id, reached: new Set() };
      player.src = `${assetBase}${clip.id}.mp4`;
    }
    setSelected(clip);
    setRequested(true);
    setFailed(false);
    player.play().catch((error) => {
      if (error.name !== 'AbortError' && playback.current?.id === clip.id) setFailed(true);
    });
  }

  function record(percentage) {
    const current = playback.current;
    if (!current || current.reached.has(percentage)) return;
    current.reached.add(percentage);
    capture('creator_video_progress', { clip: current.id, percent: percentage, placement: 'kit_selection' });
  }

  return (
    <section className="guided-creators" aria-labelledby="guided-creators-heading">
      <h2 id="guided-creators-heading">See SOLUM in use</h2>
      <figure className="guided-creators-player">
        <div className="guided-creators-frame">
          <video
            ref={video}
            poster={`${assetBase}${selected.id}.webp`}
            controls={requested}
            preload="none"
            playsInline
            aria-label={clipLabel(selected)}
            onPlay={() => { setFailed(false); record(0); }}
            onTimeUpdate={(event) => {
              const { currentTime, duration } = event.currentTarget;
              if (Number.isFinite(duration) && duration > 0 && currentTime / duration >= .5) record(50);
            }}
            onEnded={() => record(100)}
            onError={() => setFailed(true)}
          />
          {!requested && (
            <button className="guided-creators-play" type="button" aria-label={`Play ${clipLabel(selected)}`} onClick={() => play(selected)}>
              <svg viewBox="0 0 32 32" width="32" height="32" fill="currentColor" aria-hidden="true"><path d="M12 8v16l12-8z" /></svg>
            </button>
          )}
        </div>
        <figcaption><span>{clipLabel(selected)}</span><span>{selected.duration}</span></figcaption>
        {failed && (
          <div className="guided-creators-error">
            <p role="status">This video couldn’t play.</p>
            <button className="guided-text" type="button" onClick={() => play(selected)}>Try again</button>
          </div>
        )}
      </figure>
      <details className="guided-creators-list">
        <summary>All {CLIPS.length} videos</summary>
        <ul>
          {CLIPS.map(clip => (
            <li key={clip.id}>
              <button
                type="button"
                aria-current={selected.id === clip.id ? 'true' : undefined}
                aria-label={`Play ${clipLabel(clip)}`}
                onClick={() => { play(clip); video.current?.scrollIntoView({ block: 'nearest' }); }}
              >
                <span>{clipLabel(clip)}</span><span>{clip.duration}</span>
              </button>
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}
