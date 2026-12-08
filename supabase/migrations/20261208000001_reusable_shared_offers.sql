-- Public offer redemption belongs to an order request, not an email address.
-- Preserve private welcome/BF uniqueness and all historical grants/snapshots.
alter table public.meta_promo_claims
 drop constraint meta_promo_claims_campaign_id_email_key;
create unique index meta_promo_claims_private_campaign_email_key
 on public.meta_promo_claims(campaign_id,email)
 where campaign_id<>'first-order-shared';

create or replace function public.prepare_meta_promo_attempt(p_request_key text,p_items jsonb,p_stripe_customer_id text,p_code text,p_visitor_token uuid,p_email text) returns jsonb language plpgsql security definer set search_path='' as $$
declare c public.meta_promo_campaigns%rowtype; v public.meta_promo_visitors%rowtype; g public.meta_promo_claims%rowtype;
 offer public.shared_offer_codes%rowtype; shared boolean; grant_visitor uuid; rate integer:=10;
 a public.checkout_multi_attempts%rowtype; prior public.checkout_multi_attempts%rowtype; item jsonb; q numeric; total integer; subtotal integer; net integer; canonical jsonb;
begin
 if p_request_key is null or length(p_request_key) not between 16 and 200 or p_stripe_customer_id is null or p_stripe_customer_id not like 'cus_%' then raise exception 'invalid_checkout_attempt'; end if;
 -- Lock the browser admission first. Private grants retain visitor/email binding.
 select * into v from public.meta_promo_visitors where token=p_visitor_token for update;
 if v.token is null or not v.eligible or v.affiliate_blocked then raise exception 'promo_unavailable'; end if;
 shared:=p_code !~ '^(WELCOME-|BF-)';
 if shared then
  if v.campaign_id<>'first-order-welcome' or not exists (
   select 1 from public.meta_promo_campaigns where id=v.campaign_id and enabled and now()>=starts_at and now()<ends_at
  ) then raise exception 'promo_unavailable'; end if;
  select * into offer from public.shared_offer_codes where code=p_code for share;
  if not found or not offer.enabled or now()<offer.starts_at or now()>=offer.ends_at then raise exception 'promo_unavailable'; end if;
  rate:=offer.discount_percent;
 end if;
 select * into c from public.meta_promo_campaigns where id=case when shared then 'first-order-shared' else v.campaign_id end;
 if c.id is null or not c.enabled or now()<c.starts_at or now()>=c.ends_at then raise exception 'promo_unavailable'; end if;

 if c.id in ('first-order-welcome','first-order-shared') then
  if p_email is null or p_email<>lower(btrim(p_email)) or length(p_email)>254 or
     p_email!~'^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'invalid_promo_email'; end if;
  if not shared then
   perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('first-order-welcome:'||p_email,71));
  end if;
 end if;

 -- The request lock chooses a shared redemption before any grant is created.
 -- Read the attempt without locking, then lock grant before attempt to match
 -- settlement. Private paths use the same request->claim->attempt ordering.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_request_key,8));
 select * into a from public.checkout_multi_attempts where request_key=p_request_key;
 if shared then
  if a.id is not null then
   if a.promo_code is distinct from p_code or a.promo_email is distinct from p_email then raise exception 'checkout_attempt_mismatch'; end if;
   select * into g from public.meta_promo_claims where id=a.promo_claim_id and campaign_id=c.id;
   if not found then raise exception 'checkout_attempt_mismatch'; end if;
   -- Shared grants have service-only visitors. Match settlement's lock order.
   perform 1 from public.meta_promo_visitors where token=g.visitor_token for update;
   select * into g from public.meta_promo_claims where id=a.promo_claim_id for update;
  else
   -- One independent, immutable grant for each distinct order request. Existing
   -- buyers and earlier paid/shared orders do not consume the public offer.
   insert into public.meta_promo_visitors(campaign_id,eligible) values(c.id,true) returning token into grant_visitor;
   insert into public.meta_promo_claims(campaign_id,visitor_token,email,code,marketing_consent,consent_text,consent_version,ends_at)
   values(c.id,grant_visitor,p_email,'REDEMPTION-'||gen_random_uuid(),false,'','first-order-shared-v1',c.ends_at)
   returning * into g;
  end if;
 else
  select * into g from public.meta_promo_claims where code=p_code and campaign_id=c.id for update;
  if not found or g.visitor_token<>v.token or g.email is distinct from p_email then raise exception 'promo_claim_invalid'; end if;
 end if;
 if g.ends_at<=now() or (not shared and g.redeemed_order_id is not null) then raise exception 'promo_claim_invalid'; end if;
 if p_items is null or jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items) not between 1 and 5 then raise exception 'invalid_order_items'; end if;
 for item in select value from jsonb_array_elements(p_items) loop
  if jsonb_typeof(item)<>'object' or item->>'kit_id' is null or item->>'kit_id' not in ('ground','ritual') or jsonb_typeof(item->'quantity') is distinct from 'number' then raise exception 'invalid_order_items'; end if;
  q:=(item->>'quantity')::numeric;if q<>trunc(q) or q<1 or q>5 then raise exception 'invalid_quantity'; end if;
 end loop;
 select sum((value->>'quantity')::integer) into total from jsonb_array_elements(p_items);
 if total not between 1 and 5 then raise exception 'invalid_order_quantity'; end if;
 select jsonb_agg(jsonb_build_object('kit_id',kit,'quantity',qty,'unit_amount_pence',unit,'line_amount_pence',qty*unit) order by kit),sum(qty*gross),sum(qty*unit) into canonical,subtotal,net
 from (
  select kit,qty,gross,gross*(100-rate)/100 as unit
  from (
   select value->>'kit_id' as kit,sum((value->>'quantity')::integer)::integer as qty,
     case value->>'kit_id' when 'ground' then 6500 else 8500 end as gross
   from jsonb_array_elements(p_items)
   group by value->>'kit_id'
  ) priced
 ) normalized;
 select * into a from public.checkout_multi_attempts where request_key=p_request_key for update;
 if found then
  if g.redeemed_order_id is not null then raise exception 'promo_claim_invalid'; end if;
  if a.promo_claim_id is distinct from g.id or a.promo_code is distinct from p_code or a.items<>canonical or a.promo_email is distinct from g.email or a.subtotal_pence<>subtotal or a.discount_pence<>subtotal-net then raise exception 'checkout_attempt_mismatch'; end if;
  if g.active_attempt_id is distinct from a.id then raise exception 'promo_attempt_replaced'; end if;
  if a.created_at<now()-interval '24 hours' then raise exception 'reservation_expired'; end if;
 else
  if c.id='first-order-welcome' then
   if g.redeemed_order_id is not null or public.welcome_order_paid(g.email) then
    raise exception 'promo_unavailable';
   end if;
   if exists (
    select 1 from public.meta_promo_claims other
    join public.checkout_multi_attempts active on active.id=other.active_attempt_id
    where other.campaign_id in ('first-order-welcome','first-order-shared') and other.id<>g.id and other.email=g.email
      and not exists (select 1 from public.checkout_reservations r where r.resource_id=active.stripe_payment_id and r.state='released')
   ) then raise exception 'promo_attempt_active'; end if;
  end if;
  if g.active_attempt_id is not null then
   select * into prior from public.checkout_multi_attempts where id=g.active_attempt_id for update;
   -- Absence/age does NOT prove Stripe cannot still charge. Require positively
   -- cancelled resource recorded as released by trusted payment code.
   if prior.stripe_payment_id is null or not exists(select 1 from public.checkout_reservations where resource_id=prior.stripe_payment_id and state='released') then raise exception 'promo_attempt_active'; end if;
  end if;
  insert into public.checkout_multi_attempts(request_key,stripe_customer_id,items,total_quantity,amount_pence,promo_claim_id,promo_code,promo_email,subtotal_pence,discount_pence)
  values(p_request_key,p_stripe_customer_id,canonical,total,net,g.id,p_code,g.email,subtotal,subtotal-net) returning * into a;
  update public.meta_promo_claims set active_attempt_id=a.id where id=g.id;
 end if;
 return to_jsonb(a);
