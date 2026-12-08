begin;
do $fixture$
declare
 suffix text:=replace(gen_random_uuid()::text,'-','');
 visitor uuid; affiliate uuid; returning_customer uuid;
 buyer text:='shared-1-'||suffix||'@example.test';
 other_buyer text:='shared-2-'||suffix||'@example.test';
 returning_buyer text:='shared-paid-'||suffix||'@example.test';
 items jsonb:='[{"kit_id":"ritual","quantity":1}]';
 attempt jsonb; other_attempt jsonb; retry jsonb; personal jsonb;
 offer record; discounted_buyer text; discounted_customer uuid; payment text; settled jsonb;
 address jsonb:='{"name":"Offer Fixture","line1":"1 Fixture Road","city":"London","postcode":"SW1A 1AA","country":"GB"}';
begin
 if has_function_privilege('anon','public.read_shared_offer(text)','execute') or
    has_table_privilege('authenticated','public.shared_offer_codes','select')
 then raise exception 'code list is accessible to a public role'; end if;
 if public.read_shared_offer('WELCOME10')->>'discount_percent' is distinct from '10'
 then raise exception 'the shared code must be active'; end if;
 insert into public.shared_offer_codes(code,enabled) values('SHARED-FIXTURE-OFF',false);
 insert into public.shared_offer_codes(code,starts_at,ends_at) values('SHARED-FIXTURE-OLD',now()-interval '2 days',now()-interval '1 day');
 if public.read_shared_offer('UNKNOWN-CODE') is not null or public.read_shared_offer('SHARED-FIXTURE-OFF') is not null or public.read_shared_offer('SHARED-FIXTURE-OLD') is not null
 then raise exception 'an unknown, disabled or expired code was accepted'; end if;

 visitor:=(public.record_welcome_promo_visit(null,true,false,true)->>'visitor_token')::uuid;
 affiliate:=(public.record_welcome_promo_visit(null,true,true,true)->>'visitor_token')::uuid;
 if exists(select 1 from public.meta_promo_claims where visitor_token=visitor)
 then raise exception 'quoting a shared offer created an email claim'; end if;

 attempt:=public.prepare_meta_promo_attempt('multi-shared-1-'||suffix,items,'cus_shared_fixture','WELCOME10',visitor,buyer);
 retry:=public.prepare_meta_promo_attempt('multi-shared-1-'||suffix,items,'cus_shared_fixture','WELCOME10',visitor,buyer);
 other_attempt:=public.prepare_meta_promo_attempt('multi-shared-2-'||suffix,items,'cus_shared_fixture2','WELCOME10',visitor,other_buyer);
 if attempt->>'id' is distinct from retry->>'id' or attempt->>'id'=other_attempt->>'id' or
    attempt->>'promo_code' is distinct from 'WELCOME10' or other_attempt->>'promo_code' is distinct from 'WELCOME10' or
    attempt->>'amount_pence' is distinct from '7650' or attempt->>'discount_pence' is distinct from '850'
 then raise exception 'shared pricing or retries did not preserve the public code and total'; end if;
 if (select marketing_consent from public.meta_promo_claims where id=(attempt->>'promo_claim_id')::uuid)
 then raise exception 'shared checkout incorrectly recorded marketing consent'; end if;

 personal:=public.claim_welcome_promo(visitor,buyer,null,false,null);
 begin
  perform public.prepare_meta_promo_attempt('multi-shared-overlap-'||suffix,items,'cus_shared_fixture',personal->>'code',visitor,buyer);
  raise exception 'another first-order promotion started simultaneously';
 exception when raise_exception then
  if sqlerrm<>'promo_attempt_active' then raise; end if;
 end;
 begin
  perform public.prepare_meta_promo_attempt('multi-shared-affiliate-'||suffix,items,'cus_shared_fixture','WELCOME10',affiliate,buyer);
  raise exception 'affiliate got a shared offer';
 exception when raise_exception then
  if sqlerrm<>'promo_unavailable' then raise; end if;
 end;

 insert into public.customers(email) values(returning_buyer) returning id into returning_customer;
 insert into public.orders(customer_id,kit_id,order_type,amount_pence,status,stripe_payment_id)
 values(returning_customer,'ground','first_box',6500,'paid','pi_shared_fixture_'||suffix);
 attempt:=public.prepare_meta_promo_attempt('multi-shared-paid-'||suffix,items,'cus_shared_fixture','WELCOME10',visitor,returning_buyer);
 if attempt->>'amount_pence' is distinct from '7650' or attempt->>'promo_code' is distinct from 'WELCOME10'
 then raise exception 'returning buyer did not receive the active shared offer'; end if;

 for offer in select * from (values
   ('WELCOME15',15,5525,7225,19975,3525),
   ('WELCOME20',20,5200,6800,18800,4700)
 ) as rates(code,percent,ground,ritual,net,saving) loop
  update public.shared_offer_codes set enabled=true where code=offer.code;
  if public.read_shared_offer(offer.code)->>'discount_percent' is distinct from offer.percent::text
  then raise exception 'incorrect quote for %',offer.code; end if;

  discounted_buyer:=lower(offer.code)||'-'||suffix||'@example.test';
  payment:='pi_shared_'||offer.percent||'_'||suffix;
  items:='[{"kit_id":"ritual","quantity":2},{"kit_id":"ground","quantity":1}]';
  attempt:=public.prepare_meta_promo_attempt(payment,items,'cus_'||payment,offer.code,visitor,discounted_buyer);
  retry:=public.prepare_meta_promo_attempt(payment,items,'cus_'||payment,offer.code,visitor,discounted_buyer);
  if retry is distinct from attempt or attempt->>'amount_pence' is distinct from offer.net::text or
     attempt->>'discount_pence' is distinct from offer.saving::text or attempt->>'subtotal_pence' is distinct from '23500' or
     attempt->'items'->0->>'unit_amount_pence' is distinct from offer.ground::text or
     attempt->'items'->1->>'unit_amount_pence' is distinct from offer.ritual::text
  then raise exception 'incorrect payment snapshot for %',offer.code; end if;

  perform public.bind_meta_promo_payment((attempt->>'id')::uuid,payment);
  update public.kit_inventory set available_count=greatest(available_count,2) where kit_id in ('ground','ritual');
  if public.reserve_multi_kit_stock((attempt->>'id')::uuid,payment)->>'state' is distinct from 'held'
  then raise exception 'failed to hold stock for %',offer.code; end if;
  insert into public.customers(email,stripe_customer_id) values(discounted_buyer,'cus_'||payment) returning id into discounted_customer;
  update public.shared_offer_codes set enabled=false where code=offer.code;
  settled:=public.finalise_multi_kit_order((attempt->>'id')::uuid,payment,discounted_customer,offer.net,address,'first_batch');
  if settled->'promo'->>'code' is distinct from offer.code or
     settled->'promo'->>'discount_percent' is distinct from offer.percent::text or
     settled->'promo'->>'discount_pence' is distinct from offer.saving::text or not exists (
      select 1 from public.orders where stripe_payment_id=payment and amount_pence=offer.net and discount_pence=offer.saving
     )
  then raise exception 'incorrect paid order snapshot for %',offer.code; end if;
 end loop;
end
$fixture$;
rollback;
