# Boutique Beauty Retail

Boutique Beauty Retail is a responsive React storefront built with TypeScript, Vite, and Tailwind CSS. It provides a product catalogue, category filtering, search, sorting, pagination, customer sign-in and registration, a customer basket, and newsletter signup. The frontend calls the separate Spring Boot API; it does not process payments or arrange shipping.

## Requirements

- Node.js 18 or newer and npm
- The separate BeautyStore Backend API for live catalogue, account, basket, and newsletter data

## Run locally

Install dependencies and start the Vite development server:

```sh
npm install
npm run dev
```

Open the local URL printed by Vite (normally `http://localhost:5173`). The API client defaults to `http://localhost:8080/api`.

Create a `.env.local` file in the project root with the local API URL and your Supabase project URL and **publishable/anon key**:

```env
VITE_API_BASE_URL=http://localhost:8080/api
VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_ANON_KEY=your-supabase-publishable-or-anon-key
```

Get the Supabase URL and publishable/anon key from the Supabase project settings. The frontend uses Supabase Auth for registration, sign-in, session refresh, and sign-out; it sends the current access token to protected API endpoints. Never use a Supabase secret or service-role key in frontend variables. Vite reads environment variables when the dev server starts, so restart it after changing them.

Start and configure the backend separately by following its README. It needs PostgreSQL, and the catalog must contain active categories and products with inventory. The backend must allow the frontend origin through its CORS configuration. For local development, the backend allows `http://localhost:5173` by default.

## Build

```sh
npm run build
npm run preview
```

The production build is written to `dist/`.

## Deploy on Netlify

Connect this repository to Netlify and use:

- Build command: `npm run build`
- Publish directory: `dist`
- Environment variables: `VITE_API_BASE_URL` set to the deployed backend URL, including `/api`, plus `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` for the same Supabase project

After deployment, add `https://boutiquebeautyretail.com` to the backend's allowed CORS origins. The frontend's local API default is for development only; a deployed site cannot use the visitor's `localhost` backend.


## Current scope

- Catalogue, category, search, sort, and pagination data come from the backend API.
- Registration, sign-in, session refresh, and sign-out use Supabase Auth. The application API provisions the customer profile on the first authenticated request.
- Basket operations require a signed-in customer and use product variant IDs.
- Newsletter signups are saved by the backend; no email campaign is sent.
- Checkout is a placeholder. No payment provider, shipping provider, or customer order history is connected.

The ADMIN studio includes a catalogue import for UTF-8 CSV and Excel `.xlsx` files, up to 500 products. The Beauty Store template uses this header order: `Slug,name,description,brand,category,price,stock,weight_grams,badge,featured,image_url,image_alt`. Keep category in this single column; its value may be an active category slug, name, or database ID. Use the slug in spreadsheets because it stays stable across environments. The admin screen fetches active category IDs, names, and slugs from `GET /api/catalog/categories`. The seven categories added by backend migration V8 appear after backend commit `0ae6ec8` is deployed and Flyway runs. Imported rows are posted to `POST /api/admin/products/import` with the signed-in admin token; no separate `categoryId` field is sent. `image_url` and `image_alt` are sent together; the results table displays per-row errors, generated numeric SKU/product ID, and the backend-returned cloud image URL. Product and variant create requests also omit SKU; the backend assigns a random 12-digit SKU and returns it. Backend image storage credentials stay server-side. See the backend README's “Staff catalogue CSV import” section for request/response details and deployment configuration.

## Useful scripts

- `npm run dev` — start the local development server
- `npm run build` — type-check and create a production build
- `npm run preview` — serve the production build locally
- `npm test` — test CSV and Excel worksheet parsing, import result merging, and endpoint submission
