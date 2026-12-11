import { beforeEach, describe, expect, it, vi } from 'vitest';
import { capture } from './analytics.js';
import { markRitualProgress } from './qualifiedVisitTracker.js';
import { createRitualPreviewEngagement } from './ritualPreviewEngagement.js';

vi.mock('./analytics.js', () => ({ capture: vi.fn() }));
vi.mock('./qualifiedVisitTracker.js', () => ({ markRitualProgress: vi.fn() }));

const context = { page: 'guided', format: 'mobile' };
const video = (ranges, duration = 30) => ({
  duration,
  played: {
    length: ranges.length,
    start: (index) => ranges[index][0],
    end: (index) => ranges[index][1],
  },
});

describe('ritual preview engagement', () => {
  beforeEach(() => vi.clearAllMocks());

  it('logs one engaged view and qualifies the visit after half the film is played', () => {
    const track = createRitualPreviewEngagement();
    track(video([[0, 14.99]]), context);
    expect(capture).not.toHaveBeenCalled();

    track(video([[0, 15]]), context);
    track(video([[0, 30]]), context);
    expect(capture).toHaveBeenCalledTimes(1);
    expect(capture).toHaveBeenCalledWith('ritual_preview_engaged', {
      ...context, watched_seconds: 15, percent: 50,
    });
    expect(markRitualProgress).toHaveBeenCalledTimes(1);
    expect(markRitualProgress).toHaveBeenCalledWith(50);
  });

  it('counts watched ranges instead of the seek position, including separate played sections', () => {
    const track = createRitualPreviewEngagement();
    track(video([[0, 2], [26, 30]]), context);
    expect(markRitualProgress).not.toHaveBeenCalled();

    track(video([[0, 9], [20, 26]]), context);
    expect(markRitualProgress).toHaveBeenCalledTimes(1);
    expect(markRitualProgress).toHaveBeenCalledWith(50);
  });

  it('waits for a known video duration', () => {
    const track = createRitualPreviewEngagement();
    track(video([[0, 20]], NaN), context);
    track(video([[0, 20]], Infinity), context);
    expect(capture).not.toHaveBeenCalled();

    track(video([[0, 20]]), context);
    expect(markRitualProgress).toHaveBeenCalledTimes(1);
    expect(markRitualProgress).toHaveBeenCalledWith(66);
  });
});
