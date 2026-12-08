import {useEffect,useRef,useState} from 'react';
import {productPhotography} from '../data/productPhotography.js';
import './ProductGallery.css';

export default function ProductGallery({product,images:providedImages,label,film}){
 const images=providedImages??productPhotography(product).images;
 const [active,setActive]=useState(0),dialog=useRef(null),opener=useRef(null);
 const name=label??product?.name??'SOLUM kit';
 const photo=images[active]??images[0],showFilm=Boolean(film&&active===images.length);
 useEffect(()=>{
  const key=e=>{if(!dialog.current?.open)return;if(e.key==='ArrowRight'){e.preventDefault();setActive(index=>(index+1)%images.length);}if(e.key==='ArrowLeft'){e.preventDefault();setActive(index=>(index-1+images.length)%images.length);}};
  document.addEventListener('keydown',key);return()=>document.removeEventListener('keydown',key);
 },[images.length]);
 if(!images.length)return null;
 function enlarge(event){
  if(event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
  event.preventDefault();opener.current=event.currentTarget;dialog.current.showModal();
 }
 return <div className="product-gallery" aria-label={`${name} photographs`}>
  <div className="product-gallery-main">
   {showFilm?<video key={product?.slug} controls playsInline preload="metadata" poster={product?.media?.poster??images[0].src}><source src={film.webm} type="video/webm"/><source src={film.mp4} type="video/mp4"/></video>:
    <a className="product-gallery-enlarge" ref={opener} href={photo.src} aria-label={`Enlarge ${name} photo: ${photo.label}`} onClick={enlarge}>
     <img src={photo.src} alt={photo.alt} width="1200" height="1500" fetchPriority="high" decoding="async"/>
     <span className="product-gallery-zoom" aria-hidden="true">Enlarge <span>↗</span></span>
    </a>}
  </div>
  <div className="product-gallery-thumbnails" role="group" aria-label={`${name} views`}>
   {images.map((image,index)=><button type="button" key={image.src} aria-label={`View photo: ${image.label}`} aria-pressed={active===index} onClick={()=>setActive(index)}>
    <img src={image.src} alt="" width="120" height="150" loading="lazy" decoding="async"/><span>{image.label}</span>
   </button>)}
   {film&&<button type="button" className="product-gallery-film" aria-label={`Watch ${name} film`} aria-pressed={showFilm} onClick={()=>setActive(images.length)}><span className="product-gallery-play" aria-hidden="true">▷</span><span>Watch in use</span></button>}
  </div>
  <p className="product-gallery-caption" aria-live="polite">{showFilm?'See the product in use.':`${photo.label} · ${active+1} of ${images.length}`}</p>
  <dialog ref={dialog} className="product-gallery-lightbox" aria-label={`${name} enlarged photograph`} onClick={event=>{if(event.target===event.currentTarget)dialog.current.close();}} onClose={()=>opener.current?.focus({preventScroll:true})}>
   <button className="product-gallery-close" type="button" aria-label="Close enlarged photograph" autoFocus onClick={()=>dialog.current.close()}>×</button>
   <figure><img src={photo.src} alt={photo.alt} loading="lazy"/><figcaption>{photo.label} · {active+1} of {images.length}</figcaption></figure>
   {images.length>1&&<div className="product-gallery-lightbox-controls"><button type="button" onClick={()=>setActive(index=>(index-1+images.length)%images.length)} aria-label="Previous photograph">←</button><button type="button" onClick={()=>setActive(index=>(index+1)%images.length)} aria-label="Next photograph">→</button></div>}
  </dialog>
 </div>;
}
