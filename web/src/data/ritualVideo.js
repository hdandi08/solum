// Shared ritual video + product data for the home teaser and the /ritual page.
// CDN is live — see docs/superpowers/specs/2026-06-16-ritual-video-redesign.md

import { PRODUCT_BY_NUMBER } from './products.js';

function routineProducts(numbers) {
  return numbers.map(num => {
    const { name, media } = PRODUCT_BY_NUMBER[num];
    return { num, name, img: media.still };
  });
}

export const CDN = 'https://d2ni3owln6t6zz.cloudfront.net';

export const DAILY_VIDEO = {
  desktop: `${CDN}/video/daily/solum_daily_desktop_v2.mp4`,
  mobile:  `${CDN}/video/daily/solum_daily_mobile_v2.mp4`,
};

export const WEEKLY_VIDEO = {
  desktop: `${CDN}/video/weekly/solum_weekly_desktop.mp4`,
  mobile:  `${CDN}/video/weekly/solum_weekly_mobile.mp4`,
};
export const WEEKLY_READY = true;

export const DAILY_POSTER = {
  desktop: '/video/daily-poster-desktop.jpg',
  mobile:  '/video/daily-poster-mobile.jpg',
};

export const WEEKLY_POSTER = {
  desktop: '/video/weekly-poster-desktop.jpg',
  mobile:  '/video/weekly-poster-mobile.jpg',
};

export const GOLD = '#c8a96e';

export const RITUALS = {
  daily: {
    freq: 'Every shower',
    title: 'Daily Ritual',
    time: '10 min · 5 products',
    short: '10 min · 5 products',
    copy: 'Start here. The foundation everything builds on.',
    duration: '1:19',
    products: routineProducts(['04', '01', '03', '08', '07']),
  },
  weekly: {
    freq: 'Once a week',
    title: 'Weekly Ritual',
    time: '22 min · 4 products',
    short: '22 min · 4 products',
    copy: 'Replaces daily that day. Come back once the daily habit is locked in.',
    duration: '2:14',
    products: routineProducts(['05', '04', '02', '06']),
  },
};
