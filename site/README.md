# Vaskmedmeg site (`/site`)

Public website for **Vaskmedmeg**. It is built as a storefront and content hub
in the same visual language as the current Shopify site: mint announcement
bars, navy text, simple product cards, free resources, blog posts, about/contact
content and a section that promotes the mobile app.

The Flutter app is not edited from this package. The app promo on the site uses
existing public screenshots and the local `PhoneMockup` component only.

## Editing content

Most visible copy and storefront data lives in [`src/content.js`](./src/content.js):

- company, contact and navigation text
- hero and featured product
- product cards
- free resources
- blog cards
- app promo copy
- about/contact/ecosystem sections

Styling lives in [`src/styles/index.css`](./src/styles/index.css). The page
composition is in [`src/App.jsx`](./src/App.jsx).

## Local development

```bash
cd site
npm install
npm run dev
```

## Build

```bash
npm run build
```

The build outputs to `site/dist`.
