# MangaManhwa Studio

A creator workspace for drafting manga/manhwa projects, sketching page artwork, and sharing published chapters. Built with Next.js App Router, TypeScript, Tailwind CSS, and Supabase.

## What’s included

- Email/password sign-up, login, email confirmation, and password recovery
- Private creator dashboard with projects, chapters, page scripts, dialogue, and artwork
- Canvas drawing tools, image import, undo/redo, and artwork storage
- Full-screen Android canvas with pen pressure, palm rejection, two-finger pan/zoom/rotation, multi-touch undo/redo, thumb-sized controls, slide-up sheets, and per-user live strokes/cursors
- Chapter publishing and a public, mobile-friendly reader
- Public creator feed with likes and comments
- Reader bookmarks, automatic reading progress, creator profiles, and creator/story search
- Private chapter previews, community reporting/blocking, and community guidelines
- Creator connection requests, private direct messages, and activity notifications
- A no-signup local studio sandbox with debounced IndexedDB autosave for script, canvas blobs, layout, workflow tab, and draggable dialogue bubbles; workflow tabs, undo/redo, export, and sign-in prompts for cloud save or publishing; featured chapters and a vertical reader preview
- An installable, full-bleed adaptive PWA shell with compact bottom navigation on Android portrait, a navigation rail on tablet/landscape, and a three-pane Studio workspace on desktop; Studio chapter/page creation uses immediate optimistic rows with background server persistence
- A dark creative workspace with Studio/Feed mode switching and a floating AI support chat for signed-in members
- Script-only or canvas-only collaborators, private voice/video calls, scheduled chapter releases, and creator process artwork
- In-app customer support requests with admin replies and email contact fallback
- Immediate pending feedback on submissions and route changes
- Admin overview, user search, suspend/reactivate controls, and privacy-limited activity history
- Server actions, Supabase Row Level Security, private storage, and a database publishing rate limit

## Layered creator workspace

The page editor's **Layers & panels** workspace adds a per-page, non-destructive canvas. Install its runtime packages with:

```bash
npm install zustand three
npm install -D @types/three
```

These packages are also recorded in `package.json` and `package-lock.json`; `npm install` is sufficient for a fresh checkout. Dexie is not required: the workspace uses the browser's IndexedDB API directly so drawing history and binary assets stay local without encoding blobs as base64.

The implementation is split into:

```text
components/studio/
  canvas-workspace.tsx   layered drawing, history, panel slicing, and export
  layer-manager.tsx      layer visibility, locking, blend, opacity, and ordering
  three-viewport.tsx     explicitly mounted Three.js viewport and bake action
lib/studio/
  model.ts               document, page, panel, layer, asset, and command types
  store.ts               one Zustand store per active page
  persistence.ts         IndexedDB documents and binary asset stores
```

Each page document contains canvas dimensions/layout, panel regions, ordered layers, binary asset references, command deltas, and a history cursor. Stroke commands keep pressure/tilt samples; image, dialogue-bubble, and panel-split commands keep only their data. The mobile workspace uses per-user undo markers so collaborators' strokes are not removed by another artist's undo. Local drafts are autosaved to IndexedDB, and signed-in page snapshots/layer metadata sync through Supabase.

The state shape is `StudioWorkspaceState { activePageId, pages: Record<string, StudioDocument> }`; each `StudioDocument` contains `{ id, width, height, layout, panels, layers, assets, commands, cursor, revision }`. A page's layer entries contain kind, order (array position), visibility, lock state, opacity, and blend mode. Binary data is keyed separately in IndexedDB and referenced by its asset ID in commands.

The 3D viewport is mounted only after **Edit 3D pose** is selected. It creates one Three.js WebGL renderer, disposes it and forces context loss on close/bake, supports self-contained `.glb` and `.gltf` files, a basic articulated mannequin, camera presets, cel materials/edge outlines, and key/rim lights. A baked reference is stored as a local blob and added as a locked, 30%-opacity layer. For `.gltf` files with external image/buffer references, export a self-contained `.glb` first.

Exports include 2× PNG/JPG, fixed 800×1280 vertical slices, and a single-page PDF through the browser print dialog. Local binary drafts remain in IndexedDB; **Save artwork** still uploads a flattened PNG to the existing Supabase artwork bucket. The editor's simple canvas remains available alongside the layered workspace.

## Supabase setup, step by step

You need a Supabase project before sign-up, saving, or publishing can work.

