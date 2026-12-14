import {useCallback, useEffect, useRef, useState} from 'react';
import {useLocation,useNavigate} from 'react-router-dom';
import {assertReservationEditable} from '../../lib/reservation.js';
import {captureAwinAttribution} from '../../lib/awinAttribution.js';
import {resolveAwcAttribution} from '../../lib/awinCookieBridge.js';
import {isWizardPath} from '../../lib/guidedLanding.js';
import {isOfferPercent} from '../../lib/kitOrder.js';
import {normalizeSharedOfferCode,readSharedOfferCode,saveSharedOfferCode,sharedOfferCode} from '../../lib/sharedOffer.js';
import {capture, fbLead} from '../../lib/analytics.js';
import {META_PROMO_STORAGE_KEY, WELCOME_PROMO_CODE, WELCOME_PROMO_STORAGE_KEY, metaPromoEnabled, welcomePromoEnabled, promoIsEligible, shouldAutoShowPromo, META_PROMO_CONSENT} from '../../lib/metaPromo.js';
import './metaPromo.css';
import PromoCode from './PromoCode.jsx';
import {MetaPromoContext as Context,EMPTY_META_PROMO as EMPTY} from './metaPromoContext.js';
const welcome=welcomePromoEnabled();
const enabled=welcome||metaPromoEnabled();
const storageKey=welcome?WELCOME_PROMO_STORAGE_KEY:META_PROMO_STORAGE_KEY;
function pendingCheckout(){try{assertReservationEditable('buy',null);assertReservationEditable('express',null);return false;}catch{return true;}}
function read(){try{return JSON.parse(localStorage.getItem(storageKey) ?? '{}');}catch{return {};}}
function persist(state){try{localStorage.setItem(storageKey,JSON.stringify(state));}catch{/* Optional persistence. */}}
export default function MetaPromoProvider({children}){
 const location=useLocation();
 const navigate=useNavigate();
 const linkOffer=welcome?sharedOfferCode(location.search):null;
 const [savedOffer,setSavedOffer]=useState(()=>welcome?readSharedOfferCode():null);
 const activeOffer=linkOffer??savedOffer;
 const [sharedCheck,setSharedCheck]=useState(null);
 const [welcomeQuote,setWelcomeQuote]=useState(null);
 const sharedCheckRef=useRef(null);
 const checkedSharedOffer=useCallback(next=>{sharedCheckRef.current=next;setSharedCheck(next);},[]);
 const [state,setState]=useState(()=>enabled?{...read(),eligible:false}:{});
 const stateRef=useRef(state);stateRef.current=state;
 const visits=useRef(Promise.resolve()), revision=useRef(0);
 const guard=useRef(null);
 const routeSuppressed=['/checkout','/success','/confirm','/account'].includes(location.pathname);
 const forbiddenRoute=useRef(routeSuppressed);forbiddenRoute.current=routeSuppressed;
 const modalSuppressed=routeSuppressed||isWizardPath(location.pathname);
 const modalForbidden=useRef(modalSuppressed);modalForbidden.current=modalSuppressed;
 const [open,setOpen]=useState(false);
 const [busy,setBusy]=useState(false);
 const claimInFlight=useRef(false);
 const [email,setEmail]=useState('');
 const [kit,setKit]=useState();
 const [useCode,setUseCode]=useState(false);
 const [code,setCode]=useState('');
 const [consent,setConsent]=useState(false);
 const [error,setError]=useState('');
 const [recoveryNotice,setRecoveryNotice]=useState('');
 const [now,setNow]=useState(Date.now());
 const [suppressed,setSuppressed]=useState(false);
 const visibleMs=useRef(0),browsed=useRef(false),autoShown=useRef(false);
 const dialog=useRef(null),emailInput=useRef(null),codeInput=useRef(null);
 const personalCode=useCode&&/^WELCOME-/i.test(code.trim());
 const needsEmail=!useCode||personalCode||Boolean(recoveryNotice);
 useEffect(()=>{
  if(!linkOffer)return;
  setSavedOffer(linkOffer);
  saveSharedOfferCode(linkOffer);
 },[linkOffer]);
 const commit=useCallback(next=>{stateRef.current=next;setState(next);persist(next);},[]);
 const setCheckoutGuard=useCallback(value=>{guard.current=value;setSuppressed(value.suppressed);return()=>{if(guard.current===value){guard.current=null;setSuppressed(false);}};},[]);
 const request=useCallback(async (action,extra={},landingUrl=window.location.href,attribution=captureAwinAttribution())=>{
  const isQuote=action==='quote';
  const resolved=isQuote ? null : await resolveAwcAttribution(fetch,{timeoutMs:2500});
  const payload=isQuote ? {action,...extra} : {
   action,visitor_token:stateRef.current.visitor_token,landing_url:landingUrl,attribution,
   attribution_checked:resolved.checked,...(resolved.token?{awin_attribution_token:resolved.token}:{}),...extra,
  };
  const send=()=>fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/meta-promo`,{
   method:'POST',signal:AbortSignal.timeout(8000),headers:{'Content-Type':'application/json',apikey:import.meta.env.VITE_SUPABASE_ANON_KEY,Authorization:`Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`},
   body:JSON.stringify(payload),
  });
  let response;
  if(isQuote){
   response=await send().catch(()=>null);
   if(!response||response.status===408||response.status===429||response.status>=500){
    await new Promise(resolve=>setTimeout(resolve,400));
    response=await send();
   }
  }else{
   response=await send();
  }
  const data=await response.json();if(!response.ok)throw Error(data.message ?? data.error ?? 'We could not check your invitation. Please try again.');return data;
 },[]);
 useEffect(()=>{
  if(!welcome)return;
  let current=true;
  request('quote',{offer:WELCOME_PROMO_CODE}).then(({shared_offer:offer})=>{
   if(current&&offer?.code===WELCOME_PROMO_CODE&&offer.discount_percent===10)setWelcomeQuote(offer);
  }).catch(()=>{/* Manual code entry is available if the offer check is down. */});
  return()=>{current=false;};
 },[request]);
 const refreshVisit=useCallback(requestedOffer=>{
  const version=++revision.current;
  const landingUrl=window.location.href;
  const checkedOffer=requestedOffer??activeOffer??(welcome?WELCOME_PROMO_CODE:null);
  const publicCode=requestedOffer??activeOffer;
  const attribution=publicCode?{}:captureAwinAttribution();
  if(!publicCode)commit({...stateRef.current,eligible:false});
  // Serialize every landing, including routes entered while the initial token
  // is being issued. Persist that identity before processing later evidence.
  visits.current=visits.current.catch(()=>{}).then(async()=>{
   try{
    if(publicCode){
     const {shared_offer:offer}=await request('quote',{offer:publicCode},landingUrl,attribution);
     const result={code:publicCode,offer:offer?.code===publicCode?offer:null};
     if (version === revision.current) {
      capture('checkout_offer_checked', {
       surface: new URL(landingUrl).pathname,
       result: result.offer ? 'applied' : 'unavailable',
       ...(result.offer ? { discount_percent: result.offer.discount_percent } : {}),
      });
      if (!requestedOffer) checkedSharedOffer(result);
     }
     return result;
    }
    const {shared_offer:offer,...data}=await request('visit',checkedOffer?{offer:checkedOffer}:{},landingUrl,attribution);
    const current=stateRef.current;
    commit({...current,...data,blocked:current.blocked||data.blocked,eligible:version===revision.current&&data.eligible&&!current.blocked,optedOut:data.redeemed?true:current.optedOut,claimed:data.redeemed||current.optedOut?undefined:(welcome?data.claimed:(data.claimed??current.claimed))});
    if(checkedOffer&&version===revision.current){
     const result={code:checkedOffer,offer:offer?.code===checkedOffer?{...offer,visitor_token:data.visitor_token}:null};
     if(!requestedOffer)checkedSharedOffer(result);
     return result;
    }
   }catch{
    if (publicCode && version === revision.current) {
     capture('checkout_offer_checked', { surface: new URL(landingUrl).pathname, result: 'retryable' });
    }
    if(!publicCode)commit({...stateRef.current,eligible:false});
    if(checkedOffer&&version===revision.current&&!requestedOffer){
     const previous=sharedCheckRef.current;
     checkedSharedOffer({code:checkedOffer,offer:previous?.code===checkedOffer?previous.offer:null,error:true});
    }
   }
  });
  return visits.current;
 },[activeOffer,commit,request,checkedSharedOffer]);
 useEffect(()=>{
  if(enabled)void refreshVisit();
 },[location.pathname,location.search,refreshVisit]);
 useEffect(()=>{
  if(!enabled)return;
  let last=performance.now();let startY=window.scrollY;
  const scroll=()=>{const height=document.documentElement.scrollHeight-window.innerHeight;if(Math.abs(window.scrollY-startY)>=100 || (height>0 && window.scrollY/height>=.2))browsed.current=true;};
  const timer=setInterval(()=>{
   const current=performance.now();if(document.visibilityState==='visible')visibleMs.current+=Math.min(current-last,1000);last=current;setNow(Date.now());
   if(!welcome && !autoShown.current && !guard.current?.suppressed && !pendingCheckout() && !modalForbidden.current && !document.querySelector('[aria-modal="true"],dialog[open]') && shouldAutoShowPromo(stateRef.current,{visibleMs:visibleMs.current,browsed:browsed.current})){
    autoShown.current=true;commit({...stateRef.current,shown:true});setOpen(true);
   }
  },500);
  const visibility=()=>{last=performance.now();};
  document.addEventListener('visibilitychange',visibility);
  window.addEventListener('scroll',scroll,{passive:true});
  return()=>{clearInterval(timer);document.removeEventListener('visibilitychange',visibility);window.removeEventListener('scroll',scroll);};
 },[commit]);
 const pendingWithoutGuard=!guard.current&&pendingCheckout();
 const eligible=enabled&&promoIsEligible(state,now);
 const welcomeAvailable=welcome&&!activeOffer&&!state.blocked;
 const quote=sharedCheck?.code===activeOffer?sharedCheck.offer:null;
 const sharedOffer=activeOffer?{
  code:activeOffer,
  pending:sharedCheck?.code!==activeOffer,
  retryable:sharedCheck?.code===activeOffer&&sharedCheck.error===true,
 }:null;
 const sharedPromo=isOfferPercent(quote?.discount_percent)&&Date.parse(quote.ends_at)>now
  ?{...quote,email:state.offerEmail,valid:true,shared:true}:null;
 const personalPromo=enabled&&state.claimed?{...state.claimed,visitor_token:state.visitor_token,ends_at:state.claimed.ends_at??state.ends_at,valid:eligible&&Date.parse(state.claimed.ends_at??state.ends_at)>now}:null;
 const promo=sharedOffer?sharedPromo:personalPromo;
 const canEnterCode=welcome&&!promo?.valid&&!sharedOffer?.pending;
 const publicWelcomeAvailable=Date.parse(welcomeQuote?.ends_at)>now;
 const offerControlsBlocked=suppressed||modalSuppressed||pendingWithoutGuard||busy;
 useEffect(()=>{if(open&&!busy&&(suppressed||modalSuppressed||pendingWithoutGuard||(!welcome&&!eligible)))setOpen(false);},[open,busy,suppressed,modalSuppressed,pendingWithoutGuard,eligible]);
 function close(){setOpen(false);setError('');commit({...stateRef.current,dismissedUntil:Math.min(Date.now()+7*86400000,Date.parse(stateRef.current.ends_at))});}
 useEffect(()=>{
  if(!open)return;
  const previous=document.activeElement;
  const overflow=document.body.style.overflow;document.body.style.overflow='hidden';
  const closeButton=dialog.current?.querySelector('button');
  const initialFocus=window.matchMedia('(max-width:650px), (pointer:coarse)').matches ? closeButton : codeInput.current ?? emailInput.current ?? closeButton;
  initialFocus?.focus({preventScroll:true});
  const key=e=>{
   if(e.key==='Escape'&&!busy){e.preventDefault();close();}
   if(e.key==='Tab'&&dialog.current){
    const controls=[...dialog.current.querySelectorAll('button:not(:disabled),input:not(:disabled),a[href]')];
    const first=controls[0],last=controls.at(-1);
    if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus();}
    else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus();}
   }
  };
  document.addEventListener('keydown',key);
  return()=>{document.body.style.overflow=overflow;document.removeEventListener('keydown',key);if(previous?.isConnected)previous.focus({preventScroll:true});};
 },[open,busy]); // eslint-disable-line react-hooks/exhaustive-deps
 async function submitClaim({email,kit,code,consent=false}){
  if(!enabled||claimInFlight.current)throw Error('Please wait before trying again.');
  claimInFlight.current=true;
  try{
   const enteredOffer=welcome?normalizeSharedOfferCode(code):null;
   if(welcome&&code!==undefined&&!enteredOffer&&!/^WELCOME-[A-F0-9]{16}$/i.test(code.trim())){
    throw Error('Check your discount code and try again.');
   }
   // Shared offers use the same server-checked quote as offer links.
   if(welcome&&(code===undefined||enteredOffer)){
    const offerCode=enteredOffer??WELCOME_PROMO_CODE;
    if(guard.current?.suppressed||forbiddenRoute.current)throw Error('Finish your current checkout step before applying your invitation.');
    await visits.current;
    if(!enteredOffer&&!stateRef.current.blocked&&(!promoIsEligible(stateRef.current)||sharedCheckRef.current?.code!==offerCode))await refreshVisit();
    const latest=enteredOffer?await refreshVisit(offerCode):sharedCheckRef.current;
    const checked=latest?.code===offerCode?latest.offer:null;
    if((!enteredOffer&&!promoIsEligible(stateRef.current))||!isOfferPercent(checked?.discount_percent)||(!enteredOffer&&checked.discount_percent!==10)||!(Date.parse(checked.ends_at)>Date.now())){
     throw Error(enteredOffer?'We couldn’t apply that discount code. Check the code and try again.':'We couldn’t check your offer. Please try again.');
    }
    if(!guard.current){assertReservationEditable('buy',null);assertReservationEditable('express',null);}
    await guard.current?.beforeApply?.();
    if((!enteredOffer&&stateRef.current.blocked)||guard.current?.suppressed||forbiddenRoute.current)throw Error('We couldn’t check your offer. Please try again.');
    const normalizedEmail=!enteredOffer&&typeof email==='string'?email.trim().toLowerCase():undefined;
    commit({...stateRef.current,offerEmail:normalizedEmail,optedOut:false,claimed:undefined});
    if(enteredOffer)checkedSharedOffer(latest);
    setSavedOffer(offerCode);saveSharedOfferCode(offerCode);
    if(linkOffer!==offerCode)clearOfferLink();
    if(normalizedEmail){
     guard.current?.onApplied?.(normalizedEmail);
     void request('capture',{email:normalizedEmail,kit,code:offerCode,marketing_consent:consent}).then(data=>{
      if(data.lead_event_id){capture('welcome_offer_claimed',{offer:'welcome',$insert_id:data.lead_event_id});fbLead(data.lead_event_id);}
     }).catch(()=>{/* Lead capture must never prevent using the public offer. */});
    }
    return;
   }
   if(guard.current?.suppressed)throw Error('Finish your current checkout step before applying your invitation.');
   await visits.current;
   if(welcome&&!promoIsEligible(stateRef.current)&&!stateRef.current.blocked&&!stateRef.current.redeemed)await refreshVisit();
   if(!promoIsEligible(stateRef.current))throw Error(welcome?'We couldn’t verify this offer. You can try again or continue shopping.':'Your invitation is no longer available.');
   if(guard.current?.suppressed||forbiddenRoute.current)throw Error('Finish your current checkout step before applying your invitation.');
   if(!guard.current){assertReservationEditable('buy',null);assertReservationEditable('express',null);}
   await guard.current?.beforeApply?.();
   const version=revision.current;
   const normalizedEmail=email.trim().toLowerCase();
   const data=await request('claim',{
    email:normalizedEmail,marketing_consent:code===undefined&&consent,
    ...(welcome && {kit,code}),
   });
   if(welcome && data.recovery_required===true) return {
    recoveryNotice:data.email_delivery==='sent'
     ? 'Check your inbox for your existing welcome code, then enter it below.'
     : 'We couldn’t send your code. If you have your original welcome email, enter the code below.',
   };
   if(data.discount_percent!==10||!data.code||data.email!==normalizedEmail||!(Date.parse(data.ends_at)>Date.now()))throw Error('We could not verify your invitation. Please try again.');
   const next={
    ...stateRef.current,eligible:version===revision.current&&!stateRef.current.blocked,
    visitor_token:data.visitor_token??stateRef.current.visitor_token,
    ends_at:data.ends_at,optedOut:false,
    claimed:{code:data.code,email:data.email,discount_percent:10,email_delivery:data.email_delivery},
   };
   commit(next);autoShown.current=true;
   if(welcome&&activeOffer){
    setSavedOffer(null);
    saveSharedOfferCode(null);
    clearOfferLink();
   }
   guard.current?.onApplied?.(data.email);
   if(welcome && data.lead_event_id){
    capture('welcome_offer_claimed',{offer:'first_order_welcome',$insert_id:data.lead_event_id});
    fbLead(data.lead_event_id);
   }
  }finally{claimInFlight.current=false;}
 }
 async function claim(e){
  e.preventDefault();if(busy)return;setBusy(true);setError('');
  try{
   const result=await submitClaim({email,kit,code:useCode?code:undefined,consent});
   if(result?.recoveryNotice){setRecoveryNotice(result.recoveryNotice);setUseCode(true);}
  }catch(cause){setError(cause.message);}finally{setBusy(false);}
 }
 function clearOfferLink(){
  if(!linkOffer)return;
  const params=new URLSearchParams(location.search);
  params.delete('offer');
  navigate({pathname:location.pathname,search:params.toString(),hash:location.hash},{replace:true,state:location.state});
 }
 async function remove(){
  if(busy||claimInFlight.current)return;setBusy(true);setError('');
  try{
   await guard.current?.beforeApply?.();
   if(!sharedOffer){commit({...stateRef.current,claimed:undefined,optedOut:true,dismissedUntil:Date.parse(stateRef.current.ends_at)});return;}
   commit({...stateRef.current,claimed:undefined,offerEmail:undefined,optedOut:true});
   setSavedOffer(null);
   checkedSharedOffer(null);
   saveSharedOfferCode(null);
   clearOfferLink();
  }catch(cause){setError(cause.message);}finally{setBusy(false);}
 }
 function reopen(options={}){
  const mayOpen=welcome?(options.useCode?canEnterCode:welcomeAvailable):eligible;
  if(!mayOpen||guard.current?.suppressed||(!guard.current&&pendingCheckout())||modalForbidden.current||document.querySelector('[aria-modal="true"],dialog[open]'))return false;
  if(welcome){
   setKit(options.kit);setUseCode(options.useCode===true);setCode('');setRecoveryNotice('');
   setEmail(options.email ?? promo?.email ?? '');setConsent(false);
  }
  setError('');setOpen(true);
  return true;
 }
 function retryOffer(){
  if(!sharedOffer?.retryable)return;
  checkedSharedOffer(null);
  void refreshVisit();
 }
 const value={promo,eligible,welcome,welcomeAvailable,publicWelcomeAvailable,canEnterCode,offerControlsBlocked,sharedOffer,retryOffer,submitClaim,setCheckoutGuard,reopen,remove,error};
 return <Context.Provider value={enabled?value:EMPTY}>{children}
  {!welcome&&enabled&&eligible&&!suppressed&&!modalSuppressed&&!pendingWithoutGuard&&!open&&!state.claimed&&Boolean(state.dismissedUntil)&&<button type="button" className="meta-promo-reopen" onClick={value.reopen}>Your 10% invitation</button>}
  {open&&(welcome||eligible)&&(!suppressed||busy)&&!modalSuppressed&&!pendingWithoutGuard&&<div className="meta-promo-overlay" onClick={e=>{if(e.target===e.currentTarget&&!busy)close();}}>
   <section ref={dialog} className={welcome?'meta-promo-dialog ph-no-capture':'meta-promo-dialog'} role="dialog" aria-modal="true" aria-labelledby="meta-promo-title">
    <div className="meta-promo-close-wrap"><button type="button" className="meta-promo-close" aria-label="Close invitation" disabled={busy} onClick={close}>×</button></div>
    <div className="meta-promo-photo"><img src="/products/kit/holding-box@600.webp" alt="Opening the SOLUM ritual kit"/><span>SOLUM<br/><small>Your body. Done right.</small></span></div>
    <div className="meta-promo-content">
     <p className="meta-promo-eyebrow" id="meta-promo-title">{welcome?'Your SOLUM welcome.':'Your Black Friday invitation.'}</p>
     <PromoAvailability />
     {promo?.valid?<><h2>{promo.discount_percent}% applied.</h2><p>Your code</p><PromoCode code={promo.code}/>{!promo.shared&&<p>Use {promo.email} at checkout.</p>}
      {welcome&&!promo.shared&&state.claimed?.email_delivery==='sent'&&<p role="status">We’ve emailed a copy of your code.</p>}
      {welcome&&!promo.shared&&state.claimed?.email_delivery==='failed'&&<p role="status">Your offer is ready. Copy the code above to keep it handy.</p>}
      <button type="button" className="meta-promo-submit" onClick={close}>{welcome&&location.pathname==='/buy'?'Continue to checkout':'Continue shopping'}</button></>:<>
      <h2>{useCode?'Apply a discount code':<><span>10% off</span> {welcome?'your order.':'your entire order.'}</>}</h2>
      {(!useCode||personalCode||recoveryNotice)&&<p className="meta-promo-intro" role={recoveryNotice?'status':undefined}>{welcome?(recoveryNotice||(personalCode?'Use the email address you used to claim your personal code.':'Enter your email to get your 10% code. Your discount won’t depend on email delivery.')) : <>A daily ritual. A weekly reset.<br/>Yours for a little less.</>}</p>}
      <form onSubmit={claim}>
       {needsEmail&&<>
        <label className="meta-promo-label" htmlFor="meta-promo-email">Email address</label>
        <input ref={emailInput} id="meta-promo-email" type="email" autoComplete="email" inputMode="email" required value={email} onChange={e=>setEmail(e.target.value)} disabled={busy}/>
       </>}
       {useCode ? <><label className="meta-promo-label" htmlFor="welcome-code">Discount code</label><input ref={codeInput} id="welcome-code" type="text" autoComplete="off" required value={code} onChange={e=>setCode(e.target.value)} disabled={busy}/></>
        : <label className="meta-promo-consent"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)} disabled={busy}/><span>{META_PROMO_CONSENT} <small>(optional)</small></span></label>}
       {error&&<p role="alert" className="meta-promo-error">{error}</p>}
       <button className="meta-promo-submit" disabled={busy}>{busy?'Checking your invitation…':useCode?'Apply my code':welcome?'Claim my welcome offer':'Unlock my 10%'}</button>
      </form>
      <p className="meta-promo-fine">New and existing customers welcome. {welcome?'Discounts apply to products.':'Free UK delivery included.'} <a href="/privacy">Privacy</a></p>
     </>}
    </div>
   </section>
  </div>}
 </Context.Provider>;
}
export function MetaPromoSummary({order}){
 if(!order?.promo)return null;
 return <div className="meta-promo-saving" data-testid="meta-promo-summary"><span>Subtotal <s>£{(order.subtotalPence/100).toFixed(2)}</s></span><strong>{order.promo.discount_percent}% applied · You save £{(order.discountPence/100).toFixed(2)}</strong></div>;
}
export function PromoAvailability(){
 if(welcome)return null;
 return <p className="meta-promo-availability"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg><span>Limited Black Friday offer. Ends 30 November, 11:59pm UK, while kits last.</span></p>;
}
