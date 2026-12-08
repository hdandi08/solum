import { Link } from 'react-router-dom';
import { storefrontSectionHref } from '../../lib/guidedLanding.js';
const CSS = `
.rp-cta{background:var(--char);border-top:1px solid var(--lineb);padding:56px 48px;}
.rp-cta-inner{max-width:1400px;margin:0 auto;display:flex;align-items:center;justify-content:space-between;gap:32px;flex-wrap:wrap;}
.rp-cta-title{font-family:'Bebas Neue',sans-serif;font-size:36px;letter-spacing:.06em;color:var(--bone);margin-bottom:8px;}
.rp-cta-sub{font-size:14px;color:var(--stone);font-weight:300;}
.rp-cta-btn{font-family:inherit;font-size:11px;letter-spacing:4px;text-transform:uppercase;background:var(--bone);color:var(--black);border:0;cursor:pointer;padding:16px 36px;text-decoration:none;white-space:nowrap;transition:background .2s;}
.rp-cta-btn:hover{background:#fff;}
@media(max-width:768px){.rp-cta{padding:40px 24px;}.rp-cta-inner{flex-direction:column;align-items:flex-start;}}
`;

export default function RitualShopCTA({ onShop } = {}) {
  return (
    <>
      <style>{CSS}</style>
      <div className="rp-cta">
        <div className="rp-cta-inner">
          <div>
            <div className="rp-cta-title">Get the ritual.</div>
            <div className="rp-cta-sub">Every product above ships together in the RITUAL kit.</div>
          </div>
          {onShop
            ? <button type="button" className="rp-cta-btn" onClick={onShop}>Shop the kit</button>
            : <Link to={storefrontSectionHref('#kits')} className="rp-cta-btn">Shop the kit</Link>}
        </div>
      </div>
    </>
  );
}
