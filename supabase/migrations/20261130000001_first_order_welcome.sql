-- The welcome offer shares the checkout snapshot and redemption machinery.
-- Keep the seasonal campaign, its claims and historical payment parameters.
alter table public.meta_promo_campaigns drop constraint meta_promo_campaigns_id_check;
alter table public.meta_promo_campaigns drop constraint meta_promo_campaigns_ends_at_check;
alter table public.meta_promo_campaigns add constraint meta_promo_campaigns_terms check (
  (id = 'black-friday-2026' and ends_at = '2026-12-01T00:00:00Z'::timestamptz)
  or (id = 'first-order-welcome' and ends_at > starts_at)
);
insert into public.meta_promo_campaigns(id, ends_at, enabled)
values ('first-order-welcome', '9999-12-31T00:00:00Z', true);

alter table public.meta_promo_claims
 add column welcome_email_kit text check (welcome_email_kit in ('ground', 'ritual')),
 add column welcome_email_sent_at timestamptz;

create function public.welcome_order_paid(p_email text) returns boolean
language sql stable security invoker set search_path='' as $$
 select exists (
  select 1 from public.customers c join public.orders o on o.customer_id=c.id
  where lower(btrim(c.email))=p_email and o.amount_pence>0
    and (o.stripe_payment_id is not null or o.status in ('paid','shipped','delivered','refunded'))
 )
$$;

create function public.record_welcome_promo_visit(p_visitor_token uuid,p_eligible boolean,p_blocked boolean,p_checked boolean)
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
 ok:=c.enabled and now()>=c.starts_at and now()<c.ends_at and v.eligible and not v.affiliate_blocked and coalesce(p_checked,false)
     and g.redeemed_order_id is null and (g.id is null or g.ends_at>now());
 return jsonb_build_object('visitor_token',v.token,'eligible',ok,'blocked',v.affiliate_blocked,'ends_at',coalesce(g.ends_at,c.ends_at),
   'discount_percent',10,'redeemed',g.redeemed_order_id is not null) ||
   case when ok and g.id is not null then jsonb_build_object('claimed',jsonb_build_object('code',g.code,'email',g.email,
     'discount_percent',10,'email_delivery',case when g.welcome_email_sent_at is not null then 'sent' else 'onscreen' end)) else '{}'::jsonb end;
end $$;

create function public.claim_welcome_promo(p_visitor_token uuid,p_email text,p_code text,p_marketing_consent boolean,p_kit text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v public.meta_promo_visitors%rowtype; c public.meta_promo_campaigns%rowtype; g public.meta_promo_claims%rowtype;
  new_claim boolean := false;
begin
 if p_email is null or p_email<>lower(btrim(p_email)) or length(p_email)>254 or
    p_email!~'^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' or p_marketing_consent is null
 then raise exception 'invalid_promo_claim'; end if;

 select * into strict c from public.meta_promo_campaigns where id='first-order-welcome';
 select * into v from public.meta_promo_visitors where token=p_visitor_token and campaign_id=c.id for update;
 if v.token is null or not v.eligible or v.affiliate_blocked or not c.enabled or now()<c.starts_at or now()>=c.ends_at
 then raise exception 'promo_unavailable'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(c.id||':'||p_email,71));
 if public.welcome_order_paid(p_email) then raise exception 'promo_unavailable'; end if;
 select * into g from public.meta_promo_claims where campaign_id=c.id and email=p_email for update;
 if found then
  if g.redeemed_order_id is not null or g.ends_at<=now() then raise exception 'promo_unavailable'; end if;
  if p_code is not null then
   if g.code<>p_code or not exists (
    select 1 from public.meta_promo_visitors where token=g.visitor_token and eligible and not affiliate_blocked
   ) then raise exception 'promo_unavailable'; end if;
  elsif g.visitor_token<>v.token then raise exception 'promo_unavailable';
  end if;
 else
  if p_code is not null or exists(select 1 from public.meta_promo_claims where campaign_id=c.id and visitor_token=v.token)
  then raise exception 'promo_unavailable'; end if;
  insert into public.meta_promo_claims(campaign_id,visitor_token,email,code,marketing_consent,consent_text,consent_version,ends_at,welcome_email_kit)
   values(c.id,v.token,p_email,'WELCOME-' || upper(encode(extensions.gen_random_bytes(8),'hex')),
          p_marketing_consent,'Send me SOLUM news and offers','first-order-welcome-v1',c.ends_at,
          case when p_kit in ('ground','ritual') then p_kit end)
  returning * into g;
  new_claim:=true;
 end if;
 return jsonb_build_object('id',g.id,'visitor_token',g.visitor_token,'code',g.code,'email',g.email,
   'discount_percent',10,'ends_at',g.ends_at,'created_at',g.created_at,'email_kit',g.welcome_email_kit,
   'email_sent_at',g.welcome_email_sent_at,'new_claim',new_claim);
