type BasketOrder = {
  checkout_version?: string | null;
  basket_snapshot?: { items: Array<{ id: string; is_kit: boolean; quantity: number }> } | null;
  kit_quantity?: number;
};

const kitWeights: Record<string, number> = { ground: 1.5, ritual: 2 };

export function basketParcelPlan(order: BasketOrder, looseWeight: unknown) {
  if (order.checkout_version !== 'product_basket_v1' || !order.basket_snapshot?.items?.length) {
    throw new Error('The basket packing list is missing.');
  }

  const parcels = order.basket_snapshot.items
    .filter(item => item.is_kit)
    .flatMap(item => Array.from({ length: item.quantity }, () => ({
      kind: item.id,
      label: `${item.id.toUpperCase()} presentation box`,
      kg: kitWeights[item.id],
    })));

  if (parcels.length !== order.kit_quantity || parcels.some(parcel => !parcel.kg)) {
    throw new Error('The boxed kit quantities could not be verified.');
  }

  if (order.basket_snapshot.items.some(item => !item.is_kit)) {
    if (typeof looseWeight !== 'number' || !Number.isFinite(looseWeight) || looseWeight <= 0) {
      throw new Error('Enter the measured weight of the packed loose-products parcel in kilograms.');
    }
    parcels.push({
      kind: 'loose',
      label: 'Loose products',
      kg: Math.ceil(looseWeight * 1000) / 1000,
    });
  }
  return parcels;
}

export function parcelDimensions(value: unknown, label: string) {
  const axes = ['length','width','height'] as const;
  if (!value || typeof value !== 'object') throw new Error(`Enter the packed ${label} dimensions in centimetres.`);
  const dimensions = value as Record<string, unknown>;
  const measured = axes.map(axis=>dimensions[axis]);
  if (measured.some(size=>typeof size!=='number' || !Number.isFinite(size) || size<=0)) {
    throw new Error(`Enter the packed ${label} dimensions in centimetres.`);
  }
  return {
    ...Object.fromEntries(axes.map(axis=>[axis, (dimensions[axis] as number).toFixed(2)])),
    unit:'cm',
  };
}

export function tracked24Option(options: Array<Record<string, unknown>>, configured?: string) {
  const tracked = options.filter(option => {
    const carrier = option.carrier as { code?: string; name?: string } | undefined;
    const product = option.product as { code?: string; name?: string } | undefined;
    const text = [option.code, option.name, carrier?.code, carrier?.name, product?.code, product?.name]
      .filter(value => typeof value === 'string').join(' ').toLowerCase().replace(/[^a-z0-9]+/g, '');
    return typeof option.code === 'string' && text.includes('royalmail') && text.includes('tracked24');
  });
  const match = tracked.find(option => option.code === configured) ?? tracked[0];
  return typeof match?.code === 'string' ? match.code : undefined;
}
