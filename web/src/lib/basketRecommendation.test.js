import { describe, expect, it } from 'vitest';
import { basketRecommendation } from './basketRecommendation.js';

const welcome = { valid: true, discount_percent: 10 };

describe('basket recommendations', () => {
  it.each([
    ['01', '03'], ['02', '05'], ['03', '01'], ['04', '01'], ['05', '02'],
    ['06', '05'], ['07', '01'], ['08', '01'], ['11', '05'],
  ])('pairs standalone product %s with product %s', (id, related) => {
    expect(basketRecommendation({ [id]: 1 })).toMatchObject({ id: related, removeIds: [] });
  });

  it('suggests the next routine step when the usual pairing is covered', () => {
    expect(basketRecommendation({ '01': 1, '03': 1 })).toMatchObject({ id: '07', removeIds: [] });
    expect(basketRecommendation({ '02': 1, '05': 1 })).toMatchObject({ id: '06', removeIds: [] });
  });

  it('shows the delivery-inclusive price of a bundle swap and retains unrelated items', () => {
    expect(basketRecommendation({ '01': 1, '03': 1, '07': 1 })).toMatchObject({
      id: 'starter',
      removeIds: ['01', '03', '07'],
      extraIds: ['08'],
      nextBasket: { starter: 1 },
      differencePence: -300,
      totalPence: 4930,
    });
    expect(basketRecommendation({ '01': 1, '03': 1, '07': 1, '11': 1 }, welcome)).toMatchObject({
      nextBasket: { starter: 1, '11': 1 },
      differencePence: -270,
      totalPence: 4590,
    });
  });

  it('prices the GROUND upgrade with the applied discount and removes only GROUND', () => {
    expect(basketRecommendation({ ground: 1, '01': 2 }, welcome)).toMatchObject({
      id: 'ritual',
      removeIds: ['ground'],
      extraIds: ['06', '11'],
      nextBasket: { ritual: 1, '01': 2 },
      differencePence: 1800,
      totalPence: 10530,
    });
  });

  it('includes a separately selected oil in the upgrade without charging for it twice', () => {
    expect(basketRecommendation({ ground: 1, '06': 1 })).toMatchObject({
      id: 'ritual',
      extraIds: ['11'],
      nextBasket: { ritual: 1 },
      differencePence: -800,
    });
  });

  it('suggests the boxed upgrade when it adds relevant products within the price limit', () => {
    expect(basketRecommendation({ starter: 1 })).toMatchObject({
      id: 'ground',
      removeIds: ['starter'],
      extraIds: ['02', '04', '05'],
      unlocksFreeDelivery: true,
      totalPence: 6500,
      differencePence: 1570,
    });
    expect(basketRecommendation({ 'weekly-spa-reset': 1 })).toMatchObject({
      id: 'ground', differencePence: 1000,
    });
    expect(basketRecommendation({ '01': 1, '02': 1, '03': 1, '04': 1 })).toMatchObject({
      id: 'ground', differencePence: 1200,
    });
  });

  it('prefers the best saving when a bundle and a boxed kit both match', () => {
    expect(basketRecommendation({ '01': 1, '02': 1, '03': 1, '04': 1, '05': 1, '07': 1, '08': 1 })).toMatchObject({
      id: 'ground', differencePence: -3400,
    });
  });

  it('finds RITUAL for a near-complete loose routine with argan oil', () => {
    expect(basketRecommendation({ '01': 1, '03': 1, '05': 1, '06': 1, '07': 1 })).toMatchObject({
      id: 'ritual',
      nextBasket: { ritual: 1 },
      differencePence: -900,
    });
  });

  it('accounts for free delivery and a discount when a single add-on crosses the threshold', () => {
    expect(basketRecommendation({ '05': 1, '06': 1 }, welcome)).toMatchObject({
      id: '02',
      unlocksFreeDelivery: true,
      differencePence: 470,
      totalPence: 5040,
    });
  });

  it('preserves multiple quantities and leaves a complete or multi-kit basket alone', () => {
    expect(basketRecommendation({ '01': 1, '03': 1, '07': 2 })).toBeNull();
    expect(basketRecommendation({ ground: 1, '06': 2 })).toBeNull();
    expect(basketRecommendation({ ground: 2 })).toBeNull();
    expect(basketRecommendation({ starter: 1, ground: 1 })).toBeNull();
    expect(basketRecommendation({ ritual: 1 })).toBeNull();
    expect(basketRecommendation({})).toBeNull();
  });
});
