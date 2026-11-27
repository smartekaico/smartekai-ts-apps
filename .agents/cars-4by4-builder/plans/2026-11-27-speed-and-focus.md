# Speed and focus — Implementation Plan

> For agentic workers: use superpowers:executing-plans. Steps use `- [ ]`.
> Order: **before** the blog plan (`2026-11-09-blog.md`) and before any new
> catalogue work. The Amazon plan (`2026-11-13-amazon-only.md`) can continue
> in parallel; it touches the links CSV only.

**Why (audit 2026-11-27):**

1. **Images are the slowest thing on the site.** Every image is the
   full-size original straight from Neon Object Storage in Frankfurt, with
   `Cache-Control: no-cache`: a part illustration is ~527 KB (5.6 s), the
   home hero ~581 KB (6.8 s). Home loads ~21 of them (~12 MB), the parts step
   ~20 (~10 MB). In a headless browser both pages still showed empty cards
   after 15 s.
2. **No analytics.** Only Buy clicks are recorded (`outbound_clicks`).
3. **The 3D view is paused.** Only the Tacoma has a realistic model; the
   code-built model for the other six looks like a toy. It costs every
   visitor ~240 KB gzipped of JS and takes the desktop side column on step 2.
   Decision (user, 2026-11-27): stop new 3D work, stop showing the
   code-built model, keep the Tacoma model as an opt-in "View in 3D".
4. **Visitors can't tell which parts they can buy** until step 3.

Out of scope: new parts ("Essentials"), vehicle hub pages, the blog,
Amazon.ae, any Gemini call, any schema change.

## Ground rules

- Branch `feat/cars-speed-focus` from `main`, in your own worktree. Never
  commit to `main`; merging and deploying need the user's OK.
- Gate: `npx turbo run type-check lint build --filter=cars-4by4-builder...`
  and `npx wrangler deploy --dry-run --outdir /tmp/cars-dry` (record the
  bundle size before and after).
- **Ask first:** writing to production storage (step 1b), deploy.
- Workers **Free**: the image route must stream, never buffer or transform
  bytes in the Worker. Measure its CPU with `wrangler tail` after deploy.
- Real browser check at 1440 px and at phone width. Use device emulation
  (DevTools or a CDP script), not `--window-size=390`: desktop Chrome cannot
  make a window narrower than ~500 px, so that screenshot looks cut off.

## Files

- Create `apps/cars-4by4-builder/scripts/image-variants.ts` + script `images:variants`.
- Create `apps/cars-4by4-builder/src/routes/img/$.ts` (image route).
- `apps/cars-4by4-builder/src/server/images.ts`: URL helpers.
- `apps/cars-4by4-builder/src/lib/builds.ts`: return variant URLs.
- Image callers: `PartImage.tsx`, `BuildCard.tsx`, `BeforeAfterSlider.tsx`,
  `PopularBuilds.tsx`, `VehiclePicker.tsx`, `PartsListStep.tsx`,
  `routes/builds/$slug_.report.tsx`, `ReviewStep.tsx`, `routes/projects.tsx`.
- `BuildPreview3D.tsx`, `routes/build.tsx`, `PartsListStep.tsx`: 3D changes.
- `PartCard.tsx`, `routes/build.tsx`: Buy badge and ordering.
- `routes/__root.tsx`, `wrangler.jsonc`: analytics beacon.
- `src/lib/admin.ts`, `routes/admin.tsx`: clicks summary.

## Steps

### 1. Small, cached images

**a) Variants script** (`scripts/image-variants.ts`, run locally, not in
the Worker):

- [ ] Add `sharp` as a **devDependency** of `cars-4by4-builder` (scripts
  only; it must not end up in the Worker bundle: check the dry-run output).
