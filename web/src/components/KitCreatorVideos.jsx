import { useEffect, useId, useRef, useState } from 'react';
import { capture } from '../lib/analytics.js';
import { markCreatorVideoEngaged } from '../lib/qualifiedVisitTracker.js';
import { videoWatchProgress } from '../lib/ritualPreviewEngagement.js';

const CLIPS = [
  { id: 'carl-thompson', title: 'A daily reset', creator: 'Carl Thompson', duration: '1:00' },
  { id: 'fabullier-unboxing', title: 'Unboxing and first shower', creator: 'Fabullier', duration: '1:02' },
  { id: 'fabullier-routine', title: 'The routine step by step', creator: 'Fabullier', duration: '1:02' },
  { id: 'creator-first-look', title: 'First impressions', duration: '0:51' },
  { id: 'fabullier-after-shower', title: 'After the routine', creator: 'Fabullier', duration: '1:05' },
];

const clipLabel = ({ title, creator }) => creator ? `${creator} · ${title}` : title;
const assetBase = '/video/creators/';

export default function KitCreatorVideos({ placement = 'kit_selection' }) {
  const isHomepage = placement === 'homepage';
  const headingId = useId();
  const railId = useId();
  const [showPosters, setShowPosters] = useState(() => (
    !isHomepage || (typeof window !== 'undefined' && !('IntersectionObserver' in window))
  ));
  const [activeId, setActiveId] = useState(null);
  const [readyId, setReadyId] = useState(null);
  const [failedId, setFailedId] = useState(null);
  const [scrollBounds, setScrollBounds] = useState({ back: false, forward: false });
  const rail = useRef(null);
  const players = useRef(new Map());
  const playback = useRef(null);

  useEffect(() => {
    const list = rail.current;
    if (!list) return;
    function updateBounds() {
      const back = list.scrollLeft > 1;
      const forward = list.scrollLeft + list.clientWidth < list.scrollWidth - 1;
      setScrollBounds(previous => previous.back === back && previous.forward === forward ? previous : { back, forward });
    }

    list.addEventListener('scroll', updateBounds, { passive: true });
    window.addEventListener('resize', updateBounds);
    updateBounds();
    return () => {
      list.removeEventListener('scroll', updateBounds);
      window.removeEventListener('resize', updateBounds);
    };
  }, []);

  useEffect(() => {
    if (!isHomepage || showPosters || !rail.current) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) setShowPosters(true);
    }, { rootMargin: '400px 0px' });
    observer.observe(rail.current);
    return () => observer.disconnect();
  }, [isHomepage, showPosters]);

  function scrollClips(direction) {
    const list = rail.current;
    list.scrollBy({ left: direction * Math.round(list.clientWidth * .8) });
  }

  function play(clip) {
    const player = players.current.get(clip.id);
    if (!player) return;
    const previous = playback.current;
    if (previous?.id !== clip.id || player.error) {
      if (previous && previous.player !== player) {
        previous.player.pause();
        previous.player.removeAttribute('src');
        previous.player.load();
      }
      playback.current = { id: clip.id, player, reached: new Set() };
      setReadyId(null);
      player.src = `${assetBase}${clip.id}.mp4`;
    }
    setActiveId(clip.id);
    setFailedId(null);
    player.play().catch((error) => {
      if (error.name !== 'AbortError') reportFailure(clip.id);
    });
  }

  function reportFailure(id) {
    if (playback.current?.id !== id) return;
    setReadyId(null);
    setFailedId(id);
  }

  function showPlayback(id) {
    if (playback.current?.id !== id) return;
    setReadyId(id);
    setFailedId(null);
    record(id, 0);
  }

  function record(id, percentage) {
    const current = playback.current;
    if (current?.id !== id || current.reached.has(percentage)) return;
    current.reached.add(percentage);
    capture('creator_video_progress', { clip: id, percent: percentage, placement });
    if (percentage === 50) markCreatorVideoEngaged();
  }

  return (
    <section
      className={isHomepage ? 'guided-creators guided-creators-home' : 'guided-creators'}
      aria-labelledby={headingId}
      data-track={isHomepage ? 'creator_videos' : undefined}
    >
      <div className="guided-creators-header">
        <div>
          <h2 id={headingId}>{isHomepage ? 'See the SOLUM routine in real showers' : 'Creators try the SOLUM routine'}</h2>
          <p>{isHomepage ? 'Watch creators unbox the kit and take it through its first shower.' : 'From unboxing to the first shower.'}</p>
        </div>
        <div className="guided-creators-arrows" role="group" aria-label="Scroll creator videos">
          <button type="button" aria-controls={railId} aria-label="Previous creator videos" disabled={!scrollBounds.back} onClick={() => scrollClips(-1)}><span aria-hidden="true">‹</span></button>
          <button type="button" aria-controls={railId} aria-label="Next creator videos" disabled={!scrollBounds.forward} onClick={() => scrollClips(1)}><span aria-hidden="true">›</span></button>
        </div>
      </div>
      <ul ref={rail} id={railId} className="guided-creators-rail" role="list" aria-label="Creator videos" tabIndex={0}>
        {CLIPS.map((clip, index) => (
          <li key={clip.id}>
            <figure className="guided-creators-player">
              <div className="guided-creators-frame">
                <video
                  ref={player => { if (player) players.current.set(clip.id, player); else players.current.delete(clip.id); }}
                  controls={readyId === clip.id}
                  preload="none"
                  playsInline
                  aria-label={clipLabel(clip)}
                  onPlaying={() => showPlayback(clip.id)}
                  onTimeUpdate={(event) => {
                    if (videoWatchProgress(event.currentTarget).percent >= 50) record(clip.id, 50);
                  }}
                  onEnded={(event) => { if (videoWatchProgress(event.currentTarget).percent >= 99) record(clip.id, 100); }}
                  onError={() => reportFailure(clip.id)}
                />
                <img
                  className="guided-creators-poster"
                  src={showPosters ? `${assetBase}${clip.id}.webp` : undefined}
                  width="360"
                  height="640"
                  alt=""
                  decoding="async"
                  loading={isHomepage ? 'lazy' : undefined}
                  fetchPriority={isHomepage ? 'low' : index === 0 ? 'high' : undefined}
                  hidden={readyId === clip.id}
                />
                {activeId === clip.id && readyId !== clip.id && failedId !== clip.id && (
                  <span className="guided-creators-loading" role="status">Loading video…</span>
                )}
                {activeId !== clip.id && (
                  <button className="guided-creators-play" type="button" aria-label={`Play ${clipLabel(clip)}`} onClick={() => play(clip)}>
                    <svg viewBox="0 0 32 32" width="32" height="32" fill="currentColor" aria-hidden="true"><path d="M12 8v16l12-8z" /></svg>
                  </button>
                )}
              </div>
              <figcaption>
                <div>
                  <strong>{clip.title}</strong>
                  {clip.creator && <span>{clip.creator}</span>}
                </div>
                <span>{clip.duration}</span>
              </figcaption>
              {failedId === clip.id && (
                <div className="guided-creators-error">
                  <p role="status">This video couldn’t play.</p>
                  <button className="guided-text" type="button" onClick={() => play(clip)}>Try again</button>
                </div>
              )}
            </figure>
          </li>
        ))}
      </ul>
    </section>
  );
}
