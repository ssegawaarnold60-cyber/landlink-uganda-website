# LANDLINK UGANDA

LANDLINK UGANDA is a Ugandan land marketplace. The website is hosted as static files on Cloudflare. Supabase provides authentication, the database and property-photo storage.

## Simple architecture

- **Cloudflare Workers static assets:** serves the website in `public/` only.
- **Supabase Auth:** broker and administrator sign-in and broker registration.
- **Supabase Database:** profiles, brokers, properties, customers and enquiries.
- **Supabase Storage:** property photos in the existing public `property-images` bucket.
- **Supabase Row Level Security (RLS):** protects customer, broker and administrator data.

There is no application API running on Cloudflare, no D1 dependency and no R2 dependency. The Supabase publishable key in `public/supabase-client.js` is designed for browser use; database permissions are enforced by RLS. The Supabase service-role key is never placed in website code.

## Marketplace features

- Public customers can browse approved properties and send enquiries.
- Broker applicants create an account and wait for owner/admin approval.
- Approved brokers can submit properties and upload up to eight JPG, PNG or WebP photos (8 MB each).
- Administrators can approve/reject brokers and properties, edit listings, mark properties sold, delete listings and manage enquiries.
- The owner can create and deactivate administrator accounts through a protected Supabase Edge Function.

## Existing data and setup

The existing LANDLINK Supabase project is configured in `public/supabase-client.js`. Existing public tables and the `property-images` bucket are reused; this project does not recreate or clear them.

The existing administrator account was promoted to the LANDLINK owner role. New broker accounts are created through Supabase Auth; a database trigger creates their pending broker application.

The `landlink-admin-users` Edge Function is deployed with JWT verification enabled. It uses the Supabase server-side service-role secret from the Edge Function environment and never exposes that key to the browser.

## Deploy the website

1. Install Node.js and Git, then download this repository.
2. In the project folder run `npm install`.
3. Run `npx wrangler login` once to connect your Cloudflare account.
4. Run `npx wrangler deploy` to publish the static website.
5. Open the Cloudflare URL and test public browsing, broker signup, owner login and the admin dashboard.

For local preview, run `npm run dev`.

## Security notes

- Never put a Supabase service-role key in `public/`, GitHub or browser code.
- Keep the owner email protected and use a strong password.
- Property approval is not proof of title or ownership. Buyers should independently verify documents, boundaries and ownership before paying.
- Add a privacy notice, rate limiting/anti-spam protection and a tested account recovery process before a high-traffic public launch.