- [ ] For every public image key in use (`vehicles.stock_image_key`,
  completed curated `builds.render_key`, `parts.image_url` starting with
  `parts/`), read the original from `BUCKETS.renders`, write WebP at widths
  **480, 960, 1600** (never upscale; quality ~75), and upload to
  `v/<width>/<original key without extension>.webp`.
- [ ] Cache-Control on variants: `public, max-age=86400, stale-while-revalidate=604800`.
- [ ] Args: optional keys; default = all in use; `--dry-run` lists what it
  would write with sizes. Log original → variant bytes per key.
- [ ] `package.json`: `"images:variants": "tsx --env-file=../../.env.local scripts/image-variants.ts"`.
  Add it to AGENTS.md's per-app extras (writes production storage → ask).
- [ ] `stock:generate`, `gallery:render` and `parts:images` call the
  variant function for the key they just wrote, so new images get variants.
- [ ] Commit `feat(cars): WebP image variants script`.

**b) Generate (ask first):** run `--dry-run`, show the user the key count and
total size, then run for real. Expect ~25 KB–120 KB per variant.

**c) Same-origin, edge-cached image route** `GET /img/<width>/<key>`:

- [ ] Allow only widths 480/960/1600 and keys under `stock/`, `renders/`,
  `parts/` with a safe charset (`[a-z0-9/_.-]`, no `..`). Anything else 404.
- [ ] `fetch(getPublicUrl(BUCKETS.renders, "v/<w>/<key>.webp"), { cf: { cacheEverything: true, cacheTtl: 604800 } })`.
  If 404, fall back to the original key the same way (images made before a
  variant exists still show). Stream the body through; set
  `Content-Type` from the upstream, `Cache-Control: public, max-age=86400, stale-while-revalidate=604800`,
  `X-Content-Type-Options: nosniff`.
- [ ] Never call `getObjectBytes` here (it buffers the whole object).
- [ ] The route runs before auth/session work: no DB, no cookies.
- [ ] Commit `feat(cars): edge-cached image route`.

**d) Use it everywhere:**

