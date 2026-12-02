# LANDLINK UGANDA

A Ugandan land marketplace. The existing blue-and-white website is retained and served as static assets by a Cloudflare Worker.

## Architecture
- Cloudflare Workers: API and application routing (src/worker.js)
- Cloudflare D1: users, broker approvals, properties, inquiries, sessions and audit log (schema.sql)
- Cloudflare R2: property photographs
- Static website: public/

## Features implemented
- Public live property listings and filters
- Customer enquiries stored against the selected property
- Broker applications with pending approval
- Approved broker sign-in and property submission with up to 8 images
- Administrator dashboard, broker approvals, listing approval/rejection/publication, marking sold, deletion and inquiry status updates
- Owner-only creation of additional administrator accounts
- PBKDF2-SHA256 password hashing, hashed random session tokens, HttpOnly/Secure/SameSite cookies
- Basic audit log

## One-time Cloudflare setup
1. Create a D1 database named landlink-uganda-db and an R2 bucket named landlink-uganda-images.
2. Replace PASTE_YOUR_D1_DATABASE_ID_HERE in wrangler.jsonc with the D1 database ID from Cloudflare.
3. At the repository root run:
   npx wrangler d1 execute landlink-uganda-db --remote --file=./schema.sql
   npx wrangler secret put BOOTSTRAP_KEY
   Enter a long random setup key when prompted and keep it private.
4. Deploy with npx wrangler deploy.
5. Open /login.html and use the one-time owner setup form with the BOOTSTRAP_KEY. Create the owner account and then sign in. The endpoint refuses to create another owner once one exists.
6. Confirm Worker bindings DB (D1), IMAGES (R2), and ASSETS (static assets) match wrangler.jsonc.

## Security and launch notes
- Never put BOOTSTRAP_KEY in frontend code or commit it.
- Use strong unique passwords of at least 12 characters. Owner creates administrators from the dashboard.
- Add rate limiting/Turnstile and a password-reset process before a high-traffic public launch.
- Property approval is not title verification. Customers should independently verify ownership and boundaries before paying.
- Add a privacy notice and retention policy before collecting real customer information.
- Test in a Cloudflare preview environment before connecting production traffic.

## Local development
Install Wrangler with npm install --save-dev wrangler, then run npx wrangler dev.