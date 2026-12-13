import { useRef, useState } from 'react';
import { CDN } from '../data/ritualVideo.js';
import benefits from '../data/ritualPreviewBenefits.json';
import { PRODUCT_BY_NUMBER } from '../data/products.js';
import { capture } from '../lib/analytics.js';
import { createRitualPreviewEngagement } from '../lib/ritualPreviewEngagement.js';
import AwardProof from './AwardProof.jsx';
import './RitualPreview.css';

const mobileQuery = '(max-width: 600px)';
const previewPath = `${CDN}/video/preview/solum-routine-v4`;

function BenefitList({ products }) {
  return (
    <dl>
      {products.map(({ number, feature, outcome }) => (
        <div key={number}><dt>{number} · {PRODUCT_BY_NUMBER[number].name}</dt><dd>{feature}. {outcome}</dd></div>
      ))}
    </dl>
  );
}

export default function RitualPreview({ id, showAward = false }) {
  const videoRef = useRef(null);
  const playRef = useRef(null);
  const posterRef = useRef(null);
  const playback = useRef({ format: null, started: false });
  const [status, setStatus] = useState('ready');
  const [recordEngagement] = useState(createRitualPreviewEngagement);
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

  function trackEngagement(event) {
    recordEngagement(event.currentTarget, { page, format: playback.current.format });
  }

  function trackCompletion(event) {
    trackEngagement(event);
    capture('ritual_preview_completed', { page, format: playback.current.format });
  }

  return (
    <section className="ritual-preview" id={id} aria-labelledby={`${id}-title`}>
      <header className="ritual-preview-copy">
        <h2 id={`${id}-title`}>A preview of your ritual</h2>
        <p>A 10-minute daily clean and a 22-minute weekly spa-style reset at home. See how the products and tools work together.</p>
      </header>
      <div className="ritual-preview-frame" data-active={status === 'playing'}>
        <picture className="ritual-preview-poster">
          <source media={mobileQuery} srcSet="/video/ritual-preview-v4-mobile.webp" />
          <img ref={posterRef} src="/video/ritual-preview-v4-desktop.webp" alt="" loading="lazy" decoding="async" width="960" height="540" />
        </picture>
        {showAward && status !== 'playing' && <AwardProof sealOnly />}
        <video
          ref={videoRef}
          controls
          playsInline
          preload="none"
          aria-label="SOLUM daily clean and weekly spa-style reset preview"
          tabIndex={status === 'playing' ? 0 : -1}
          aria-hidden={status !== 'playing'}
          onPlaying={trackStart}
          onTimeUpdate={trackEngagement}
          onEnded={trackCompletion}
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
          <h3>Daily clean · 10 min</h3>
          <BenefitList products={benefits.daily} />
          <h3>Weekly spa-style reset · 22 min</h3>
          <BenefitList products={benefits.weekly} />
          <h3>Included in RITUAL</h3>
          <BenefitList products={benefits.ritualExtras} />
        </div>
      </details>
    </section>
  );
}