end $$;

-- Public admission remains available after a personal grant expires/is spent.
-- Historical private codes are returned only while unspent and unexpired.
create or replace function public.record_welcome_promo_visit(p_visitor_token uuid,p_eligible boolean,p_blocked boolean,p_checked boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v public.meta_promo_visitors%rowtype; c public.meta_promo_campaigns%rowtype; g public.meta_promo_claims%rowtype; ok boolean;
begin
 select * into strict c from public.meta_promo_campaigns where id='first-order-welcome';
 select * into v from public.meta_promo_visitors where token=p_visitor_token and campaign_id=c.id for update;
 if v.token is null then
  insert into public.meta_promo_visitors(campaign_id,eligible,affiliate_blocked)
  values(c.id,coalesce(p_eligible,false) and coalesce(p_checked,false),coalesce(p_blocked,false)) returning * into v;
 else
  update public.meta_promo_visitors
  set eligible=eligible or (coalesce(p_eligible,false) and coalesce(p_checked,false)),
      affiliate_blocked=affiliate_blocked or coalesce(p_blocked,false), updated_at=now()
  where token=v.token returning * into v;
 end if;

 select * into g from public.meta_promo_claims where visitor_token=v.token and campaign_id=c.id;
 ok:=c.enabled and now()>=c.starts_at and now()<c.ends_at and v.eligible and not v.affiliate_blocked and coalesce(p_checked,false);
 return jsonb_build_object('visitor_token',v.token,'eligible',ok,'blocked',v.affiliate_blocked,'ends_at',c.ends_at,
   'discount_percent',10,'redeemed',g.redeemed_order_id is not null) ||
   case when ok and g.id is not null and g.redeemed_order_id is null and g.ends_at>now() then jsonb_build_object('claimed',jsonb_build_object('code',g.code,'email',g.email,
     'discount_percent',10,'ends_at',g.ends_at,'email_delivery',case when g.welcome_email_sent_at is not null then 'sent' else 'onscreen' end)) else '{}'::jsonb end;
end $$;

