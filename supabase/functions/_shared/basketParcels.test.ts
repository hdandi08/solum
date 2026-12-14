import { assertEquals, assertThrows } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { basketParcelPlan, tracked24Option } from './basketParcels.ts';

Deno.test('one parcel per boxed kit and one shared parcel for loose items', () => {
  const order = {
    checkout_version:'product_basket_v1', kit_quantity:3,
    basket_snapshot:{items:[
      { id:'ritual', is_kit:true, quantity:2 },
      { id:'ground', is_kit:true, quantity:1 },
      { id:'starter', is_kit:false, quantity:1 },
      { id:'07', is_kit:false, quantity:2 },
    ]},
  };
  assertEquals(basketParcelPlan(order,1.3492).map(parcel=>[parcel.kind,parcel.kg]),[
    ['ritual',2],['ritual',2],['ground',1.5],['loose',1.35],
  ]);
  assertThrows(()=>basketParcelPlan(order,undefined),Error,'measured weight');
});

Deno.test('shipping option selects Royal Mail Tracked 24 for the measured parcels', () => {
  const options = [
    { code:'royal_mail:tracked_48' },
    { code:'royal_mail:tracked_24:small_parcel' },
    { code:'royal_mail:tracked_24:medium_parcel' },
  ];
  assertEquals(tracked24Option(options,options[0].code),options[1].code);
  assertEquals(tracked24Option(options,options[2].code),options[2].code);
  assertEquals(tracked24Option(options.slice(0,1)),undefined);
});
