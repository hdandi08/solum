const daily = '/products/kit/daily-original-collage@900.webp';
const wash = '/products/01/still@600.webp';
const back = '/products/03/use-1.webp';
const lotion = '/products/07/still@600.webp';
const clay = '/products/05/still@600.webp';

export const SURVEY = {
  problems: {
    step: 2,
    question: 'What gets in the way of a better shower?',
    giftQuestion: 'What might get in the way of a better shower for them?',
    choices: [
      { id: 'duration', label: 'The clean feeling wears off quickly', image: wash, benefit: 'wash' },
      { id: 'reach', label: 'My back or scalp gets missed', gift: 'Their back or scalp gets missed', image: back, benefit: 'reach' },
      { id: 'comfort', label: 'Skin feels tight after drying off', image: lotion, benefit: 'finish' },
      { id: 'order', label: 'I’m unsure what to use and in what order', gift: 'They’re unsure what to use and in what order', image: daily, benefit: 'guide' },
    ],
  },
  outcomes: {
    step: 3,
    question: 'How do you want to feel after a shower?',
    giftQuestion: 'How would you like them to feel after a shower?',
    choices: [
      { id: 'clean', label: 'Properly clean, for longer', image: wash, benefit: 'wash' },
      { id: 'confident', label: 'Confident getting dressed and heading out', image: '/products/04/still@600.webp', benefit: 'guide' },
      { id: 'comfortable', label: 'Comfortable in my skin', gift: 'Comfortable in their skin', image: lotion, benefit: 'finish' },
      { id: 'relaxed', label: 'Relaxed after a spa-style reset', image: clay, benefit: 'weekly' },
    ],
  },
};

export const BENEFITS = {
  wash: {
    label: 'Wash gently',
    title: 'Start with a gentle wash',
    copy: 'Our sulphate-free amino acid body wash is formulated at pH 4.5. Start here, then use the tools where your hands don’t reach.',
    image: wash,
    alt: 'SOLUM body wash',
    products: ['01'],
    quote: 'A sulphate-free, amino acid cleanser at pH 4.5 sits close to the skin’s natural acidity, so it cleans without stripping.',
  },
  reach: {
    label: 'Reach your back and scalp',
    title: 'Give your back and scalp their own steps',
    copy: 'Use the two handles on the long cloth to reach across your back. Massage your scalp with the silicone tool while you shampoo.',
    image: back,
    alt: 'The SOLUM back scrub cloth in use',
    products: ['03', '04'],
    quote: 'I also like the attention SOLUM gives to scalp care, another often-neglected area.',
  },
  finish: {
    label: 'Moisturise after the shower',
    title: 'Finish with fast-absorbing lotion',
    copy: 'Apply just after towelling to help keep skin feeling comfortable. The wash and lotion share our warm cedarwood and vetiver scent.',
    image: lotion,
    alt: 'SOLUM body lotion',
    products: ['07'],
    quote: 'Moisturising straight after the shower is the step most men skip.',
  },
  guide: {
    label: 'Know the steps',
    title: 'Know what to use and when',
    copy: 'Scan the QR code in the box for a 10-minute guide. It takes you from scalp massage to wash, back scrub and lotion in order.',
    image: daily,
    alt: 'The products and tools used in the daily shower',
    products: ['04', '01', '03', '08', '07'],
    quote: 'Above all, SOLUM turns the shower into a consistent habit',
  },
  weekly: {
    label: 'Take a weekly reset',
    title: 'Make time for a slower shower',
    copy: 'Both kits include Moroccan clay and the exfoliating mitt for a spa-style weekly reset. RITUAL adds organic argan oil and a mixing bowl.',
    image: clay,
    alt: 'SOLUM Moroccan rhassoul clay mask',
    products: ['05', '02'],
    quote: '… a deeper weekly exfoliation with rhassoul clay suits those with healthy skin.',
  },
};

export const ARGAN_QUOTE = '… argan oil, rich in fatty acids, helps the skin hold on to moisture.';

export const KIT_SUMMARIES = {
  ground: 'A guided daily shower and a spa-style weekly reset with Moroccan clay.',
  ritual: 'The same daily shower and spa-style clay reset, plus cold-pressed organic argan oil and a clay mixing bowl.',
};
