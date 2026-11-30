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
 begin
  perform public.prepare_meta_promo_attempt('multi-shared-paid-'||suffix,items,'cus_shared_fixture','WELCOME10',visitor,returning_buyer);
  raise exception 'returning buyer got a shared offer';
 exception when raise_exception then
  if sqlerrm<>'shared_offer_ineligible' then raise; end if;
 end;
end
$fixture$;
rollback;
