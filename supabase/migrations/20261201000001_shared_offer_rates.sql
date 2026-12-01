-- Shared rates are set in the registry. Existing private campaigns stay at 10%.
alter table public.shared_offer_codes
 add column discount_percent integer not null default 10 check (discount_percent in (10,15,20));

-- Activate these after the storefront and payment endpoint support their rates.
insert into public.shared_offer_codes(code,discount_percent,enabled)
values ('WELCOME15',15,false),('WELCOME20',20,false);

alter table public.checkout_multi_attempts
 drop constraint checkout_multi_promo_financials,
 add constraint checkout_multi_promo_financials check (
  (promo_claim_id is null and promo_code is null and promo_email is null and subtotal_pence is null and discount_pence is null) or
  (promo_claim_id is not null and promo_code is not null and promo_email is not null and subtotal_pence is not null and subtotal_pence>0 and discount_pence is not null
   and discount_pence::bigint*100 in (subtotal_pence::bigint*10,subtotal_pence::bigint*15,subtotal_pence::bigint*20)
   and amount_pence=subtotal_pence-discount_pence)
 );

alter table public.orders
 drop constraint orders_promo_financials,
 add constraint orders_promo_financials check (
  (promo_claim_id is null and promo_code is null and subtotal_pence is null and discount_pence is null) or
  (promo_claim_id is not null and promo_code is not null and subtotal_pence is not null and subtotal_pence>0 and discount_pence is not null
   and discount_pence::bigint*100 in (subtotal_pence::bigint*10,subtotal_pence::bigint*15,subtotal_pence::bigint*20)
   and amount_pence=subtotal_pence-discount_pence)
 );

create or replace function public.read_shared_offer(p_code text) returns jsonb
language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('code',o.code,'discount_percent',o.discount_percent,'ends_at',least(o.ends_at,c.ends_at))
 from public.shared_offer_codes o
 cross join public.meta_promo_campaigns c
 where o.code=p_code and o.enabled and now()>=o.starts_at and now()<o.ends_at
   and c.id='first-order-shared' and c.enabled and now()>=c.starts_at and now()<c.ends_at
$$;

create or replace function public.prepare_meta_promo_attempt(p_request_key text,p_items jsonb,p_stripe_customer_id text,p_code text,p_visitor_token uuid,p_email text) returns jsonb language plpgsql security definer set search_path='' as $$
declare c public.meta_promo_campaigns%rowtype; v public.meta_promo_visitors%rowtype; g public.meta_promo_claims%rowtype;
 offer public.shared_offer_codes%rowtype; shared boolean; grant_visitor uuid; rate integer:=10;
 a public.checkout_multi_attempts%rowtype; prior public.checkout_multi_attempts%rowtype; item jsonb; q numeric; total integer; subtotal integer; net integer; canonical jsonb;
begin
 if p_request_key is null or length(p_request_key) not between 16 and 200 or p_stripe_customer_id is null or p_stripe_customer_id not like 'cus_%' then raise exception 'invalid_checkout_attempt'; end if;
 -- Validate the browser's existing welcome admission before creating a redemption.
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
  -- Personal and shared first-order attempts serialize on the same email.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('first-order-welcome:'||p_email,71));
 end if;

 if shared then
  select * into g from public.meta_promo_claims where campaign_id=c.id and email=p_email for update;
  if not found then
   -- A service-only redemption identity keeps the shared code reusable across
   -- buyers. The buyer supplied their normal order email. No code is issued.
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
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_request_key,8));
 select * into a from public.checkout_multi_attempts where request_key=p_request_key for update;
 if found then
  if g.redeemed_order_id is not null then raise exception 'promo_claim_invalid'; end if;
  if a.promo_claim_id is distinct from g.id or a.promo_code is distinct from p_code or a.items<>canonical or a.promo_email is distinct from g.email or a.subtotal_pence<>subtotal or a.discount_pence<>subtotal-net then raise exception 'checkout_attempt_mismatch'; end if;
  if g.active_attempt_id is distinct from a.id then raise exception 'promo_attempt_replaced'; end if;
  if a.created_at<now()-interval '24 hours' then raise exception 'reservation_expired'; end if;
 else
  if c.id in ('first-order-welcome','first-order-shared') then
   if g.redeemed_order_id is not null or public.welcome_order_paid(g.email) then
    if shared then raise exception 'shared_offer_ineligible'; end if;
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

create or replace function public.finalise_multi_kit_order(p_attempt_id uuid,p_payment_id text,p_customer_id uuid,p_amount_pence integer,p_address jsonb,p_source text) returns jsonb language plpgsql security definer set search_path='' as $$
declare a public.checkout_multi_attempts%rowtype; g public.meta_promo_claims%rowtype; result jsonb;
begin
 -- Lock in the same visitor->claim->attempt order as preparation. Paid snapshots
 -- deliberately ignore current campaign flags/deadline and visitor exclusion.
 select * into a from public.checkout_multi_attempts where id=p_attempt_id;
 if a.promo_claim_id is not null then
  select * into g from public.meta_promo_claims where id=a.promo_claim_id;
  perform 1 from public.meta_promo_visitors where token=g.visitor_token for update;
  select * into g from public.meta_promo_claims where id=a.promo_claim_id for update;
  if g.active_attempt_id is distinct from a.id or not exists(select 1 from public.customers where id=p_customer_id and email=g.email) then raise exception 'promo_payment_mismatch'; end if;
  if g.redeemed_order_id is not null and not exists(select 1 from public.orders where id=g.redeemed_order_id and stripe_payment_id=p_payment_id) then raise exception 'promo_already_redeemed'; end if;
 end if;
 result:=public.finalise_multi_kit_order_base(p_attempt_id,p_payment_id,p_customer_id,p_amount_pence,p_address,p_source);
 if a.promo_claim_id is not null then
  update public.orders set promo_claim_id=g.id,promo_code=a.promo_code,subtotal_pence=a.subtotal_pence,discount_pence=a.discount_pence where id=(result->>'id')::uuid;
  update public.meta_promo_claims set redeemed_order_id=(result->>'id')::uuid,redeemed_at=coalesce(redeemed_at,now()) where id=g.id;
  result:=result || jsonb_build_object('promo',jsonb_build_object('code',a.promo_code,'discount_percent',(a.discount_pence::bigint*100/a.subtotal_pence)::integer,'subtotal_pence',a.subtotal_pence,'discount_pence',a.discount_pence));
 end if;
 return result;
end $$;
