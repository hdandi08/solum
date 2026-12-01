begin;
do $fixture$
declare
 v uuid; other_visitor uuid; affiliate uuid; returning_customer uuid; late_customer uuid;
 claim jsonb; recovery jsonb; restored jsonb; attempt jsonb; again jsonb; late_claim jsonb;
 suffix text := replace(gen_random_uuid()::text,'-','');
 buyer text := 'welcome-new-'||suffix||'@example.test';
 returning_buyer text := 'welcome-returning-'||suffix||'@example.test';
 late_buyer text := 'welcome-late-'||suffix||'@example.test';
 items jsonb := '[{"kit_id":"ritual","quantity":1}]';
begin
 if has_function_privilege('anon','public.claim_welcome_promo(uuid,text,text,boolean,text)','execute')
 then raise exception 'anon can issue codes'; end if;
 v:=(public.record_welcome_promo_visit(null,true,false,true)->>'visitor_token')::uuid;
 other_visitor:=(public.record_welcome_promo_visit(null,true,false,true)->>'visitor_token')::uuid;
 affiliate:=(public.record_welcome_promo_visit(null,true,true,true)->>'visitor_token')::uuid;
 claim:=public.claim_welcome_promo(v,buyer,null,false,'ritual');
 again:=public.claim_welcome_promo(v,buyer,null,true,'ground');
 if claim->>'code'!~'^WELCOME-[A-F0-9]{16}$' or not (claim->>'new_claim')::boolean
    or (again->>'new_claim')::boolean or claim->>'code'<>again->>'code' or again->>'email_kit'<>'ritual'
 then raise exception 'claim is not stable'; end if;
 if (select marketing_consent from public.meta_promo_claims where id=(claim->>'id')::uuid)
 then raise exception 'retry changed marketing consent'; end if;

 update public.meta_promo_claims set welcome_email_sent_at=now()-interval '1 day' where id=(claim->>'id')::uuid;
 recovery:=public.claim_welcome_promo(other_visitor,buyer,null,false,null);
 again:=public.claim_welcome_promo(other_visitor,buyer,null,true,'ground');
 if recovery->>'recovery_required' is distinct from 'true' or recovery ? 'code' or recovery ? 'visitor_token' or
    recovery->'email_claim'->>'code' is distinct from claim->>'code' or recovery->'email_claim'->>'email_dispatch_id' is null or
    again is distinct from recovery
 then raise exception 'repeat email did not preserve the private claim and stable dispatch key'; end if;
 update public.meta_promo_claims set welcome_email_sent_at=now() where id=(claim->>'id')::uuid;
 again:=public.claim_welcome_promo(other_visitor,buyer,null,false,null);
 if again->'email_claim'->>'email_sent_at' is null or (select count(*) from public.meta_promo_claims where campaign_id='first-order-welcome' and email=buyer)<>1
 then raise exception 'recent delivery was discarded or repeat signup duplicated the claim'; end if;
 restored:=public.claim_welcome_promo(other_visitor,buyer,claim->>'code',false,null);
 if restored->>'visitor_token'<>v::text or restored->>'code'<>claim->>'code'
 then raise exception 'code cannot restore its original claim'; end if;
 begin
  perform public.claim_welcome_promo(affiliate,buyer,claim->>'code',false,null);
  raise exception 'affiliate applied a welcome code';
 exception when raise_exception then
  if sqlerrm<>'promo_unavailable' then raise; end if;
 end;

 attempt:=public.prepare_meta_promo_attempt('multi-fixture-welcome-'||suffix,items,'cus_welcome_fixture',claim->>'code',v,buyer);
 if (attempt->>'amount_pence')::int<>7650 or (attempt->>'discount_pence')::int<>850
 then raise exception 'expected £76.50 RITUAL total'; end if;
 again:=public.prepare_meta_promo_attempt('multi-fixture-welcome-'||suffix,items,'cus_welcome_fixture',claim->>'code',v,buyer);
 if attempt->>'id'<>again->>'id' then raise exception 'attempt was recreated'; end if;

 insert into public.customers(email) values(returning_buyer) returning id into returning_customer;
 insert into public.orders(customer_id,kit_id,order_type,amount_pence,status,stripe_payment_id)
 values(returning_customer,'ground','first_box',6500,'refunded','pi_returning_'||suffix);
 begin
  perform public.claim_welcome_promo(other_visitor,returning_buyer,null,false,null);
  raise exception 'returning buyer got a first-order claim';
 exception when raise_exception then
  if sqlerrm<>'promo_unavailable' then raise; end if;
 end;

 late_claim:=public.claim_welcome_promo(other_visitor,late_buyer,null,false,'ground');
 insert into public.customers(email) values(late_buyer) returning id into late_customer;
 insert into public.orders(customer_id,kit_id,order_type,amount_pence,status,stripe_payment_id)
 values(late_customer,'ground','first_box',6500,'paid','pi_late_'||suffix);
 begin
  perform public.prepare_meta_promo_attempt('multi-fixture-late-'||suffix,items,'cus_welcome_late',late_claim->>'code',other_visitor,late_buyer);
  raise exception 'payment did not recheck first-order eligibility';
 exception when raise_exception then
  if sqlerrm<>'promo_unavailable' then raise; end if;
 end;
end
$fixture$;
rollback;
