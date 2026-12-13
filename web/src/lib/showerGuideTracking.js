import { AGE_RANGES, BARRIER_ALTERNATIVES, INTENT_LABELS, INTENT_QUESTION, SURVEY } from '../data/guidedShower.js';
import { guidedEnvironment } from './guidedLanding.js';
import { newEventId } from './metaCapi.js';

export function createShowerGuideTracker(record, {
  previous,
  visitId = previous?.visitId ?? newEventId(),
  hostname = globalThis.window?.location?.hostname,
} = {}) {
  const context = {
    guide_visit_id: visitId,
    environment: guidedEnvironment(hostname),
    guide_tracking_version: 1,
    variant: 'guided',
  };
  const viewed = new Set(previous?.viewed);
  let intent = previous?.intent;
  let attempt = previous?.attempt ?? 0;
  let revision = previous?.revision ?? 0;

  function emit(action, properties) {
    try {
      record(`shower_guide_${action}`, { ...context, intent, ...properties });
    } catch {
      // Analytics must never stop someone using the guide.
    }
  }

  function once(key, action, properties) {
    if (viewed.has(key)) return false;
    viewed.add(key);
    emit(action, properties);
    return true;
  }

  function answered(question, selected) {
    let questionNumber;
    let questionText;
    let choices;
    if (question === 'intent') {
      const [value] = selected;
      if (!Object.hasOwn(INTENT_LABELS, value)) return;
      if (intent !== value) attempt += 1;
      intent = value;
      questionNumber = 1;
      questionText = INTENT_QUESTION;
      choices = [{ id: value, label: INTENT_LABELS[value] }];
    } else {
      const survey = SURVEY[question];
      if (!intent || !survey) return;
      const gift = intent === 'gift';
      questionNumber = survey.step;
      questionText = gift ? survey.giftQuestion : survey.question;
      const alternative = question === 'problems' && selected.length === 1
        ? BARRIER_ALTERNATIVES[intent].find(({ id }) => selected[0] === id)
        : undefined;
      choices = alternative ? [alternative] : survey.choices
          .filter(({ id }) => selected.includes(id))
          .map(({ id, label, gift: giftLabel }) => ({ id, label: gift && giftLabel ? giftLabel : label }));
      if (!choices.length) return;
    }

    // The latest revision wins within each question of the latest intent attempt.
    emit('answered', {
      question,
      question_number: questionNumber,
      question_text: questionText,
      answers: choices.map(({ id }) => id),
      answer_labels: choices.map(({ label }) => label),
      guide_survey_version: 2,
      guide_attempt: attempt,
      answer_revision: ++revision,
      ...(choices[0].id === 'not_sure' && { unsure: true }),
    });
  }

  return {
    viewed: () => once('viewed', 'viewed'),
    started: () => once('started', 'started'),
    stepViewed: (step) => once(step, 'step_viewed', { step }),
    answered,
    ageRangeSelected: (ageRange) => {
      if (!intent || !Object.hasOwn(AGE_RANGES, ageRange)) return;
      emit('age_range_selected', { age_range: ageRange, age_range_label: AGE_RANGES[ageRange] });
    },
    compareOpened: (step) => emit('compare_opened', { step }),
    storySectionViewed: (step, section) => once(`story:${step}:${section}`, 'story_section_viewed', { step, section }),
    storyProductsOpened: (step) => once(`story:${step}:products-opened`, 'story_products_opened', { step }),
    storyProductOpened: (step, product) => once(`story:${step}:product:${product}`, 'story_product_opened', { step, product }),
    kitViewed: (kit) => once(`kit:${kit}`, 'kit_viewed', { kit }),
    snapshot: () => ({ visitId, viewed: [...viewed], intent, attempt, revision }),
    checkoutAttribution: () => ({ ...context }),
    exited: (step, destination, kit) => emit('exit', { step, destination, ...(kit && { kit }) }),
  };
}
