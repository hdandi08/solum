BEGIN;
-- Rollback-only DEV fixture. No provider requests, emails or committed stock changes.
-- Catches accidental email-global shared grants, stale personal eligibility,
-- mutable retries and regressions in canonical prices/paid settlement.
DO $test$
DECLARE
 tag text:=replace(gen_random_uuid()::text,'-','');
 buyer_email text; buyer uuid; visitor uuid; affiliate uuid; private_visitor uuid;
 a jsonb; retry jsonb; next_order jsonb; personal jsonb; result jsonb; params jsonb; frozen jsonb;
 offer record; payment text; claim_count integer; role_name text; rejected boolean;
 address jsonb:='{"name":"Reusable Offer Fixture","line1":"1 Fixture Road","city":"London","postcode":"SW1A 1AA","country":"GB"}';
BEGIN
 buyer_email:='reusable-'||tag||'@example.invalid';
 update public.meta_promo_campaigns set enabled=true,starts_at=now()-interval '1 day' where id in ('first-order-welcome','first-order-shared');
 visitor:=(public.record_welcome_promo_visit(null,true,false,true)->>'visitor_token')::uuid;
 affiliate:=(public.record_welcome_promo_visit(null,true,true,true)->>'visitor_token')::uuid;
 private_visitor:=(public.record_welcome_promo_visit(null,true,false,true)->>'visitor_token')::uuid;
 personal:=public.claim_welcome_promo(visitor,buyer_email,null,false,'ground');
 update public.meta_promo_claims set ends_at=now()+interval '10 minutes' where id=(personal->>'id')::uuid;
 result:=public.record_welcome_promo_visit(visitor,true,false,true);
 if (result->'claimed'->>'ends_at')::timestamptz is distinct from (select ends_at from public.meta_promo_claims where id=(personal->>'id')::uuid) then raise exception 'TEST private claim expiry replaced by public campaign deadline'; end if;
 if not exists(select 1 from public.meta_promo_claims where id=(personal->>'id')::uuid and marketing_consent=false and consent_text='Send me SOLUM news and offers' and consent_version='first-order-welcome-v1') then raise exception 'TEST private consent changed'; end if;
 insert into public.customers(email,stripe_customer_id) values(buyer_email,'cus_reusable_'||tag) returning id into buyer;
 insert into public.orders(customer_id,kit_id,order_type,amount_pence,status,stripe_payment_id)
 values(buyer,'ground','first_box',6500,'paid','pi_reusable_prior_'||tag);
 -- A historical personal redemption must neither block public admission nor
 -- expose its already spent private code as a currently usable claim.
 update public.meta_promo_claims set redeemed_order_id=(select id from public.orders where stripe_payment_id='pi_reusable_prior_'||tag),redeemed_at=now() where id=(personal->>'id')::uuid;
 result:=public.record_welcome_promo_visit(visitor,true,false,true);
 if result->>'eligible' is distinct from 'true' or result ? 'claimed' or result->>'redeemed' is distinct from 'true' then raise exception 'TEST paid visitor not eligible for public offer or spent private code leaked'; end if;

 for offer in select * from (values
  ('WELCOME10',10,5850,7650,21150,2350),
  ('WELCOME15',15,5525,7225,19975,3525),
  ('WELCOME20',20,5200,6800,18800,4700)
 ) rates(code,percent,ground,ritual,net,saving) loop
  update public.shared_offer_codes set enabled=true,starts_at=now()-interval '1 day',ends_at=now()+interval '1 day' where code=offer.code;
  a:=public.prepare_meta_promo_attempt('reusable-'||offer.code||'-'||tag,'[{"kit_id":"ritual","quantity":2},{"kit_id":"ground","quantity":1,"unit_amount_pence":1}]','cus_reusable_'||tag,offer.code,visitor,buyer_email);
  if a->>'amount_pence' is distinct from offer.net::text or a->>'subtotal_pence' is distinct from '23500' or a->>'discount_pence' is distinct from offer.saving::text or a->'items'->0->>'unit_amount_pence' is distinct from offer.ground::text or a->'items'->1->>'unit_amount_pence' is distinct from offer.ritual::text then raise exception 'TEST canonical % pricing',offer.code; end if;
  select count(*) into claim_count from public.meta_promo_claims where campaign_id='first-order-shared' and email=buyer_email;
  retry:=public.prepare_meta_promo_attempt('reusable-'||offer.code||'-'||tag,'[{"kit_id":"ground","quantity":1},{"kit_id":"ritual","quantity":2}]','cus_retry_changed',offer.code,visitor,buyer_email);
  if retry is distinct from a or claim_count<>(select count(*) from public.meta_promo_claims g where g.campaign_id='first-order-shared' and g.email=buyer_email) then raise exception 'TEST duplicate request minted grant or changed snapshot'; end if;
  params:=jsonb_build_object('amount',offer.net,'currency','gbp','customer','cus_reusable_'||tag,'metadata',jsonb_build_object('email',buyer_email,'multi_kit_attempt_id',a->>'id','checkout_flow','multi_kit_v1','fbp','original'));
  frozen:=public.freeze_meta_promo_payment_params((a->>'id')::uuid,params);
  if public.freeze_meta_promo_payment_params((a->>'id')::uuid,params||jsonb_build_object('metadata',(params->'metadata')||'{"fbp":"changed"}'::jsonb)) is distinct from frozen then raise exception 'TEST unknown payment retry changed frozen parameters'; end if;
  rejected:=false; begin
   perform public.prepare_meta_promo_attempt('reusable-'||offer.code||'-'||tag,'[{"kit_id":"ground","quantity":1}]','cus_reusable_'||tag,offer.code,visitor,buyer_email);
  exception when others then rejected:=sqlerrm='checkout_attempt_mismatch'; end;
  if not rejected then raise exception 'TEST unknown payment request was repurposed'; end if;
  rejected:=false; begin
   perform public.prepare_meta_promo_attempt('reusable-'||offer.code||'-'||tag,'[{"kit_id":"ground","quantity":1},{"kit_id":"ritual","quantity":2}]','cus_reusable_'||tag,offer.code,visitor,'changed-'||buyer_email);
  exception when others then rejected:=sqlerrm='checkout_attempt_mismatch'; end;
  if not rejected then raise exception 'TEST shared retry changed bound email'; end if;
  payment:='pi_reusable_'||offer.percent||'_'||tag;
  perform public.bind_meta_promo_payment((a->>'id')::uuid,payment);
  update public.kit_inventory set available_count=greatest(available_count,10) where kit_id in ('ground','ritual');
  perform public.reserve_multi_kit_stock((a->>'id')::uuid,payment);
  update public.shared_offer_codes set enabled=false,ends_at=now()-interval '1 second' where code=offer.code;
  update public.meta_promo_campaigns set enabled=false where id='first-order-shared';
  update public.meta_promo_claims set ends_at=now()-interval '1 second' where id=(a->>'promo_claim_id')::uuid;
  result:=public.finalise_multi_kit_order((a->>'id')::uuid,payment,buyer,offer.net,address,'first_batch');
  retry:=public.finalise_multi_kit_order((a->>'id')::uuid,payment,buyer,offer.net,address,'first_batch');
  if retry->>'id' is distinct from result->>'id' or result->'promo'->>'discount_percent' is distinct from offer.percent::text or not exists(select 1 from public.meta_promo_claims where id=(a->>'promo_claim_id')::uuid and redeemed_order_id=(result->>'id')::uuid) then raise exception 'TEST disabled/expired paid settlement or replay failed'; end if;
  update public.shared_offer_codes set enabled=true,ends_at=now()+interval '1 day' where code=offer.code;
  update public.meta_promo_campaigns set enabled=true where id='first-order-shared';
  next_order:=public.prepare_meta_promo_attempt('reusable-next-'||offer.code||'-'||tag,'[{"kit_id":"ground","quantity":1}]','cus_reusable_'||tag,offer.code,visitor,buyer_email);
  if next_order->>'promo_claim_id'=a->>'promo_claim_id' or next_order->>'amount_pence' is distinct from offer.ground::text then raise exception 'TEST repeat paid order reused spent grant or lost rate'; end if;
  -- A second explicitly distinct order has its own identity while the first
  -- remains pinned; retries must keep the original grant/payment snapshot.
  retry:=public.prepare_meta_promo_attempt('reusable-next-'||offer.code||'-'||tag,'[{"kit_id":"ground","quantity":1}]','cus_retry',offer.code,visitor,buyer_email);
  if retry is distinct from next_order then raise exception 'TEST repeat order retry changed identity'; end if;
  perform public.bind_meta_promo_payment((next_order->>'id')::uuid,payment||'_repeat');
  perform public.reserve_multi_kit_stock((next_order->>'id')::uuid,payment||'_repeat');
  retry:=public.finalise_multi_kit_order((next_order->>'id')::uuid,payment||'_repeat',buyer,offer.ground,address,'first_batch');
  if retry->>'id'=result->>'id' or not exists(select 1 from public.meta_promo_claims where id=(next_order->>'promo_claim_id')::uuid and redeemed_order_id=(retry->>'id')::uuid) or not exists(select 1 from public.meta_promo_claims where id=(a->>'promo_claim_id')::uuid and redeemed_order_id=(result->>'id')::uuid) then raise exception 'TEST second paid same-code order overwrote earlier redemption'; end if;
  rejected:=false; begin
   update public.orders set discount_pence=0,subtotal_pence=amount_pence where id=(result->>'id')::uuid;
  exception when others then rejected:=sqlerrm='promo_order_snapshot_immutable'; end;
  if not rejected then raise exception 'TEST paid shared snapshot became mutable'; end if;
 end loop;

 foreach role_name in array array['UNKNOWN-REUSABLE-CODE','REUSABLE-OFF','REUSABLE-OLD'] loop
  if role_name='REUSABLE-OFF' then insert into public.shared_offer_codes(code,enabled) values(role_name,false); end if;
  if role_name='REUSABLE-OLD' then insert into public.shared_offer_codes(code,starts_at,ends_at) values(role_name,now()-interval '2 days',now()-interval '1 day'); end if;
  rejected:=false; begin
   perform public.prepare_meta_promo_attempt('reusable-invalid-'||tag,'[{"kit_id":"ground","quantity":1}]','cus_reusable_'||tag,role_name,visitor,buyer_email);
  exception when others then rejected:=sqlerrm='promo_unavailable'; end;
  if not rejected then raise exception 'TEST unknown/disabled/expired public code accepted'; end if;
 end loop;
 rejected:=false; begin
  perform public.prepare_meta_promo_attempt('reusable-affiliate-'||tag,'[{"kit_id":"ground","quantity":1}]','cus_reusable_'||tag,'WELCOME10',affiliate,buyer_email);
 exception when others then rejected:=sqlerrm='promo_unavailable'; end;
 if not rejected then raise exception 'TEST affiliate exclusion changed'; end if;
 rejected:=false; begin
  perform public.prepare_meta_promo_attempt('reusable-private-'||tag,'[{"kit_id":"ground","quantity":1}]','cus_reusable_'||tag,personal->>'code',visitor,buyer_email);
 exception when others then rejected:=sqlerrm='promo_claim_invalid'; end;
 if not rejected then raise exception 'TEST spent private grant became reusable'; end if;
 rejected:=false; begin
  perform public.claim_welcome_promo(private_visitor,buyer_email,null,false,'ground');
 exception when others then rejected:=sqlerrm='promo_unavailable'; end;
 if not rejected then raise exception 'TEST private paid-customer restriction changed'; end if;
 foreach role_name in array array['anon','authenticated'] loop
  if has_table_privilege(role_name,'public.meta_promo_claims','SELECT') or has_table_privilege(role_name,'public.shared_offer_codes','SELECT') or has_function_privilege(role_name,'public.prepare_meta_promo_attempt(text,jsonb,text,text,uuid,text)','EXECUTE') or has_function_privilege(role_name,'public.record_welcome_promo_visit(uuid,boolean,boolean,boolean)','EXECUTE') then raise exception 'TEST public privileges widened'; end if;
 end loop;
 RAISE NOTICE 'PASS reusable shared offers: paid customer, independent repeat grants, 10/15/20 canonical prices, immutable retries/frozen parameters, paid replay/expiry, private lifecycle, invalid codes, affiliate and privileges';
END $test$;
ROLLBACK;
