import { describe, expect, it } from 'vitest';
import { canAddBasketItem, productBasketTotals } from './productBasket.js';

const welcome = { discount_percent: 10, valid: true };

describe('product basket postage', () => {
  it('combines kits and individual products and keeps delivery free after a discount', () => {
    expect(productBasketTotals({ ritual: 1, ground: 1, '01': 1 }, welcome)).toMatchObject({
      subtotalPence: 16600,
      discountPence: 1660,
      deliveryPence: 0,
      totalPence: 14940,
    });
  });

  it('allows at most five kits across both kit types and keeps individual products addable', () => {
    const basket = { ground: 2, ritual: 3, '01': 1 };
    expect(canAddBasketItem(basket, 'ground')).toBe(false);
    expect(canAddBasketItem(basket, 'ritual')).toBe(false);
    expect(canAddBasketItem(basket, '01')).toBe(true);
    expect(productBasketTotals({ ground: 2, ritual: 10 }).quantity).toBe(5);
  });

  it('keeps standard postage at £4.30 when a code discounts the £45 starter', () => {
    expect(productBasketTotals({ starter: 1 }, welcome)).toMatchObject({
      subtotalPence: 4500,
      discountPence: 450,
      deliveryPence: 430,
      totalPence: 4480,
    });
  });

  it('shows the five weekly reset products and includes free delivery after the welcome offer', () => {
    expect(productBasketTotals({ 'weekly-spa-reset': 1 }, welcome)).toMatchObject({
      items: [{ numbers: ['01', '07', '02', '05', '08'], unitAmountPence: 5500 }],
      subtotalPence: 5500,
      discountPence: 550,
      deliveryPence: 0,
      totalPence: 4950,
    });
  });

  it('keeps free delivery when discounts bring an eligible basket below £50', () => {
    expect(productBasketTotals({ '01': 2, '07': 1 }, welcome)).toMatchObject({
      subtotalPence: 5200,
      discountPence: 520,
      deliveryPence: 0,
      totalPence: 4680,
    });
  });

  it('ignores unchecked codes and charges no postage on an empty basket', () => {
    expect(productBasketTotals({ starter: 1 }, { ...welcome, valid: false })).toMatchObject({
      discountPence: 0,
      deliveryPence: 430,
      totalPence: 4930,
    });
    expect(productBasketTotals({}, welcome)).toMatchObject({
      discountPence: 0,
      deliveryPence: 0,
      totalPence: 0,
    });
  });
});
