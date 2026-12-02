# LANDLINK UGANDA

LANDLINK UGANDA is a Ugandan land marketplace. Cloudflare serves the website files, while Supabase provides authentication, the database and property-photo storage.

## Architecture

- **Cloudflare Workers static assets:** website hosting only.
- **Supabase Auth:** broker and administrator sign-in and broker registration.
- **Supabase Database:** profiles, brokers, properties, customers and enquiries.
- **Supabase Storage:** photos in the existing public `property-images` bucket.
- **Supabase Row Level Security:** protects customer, broker and administrator data.

The application does not use a Cloudflare Worker API, D1 or R2. The Supabase publishable key in `public/supabase-client.js` is designed for browser use. The service-role key is never placed in website code.

## Marketplace features

- Customers browse approved properties and send enquiries.
- Broker applicants create accounts and wait for owner/admin approval.
- Approved brokers submit listings and upload up to eight JPG, PNG or WebP photos (8 MB each).
- Administrators approve/reject brokers and properties, edit listings, mark properties sold, delete listings and manage enquiries.
- The owner creates and deactivates administrators through a protected Supabase Edge Function.

## Existing Supabase project

The website is connected to the existing LANDLINK Supabase project. Existing tables and the `property-images` bucket are reused; no existing records are cleared.

The existing administrator account was promoted to the LANDLINK owner role. A database trigger creates a pending broker application when someone signs up as a broker.

The `landlink-admin-users` Edge Function is deployed with JWT verification enabled. It uses the server-side service-role key within Supabase and does not expose that key to the browser.

## Deploy through Cloudflare dashboard

1. Open **Workers & Pages** in the Cloudflare dashboard.
2. Select **Create application**, then choose **GitHub** and connect your GitHub account if asked.
3. Select `ssegawaarnold60-cyber/landlink-uganda-website` and the `main` branch.
4. Use the repository root as the project directory. Leave the build command empty; use the default deploy command `npx wrangler deploy`.
5. Make sure the Worker name is `landlink-uganda`, matching `wrangler.jsonc`, then select **Save and Deploy**.

For an existing Worker, open it in Workers & Pages and use **Settings → Builds → Connect** to link the same repository and `main` branch.

## Security notes

- Never put a Supabase service-role key in `public/`, GitHub or browser code.
- Use a strong password for the owner account.
- Property approval is not proof of title or ownership. Buyers should independently verify documents, boundaries and ownership before paying.
- Add a privacy notice, rate limiting/anti-spam protection and a tested account recovery process before a high-traffic public launch.
