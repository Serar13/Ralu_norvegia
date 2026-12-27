# Vaskmedmeg admin dashboard (`/webadmin`)

Internal dashboard for Vaskmedmeg. It manages the shop catalogue, incoming
orders, shop statistics, app users, weekly task templates and room templates.
Built with **React + Vite + React Router** and **Firebase Auth + Firestore**.

Deployed to the Firebase Hosting target **`webadmin`** →
`https://ralunorvegia-admin.web.app`.

## Features

| Page | Route | What it does |
|------|-------|--------------|
| **Login** | `/login` | Firebase email/password sign-in |
| **Shop oversikt** | `/` | Revenue, orders, active products, low stock, events and bestsellers |
| **Produkter** | `/products` | Add/edit/delete products, prices, images, stock, badges, categories and seed the current Vaskmedmeg products |
| **Ordre** | `/orders` | View incoming site orders and update fulfilment status |
| **App oversikt** | `/app` | App totals: users, admins, streak days and template tasks |
| **Brukere** (Users) | `/users` | Lists every `users/{uid}` — name, role, streak, points, created date, with search |
| **Ukesmaler** (Task Templates) | `/templates` | Edit `weeklyTasks/{uke}/days/{day}` for Uke 1–4 — add/edit/delete rooms & chores |
| **Rom** (Rooms) | `/rooms` | Manage default room/location templates (`rooms` collection) + one-click seed |

## Admin authentication & route protection

- `src/context/AuthContext.jsx` wraps the app, tracks the Firebase Auth user and
  loads their `users/{uid}` document.
- `resolveIsAdmin()` grants access when the profile has `role === 'admin'`
  (or `superadmin`), or a boolean `isAdmin`/`admin` field.
- `src/components/ProtectedRoute.jsx` gates every dashboard route: it shows a
  loader while resolving, redirects to `/login` when signed out, and shows an
  "access denied" screen for signed-in non-admins.

> For the dashboard to work, Firestore rules must allow admins to manage
> `shopProducts`, `shopOrders`, `shopEvents`, `users`, `weeklyTasks` and
> `rooms`. The repo-root [`firestore.rules`](../firestore.rules) contains that
> setup.

## Structure

```
webadmin/
├─ index.html            # noindex; loads Kanit
├─ vite.config.js        # build → dist/, react/firebase vendor chunks
├─ .env.example
├─ public/favicon.svg
└─ src/
   ├─ main.jsx           # Router + AuthProvider
   ├─ App.jsx            # <Routes> definition
   ├─ firebase.js        # exports app / auth / db
   ├─ context/AuthContext.jsx
   ├─ components/  Layout.jsx  ProtectedRoute.jsx  Icons.jsx
   ├─ pages/       Login  ShopDashboard  Products  Orders
   │               Dashboard  Users  TaskTemplates  Rooms  NotFound
   ├─ lib/
   │  ├─ constants.js    # shop defaults + app template constants
   │  └─ api.js          # Firestore data access layer
   └─ styles/index.css   # dashboard design system
```

## Local development

```bash
cd webadmin
cp .env.example .env      # optional — firebase.js falls back to public keys
npm install
npm run dev               # Vite prints the local URL
```

To sign in you need a Firebase Auth account whose `users/{uid}` document has
`role: "admin"` (set it in the Firebase console or the mobile app's DB).

## Build

```bash
npm run build             # outputs to webadmin/dist
npm run preview
```

Deployment is documented in the repo-root [`WEB_DEPLOYMENT.md`](../WEB_DEPLOYMENT.md).