1. **Create your Supabase project.** Sign in at [supabase.com/dashboard](https://supabase.com/dashboard), select **New project**, choose an organization, enter a project name, create a strong database password, and choose a region near your users. Wait for the project to finish provisioning.
2. **Copy the project URL and public key.** In your project, open **Project Settings → API Keys** (in some dashboard versions, use **Connect**). Copy the **Project URL** and the **publishable key** (or legacy `anon` key). The app only needs this public key; do not use or paste a `service_role` or secret key.
3. **Add the local environment file.** In the project folder, copy `.env.example` to `.env.local`, then replace the example values:

   ```dotenv
   NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=YOUR_PUBLISHABLE_OR_ANON_KEY
   NEXT_PUBLIC_SITE_URL=http://localhost:3000
   ```

   Use the URL and key from step 2. Keep `.env.local` private; it is excluded from Git.
4. **Create the app’s database tables and storage bucket.** In the Supabase project, open **SQL Editor → New query**. Run the migrations in order:
   - [`supabase/migrations/20261128000000_initial_schema.sql`](./supabase/migrations/20261128000000_initial_schema.sql) creates the core tables and storage bucket.
   - [`supabase/migrations/20261129000000_social_feed.sql`](./supabase/migrations/20261129000000_social_feed.sql) adds the public creator feed, likes, and comments.
   - [`supabase/migrations/20261129010000_creator_connections_messaging.sql`](./supabase/migrations/20261129010000_creator_connections_messaging.sql) adds creator connection requests, notifications, and private messages for accepted connections.
   - [`supabase/migrations/20261129020000_fix_connection_rls.sql`](./supabase/migrations/20261129020000_fix_connection_rls.sql) fixes connection-request and message inserts that were blocked by private profile row-level security. Run migrations once in this order; if earlier migrations are already installed, run only the remaining migrations.
   - [`supabase/migrations/20261129030000_reader_creator_features.sql`](./supabase/migrations/20261129030000_reader_creator_features.sql) adds creator profiles, bookmarks, reading progress, block/report controls, and moderation access. Run it after the earlier migrations.
   - [`supabase/migrations/20261129040000_customer_support.sql`](./supabase/migrations/20261129040000_customer_support.sql) adds private support requests and row-level security for members and admins.
   - [`supabase/migrations/20261203000000_creator_workflows.sql`](./supabase/migrations/20261203000000_creator_workflows.sql) adds project collaborators and one-time invite links, weekly release scheduling, and chapter process artwork. Run it after all previous migrations.
   - [`supabase/migrations/20261203010000_collaborative_voice_video.sql`](./supabase/migrations/20261203010000_collaborative_voice_video.sql) adds private call signaling and protects script dialogue from canvas-only collaborators. Run it after the creator workflows migration.
   - [`supabase/migrations/20261205000000_canvas_collaboration.sql`](./supabase/migrations/20261205000000_canvas_collaboration.sql) adds collaborative canvas snapshots/layers, role-based share rooms, and private realtime authorization. Run it after the voice/video migration.
   After applying the migrations, open **Realtime → Settings** and disable **Allow public access**. Voice/video calls and canvas collaboration use private channels; calls require localhost or HTTPS plus microphone/camera permission.
5. **Allow local sign-in and email links.** Open **Authentication → URL Configuration**:
   - Set **Site URL** to `http://localhost:3000`.
   - Add `http://localhost:3000/auth/callback` to **Redirect URLs** (or the redirect allow list), then save.
6. **Enable email sign-in.** Open **Authentication → Sign In / Providers → Email** and ensure Email is enabled. Email confirmation is supported; signup sends a confirmation link. Supabase’s default email sender is intended for limited testing and may only deliver to verified team addresses. For real users, configure your own SMTP provider under **Authentication → SMTP Settings**.
7. **Install and run the app.** In a terminal, from this project folder:

   ```bash
   npm install
   npm run dev
   ```

   Open `http://localhost:3000`, choose **Create account**, register with an email you can access, and follow the confirmation link. Then create a project, write a scene, draw or import artwork, and save it.
8. **Set up the admin account (optional).** After registering and confirming the account you want to make an admin, open **SQL Editor → New query** and run the statement in [Create the first admin](#create-the-first-admin), replacing the sample email with that account’s exact email. Sign out of the app and back in so the new admin role is loaded.

If sign-up or login says Supabase is not configured, check that `.env.local` is in the project root and that the URL/key are copied correctly; restart `npm run dev` after changing environment variables. If a confirmation/reset link fails, recheck step 5 and the `NEXT_PUBLIC_SITE_URL` value. The migration creates the private `artwork` bucket and Row Level Security policies. Never put a Supabase `service_role` key in a `NEXT_PUBLIC_` variable or in browser code.

## Create the first admin

1. Sign up normally and confirm the account.
2. In the Supabase SQL Editor, promote that account using its exact email:

   ```sql
   update auth.users
   set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role":"admin"}'::jsonb
   where email = 'admin@example.com';
   ```

3. Sign out and sign back in to refresh the role claim in the session.

Admin authorization checks the server-side `app_metadata.role` claim and the database `is_admin()` function. Do not assign roles through user-editable metadata. Admins can see account details, published-content totals, minimal activity events, and support requests members submit for help; private scripts and unpublished artwork are intentionally excluded.

## Customer support
Signed-in members can use the bilingual English/Filipino AI support chat for general product questions, submit a private request at `/support`, and view the admin team's reply there. The support page keeps AI chat, human contact, and request history in separate tabs. Admins review and reply to open requests from the Admin dashboard. Visitors can contact customer service at [biarrrronieee@gmail.com](mailto:biarrrronieee@gmail.com). Replies are shown in the app; the system does not send reply emails.

To enable the AI assistant, set `OPENAI_API_KEY` to a server-side OpenAI API key and optionally set `SUPPORT_AI_MODEL` (defaults to `gpt-4o-mini`). Never expose the API key with a `NEXT_PUBLIC_` variable. Chat messages are sent to OpenAI to generate a reply and are not saved as support requests; users should not include passwords or sensitive information. If the assistant is not configured or cannot answer, members can use the private human-support request form.

## Install on Android
The app is installable as a Progressive Web App (PWA) from its HTTPS deployment; it is not an APK or a Play Store app. Open the Support page in Chrome on Android and use the **Install app** button, or open Chrome's `⋮` menu and choose **Install app** or **Add to Home screen**. The PWA caches a small bilingual offline notice only; account features, stories, and support chat still need an internet connection.

## Deploy to Vercel

1. Push the project to a Git provider and import it into Vercel.
2. Add `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SITE_URL`, and `OPENAI_API_KEY` (for AI support) under Vercel project environment variables. Set `NEXT_PUBLIC_SITE_URL` to the production HTTPS domain, for example `https://studio.example.com`. For scheduled releases, also add `SUPABASE_SERVICE_ROLE_KEY` (server-only) and a long random `CRON_SECRET`; never use a `NEXT_PUBLIC_` prefix for either secret. Select the deployment environments you use, then redeploy after changing variables.
3. In Supabase Authentication → URL Configuration, set the production Site URL and allow-list `https://studio.example.com/auth/callback`. Add preview deployment callback URLs as needed.
4. Confirm **Realtime → Settings → Allow public access** remains disabled so call rooms require their private-channel authorization policies.
5. Deploy. Vercel detects the Next.js app and runs the production build. On Vercel's Hobby (free) plan, `vercel.json` runs scheduled publishing once daily at 00:00 UTC, so a scheduled chapter may publish up to 24 hours after its scheduled time. The app publishes due chapters only when the scheduled time has passed and the project owner is active. Upgrade to a plan that supports more frequent cron jobs if you need hourly publishing.

## Validation

```bash
npm run lint
npm run typecheck
npm run build
```

Supabase Auth applies its configured authentication rate limits. Publishing is additionally limited in the database to 10 chapter publish actions per user per 10-minute window. Configure production email delivery and review Supabase Auth’s rate-limit settings before opening registration broadly.

## Current MVP boundaries

The lightweight page editor canvas remains a single raster layer; the separate layered workspace provides multiple offscreen layers, manga panel and bubble tools, and mobile-first drawing controls. The no-signup sandbox keeps its local script, canvas, layout, workflow tab, and dialogue bubbles on this device in IndexedDB. It does not upload or publish sandbox work; the cloud-save and publish actions direct creators to sign in or create an account. Calls are unrecorded peer-to-peer media; the other participant may see your network address, and networks that block direct WebRTC connections may need a TURN relay. Scheduled publishing requires the Supabase migration, Vercel cron support, `CRON_SECRET`, and a server-only service-role key. Comments, payments, analytics, and custom domains are not included. The app requires a configured Supabase project for account and creator routes.
