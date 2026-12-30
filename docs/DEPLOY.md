# Deploying the public demo (Vercel)

Status: **prepared, not yet deployed** (2026-12-23). It is a static SPA —
no backend, no env vars, no secrets. Data stays in each visitor's IndexedDB.

## One-time setup

1. Vercel dashboard → **Add New → Project** → import `SachinSaiTej/artimus`.
2. **Root directory:** repository root (leave default). Framework preset: *Other*.
3. Build settings come from `vercel.json` — do not override:
   - install `npm install` · build `npm run build` · output `apps/web/dist`
   - Node `22.x` (from root `package.json` `engines`)
4. Deploy. Production branch = `main`; every merge to `main` redeploys,
   every other pushed branch gets a preview URL.
5. Add the production URL to `README.md` (top, under the motto).

## Verify after deploy

- [ ] `/` loads the dashboard; **Load sample** opens the e-commerce architecture.
- [ ] Hard-refresh on a deep link (`/#/…`) still loads (SPA rewrite).
- [ ] Run a simulation and inject a fault — overlay + results render.
- [ ] Response headers include `X-Content-Type-Options`, `X-Frame-Options`,
      `Referrer-Policy`, `Permissions-Policy`; `/assets/*` is `immutable`.
- [ ] No console errors.

## Known

- The editor and other heavy parts load on demand; sizes are in `docs/performance/PERFORMANCE_BASELINE.md`.
- When the FastAPI backend lands, it deploys separately (Docker);
  the SPA reads its URL from a `VITE_API_BASE_URL` build-time env var.
