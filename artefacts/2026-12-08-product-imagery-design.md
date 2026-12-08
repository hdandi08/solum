# Product imagery and discovery

Approved direction: four large product previews in the short experience, a dedicated page for all nine products, and image-led detail pages using original photographs. Product images, copy and real links must be available in delivered HTML without completing questions.

Use the existing React site, product records, prerenderer and original WebP assets. Curate photograph roles explicitly: actual product or visible tool first, labelled packaging and in-use views after. Do not infer image content from filenames; 02/use-2 is a clay close-up and must not represent the mitt. No generated assets, new claims, individual-product purchasing, checkout changes or production deployment.

The homepage preview links to /products. That page shows the complete kit photograph, daily and weekly groups, and all nine product cards with numbers, short descriptions and direct detail links. Detail pages lead with a photo gallery and visible thumbnail controls, offer accessible zoom, keep film as an optional supporting view, and explain kit membership. The product library is linked from navigation and footer.

The guided prototype receives the same curated product previews and a direct library link. Its product views show multiple real photographs. It remains a prototype; the published product library and detail pages carry the crawlable content.

Preserve existing product URLs and their canonical metadata. Add /products to client/server routing, prerendering, sitemap and CollectionPage metadata. Share curated image URLs between UI, Product structured data and an image sitemap. Verify generated HTML and public delivery rules, mobile/desktop layout, keyboard gallery interaction, zoom focus/close, and disabled-JavaScript discovery.
