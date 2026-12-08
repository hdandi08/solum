BEGIN;
-- Rollback-only lead capture: no email, Stripe, committed customer or stock work.
DO $test$
DECLARE
 tag text:=replace(gen_random_uuid()::text,'-',''); buyer_email text;
 v uuid; another uuid; blocked uuid; customer uuid; lead jsonb; retry jsonb;
 rejected boolean; role_name text; private_count integer;
BEGIN
 buyer_email:='offer-lead-'||tag||'@example.invalid';
 update public.meta_promo_campaigns set enabled=true,starts_at=now()-interval '1 day' where id in ('first-order-welcome','first-order-shared');
 update public.shared_offer_codes set enabled=true,starts_at=now()-interval '1 day',ends_at=now()+interval '1 day' where code='WELCOME10';
 v:=(public.record_welcome_promo_visit(null,true,false,true)->>'visitor_token')::uuid;
 another:=(public.record_welcome_promo_visit(null,true,false,true)->>'visitor_token')::uuid;
 blocked:=(public.record_welcome_promo_visit(null,true,true,true)->>'visitor_token')::uuid;
 insert into public.customers(email) values(buyer_email) returning id into customer;
 insert into public.orders(customer_id,kit_id,order_type,amount_pence,status,stripe_payment_id) values(customer,'ground','first_box',6500,'paid','pi_offer_lead_'||tag);
 select count(*) into private_count from public.meta_promo_claims where visitor_token=v;
 lead:=public.capture_shared_offer_lead(v,buyer_email,false,'ground','WELCOME10');
 if not exists(select 1 from public.shared_offer_leads where id=(lead->>'id')::uuid and not marketing_consent and consent_at is null) then raise exception 'TEST unchecked consent recorded as affirmative'; end if;
 retry:=public.capture_shared_offer_lead(another,buyer_email,true,'ritual','WELCOME10');
 if lead->>'id' is null or retry->>'id' is distinct from lead->>'id' then raise exception 'TEST paid buyer capture or stable deduplication failed'; end if;
 perform public.capture_shared_offer_lead(v,buyer_email,false,null,'WELCOME10');
 if not exists(select 1 from public.shared_offer_leads where id=(lead->>'id')::uuid and marketing_consent and consent_at is not null and consent_text='Send me SOLUM news and offers') then raise exception 'TEST affirmative consent lost on retry'; end if;
 retry:=public.capture_shared_offer_lead(v,'second-'||buyer_email,false,'ground','WELCOME10');
 if retry->>'id'=lead->>'id' then raise exception 'TEST second email in same browser blocked or overwrote first lead'; end if;
 if private_count<>(select count(*) from public.meta_promo_claims where visitor_token=v) then raise exception 'TEST capture created a private grant'; end if;
 rejected:=false; begin perform public.capture_shared_offer_lead(blocked,buyer_email,false,null,'WELCOME10'); exception when others then rejected:=sqlerrm='promo_unavailable'; end;
 if not rejected then raise exception 'TEST affiliate capture accepted'; end if;
 rejected:=false; begin perform public.capture_shared_offer_lead(v,'invalid',false,null,'WELCOME10'); exception when others then rejected:=sqlerrm='invalid_offer_lead'; end;
 if not rejected then raise exception 'TEST malformed email accepted'; end if;
 rejected:=false; begin perform public.capture_shared_offer_lead(v,buyer_email,false,null,'UNKNOWN-OFFER'); exception when others then rejected:=sqlerrm='promo_unavailable'; end;
 if not rejected then raise exception 'TEST unknown public offer captured'; end if;
 update public.meta_promo_campaigns set enabled=false where id='first-order-shared';
 rejected:=false; begin perform public.capture_shared_offer_lead(v,buyer_email,false,null,'WELCOME10'); exception when others then rejected:=sqlerrm='promo_unavailable'; end;
 if not rejected then raise exception 'TEST disabled campaign captured'; end if;
 update public.meta_promo_campaigns set enabled=true where id='first-order-shared';
 update public.shared_offer_codes set enabled=false where code='WELCOME10';
 rejected:=false; begin perform public.capture_shared_offer_lead(v,buyer_email,false,null,'WELCOME10'); exception when others then rejected:=sqlerrm='promo_unavailable'; end;
 if not rejected then raise exception 'TEST disabled offer captured'; end if;
 update public.shared_offer_codes set enabled=true,ends_at=now()-interval '1 second' where code='WELCOME10';
 rejected:=false; begin perform public.capture_shared_offer_lead(v,buyer_email,false,null,'WELCOME10'); exception when others then rejected:=sqlerrm='promo_unavailable'; end;
 if not rejected then raise exception 'TEST expired offer captured'; end if;
 foreach role_name in array array['anon','authenticated'] loop
  if has_table_privilege(role_name,'public.shared_offer_leads','SELECT') or has_table_privilege(role_name,'public.shared_offer_leads','INSERT') or has_function_privilege(role_name,'public.capture_shared_offer_lead(uuid,text,boolean,text,text)','EXECUTE') then raise exception 'TEST public lead access'; end if;
 end loop;
 RAISE NOTICE 'PASS public lead capture: returning buyer, same-browser multiple emails, stable retry, preserved consent, no private claim, affiliate/invalid/disabled/expired guards, service-only access';
END $test$;
ROLLBACK;