end $$;

revoke all on function public.welcome_order_paid(text),public.record_welcome_promo_visit(uuid,boolean,boolean,boolean),
 public.claim_welcome_promo(uuid,text,text,boolean,text) from public,anon,authenticated;
grant execute on function public.welcome_order_paid(text),public.record_welcome_promo_visit(uuid,boolean,boolean,boolean),
 public.claim_welcome_promo(uuid,text,text,boolean,text) to service_role;

create or replace function public.prepare_meta_promo_attempt(p_request_key text,p_items jsonb,p_stripe_customer_id text,p_code text,p_visitor_token uuid,p_email text) returns jsonb language plpgsql security definer set search_path='' as $$
declare c public.meta_promo_campaigns%rowtype; v public.meta_promo_visitors%rowtype; g public.meta_promo_claims%rowtype;
 a public.checkout_multi_attempts%rowtype; prior public.checkout_multi_attempts%rowtype; item jsonb; q numeric; total integer; subtotal integer; net integer; canonical jsonb;
begin
 if p_request_key is null or length(p_request_key) not between 16 and 200 or p_stripe_customer_id is null or p_stripe_customer_id not like 'cus_%' then raise exception 'invalid_checkout_attempt'; end if;
 -- Lock visitor before claim in every admission path to avoid claim/visit races.
 select * into v from public.meta_promo_visitors where token=p_visitor_token for update;
 select * into c from public.meta_promo_campaigns where id=v.campaign_id;
 if v.token is null or not v.eligible or v.affiliate_blocked or not c.enabled or now()<c.starts_at or now()>=c.ends_at then raise exception 'promo_unavailable'; end if;
 select * into g from public.meta_promo_claims where code=p_code and campaign_id=c.id for update;
 if not found or g.visitor_token<>v.token or g.email is distinct from p_email or g.ends_at<=now() or g.redeemed_order_id is not null then raise exception 'promo_claim_invalid'; end if;
 if p_items is null or jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items) not between 1 and 5 then raise exception 'invalid_order_items'; end if;
 for item in select value from jsonb_array_elements(p_items) loop
  if jsonb_typeof(item)<>'object' or item->>'kit_id' is null or item->>'kit_id' not in ('ground','ritual') or jsonb_typeof(item->'quantity') is distinct from 'number' then raise exception 'invalid_order_items'; end if;
  q:=(item->>'quantity')::numeric;if q<>trunc(q) or q<1 or q>5 then raise exception 'invalid_quantity'; end if;
 end loop;
 select sum((value->>'quantity')::integer) into total from jsonb_array_elements(p_items);
 if total not between 1 and 5 then raise exception 'invalid_order_quantity'; end if;
 select jsonb_agg(jsonb_build_object('kit_id',kit,'quantity',qty,'unit_amount_pence',unit,'line_amount_pence',qty*unit) order by kit),sum(qty*gross),sum(qty*unit) into canonical,subtotal,net
 from (select value->>'kit_id' kit,sum((value->>'quantity')::integer)::integer qty,case value->>'kit_id' when 'ground' then 5850 else 7650 end unit,case value->>'kit_id' when 'ground' then 6500 else 8500 end gross from jsonb_array_elements(p_items) group by value->>'kit_id') normalized;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_request_key,8));
 select * into a from public.checkout_multi_attempts where request_key=p_request_key for update;
 if found then
  if a.promo_claim_id is distinct from g.id or a.items<>canonical or a.promo_email is distinct from g.email or a.subtotal_pence<>subtotal or a.discount_pence<>subtotal-net then raise exception 'checkout_attempt_mismatch'; end if;
  if g.active_attempt_id is distinct from a.id then raise exception 'promo_attempt_replaced'; end if;
  if a.created_at<now()-interval '24 hours' then raise exception 'reservation_expired'; end if;
 else
  if c.id='first-order-welcome' and public.welcome_order_paid(g.email) then raise exception 'promo_unavailable'; end if;
  if g.active_attempt_id is not null then
   select * into prior from public.checkout_multi_attempts where id=g.active_attempt_id for update;
   -- Absence/age does NOT prove Stripe cannot still charge. Require positively
   -- cancelled resource recorded as released by trusted payment code.
   if prior.stripe_payment_id is null or not exists(select 1 from public.checkout_reservations where resource_id=prior.stripe_payment_id and state='released') then raise exception 'promo_attempt_active'; end if;
  end if;
  insert into public.checkout_multi_attempts(request_key,stripe_customer_id,items,total_quantity,amount_pence,promo_claim_id,promo_code,promo_email,subtotal_pence,discount_pence)
  values(p_request_key,p_stripe_customer_id,canonical,total,net,g.id,g.code,g.email,subtotal,subtotal-net) returning * into a;
  update public.meta_promo_claims set active_attempt_id=a.id where id=g.id;
 end if;
 return to_jsonb(a);
end $$;
