import { describe, expect, it, vi } from 'vitest';
import { createShowerGuideTracker } from './showerGuideTracking.js';

const options = { visitId: 'guide-test', hostname: 'dev.d3pa095gzazg3c.amplifyapp.com' };

describe('guided shower analytics', () => {
  it('counts the landing, start and each reached step once per visit', () => {
    const record = vi.fn();
    const tracker = createShowerGuideTracker(record, options);
    tracker.viewed();
    tracker.viewed();
    tracker.started();
    tracker.started();
    tracker.stepViewed('intent');
    tracker.stepViewed('intent');
    tracker.compareOpened('benefits');
    expect(tracker.kitViewed('ritual')).toBe(true);
    expect(tracker.kitViewed('ritual')).toBe(false);
    tracker.exited('kit', 'buy', 'ritual');

    expect(record.mock.calls.map(([event]) => event)).toEqual([
      'shower_guide_viewed', 'shower_guide_started', 'shower_guide_step_viewed',
      'shower_guide_compare_opened', 'shower_guide_kit_viewed', 'shower_guide_exit',
    ]);
    for (const [, data] of record.mock.calls) {
      expect(data).toMatchObject({ guide_visit_id: 'guide-test', environment: 'dev', guide_tracking_version: 1 });
    }
    expect(record.mock.lastCall[1]).toMatchObject({ step: 'kit', destination: 'buy', kit: 'ritual' });
    expect(tracker.checkoutAttribution()).toEqual({
      guide_visit_id: 'guide-test', environment: 'dev', guide_tracking_version: 1, variant: 'guided',
    });
  });

  it('logs submitted answers in order, flags revisions and starts a new attempt when intent changes', () => {
    const record = vi.fn();
    const tracker = createShowerGuideTracker(record, options);
    tracker.answered('intent', ['self']);
    tracker.answered('problems', ['reach', 'duration', 'reach', 'unrecognised-text']);
    tracker.answered('problems', ['order']);
    tracker.answered('intent', ['gift']);
    tracker.answered('problems', [], { unsure: true });
    tracker.answered('outcomes', ['comfortable']);

    const data = record.mock.calls.map(([, payload]) => payload);
    expect(data.map(({ answer_revision }) => answer_revision)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(data.map(({ guide_attempt }) => guide_attempt)).toEqual([1, 1, 1, 2, 2, 2]);
    expect(data[0]).toMatchObject({ question: 'intent', intent: 'self', question_number: 1, answers: ['self'], answer_labels: ['For myself'] });
    expect(data[1]).toMatchObject({ question: 'problems', answers: ['duration', 'reach'] });
    expect(data[2]).toMatchObject({ answers: ['order'] });
    expect(data[4]).toMatchObject({ question_number: 2, intent: 'gift', answers: ['not_sure'], unsure: true });
    expect(data[5]).toMatchObject({ question_number: 3, intent: 'gift', answer_labels: ['Comfortable in their skin'] });
  });

  it('leaves the wizard usable if analytics fails and rejects empty or invalid submissions', () => {
    const record = vi.fn(() => { throw new Error('Analytics unavailable'); });
    const tracker = createShowerGuideTracker(record, options);
    tracker.answered('problems', ['reach']);
    tracker.answered('intent', ['invalid']);
    expect(record).not.toHaveBeenCalled();
    expect(() => tracker.answered('intent', ['self'])).not.toThrow();
    tracker.answered('outcomes', []);
    expect(record).toHaveBeenCalledTimes(1);
  });
});
