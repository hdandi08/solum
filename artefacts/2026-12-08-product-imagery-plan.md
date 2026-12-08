# Product imagery implementation plan

1. Add regression coverage for original-photo curation, the crawlable product library, four-card preview, gallery markup and metadata. Observe the missing-feature failures.
2. Create a shared photography manifest and image-led cards. Implement /products and the concise homepage preview; link navigation/footer. Keep all nine item links in the library HTML.
3. Build the detail gallery with real thumbnails, zoom, keyboard/focus handling and an optional film. Show concise usage and kit membership using existing data. Reuse image curation in schema and generate the image sitemap.
4. Integrate the latest remote guided storefront, preserving its question, welcome-offer and checkout flow. Apply the same visible product imagery to the real guided landing, Products screen and kit disclosures. Preserve the old local prototype.
5. Run unit/build/lint checks and focused browser checks at 320px, 390px and desktop, including prerendered HTML without JavaScript. Independently review the final change. Commit only this feature, publish to dev, verify public HTML/assets and provide preview links. Leave master/prod unchanged.
