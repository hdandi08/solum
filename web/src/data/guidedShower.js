const daily = '/products/kit/daily-original-collage@900.webp';
const weekly = '/products/kit/weekly-original-collage@900.webp';
const wash = '/products/01/still@600.webp';
const back = '/products/03/use-1.webp';
const lotion = '/products/07/still@600.webp';
const SHOWER_OUTCOME_PORTRAIT = '/products/01/use-1.webp';
export const RITUAL_OUTCOME_PORTRAIT = '/products/06/use-1.webp';

export const ROUTINE_PREVIEWS = [
  { title: 'Daily · 10 minutes', image: daily, alt: 'The five products and tools used in the daily shower', copy: 'Scalp massage, all-over cleansing and fast-absorbing lotion.' },
  { title: 'Weekly reset', image: weekly, alt: 'Moroccan clay, argan oil, mixing bowl and exfoliating mitt', copy: 'Moroccan clay and a deeper exfoliation. RITUAL finishes with argan oil.' },
];

export const INTENT_QUESTION = 'Who are you shopping for?';
export const INTENT_LABELS = { self: 'For myself', gift: 'As a gift' };
export const BARRIER_ALTERNATIVES = {
  self: [
    { id: 'satisfied', label: 'My routine works for me' },
    { id: 'none', label: 'None of these' },
  ],
  gift: [{ id: 'not_sure', label: 'I’m not sure about their routine' }],
};

export const AGE_RANGES = {
  '18_24': '18–24',
  '25_34': '25–34',
  '35_44': '35–44',
  '45_54': '45–54',
  '55_64': '55–64',
  '65_plus': '65+',
  prefer_not_to_say: 'Prefer not to say',
};

export const SURVEY = {
  problems: {
    step: 2,
    question: 'How’s your shower routine working for you?',
    giftQuestion: 'How’s their shower routine working for them?',
    choices: [
      { id: 'time', label: 'I’m short on time for a full shower routine', gift: 'They’re short on time for a full shower routine', image: daily, benefit: 'guide' },
      { id: 'choice_overload', label: 'Too many products. I don’t know where to start.', gift: 'Too many products. They don’t know where to start.', image: wash, benefit: 'guide' },
      { id: 'reach', label: 'I miss spots like my back or scalp', gift: 'They miss spots like their back or scalp', image: back, benefit: 'reach' },
      { id: 'comfort', label: 'I haven’t found a wash that suits my skin', gift: 'They haven’t found a wash that suits their skin', image: wash, benefit: 'wash' },
      { id: 'no_routine_guidance', label: 'I’ve never been shown a simple, effective shower routine', gift: 'They’ve never been shown a simple, effective shower routine', image: daily, benefit: 'guide' },
      { id: 'products_for_men', label: 'The products I see rarely feel made for men', gift: 'They rarely see products that feel made for men', image: '/products/kit/still@600.webp', benefit: 'guide' },
    ],
  },
  outcomes: {
    step: 3,
    question: 'What would you want from a shower kit?',
    giftQuestion: 'What would make this a good gift for them?',
    choices: [
      { id: 'clean', label: 'Feel clean for longer', image: wash, benefit: 'wash' },
      { id: 'confident', label: 'Feel confident getting dressed and heading out', image: SHOWER_OUTCOME_PORTRAIT, benefit: 'guide' },
      { id: 'comfortable', label: 'Skin that feels soft and comfortable', image: lotion, benefit: 'finish' },
      { id: 'routine', label: 'A simple routine that works', image: daily, benefit: 'guide' },
      { id: 'busy_day', label: 'A routine that fits into my busy day', gift: 'A routine that fits into their busy day', image: '/products/04/use-2.webp', benefit: 'guide' },
      { id: 'at_home_spa', label: 'A spa-style shower at home that fits my budget', gift: 'A spa-style gift that fits my budget', image: '/products/05/use-1.webp', benefit: 'weekly' },
    ],
  },
};

export const BENEFITS = {
  wash: {
    label: 'Cleanse',
    title: 'Start with a gentle wash',
    copy: 'Use the South Korean silicone massager as you shampoo, then wash from the chest down with our sulphate-free pH 4.5 amino acid body wash.',
    image: wash,
    alt: 'SOLUM body wash',
    products: ['04', '01'],
    quote: 'A sulphate-free, amino acid cleanser at pH 4.5 sits close to the skin’s natural acidity, so it cleans without stripping.',
  },
  reach: {
    label: 'All-over care',
    title: 'The right tool for each area',
    copy: 'Use the long cloth across your body and back, the textured mitt for deeper weekly exfoliation, and the soft cloth for intimate areas. The silicone massager gives your scalp its own step.',
    image: back,
    alt: 'The SOLUM back scrub cloth in use',
    products: ['03', '02', '08', '04'],
    quote: 'I also like the attention SOLUM gives to scalp care, another often-neglected area.',
  },
  finish: {
    label: 'Restore',
    title: 'Help your skin hold on to moisture',
    copy: 'Fast-absorbing cedarwood and vetiver lotion leaves skin feeling comfortable after your daily shower. RITUAL adds organic argan oil to help skin hold on to moisture after your weekly reset.',
    image: lotion,
    alt: 'SOLUM body lotion',
    products: ['07', '06'],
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
    label: 'Weekly reset',
    title: 'A spa-style reset at home',
    copy: 'Both kits include Moroccan clay and an exfoliating mitt for a slower weekly shower. RITUAL adds organic argan oil, rich in fatty acids, and a mixing bowl.',
    image: weekly,
    alt: 'The products and tools used in the weekly shower reset',
    products: ['05', '02', '06'],
  },
};

export const ARGAN_QUOTE = '… argan oil, rich in fatty acids, helps the skin hold on to moisture.';

export const KIT_SUMMARIES = {
  ground: 'A guided daily shower and a spa-style weekly reset with Moroccan clay.',
  ritual: 'The same daily shower and spa-style clay reset, plus cold-pressed organic argan oil and a clay mixing bowl.',
};
