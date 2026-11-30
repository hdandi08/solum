import { INTENT_LABELS, INTENT_QUESTION, SURVEY, UNSURE_PROBLEMS_LABEL } from '../data/guidedShower.js';
import { guidedEnvironment } from './guidedLanding.js';
import { newEventId } from './metaCapi.js';

export function createShowerGuideTracker(record, {
  visitId = newEventId(),
  hostname = globalThis.window?.location?.hostname,
} = {}) {
  const context = {
    guide_visit_id: visitId,
    environment: guidedEnvironment(hostname),
    guide_tracking_version: 1,
    variant: 'guided',
  };
  const viewed = new Set();
  let intent;
  let attempt = 0;
  let revision = 0;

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

  function answered(question, selected, { unsure = false } = {}) {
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
      choices = unsure && gift && question === 'problems'
        ? [{ id: 'not_sure', label: UNSURE_PROBLEMS_LABEL }]
        : survey.choices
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
    compareOpened: (step) => emit('compare_opened', { step }),
    kitViewed: (kit) => once(`kit:${kit}`, 'kit_viewed', { kit }),
    checkoutAttribution: () => ({ ...context }),
    exited: (step, destination, kit) => emit('exit', { step, destination, ...(kit && { kit }) }),
  };
}