- [ ] `server/images.ts`: `imageUrl(key, width)` → `/img/<width>/<key>` and
  `imageSrcSet(key)` → `"/img/480/<key> 480w, /img/960/<key> 960w, /img/1600/<key> 1600w"`.
  Keep `publicImageUrl` only for places that need the full original
  (OG image meta, the report's full-size link).
- [ ] `builds.ts`: alongside each URL it returns today, return the **key**
  (or a `{ src, srcSet }` pair) so components can build `srcset`. Keep
  `og:image` on the 1600 variant (absolute URL, `PUBLIC_SITE_URL`).
- [ ] Every `<img>` listed in Files: `src` = 960 variant, `srcSet`, a
  `sizes` that fits its layout (cards ~`(min-width: 1024px) 33vw, 100vw`;
  part cards `(min-width: 1024px) 22vw, 50vw`), `loading="lazy"` except the
  home hero and the parts-list photo (`fetchpriority="high"`), and
  `decoding="async"`. Keep `width`/`height` or the existing `aspect-video`
  box so nothing shifts.
- [ ] User uploads (`PhotoDropzone`, signed URLs) are unchanged.
- [ ] Commit `perf(cars): serve WebP variants with srcset`.

**Verify:**

- [ ] Local: every page shows images; a key with no variant falls back to
  the original; `/img/999/x`, `/img/480/../secret` and `/img/480/uploads/x`
  return 404.
- [ ] After deploy: second request for an image shows `cf-cache-status: HIT`;
  record total image bytes on `/` and `/build?vehicle=lc300&step=parts` at
  phone width, before vs after (target: under 1.5 MB each on first load).
- [ ] `wrangler tail`: `/img/*` CPU ≤ 2 ms typical.

### 2. Step back from the 3D view

- [ ] `BuildPreview3D`: render only when `hasRealModel(vehicleId)` (today:
  Tacoma). Otherwise render nothing.
- [ ] Even for the Tacoma, load nothing until the visitor presses a
  **"View in 3D"** button (outline button, under the photo). After the press,
  load the chunk and the GLB as today. Remove the automatic desktop mount in
  `build.tsx` and in `PartsListStep.tsx` (and the `wide` media query there
  if nothing else uses it).
- [ ] **Step 2 side column (desktop)**: show the closest-preset photo with its
  label, the same as step 3. Move `closestPreset` + the exact-match/label
  logic from `PartsListStep.tsx` into a small shared helper or component
  (`BuildPhoto`) used by both steps. Updates as parts are ticked; no new
  request (presets are already in the loader data). Phone: unchanged except
  the "Show preview" button becomes "View in 3D" for the Tacoma only.
- [ ] Keep all `preview3d/*` code and the Tacoma credit in the footer; show
  the credit only when the 3D view was opened, or keep it static if simpler.
  Do **not** delete the code-built model files in this plan.
- [ ] Count presses: send one beacon event (see step 3) named
  `view-3d` with the vehicle id, if the beacon supports custom events;
  otherwise skip counting and note it.
- [ ] Verify the 3D chunk is **not** requested on `/build` until the button is
  pressed (DevTools Network), and that non-Tacoma vehicles show no button.
- [ ] Commit `feat(cars): build photo on step 2, 3D view on request (Tacoma only)`.

### 3. Analytics

- [ ] **User:** Cloudflare dashboard → Analytics & Logs → Web Analytics → Add
  site `overlander.smartekai.com`. If automatic setup is offered for the
  zone, use it and skip the code step. Otherwise copy the site token.
- [ ] If manual: `CF_BEACON_TOKEN` in `wrangler.jsonc` `vars` (not secret);
  `__root.tsx` adds
  `<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token":"…"}'>`
  only when the var is set (so local dev and the branch send nothing).
- [ ] `/admin`: a "Buy clicks, last 30 days" table from `outbound_clicks`:
  per part (and store), count, plus total per day for the last 14 days. One
  aggregate query each, admin-only like the rest of the page.
- [ ] Commit `feat(cars): web analytics and buy-click summary`.

### 4. Show which parts are buyable on step 2

- [ ] `PartCard`: when `part.store` is set, a small chip under the price,
  "On Amazon" (use the existing store label from `src/lib/store.ts`, so a
  future Amazon.ae link reads correctly).
- [ ] Inside each category (and in "All"), list buyable parts first; keep the
  current order otherwise (stable sort).
- [ ] `PopularBuilds` card: nothing new (keep it clean).
- [ ] Commit `feat(cars): buyable parts marked and listed first`.

### 5. Ship (ask first)

- [ ] Gate; dry-run bundle size before/after.
- [ ] Ask to merge and deploy. After deploy: the checks in step 1 Verify,
  `/build?vehicle=tacoma-3g&step=parts` (button, no auto 3D),
  `/build?vehicle=lc300&step=parts` (photo column, no 3D), analytics shows
  page views within an hour, `wrangler tail` CPU for `/`, `/build`, `/img/*`.
- [ ] Log `.agents/logs/2026-11-27-cars-speed-focus.md` (bytes before/after,
  CPU, bundle sizes); current-work line in `plans/active.md`.

## Done when

Home and the parts step load under ~1.5 MB of images at phone width with
edge-cached WebP; no 3D code loads unless a Tacoma visitor asks for it; the
step 2 side column shows a build photo; buyable parts are marked and come
first; page views and Buy clicks are visible to the owner.

## Next (separate plans, after this ships)

1. **Essentials**: universal $30–$300 parts sold on Amazon.com and
   Amazon.ae (recovery boards, tyre deflator, compressor, recovery kit,
   jump starter, 12 V fridge).
2. **Vehicle hub pages** `/trucks/<vehicle>` + a `/builds` index for search.
3. Blog (`2026-11-09-blog.md`).
4. Revisit 3D only if `view-3d` presses justify it.
