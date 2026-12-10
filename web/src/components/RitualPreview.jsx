import { useRef, useState } from 'react';
import { CDN } from '../data/ritualVideo.js';
import { capture } from '../lib/analytics.js';
import './RitualPreview.css';

const mobileQuery = '(max-width: 600px)';
const previewPath = `${CDN}/video/preview/solum-routine-v1`;
const dailyBenefits = [
  ['04', 'Scalp Massager', 'Helps loosen scalp buildup.'],
  ['01', 'Body Wash', 'Washes away sweat and grime.'],
  ['03', 'Back Scrub Cloth', 'Reaches right across your back.'],
  ['08', 'Intimate Cleansing Cloth', 'A separate soft cloth for delicate areas.'],
  ['07', 'Body Lotion', 'Helps hold in moisture.'],
];
const weeklyBenefits = [
  ['02', 'Italy Towel Mitt', 'Smooths rough-feeling skin.'],
  ['05', 'Atlas Clay Mask', 'A rinse-off cleanse for your body.'],
];
const ritualExtras = [
  ['11', 'Clay Mixing Bowl', 'Mix your clay to a smooth paste.'],
  ['06', 'Argan Body Oil', 'Leaves skin feeling softer.'],
];

function BenefitList({ benefits }) {
  return (
    <dl>
      {benefits.map(([number, name, copy]) => (
        <div key={number}><dt>{number} · {name}</dt><dd>{copy}</dd></div>
      ))}
    </dl>
  );
}

export default function RitualPreview({ id }) {
  const videoRef = useRef(null);
  const playRef = useRef(null);
  const posterRef = useRef(null);
  const playback = useRef({ format: null, started: false });
  const [status, setStatus] = useState('ready');
  const page = id === 'ritual-preview' ? 'guided' : 'full';

  function play() {
    const video = videoRef.current;
    const format = window.matchMedia(mobileQuery).matches ? 'mobile' : 'desktop';
    const src = `${previewPath}-${format}.mp4`;
    playback.current = { format, started: false };
    video.poster = posterRef.current.currentSrc;
    setStatus('playing');
    capture('ritual_preview_clicked', { page, format });
    if (video.src !== src) video.src = src;
    else if (video.error) video.load();
    video.play()?.catch(() => {
      if (video.error) showError();
    });
    requestAnimationFrame(() => {
      if (!video.error) video.focus({ preventScroll: true });
    });
  }

  function showError() {
    setStatus('error');
    requestAnimationFrame(() => playRef.current?.focus({ preventScroll: true }));
  }

  function trackStart() {
    if (playback.current.started) return;
    playback.current.started = true;
    capture('ritual_preview_started', { page, format: playback.current.format });
  }

  return (
    <section className="ritual-preview" id={id} aria-labelledby={`${id}-title`}>
      <header className="ritual-preview-copy">
        <h2 id={`${id}-title`}>A preview of your ritual</h2>
        <p>A proper daily clean and a weekly spa-style reset at home. See how the products and tools work together.</p>
      </header>
      <div className="ritual-preview-frame" data-active={status === 'playing'}>
        <picture className="ritual-preview-poster">
          <source media={mobileQuery} srcSet="/video/ritual-preview-mobile.webp" />
          <img ref={posterRef} src="/video/ritual-preview-desktop.webp" alt="" loading="lazy" decoding="async" width="960" height="540" />
        </picture>
        <video
          ref={videoRef}
          controls
          playsInline
          preload="none"
          aria-label="SOLUM daily clean and weekly spa-style reset preview"
          tabIndex={status === 'playing' ? 0 : -1}
          aria-hidden={status !== 'playing'}
          onPlaying={trackStart}
          onEnded={() => capture('ritual_preview_completed', { page, format: playback.current.format })}
          onError={showError}
        />
        {status !== 'playing' && (
          <button className="ritual-preview-play" type="button" ref={playRef} onClick={play}>
            <svg width="20" height="20" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" focusable="false"><path d="M5 2.5 13 8l-8 5.5z" /></svg>
            {status === 'error' ? 'Try video again' : <>See the routine <span>· 30 sec</span></>}
          </button>
        )}
      </div>
      {status === 'error' && <p className="ritual-preview-error" role="status">The video couldn’t load. Try again or read the benefits below.</p>}
      <details className="ritual-preview-benefits">
        <summary>Read the product benefits</summary>
        <div>
          <h3>Daily clean</h3>
          <BenefitList benefits={dailyBenefits} />
          <h3>Weekly spa-style reset</h3>
          <BenefitList benefits={weeklyBenefits} />
          <h3>Included in RITUAL</h3>
          <BenefitList benefits={ritualExtras} />
        </div>
      </details>
    </section>
  );
}
