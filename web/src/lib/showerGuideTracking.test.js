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

  it('records story sections and product inspections once per placement, including after navigation', () => {
    const record = vi.fn();
    const tracker = createShowerGuideTracker(record, options);
    tracker.storySectionViewed('kits', 'daily');
    tracker.storyProductsOpened('kits');
    tracker.storyProductOpened('kits', 'body-wash');

    const restored = createShowerGuideTracker(record, { ...options, previous: tracker.snapshot() });
    restored.storySectionViewed('kits', 'daily');
    restored.storyProductsOpened('kits');
    restored.storyProductOpened('kits', 'body-wash');
    restored.storySectionViewed('why', 'daily');

    expect(record.mock.calls).toEqual([
      ['shower_guide_story_section_viewed', expect.objectContaining({ step: 'kits', section: 'daily', guide_visit_id: 'guide-test' })],
      ['shower_guide_story_products_opened', expect.objectContaining({ step: 'kits' })],
      ['shower_guide_story_product_opened', expect.objectContaining({ step: 'kits', product: 'body-wash' })],
      ['shower_guide_story_section_viewed', expect.objectContaining({ step: 'why', section: 'daily', guide_visit_id: 'guide-test' })],
    ]);
  });

  it('logs submitted answers in order, flags revisions and starts a new attempt when intent changes', () => {
    const record = vi.fn();
    const tracker = createShowerGuideTracker(record, options);
    tracker.answered('intent', ['self']);
    tracker.answered('problems', ['reach', 'time', 'reach', 'duration']);
    tracker.answered('problems', ['choice_overload']);
    tracker.answered('intent', ['gift']);
    tracker.answered('problems', ['not_sure']);
    tracker.answered('outcomes', ['comfortable', 'busy_day']);

    const data = record.mock.calls.map(([, payload]) => payload);
    expect(data.map(({ answer_revision }) => answer_revision)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(data.map(({ guide_attempt }) => guide_attempt)).toEqual([1, 1, 1, 2, 2, 2]);
    expect(data[0]).toMatchObject({ question: 'intent', intent: 'self', question_number: 1, answers: ['self'], answer_labels: ['For myself'] });
    expect(data[1]).toMatchObject({
      question: 'problems', guide_survey_version: 2, answers: ['time', 'reach'],
      answer_labels: ['I’m short on time for a full shower routine', 'I miss spots like my back or scalp'],
    });
    expect(data[2]).toMatchObject({ answers: ['choice_overload'] });
    expect(data[4]).toMatchObject({ question_number: 2, intent: 'gift', answers: ['not_sure'], unsure: true });
    expect(data[5]).toMatchObject({
      question_number: 3, intent: 'gift', answers: ['comfortable', 'busy_day'],
      answer_labels: ['Skin that feels soft and comfortable', 'A routine that fits into their busy day'],
    });
  });

  it('records an unlisted barrier and keeps optional shopper age out of checkout attribution', () => {
    const record = vi.fn();
    const tracker = createShowerGuideTracker(record, options);
    tracker.answered('intent', ['self']);
    tracker.answered('problems', ['none']);
    tracker.answered('problems', ['satisfied']);
    tracker.ageRangeSelected('1990-01-01');
    tracker.ageRangeSelected('25_34');
    tracker.ageRangeSelected('prefer_not_to_say');

    expect(record).toHaveBeenCalledTimes(5);
    expect(record).toHaveBeenNthCalledWith(2, 'shower_guide_answered', expect.objectContaining({
      question: 'problems', answers: ['none'], answer_labels: ['None of these'],
    }));
    expect(record).toHaveBeenNthCalledWith(3, 'shower_guide_answered', expect.objectContaining({
      question: 'problems', answers: ['satisfied'], answer_labels: ['My routine works for me'],
    }));
    expect(record).toHaveBeenNthCalledWith(4, 'shower_guide_age_range_selected', expect.objectContaining({
      guide_visit_id: 'guide-test', intent: 'self', age_range: '25_34', age_range_label: '25–34',
    }));
    expect(record).toHaveBeenNthCalledWith(5, 'shower_guide_age_range_selected', expect.objectContaining({
      age_range: 'prefer_not_to_say',
    }));
    expect(tracker.checkoutAttribution()).not.toHaveProperty('age_range');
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
