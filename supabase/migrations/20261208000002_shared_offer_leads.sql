-- Optional public offer contact capture is independent of grants and checkout.
-- A browser may submit multiple emails; existing customers remain eligible.
create table public.shared_offer_leads (
 id uuid primary key default gen_random_uuid(),
 email text not null check(email=lower(btrim(email)) and length(email) between 3 and 254),
 code text not null references public.shared_offer_codes(code),
 visitor_token uuid not null references public.meta_promo_visitors(token),
 kit_id text check(kit_id in ('ground','ritual')),
 marketing_consent boolean not null,
 consent_text text not null default 'Send me SOLUM news and offers' check(consent_text='Send me SOLUM news and offers'),
 consent_version text not null default 'shared-offer-v1' check(consent_version='shared-offer-v1'),
 consent_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(email,code),
 check((marketing_consent and consent_at is not null) or (not marketing_consent and consent_at is null))
);
alter table public.shared_offer_leads enable row level security;
revoke all on public.shared_offer_leads from public,anon,authenticated;
grant select,insert,update,delete on public.shared_offer_leads to service_role;

create function public.capture_shared_offer_lead(p_visitor_token uuid,p_email text,p_marketing_consent boolean,p_kit text,p_code text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v public.meta_promo_visitors%rowtype; lead_id uuid;
begin
 if p_email is null or p_email<>lower(btrim(p_email)) or length(p_email)>254 or
    p_email!~'^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' or p_marketing_consent is null or
    (p_kit is not null and p_kit not in ('ground','ritual')) then raise exception 'invalid_offer_lead'; end if;
 select * into v from public.meta_promo_visitors where token=p_visitor_token for update;
 if v.token is null or v.campaign_id<>'first-order-welcome' or not v.eligible or v.affiliate_blocked or not exists(
  select 1 from public.meta_promo_campaigns where id=v.campaign_id and enabled and now()>=starts_at and now()<ends_at
 ) or public.read_shared_offer(p_code) is null then raise exception 'promo_unavailable'; end if;
 insert into public.shared_offer_leads(email,code,visitor_token,kit_id,marketing_consent,consent_at)
 values(p_email,p_code,v.token,p_kit,p_marketing_consent,case when p_marketing_consent then now() end)
 on conflict(email,code) do update
 set marketing_consent=public.shared_offer_leads.marketing_consent or excluded.marketing_consent,
     consent_at=coalesce(public.shared_offer_leads.consent_at,excluded.consent_at),
     updated_at=now()
 returning id into lead_id;
 -- Stable deduplication identity only; no account/claim/private code is returned.
 return jsonb_build_object('id',lead_id);
end $$;
revoke all on function public.capture_shared_offer_lead(uuid,text,boolean,text,text) from public,anon,authenticated;
grant execute on function public.capture_shared_offer_lead(uuid,text,boolean,text,text) to service_role;
