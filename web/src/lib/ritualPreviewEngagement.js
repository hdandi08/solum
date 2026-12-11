import { capture } from './analytics.js';
import { markRitualProgress } from './qualifiedVisitTracker.js';

export function createRitualPreviewEngagement() {
  let engaged = false;

  return (video, context) => {
    if (engaged || !Number.isFinite(video.duration) || video.duration <= 0) return;

    const { played } = video;
    let watched = 0;
    for (let index = 0; index < played.length; index += 1) {
      watched += played.end(index) - played.start(index);
    }
    const percent = Math.min(100, Math.floor(watched / video.duration * 100));
    if (percent < 50) return;

    engaged = true;
    capture('ritual_preview_engaged', { ...context, watched_seconds: Math.floor(watched), percent });
    markRitualProgress(percent);
  };
}
