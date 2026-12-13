import { GUIDED_PREVIEW_HOST } from './storefrontPath.js';

export const tracked24Enabled = import.meta.env.DEV
  || import.meta.env.VITE_TRACKED_24_ENABLED === 'true'
  || globalThis.window?.location.hostname === GUIDED_PREVIEW_HOST;

export const deliveryService = tracked24Enabled ? 'Royal Mail Tracked 24' : 'Royal Mail Tracked 48';
export const deliveryAim = tracked24Enabled
  ? 'Royal Mail aims to deliver the next working day after dispatch.'
  : 'Estimated delivery is 2–3 working days after dispatch.';
