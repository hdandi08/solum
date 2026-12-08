import {getPageImages,PUBLIC_PATHS,SITE_ORIGIN} from '../src/seo/metadata.js';
const xml=value=>String(value).replace(/[<>&"']/g,char=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&apos;'}[char]));
export function renderSitemap(){
 return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${PUBLIC_PATHS.map(path=>`  <url><loc>${xml(`${SITE_ORIGIN}${path}`)}</loc>${getPageImages(path).map(src=>`<image:image><image:loc>${xml(src)}</image:loc></image:image>`).join('')}</url>`).join('\n')}\n</urlset>\n`;
}
