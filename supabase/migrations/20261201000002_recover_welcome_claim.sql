-- Repeat email submissions recover the existing claim and keep its redemption.
alter table public.meta_promo_claims
 add column welcome_email_dispatch_id uuid,
 add column welcome_email_dispatch_at timestamptz;

create or replace function public.claim_welcome_promo(p_visitor_token uuid,p_email text,p_code text,p_marketing_consent boolean,p_kit text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v public.meta_promo_visitors%rowtype; c public.meta_promo_campaigns%rowtype; g public.meta_promo_claims%rowtype;
  new_claim boolean := false; recovery boolean := false; email_claim jsonb;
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
  if p_code is not null and g.code<>p_code then raise exception 'promo_unavailable'; end if;
  if not exists (
   select 1 from public.meta_promo_visitors where token=g.visitor_token and eligible and not affiliate_blocked
  ) then raise exception 'promo_unavailable'; end if;
  recovery:=p_code is null and g.visitor_token<>v.token;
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
 -- Rate-limit by claim across browsers while keeping parallel retries on one
 -- provider idempotency key. Reuse the old key for a recent first delivery.
 if p_code is null and coalesce(g.welcome_email_dispatch_at,g.welcome_email_sent_at,g.created_at)<=now()-interval '15 minutes' then
  update public.meta_promo_claims
  set welcome_email_dispatch_at=now(),welcome_email_dispatch_id=gen_random_uuid()
  where id=g.id returning * into g;
 end if;
 email_claim:=jsonb_build_object('id',g.id,'code',g.code,'email',g.email,'created_at',g.created_at,
   'email_kit',g.welcome_email_kit,'email_dispatch_at',g.welcome_email_dispatch_at,'email_dispatch_id',g.welcome_email_dispatch_id,
   'email_sent_at',case when g.welcome_email_dispatch_at is null or g.welcome_email_sent_at>=g.welcome_email_dispatch_at then g.welcome_email_sent_at end);
 -- Only the service role sees email_claim. The HTTP response only reports
 -- delivery, unless the browser provides the original token or emailed code.
 if recovery then return jsonb_build_object('recovery_required',true,'email_claim',email_claim); end if;
 return email_claim || jsonb_build_object('visitor_token',g.visitor_token,'discount_percent',10,'ends_at',g.ends_at,'new_claim',new_claim);
end $$;
