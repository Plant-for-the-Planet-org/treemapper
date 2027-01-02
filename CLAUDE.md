# CLAUDE.md

Project guidance for Claude Code. Keep this file accurate; update it when you
learn something non-obvious about how this codebase actually works.

## How to update this file

When you discover something during a session that future Claude sessions
should know -- a convention, a gotcha, a non-obvious build step, a
deprecated path, a place where the obvious approach is wrong -- add or
revise an entry below. Surface the suggested update to the user before
committing.

**This file is published with the repo.** Write it for a stranger reading it on
GitHub, not for an internal wiki.

Do **not** record:
- Things obvious from reading the code
- Temporary task state (use plans/tasks instead)
- Secrets, env values, or credentials
- The contents of a private `.env`, including a bare list of its key names --
  that is a map of the credential surface. Point at `.env.example` or say "ask
  a teammate" instead. `NEXT_PUBLIC_*` / `EXPO_PUBLIC_*` names are fine: they
  ship in the client bundle already.
- Security incident history: which secret was exposed, where it surfaced, or
  for how long. Record the forward-looking rule ("never log these headers")
  and leave the incident out.
- Internal hostnames, dashboards, log drains, or account and app identifiers
  that are not already in the committed code.

## Project overview

TreeMapper is one of many Plant-for-the-Planet products on the
ForestCloud platform. It is used to record interventions (planting,
restoration, and other field activities) and the trees associated
with them.

Monorepo managed with **Turborepo** + **Yarn 1 workspaces**.

> ⚠️ **This repo is public / open source.** Every commit, file, and PR is
> visible to the world. Never commit secrets, credentials, internal URLs,
> customer data, or anything that would be embarrassing or exploitable if
> read by a stranger. When in doubt, ask before committing.

## Structure

```
apps/
  mobile/    React Native + Expo app (independent, no shared code with web/server)
  web/       Next.js dashboard (uses shared-core, shadcn/ui)
  server/    NestJS + Fastify backend (Drizzle ORM + Postgres)
packages/
  shared-core/  Shared utilities consumed by web only
```

In `shared-core`, `index.ts` is `export {}` -- everything is imported by
subpath through the `@shared-core/*` alias.

## Stack per app

- **mobile**: Expo SDK 55, React Native 0.83.6, React 19, Maplibre
  (`@maplibre/maplibre-react-native`), Auth0 (`react-native-auth0`), Realm for
  local storage, Redux Toolkit for state
- **web**: Next.js 16 (App Router), React 19, shadcn/ui on Radix, Tailwind 4,
  Maplibre (`maplibre-gl` + `react-map-gl`), recharts, Zustand, PostHog
  (`posthog-js`, see "Web analytics" below)
- **server**: NestJS 11, Fastify, Drizzle ORM, Postgres (`pg`), in-memory cache (cache-manager), AWS S3 / R2
- **shared-core**: Zustand stores, fetch helpers (`fetchApi`), shared types and
  utils. No data-fetching library: calls are plain `fetch` wrappers.

Two things here are easy to assume wrong:

- **Web auth is hand-rolled, not an SDK.** There is no `@auth0/nextjs-auth0`
  and no `middleware.ts`. The browser runs the Auth0 PKCE flow itself
  (`src/lib/auth/`), and the token lives in a Zustand store
  (`src/stores/auth-store.ts`) mirrored into `localStorage.access_token` --
  not in a server session. `AuthInitializer` (root layout) restores it, tries
  silent auth in a hidden iframe, or exchanges a `?code=`.
  `src/context/useTokenContext.tsx` is still there and widely imported, but it
  is only a provider fed from that store; `src/hooks/useAccessToken.ts` is a
  compat shim over the same store.
- **Both apps use Maplibre, not Mapbox.**

## Domain model

One Postgres schema file, `apps/server/src/database/schema/index.ts` (~2200
lines, 39 tables, 39 enums), is the source of truth. Migrations live in
`apps/server/drizzle/migrations` (currently 0000-0013; `0008_mushy_blue_blade`
adds the `user_device` telemetry columns, `0010_elite_deathstrike` adds
`user_device.sync_snapshot` for the per-status breakdown of a device's
unsynced field work, `0011_tricky_jasper_sitwell` adds
`user_device.recent_errors`, `0012_gorgeous_bucky` adds
`project_join_domain` plus `project_member.join_source`, and
`0013_clever_madame_web` adds `site_landmark`, `patrol` and
`patrol_photo`). Several feature branches carry their own version of the
newest number, so whichever merges second regenerates its migration.

The spine is **workspace -> project -> site -> intervention -> tree ->
tree_record**:

- **workspace** (`type`: platform / private / development / premium) holds
  projects and a `settings` jsonb (approval defaults, visibility, notification
  toggles). `workspace_member` roles are owner / admin / member.
- **project** belongs to one workspace and can move between them, which is why
  web URLs are `/project/:projectUid/...` and never nest the workspace.
  `project_member` roles are owner / admin / contributor / observer, plus
  `extraPermissions` (a granular array: `approve_intervention`,
  `approve_site`, `add_site`, `request_species`, `manage_form`; never counted for
  an observer, see `effectiveExtraPermissions`) and per-member
  `siteAccess` / `restrictedSites`.
- **intervention** is the central record: 21 `type` values, a `discriminator`
  of `'intervention' | 'plot'` (monitoring plots are interventions with
  `discriminator = 'plot'` plus a `monitoring_plot` row), `captureMode`,
  `captureStatus`, a PostGIS `location`, and `totalTreeCount`. Species come
  through `intervention_species`; individual trees hang off `tree`
  (`treeType`: single / sample / plot) with measurement history in
  `tree_record`.
- **Approval board.** `project.approvalBoardEnabled` plus an
  `approvalSettings` jsonb gates interventions per **source**
  (`web` / `bulk` / `mobile`; `migration` is never gated) and sites by one
  toggle. Anything gated gets a `reviewStatus`, and everything user-facing
  filters on *published* = `reviewStatus IS NULL OR 'approved'`
  (`publishedInterventionFilter` / `publishedSiteFilter` in
  `approval-board/approval.util.ts`). `review_thread` / `review_comment` carry
  the conversation.
- **form** stores a whole builder tree in one `schema` jsonb, targeted by site
  (`all` / `none` / `specific`) and intervention type. The types mirror
  `apps/web/src/forms/types.ts` 1:1, and mobile renders them
  (`components/projectForm/FormFieldRenderer.tsx`).
- **Soft delete everywhere.** Almost every table has `deletedAt`; every read
  must filter `deleted_at IS NULL` (`database/soft-delete.ts` has
  `notDeleted()`). Uids are prefixed random ids from `util/uidGenerator.ts`;
  `hid` is a short human id from `util/hidGenerator.ts`.
- **Species rows get retired, so every species read must skip them.** Web
  edits soft-delete `intervention_species` rows: merging a species into one
  the intervention already lists (single and bulk species edit), and moving
  the only tree of a count-1 species in tree edit. The surviving row takes
  the count, so a read that sums `species_count` without
  `deleted_at IS NULL` counts the same trees twice. Trees are always moved
  off a row before it is retired. `syncTotalTreeCount` keeps
  `total_tree_count` equal to the live species sum.
- **Find the trees of a species row with `ownTreesOf`**
  (`database/species-trees.ts`), never by `intervention_species_id` alone. Some
  imported trees are linked to the species row of another record, and an edit may
  only change trees of the record that is being edited.
- **A visit to a tree can arrive weeks late and out of order**, because phones
  sync when they have signal. Both phone routes that save one use
  `common/utils/tree-visits.ts`: lock the tree and read its history
  (`lockTreeHistory`), always keep the visit in `tree_record`, and put on the
  `tree` row only what no newer visit found (`newestValues`). Trees outside a
  plot are sent with the day alone, so nothing on the same day counts as newer.
  A date ahead of the server's clock is stored as now (`visitDate`), because in
  Asia the phone's day can already be tomorrow. Inside a transaction let the
  database do that (`cappedAtNow`): `tree_record` refuses a date after `now()`,
  and there `now()` is the moment the transaction began, so a `new Date()` taken
  inside it is always a little too late.
- Capability rules per intervention type (allows species, requires tree
  registration, expected GeoJSON type) live in **code**, not a table:
  `database/schema/interventionConfig.ts`.
- **Every join gets all sites.** Accepting an email invite, a link invite, or
  joining by email domain all write `siteAccess: 'all_sites'`; admins narrow it
  afterwards. Link invites used to write `limited_access` with an empty list,
  which reads as "no sites", and older rows made that way still exist.
  `project_member.join_source` (`invite` / `link` / `domain`) records the path;
  it is null on the creator's row and on rows from before it existed.

## Join by email domain

Slack-style: a project's owners and admins list email domains (Settings >
Email domains), a TreeMapper **superadmin** approves each one (Workspace
Settings > Domain Requests, shown only to superadmins, listing every
workspace), and a user **not on a team yet** whose email is on an approved
domain is offered the project in one click and joins as a contributor. Server
code is `apps/server/src/projects/join-domains/`. The clients are three: the
card on `/onboard` (brand-new users), `DomainJoinBanner` in the dashboard
shell (users who already have a personal project), and a popup after login on
mobile.

- **Who qualifies is decided on the server**, in `findMatch`: a member of no
  real project and owner/admin of no workspace. **Personal projects do not
  count**, because the mobile app creates one by itself (and sets the user's
  primary workspace) the first time it syncs field data that has no project,
  often before the user has seen the offer. Clients only call
  `GET /domain-join/match` and render what comes back; do not copy the rule
  into a client. The web banner asks once per browser session for every
  signed-in user, which is why the cheap membership count runs first.
- **One domain, one project.** A partial unique index allows one pending or
  approved row per domain across the whole platform. Matching is exact:
  `students.school.org` is its own entry, not covered by `school.org`.
- **Public mail providers are refused in code**, whatever a superadmin
  decides (`join-domain.util.ts`, which also catches country copies such as
  `yahoo.co.uk`). Apple's `privaterelay.appleid.com` is on the list because
  thousands of unrelated people share it.
- Someone an admin removed keeps a soft-deleted `project_member` row, and that
  row is what stops the same project being offered again.

## Bulk upload

Two forms under `bulkupload/` on the web, our own template and `custom-format`.
Both are saved by `saveBulkRows` in `interventions.service.ts`.

- **A row gets its id when the file is read, not when it is sent**
  (`newRowId`). The server saves the row under that id, so Retry, or Back and
  Continue, stores it once. The answer counts such rows as already saved.
- **Read numbers with `plainNumber` / `treeCount`** (`utils/bulkRows.ts`), never
  with `parseFloat`: that reads "40,7128" as 40 without a word. A cell that
  cannot be read is an error on its row.
- The server saves 500 rows per transaction and halves a part that fails, so
  one bad row is named and the others are saved. The total of a record is
  always the sum of its species, and "Single" is exactly one tree.

## Notifications and push

- **The in-app list is the promise, push is the extra.** Every notification is a
  `notifications` row first, and a push can always fail to arrive (permission
  off, or replaced by a newer one while an Android phone was offline). So the
  phone and the web bell show the server's unread count, not a count of loaded
  rows.
- **Push needs `PUSH_NOTIFICATIONS=true` as well as `FIREBASE_SERVICE_ACCOUNT`.**
  Without it the server logs a warning and saves in the app only. Set it where
  real people should be reached and nowhere else: a copied database holds the
  tokens of real phones.
- `PushService` sends to listed tokens only, never to a topic. Each push carries
  the `notificationUid` of that person's own row: the app opens it on a tap, and a
  repeated send replaces the first on the phone.
- **A message to the whole team is saved for every active member**, phone or not
  (`DevicesService.sendNotification`). `usersInAppOnly` says how many got no push.
  The dashboard asks for a second click before it goes to the whole team.
- **Logout on the phone** marks the device inactive and then deletes the FCM
  token. While it runs no registration may start (`beginSignOut` in
  `useDeviceRegistration.ts`): coming back from the logout browser counts as
  opening the app, and used to register the phone again.
- The phone's language tag can be long (`en-US-u-fw-mon-mu-celsius`); the server
  keeps the language part. A too strict limit on any field of `CreateDeviceDto`
  fails the whole registration, and that phone then gets no push.

## Emails

- Only three things send email: a project invite, the public contact form and the
  admin summary below. All go through `EmailService`, which returns false and never
  throws, so **check the answer**. An unknown template name sends nothing.
- **An invite email needs `DASHBOARD_URL`**; without it nothing is sent, because the
  button would lead nowhere.
- An invite whose email failed is taken back, one that ran out becomes `expired` when
  the person is invited again, and one address gets at most 10 invite emails in 24
  hours across all projects (counted on `project_invite.sent_at`).
- **An invite has no personal note**, on purpose: it goes out from our address, to any
  address. The server ignores `message` from older dashboard tabs.
- Compare invite addresses with `lower()`. The link works only for an account with
  that address.

## Admin activity emails

A fixed list of TreeMapper admins gets one grouped email about new requests:
interventions and sites waiting for approval and new projects (platform
workspace only, personal projects left out), plus species requests and email domains
waiting for approval (any workspace). Server code is
`apps/server/src/admin-notifications/`.

- **It scans; nothing calls it.** Approval items are created in several write
  paths, and a mobile sync or bulk upload makes hundreds at once. So a timer
  reads what is new every 10 minutes (one query per kind) and sends one email
  per address. Do not add a send call to a write path: the next scan already
  covers it.
- **Config is env only.** `ADMIN_EMAIL_NOTIFICATIONS=true` turns it on,
  `ADMIN_NOTIFICATION_EMAILS` holds the addresses (comma separated),
  `ADMIN_EMAIL_INTERVAL_MINUTES` (1-60) changes the window and `DASHBOARD_URL`
  makes the links. Changing the list needs a restart. Turn it on in one
  process only: two processes on the same database would each send every
  email, and there is no lock between them.
- **Nothing is stored.** Windows are aligned to the clock and scanned 2
  minutes after they close (a row's `created_at` is its transaction's start,
  so a slow bulk upload still lands in its own window). A restart resumes at
  the current window, so nothing is sent twice; only a crash that keeps the
  process down across a window boundary loses that window.
- **Each address has its own cursor**, which moves only when its email went out. If
  the mail server refuses, a later scan retries a wider window (up to 24 hours) for
  that address only. The wait doubles each time, because a server can take an email
  and still report an error.
- Only rows still waiting are sent: an item approved before the scan is left
  out. Interventions are timed by `coalesce(submitted_at, created_at)`, so a
  resubmitted one counts again. "Platform workspace" uses the same rule as
  `ProjectsService.isPlatformProject` (slug `platform-projects` or type
  `platform`).

## Server surface

Global prefix `/api`. Every route is behind a global `JwtAuthGuard` unless
marked `@Public()`. Responses are wrapped by `ResponseInterceptor` into
`{ statusCode, message, error, data, code }` -- and **success is always
`statusCode: 200` in the body**, whatever the HTTP code. Errors keep the real
code and a stable `code` string (`HttpExceptionFilter`).

Auth is Auth0 RS256 verified against JWKS (`auth/jwt.strategy.ts`). It reads a
namespaced email claim, falls back to the standard one, accepts Apple's string
`"true"` for `email_verified`, and links or creates the local user by verified
email -- so the same person signing in through a different Auth0 connection
claims the same row.

Access checks, in the order you will meet them:

- `ProjectPermissionsGuard` + `@ProjectRoles(...)` on almost every
  project-scoped route. It resolves the project id from params, then body, then
  query, and **falls back to the workspace**: a workspace owner/admin with no
  `project_member` row is handed a synthesized `role: 'admin'` membership
  stamped `viaWorkspaceAdmin: true`.
- `@AllowWorkspaceAdminEdit()` (opt-in per route) extends that fallback to a
  workspace owner/admin whose `project_member` row holds a *lower* role: on
  marked routes they are upgraded to the same synthesized admin. It is on the
  intervention edit, species, bulk, tree edit and delete routes only.
  Services must trust the guard's membership rather than re-reading
  `project_member`, or they refuse exactly these users. The web half is
  `useCanEditProjectData`. `GET /projects/:id/access` returns one project
  with the caller's effective role, which is how the web opens a project a
  workspace admin is not a member of: `GET /projects` lists memberships only,
  and listing every project of the shared workspaces would be thousands.
- `TreeMatchAccessGuard` rejects exactly that synthesized case (see TreeMatch
  below). Guard order in `@UseGuards` is load-bearing.
- `WorkspaceMemberGuard` / `WorkspacePermissionsGuard`, `SuperAdminGuard`
  (`user.type === 'superadmin'`), `ApprovalDecisionGuard`,
  `WorkspaceSpeciesApprovalGuard`, `ImpersonationGuard`.
- **Impersonation** is a cache entry keyed to the admin's auth0Id with a 30-min
  TTL; `jwt.strategy.ts` swaps in the target's full identity. It is
  full-access and deliberately not scoped to the initiator's workspace (see
  the long NOTE in `auth/impersonation.guard.ts`). Web logout always exits it
  first.

Two separate public surfaces, easy to confuse:

- `/api/external/*` -- **no auth at all**, `@Public()`, IP-rate-limited to
  10/min, CORS `*`, and deliberately **not** wrapped in the response envelope.
  Returns legacy-shaped intervention data for a project; its consumer is
  pp.eco, from visitors' browsers, so an API key would only end up in
  pp.eco's bundle. It serves **public platform projects only**, never a
  suspended or disabled one (anything else is the same 404 as a missing one),
  leaves planned interventions out, because readers cannot tell a plan from a
  planting, and strips `metadata.private`, which holds
  field teams' own form answers, keys that name or reach a person
  (`PERSON_KEY`), and `metadata.app.deviceLocation`, the position
  of the phone (the top-level `deviceLocation` key stays and is always null). `PUBLIC_API_BLOCKED_IPS` (comma-separated IPs
  or CIDRs, read at startup) answers 403 on every route, for blocking a
  caller without a WAF. It runs in an `onRequest` hook in `main.ts`, before
  the request logger, and logs one count every 5 minutes rather than a line
  per request: a blocked caller keeps retrying, and per-request logging can
  use up a log plan in a day. The Heroku router still logs each request.
- `/api/v1/public/*` -- per-project API key in `x-api-key`
  (sha256-hashed in `project_api_key`, one live key per project), additionally
  gated by `project.apiEnabled`. Envelope applies. A key works for **any**
  project, also a private one, and gets the same stripped payload. Both surfaces
  share one cache, so the open one checks the project on every request, before it
  reads the cache (`getOpenProjectInterventions`).
- A person's name belongs in `metadata.private`, which only owners and admins
  see. Write it there in every upload and form path.

Other integration points: **R2/S3** presigned uploads (`common/services/r2.service.ts`,
raster mime types only, SVG deliberately excluded; the type
is signed into the link, so a client must upload with exactly the `fileType` it
asked for), **Firebase Cloud
Messaging** push (`notification/push/push.service.ts`, `firebase-admin`)
targeted by the per-install FCM token on `user_device` (see the Firebase
gotcha for why its column is still `one_signal_id`), **SMTP/nodemailer** for invites,
and the **TTC** (old Plant-for-the-Planet backend) for site sync and TreeMatch
contributions. Rate limiting and caching are **in-memory per dyno** -- put
Cloudflare in front for a real ceiling.

## Common commands

Run from repo root unless noted. **Run `nvm use` first** (`.nvmrc` says 22):
the root and `apps/server` manifests pin `engines.node` to 22.x, and yarn 1
refuses *every* script under a newer Node with "The engine node is
incompatible". See the engines gotcha below for the no-nvm workaround.

```bash
yarn web:dev        # Next.js dev server
yarn server:dev     # NestJS watch mode
yarn native:dev     # Expo dev server (mobile)
yarn dev:fullstack  # Web + server concurrently

yarn build          # Turbo build (web + server only; mobile and shared-core
                    # define no build task)
yarn lint           # Turbo lint all -- note apps/server's lint runs --fix
yarn test           # Turbo test (only apps/server has tests)
yarn check:pins     # Validate exact pins + lock coverage in every workspace

# Server-specific (from apps/server)
yarn db:generate    # Drizzle migration generation (drizzle-kit)
yarn db:migrate     # Apply migrations (ts-node src/database/migrate.ts, not
                    # drizzle-kit; reads the same DATABASE_URL)
yarn db:studio      # Drizzle Studio
```

`yarn type-check` exists in the root manifest but **runs nothing**: no
workspace defines a `type-check` script, so turbo reports four
`<NONEXISTENT>` tasks and exits 0. Use `npx tsc --noEmit` in the workspace you
touched. `apps/web` also sets `typescript.ignoreBuildErrors: true`, so
`next build` does not check types either.

## Conventions

- **Design system**: shadcn/ui. Keep UI clean. Avoid em dashes in user-facing text.
- **English**: prefer simple English, shorter words in copy.
- **Naming**: the organization is "Plant-for-the-Planet". The platform is "ForestCloud".
- **Mobile is independent**: `apps/mobile` does not import from `shared-core`, `web`, or `server`. Treat it as a separate project that happens to live in the same repo.

## Dependency pinning

All dependencies are pinned to **exact** versions on purpose: supply-chain
safety and byte-for-byte reproducible installs. A plain `yarn install` never
auto-upgrades anything.

- **Manifests**: every `package.json` uses exact versions (no `^`). The
  exceptions are `expo-*` / React Native packages in `apps/mobile`, which keep
  `~` (patch-only) so Expo tooling (`expo install`, `expo-doctor`) stays happy.
  Root `overrides` / `resolutions` are pinned exact too.
- **New deps must stay pinned**: root `.yarnrc` sets `save-prefix ""` and
  `.npmrc` sets `save-exact=true`, so `yarn add` / `npm install` write exact
  versions. Do not reintroduce `^`.
- **Lockfile is the real freeze**: `yarn.lock` is committed; CI/build uses
  `yarn install --frozen-lockfile`, which fails if the lock would change.
- **Pre-commit guard**: `.githooks/pre-commit` blocks any commit that touches a
  dependency file (`package.json`, `yarn.lock`, `.yarnrc`, `.npmrc`) and prints
  a "rethink before upgrading" notice. It is auto-enabled for everyone via the
  root `prepare` script (`git config core.hooksPath .githooks`), which runs on
  `yarn install`. To land an intended dependency change, re-run with
  `ALLOW_DEP_CHANGE=1 git commit ...` (never `--no-verify`).
- **To upgrade a package**: do it deliberately (`yarn upgrade <pkg>` or edit the
  exact version), keep it pinned, review for breaking/vulnerable versions, and
  tell the team.
- **To add a package, do not use `yarn workspace <ws> add`.** In yarn 1 it
  ignores the root `resolutions` and re-resolves unrelated packages, which
  silently drops the pinned security versions (`brace-expansion`,
  `fast-uri`) and pulls in duplicates. Write the exact version into the
  workspace's `package.json` by hand and run a plain `yarn install`, then
  check that the `yarn.lock` diff holds only the new package's tree. A
  release less than a few days old is worth skipping, transitive ones
  included; pin those through `resolutions` if a range would pull one in.

## Gotchas

- **Yarn workspaces do not hoist everything to the root `node_modules`.**
  Packages that conflict with another workspace's version stay in
  `apps/*/node_modules`, and yarn 1 sometimes nests one even with no conflict.
  Today that includes the `next` and `nest` binaries plus `i18next` and
  `react-i18next`. The Docker build must copy `apps/web/node_modules` and
  `apps/server/node_modules` alongside the root tree, or the build fails with
  `Module not found: Can't resolve 'i18next'`. This only shows up on Heroku,
  never locally, because a local build context already has `node_modules` on
  disk. Run `ls apps/*/node_modules` after an install to see what is nested;
  the set changes whenever the lockfile is regenerated.
- `yarn.lock` is large (~21k lines, ~1000 packages) mostly because the mobile workspace pulls Expo/RN + transitive deps.
- The web app inlines `NEXT_PUBLIC_*` env vars at build time. Changing them requires a rebuild.
- The server uses Fastify, not Express. Some Nest examples assume Express -- adapt accordingly.
- **Recharts needs a pixel height.** Give `ResponsiveContainer` a number
  (`height={210}`), never `height="100%"`. Recharts 3 starts at height `-1` and
  only learns a percentage after its ResizeObserver fires, so `"100%"` logs a
  "width(-1) and height(-1)" warning on every first render. Set the height on
  the chart, not on a wrapper div, so it lives in one place.
- **`react-native-popover-view` is broken under the New Architecture, and it
  fails by freezing the app.** The popover measures its anchor with
  `measureInWindow` before drawing anything; on Fabric that call returns an
  empty rect (or never calls back at all, since RN's `measureInWindow` silently
  skips the callback when the shadow node is missing). `AdaptivePopover` then
  renders `null` while `RNModalPopover` has already put a transparent,
  full-screen `<Modal>` on screen, and RN's Modal claims the responder for every
  touch. On Android the hardware back button still reaches `onRequestClose`; on
  iOS an `overFullScreen` modal never fires it, so nothing is drawn, nothing
  responds, and the only way out is force-quitting. Upstream issue #184 is open
  and unanswered, and the library's own devDependencies still target React 17 /
  RN 0.65. Do not add a `<Popover>`. Anchor menus by hand in a plain `<Modal>`
  instead -- `PlotView.tsx` does this for the plot tab's three-dot menu. The
  package is still in `package.json`, and `SidebarHeader.tsx` still imports it
  without drawing one.

- **Firebase push: config that is not in the code, and one reused column.**
  `google-services.json` and `GoogleService-Info.plist` are gitignored and
  must sit in `apps/mobile` before a prebuild (`app.json` points at them).
  `@react-native-firebase/*` is held at **26.x** on purpose: 27 ships Firebase
  iOS SDK 13, which is SPM-only and needs dynamic frameworks, while this app
  builds with `useFrameworks: "static"` plus `disableSPM`. Moving to 27 means
  switching every pod to dynamic linkage, so treat it as its own change. And
  the root `resolutions` pins `@firebase/database-compat` to 2.1.7, because
  2.1.8 (pulled in by `firebase-admin`) requires Node 24 and the server, the
  Dockerfile and Heroku all run 22; yarn 1 fails the install on the engine
  check. Drop the pin when the server moves to Node 24. The server reads one
  env var, `FIREBASE_SERVICE_ACCOUNT` (the service-account JSON, raw or
  base64). The device DTO still accepts `oneSignalId` from old app builds and
  ignores it, since `forbidNonWhitelisted` would otherwise 400 their whole
  registration.
  **The FCM token lives in the old `user_device.one_signal_id` column.** The
  schema maps `fcmToken` onto it (`text('one_signal_id')`), so the switch
  needed no migration. Rows from app builds older than the switch still hold
  a OneSignal id (a UUID) until the phone updates. `isFcmToken` in
  `push.service.ts` filters those out before a send: FCM answers a UUID with
  `messaging/invalid-argument`, which is not a dead-token code, so without the
  filter every send would report `push_rejected` and the old ids would never
  clear. Renaming the column now means writing a migration.
- **Notifee's Android core is not on any Maven server.** `@notifee/react-native`
  ships `app.notifee:core` as a local Maven repo inside its own
  `android/libs`, and its build.gradle adds that folder through
  `rootProject.allprojects { repositories { ... } }`. Under Gradle 9 with
  `--configure-on-demand` (what `expo run:android` passes) that hook does not
  reach `:app` in time, and the build fails with "Could not find any matches
  for app.notifee:core:+", listing only Google, Maven Central and JitPack.
  `plugins/withNotifeeRepo.js` adds the folder to the root build.gradle
  instead, resolving the path through Node so hoisting does not matter. Keep
  it registered in `app.json` for as long as Notifee is installed.
- **Mobile sharing only works from the cache dir.** `react-native-share` 12.x
  dropped the catch-all `<root-path>` from its FileProvider config
  (`share_download_paths.xml`), leaving only `cache-path` as a usable root on
  Android. A `data:` base64 url lands in the *external* cache dir, and the
  document dir has no root at all, so in both cases `ShareFile.getURI()`
  returns null and `ClipData.newUri` throws `Uri.getScheme() on a null object
  reference`. iOS is unaffected, so this looks Android-only. Write the file to
  `Paths.cache` and share `file.uri`. Use `shareJSONFile` in
  `src/utils/helpers/fileManagementHelper.ts`. Never pass `'data:...'` to
  `Share.open`.
- **Head tags belong in `metadata`, not in `<head>`.** `src/app/layout.tsx`
  exports a Next `Metadata` object; hand-written `<meta>` tags there duplicate
  or contradict what Next emits. Next 16 maps `appleWebApp.capable` to the
  standard `mobile-web-app-capable`, so writing the old
  `apple-mobile-web-app-capable` by hand just brings back a Chrome deprecation
  warning. The manifest (`src/app/manifest.ts`) and favicon
  (`src/app/favicon.ico`) come from file conventions -- do not also list them
  in `metadata`.

- **A stale autolinking cache breaks the Android build after a package
  rename.** If `:app:compileDebugJavaWithJavac` fails with `package
  com.<something> does not exist` pointing at the generated
  `ReactNativeApplicationEntryPoint.java`, the culprit is
  `apps/mobile/android/build/generated/autolinking/autolinking.json`. RNGP's
  `GenerateEntryPointTask` stamps `project.android.packageName` from that file
  into `{{packageName}}.BuildConfig`, and the file can capture a package name
  from mid-prebuild rather than the final `namespace` in
  `android/app/build.gradle`. By default
  `ReactSettingsExtension.autolinkLibrariesFromCommand` regenerates it only when
  `yarn.lock`, `package-lock.json`, `package.json`, or `react-native.config.js`
  in `apps/mobile` change (their SHAs sit next to it). The namespace is not on
  that list, and in this monorepo `yarn.lock` is at the repo root, so neither
  a rename nor a lockfile-only change refreshed it.
  `plugins/withAutolinkingCacheInputs.js` now passes its own list to that call
  in `settings.gradle`, adding `android/app/build.gradle` and the root
  `yarn.lock`, so the next build after either changes rebuilds the cache by
  itself. Pinning `project.android.packageName` in `react-native.config.js`
  does **not** work: Expo's autolinking ignores it for the app and always reads
  the namespace. If the error ever shows up anyway, `rm -rf
  android/build/generated/autolinking android/app/build/generated/autolinking`
  and rebuild.
- **iOS needs the UIScene life cycle, and SDK 55 ships none of its own.** An
  app built against the iOS 27 SDK that still drives its window from
  `UIApplicationDelegate` alone is killed by UIKit as the first scene connects:
  `EXC_BREAKPOINT` inside
  `_UIApplicationEvaluateRuntimeIssueForNoSceneLifecycleAdoption`, with
  `AppDelegate.main()` the only frame of ours and no JavaScript yet run, so it
  reads like any launch crash and invites blame on whatever native dependency
  changed last. iOS 26 only warned, so this starts the day Xcode is upgraded,
  with no source change. Expo added `ios.enableSceneSupport`
  (expo-build-properties) in SDK 57 and adopts scenes by default in 58, but
  **no SDK 55 patch has any scene support at all** -- 55.0.32 contains no
  `SceneDelegate`, no `UIWindowScene` and no manifest key. So
  `plugins/withSceneLifecycle.js` writes both halves: the
  `UIApplicationSceneManifest` and a real `SceneDelegate` appended to
  `AppDelegate.swift`. A manifest on its own does **not** satisfy the check.
  Delete the plugin whole on the SDK upgrade that brings the real thing.
  Four things it has to carry across, each of which fails silently otherwise:
  URL opens and universal links go to the scene now, so Auth0's sign-in
  callback, the `applinks:` links and Garmin Connect's device-picker return
  are forwarded back through the app delegate to keep the Expo subscribers
  firing; the cold-start URL is written back into launch options, which is
  where `RCTLinkingManager.getInitialURL` looks for it; the scene's window is
  assigned to the app delegate too, because `expo-system-ui` reads
  `UIApplication.shared.delegate?.window`; and the app delegate's
  foreground/background methods are called by hand, since UIKit stops
  delivering them once scenes exist. React Native's own `AppState` is safe
  either way -- `RCTAppState` observes `NSNotificationCenter`, not the
  delegate -- which is what keeps the sync queue and the activity-log cleanup
  running on foreground.
- **`expo prebuild` does not overwrite an existing `AppDelegate.swift`.** It
  regenerates `ios/` but leaves native source files already on disk, so a
  `withAppDelegate` plugin applies to whatever is there. That is why those
  plugins must be idempotent (ours bails on a marker) and why testing one
  against a stock template means restoring the file first, or
  `prebuild --clean`.
- `engines.node` is pinned in **both** the root manifest (`22.x.x`) and
  `apps/server` (`22.x`). On a machine running a newer Node, yarn 1 refuses
  every script in either -- so `yarn build`, `yarn web:dev`, `yarn lint` and
  `yarn check:pins` at the root fail too, not just the server ones. Best fix is
  `nvm use` (`.nvmrc` says 22). Otherwise call the tool directly: `npx turbo
  <task>`, `npx jest`, `npx tsc --noEmit`,
  `npx drizzle-kit generate|migrate`, `npx nest start`. `npm run` works in
  `apps/web` and `apps/mobile` because neither declares `engines`.
- `drizzle.config.ts` reads `DATABASE_URL` (not the `DB_*` vars), and in this
  repo's `.env` it points at a **shared staging** database, not localhost. Check
  where it aims before running `drizzle-kit migrate`.
- Jest resolves the absolute `src/...` imports some server files use through
  `moduleNameMapper` in `apps/server/package.json`'s jest block (added
  2026-11-16), so specs may import services that pull in the DI graph. Note
  that any edit to `package.json` trips the pre-commit dependency-file guard,
  so committing even a jest-config change needs `ALLOW_DEP_CHANGE=1`.
- **The server's prettier errors are a config mismatch, not your code.** Root
  `.prettierrc.js` sets `semi: false`, `apps/server` has no prettier config of
  its own, and its eslint config loads
  `eslint-plugin-prettier/recommended` -- so every semicolon in the server is
  an error (78-line `match-math.ts` gives 24, nearly all `Delete ';'`). A large
  count on a file you just edited does not mean you introduced it: compare
  against a neighbouring file first. Do **not** `--fix` a file you only partly
  changed (it reformats the whole thing and buries the real diff), and note
  that `apps/server`'s own `yarn lint` *is* `eslint --fix`. The root
  `yarn format` would strip semicolons across server and web in one sweep.
  `apps/web` eslint extends only the Next presets, no prettier plugin, so web
  lint is clean.
- `drizzle-kit generate` prompts interactively when a table keeps its name but
  its columns change (it cannot tell a rename from a drop-plus-add), and the
  prompt cannot be answered without a TTY. To replace a table cleanly, generate
  two migrations: remove it from the schema and generate the drop, then add the
  new definition and generate the create.
- **A view with a native full screen mode must wrap itself in
  `PortalContainerProvider`** (`components/ui/portal-container.tsx`). Menus and
  dialogs go to the end of `<body>`, and in full screen the browser draws only
  the full screen element, so they open unseen. `GlobalMap.tsx` shows how.
- **`--radius` is `0` in `apps/web`.** `globals.css` sets `:root { --radius: 0 }`
  and the shadcn scale derives from it, so `rounded-lg` renders 0px,
  `rounded-md`/`-sm` clamp to 0, and `rounded-xl` is only 4px. Every shadcn
  component is square by default. Reach for `rounded-xl` or a literal
  `rounded-[8px]` when a corner needs to show.
- **Open Sans is declared but never applied.** `layout.tsx` builds the
  `Open_Sans` font with `variable: '--font-open-sans'` but never puts
  `openSans.variable` on `<html>` or `<body>` (only Inter and the two Geist
  variables are attached). `@theme inline` then self-references
  `--font-open-sans: var(--font-open-sans)`, so
  `body { font-family: var(--font-open-sans), Arial, ... }` falls through to
  Arial. The dashboard is not rendering Open Sans today.
- **One nav entry is switched off in `DashboardSidebar.tsx`.**
  `const showTreeMatch = false` hides the whole "Matching" group. The page and
  its API still work by direct URL, and it is a one-line restore. The Devices
  entry was hidden the same way and is back as of 2026-10-16; it reads
  `user_device` telemetry columns directly, so that page 500s on any
  deployment missing migration `0008` or `0010`.
- **`user_device.recent_errors` is a snapshot, not a log pipeline.** The app
  sends its 20 newest error-level activity logs with each registration and the
  column is replaced wholesale, so there is no history, nothing to paginate
  and nothing to prune. Both the app (`deviceTelemetry.ts`) and the server
  (`normalizeRecentErrors`) cap the count and the message length; the server's
  caps are the ones that hold, because the payload is client-supplied. Error
  history over time needs its own table with an ingest endpoint and a
  retention policy, not this column growing.
- **Mobile activity logs expire after 15 days.** `db/activityLogCleanup.ts`
  drops anything older, on cold start (a task in `useAppStartup`) and again on
  every foreground. It returns before opening a write transaction when nothing
  has aged out, which is what makes the foreground call cheap. `deleteAllLogs`
  in `hooks/realm/useLogManagement.ts` still has zero callers and is not what
  does this. Note `addNewLog` hardcodes `appVersion: ''`, overwriting whatever
  the caller passed, so every log row has an empty app version.
- **Device rows are per install, not per phone.** The mobile `device-id` is a
  uuid in AsyncStorage, which the OS destroys on uninstall and on Android's
  "Clear data", so every reinstall registers a brand-new `user_device` row.
  Three things keep the fleet honest, and they work together: the read side
  only shows devices seen within `ACTIVE_WINDOW_DAYS` (60) in
  `devices.service.ts`, registration retires the same user's earlier row for
  the same model and OS (`retirePreviousInstall` in `users.service.ts`), and
  admins can `DELETE /projects/:id/devices/:deviceUid`. All three are soft or
  read-only -- a phone that is still installed re-registers the same row and
  clears `deletedAt`, so nothing here is permanent. Do not read a device count
  as a headcount.
- **The web dashboard is effectively English-only.** `src/lib/i18n.ts` inlines
  a handful of login strings and nothing else, despite `i18next` /
  `react-i18next` being installed. Only `apps/mobile` has real translations
  (`src/locales/index.ts`: de, en, es, fr, mg, pt-BR).

## Known issues, not yet fixed

Found in a full-codebase review on 2026-09-10 and left deliberately, to be
picked up later. Do not treat any of these as a surprise or "discover" them
again; do not fix one as a drive-by inside unrelated work. Delete an entry when
it is genuinely closed.

**Correctness / behaviour**

- **Cache TTL constants are 3-170x their own comments**
  (`src/cache/cache-keys.ts`). `SHORT` is 20 min not 5, `MEDIUM` is 50 min not
  15, `LONG` is ~7 days not 1 hour, `VERY_LONG` ~28 days, `FOREVER` ~7.6 years.
  `MEDIUM` is the TTL on the cached `project_member` row that
  `ProjectPermissionsGuard` reads, so **a role change or a removed membership
  can stay live for ~50 minutes**. Explicit invalidation goes through
  `ProjectCacheService` / `UserCacheService` or the superadmin
  `POST /workspace/cache/clear`. Fixing the numbers changes real
  behaviour, so decide the intended values rather than just correcting the
  comments.
- **`geometryWithGeoJSON` cannot serialise a geometry on its own**
  (`schema/index.ts`). Its `toDriver` returns the *string*
  `ST_GeomFromGeoJSON('...')`, which drizzle binds as a parameter, not as SQL.
  Nothing is broken today because every write goes through an explicit `sql`
  fragment in the services, but the custom type reads as if it works.
- **`DatabaseConfig.ssl` is typed `boolean` but returns an object**
  (`database/database.config.ts` over `database-url.parser.ts`, which yields
  `{ rejectUnauthorized: false }`). Correct at runtime, a lie to TypeScript.

**Hygiene**

- **`apps/mobile/.env.sample` is missing `EXPO_PUBLIC_API_ENDPOINT_MOBILE`**,
  the TreeMapper API base URL that nearly every mobile route is built from, so
  a fresh clone silently posts to `undefined/mobile/project`. Also missing
  `EXPO_PUBLIC_V3_CDN_URL`. `apps/server`
  has no `.env.example` at all; ask a teammate for the current set rather than
  listing it here.
- **Placeholder shipped in `<head>`**: `src/app/layout.tsx` sets
  `'apple-itunes-app': 'app-id=YOUR_APP_ID, app-argument=.../dashboard'`. The
  id is unfilled and the argument points at what is now a redirect stub.
- **No tests outside `apps/server`** (45 suites, 380 tests on 2026-12-29).
  `apps/web` and `apps/mobile` have none.

**Dead code, ask before deleting**

- `ProjectRoles` exists in several copies (`projects/`, `mobile/`, `sites/`).
  All set the same `'projectRoles'` metadata key so they are interchangeable.
  New code should use the `projects/` one.

Already written up elsewhere in this file, listed here so the set is in one
place: `yarn type-check` runs nothing, the prettier `semi: false` mismatch,
`--radius: 0`, Open Sans never applied, the two
sidebar entries switched off, and the web app being English-only.

## Running the web app for preview

Run the web dev server **from `apps/web`, not the repo root**:
`cd apps/web && npm run dev`. The `.claude/launch.json` "web" config does exactly
this. Running it from root (e.g. `yarn web:dev` via turbo) is wrong: it writes a
`.next` build that then breaks a later `apps/web` run with
`MODULE_UNPARSABLE: next/document.js` and other stale-cache weirdness. If the
preview misbehaves after a bad run, delete `apps/web/.next` and restart clean.

The web app talks to the hosted dev backend (`dev.treemapper.app`) when
`NEXT_PUBLIC_BACKEND_API=true` is set in `apps/web/.env` (see `.env.example`) --
this is the rewrite target in `next.config.ts`. Without it, `/api/server/*`
rewrites to a local server on `SERVER_PORT` (default 3001), and every API call
500s if that server isn't running. Since it's a `NEXT_PUBLIC_*` var, changing it
requires restarting the dev server, not just a reload. **The default is the
local server**, so check whether your `.env` actually sets this before assuming
a preview can reach data.

**Grey photo tiles in a local preview are usually not a bug.** `cdnUrl`
builds `<NEXT_PUBLIC_CDN_BASE>/<NEXT_PUBLIC_MODE>/<folder>/<file>`, and the
upload path uses the *uploading* server's `MODE`. Records created through a
deployed app live under `production/`, while a local `.env` usually says
`development`, so their photos 404 and `BlockImage` leaves the placeholder.
Check by requesting the same file under both folders. Switching the local mode
fixes those photos but breaks anything uploaded locally, which lands under
`development/`.

**An intervention image can be in either of two folders.** Edit intervention
uploads to `intervention`, but the mobile app and the web "new intervention"
upload use `tree`, and only the bare filename is stored. Take the
addresses from `imageSources` in `apps/web/src/lib/cdn.ts`, which gives
`intervention` then `tree`, and show them through `FallbackImage` (intervention
page) or `BlockImage` (Impact Page); a plain `cdnUrl('intervention', ...)` shows
a blank for about a third of them.

The TreeMatch screens load real data through the local server
(`/api/treematch/projects/:uid/...`), so previewing them needs `apps/server`
running on :3001 (the `mobile` app is never needed). The donations pane proxies
the TTC contributions API, which needs server-side credentials that are not in
any example file -- ask a teammate for the current set. A TTC deploy sitting
behind an access gate returns a 403 HTML page before the API is ever reached,
which reads as a broken proxy; that case needs an extra service token. If the
donation backend is unreachable the pane
shows an error banner; the plant-locations pane still works from the local DB.

## Web analytics (PostHog)

The dashboard sends product analytics to the same PostHog project (EU) as the
mobile app and identifies people by the same TreeMapper user uid, so one
person's web and phone activity join up; web events carry `platform: 'web'`.
All of it is in `apps/web/src/lib/analytics/`, started once from
`src/instrumentation-client.ts`. `NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN` empty
means analytics is off and every call is a no-op.

- **One way out.** `track()` in `client.ts` takes only the names and property
  shapes in `events.ts`, so a typo fails type checking. Do not import
  `posthog-js` anywhere else. Event names never change once shipped: a rename
  splits every funnel that uses it.
- **Consent decides identity** (`cookieless_mode: 'on_reject'`). Before an
  answer PostHog sends and stores nothing, and `track()` holds events in
  memory until the answer comes. Yes means cookies and `identify(uid)`; no
  means cookieless counts, which only work while "cookieless tracking" is on
  in the PostHog project (otherwise PostHog drops those events silently).
- **The ask is a dialog that must be answered**
  (`component/analytics/AnalyticsConsent.tsx`), not a card. The first day
  ends in full page loads (end of onboarding, joining a project, making one),
  and those wipe events held in memory. Signed-out pages are never asked, so
  their events (login-page store badges, docs link) only arrive from a
  browser that already answered. People change the answer on `/profile`.
- **`logout()` calls `resetAnalytics()`, and `posthog.reset()` also clears
  the consent answer.** That is deliberate: the next person on a shared
  computer is asked for themselves.
- **What is collected is decided in code, not in PostHog's settings.**
  `advanced_disable_flags: true` means no `/flags` call and no remote config,
  so switching on replay, heatmaps, web vitals or surveys in the project does
  nothing here. Autocapture and recording are off too.
- `before_send` drops every event while a superadmin impersonates someone,
  sets `$geoip_disable` so PostHog adds no IP-based location (it otherwise
  writes city, postal code and coordinates even with IP discard on in the
  project, and the consent text promises no locations), and strips the query
  string and hash from every URL-like property except `utm_*`: Auth0 returns
  with `?code=` and invite links carry ids. Failure
  reasons go through `failureReason()`, which prefers the API's stable `code`
  over its message.
- Traffic goes through `/relay/*`, rewritten to PostHog in `next.config.ts`
  (an obvious name like `/ingest` or `/analytics` gets blocked).
  `skipTrailingSlashRedirect` is required: PostHog paths end in `/`.
- `signup_completed` has no client flag to read. `/users/me` returns
  `createdAt`, and `lib/analytics/signIn.ts` counts a fresh Auth0 code
  exchange whose user row is newer than the token's `iat` as a sign-up. Both
  clocks are servers'.
- Locally, StrictMode runs mount effects twice, so `leaderboard_opened` and
  `data_explorer_tab_opened` show up twice from `localhost`; production sends
  one. The SDK also tags localhost visitors `$internal_or_test_user`.

## Web routing and layout

`URL-ROUTING-MIGRATION.md` at the repo root is the full plan and is accurate;
the migration has landed. Shape of `apps/web/src/app`:

- **`(dashboard)/project/[projectUid]/*`** -- the real project pages (overview,
  sites, species, team, intervention, new-intervention, monitoring-plots,
  bulkupload, forms, approvals, dataexplore, leaderboard, settings, treematch,
  device-management, newsite). The `[projectUid]/layout.tsx` reads
  `useParams()` and hydrates `useProjectStore` from the URL -- **the URL is the
  source of truth and the store is a derived cache**, which is what let the ~34
  existing `selectedProject` readers stay unchanged. It renders a spinner until
  the store matches the URL and a "Project not found" panel for an id the user
  cannot access.
- **`(workspace)/workspace/[workspaceUid]/*`** -- general, members, projects,
  approvals, activity.
- **`(standalone)/*`** -- the landing `/`, `/onboard`, `/create-project`,
  `/profile`. All three route groups check `MAINTENANCE_MODE` in their layout.
- **`app/dashboard/*` is two things at once.** Most files are 1-line permanent
  redirect stubs, kept on purpose because real users have bookmarks and shared
  links (bare `/dashboard` preserves the query string so invite params still
  reach the modal). But the same folder still holds **live shared modules the
  new routes import**: `DashboardClientLayout.tsx` and the whole
  `dashboard/workspace/components/` set. Do not delete `app/dashboard`.
  `app/dashboard/productpage` is the product-page POC, behind sign-in on
  purpose; `/login` still serves the real login screen.
- There is **no `middleware.ts`**. `localStorage('project')` is gone; landings
  resolve through `selectedProject`, then `user.primaryProjectUid`.
- Link with `projectHref(uid, subpage)` from `src/lib/projectRoutes.ts`, and
  gate UI with `isProjectAdmin` / `canWriteToProject` from
  `src/lib/projectAccess.ts` -- those constants are the client half of the
  server's `@ProjectRoles(...)` and must be kept in step. They are UX gates
  only.
- **A failed load is not an empty list.** The fetch helpers never throw, so check
  `statusCode` and show `LoadFailed` (`src/component/LoadFailed.tsx`) with its Try
  again button. "Project not found" is only for a real refusal (4xx).
- **What a person may open or do in a project comes from `useProjectAccess()`**
  (rules in `getProjectAccess`, same file). The menu, `ProjectRoleGate` and the
  buttons read it. It counts `extraPermissions` too, so a contributor with
  `approve_site` or `manage_form` gets that page. On a platform project the
  project role alone does not allow a review decision, as in
  `ApprovalDecisionGuard`.
- **Do not check the workspace slug on the web.** The project routes send
  `isPlatform`; the rule is `isPlatformWorkspace` in
  `apps/server/src/projects/platform-project.util.ts`.

Two checklist items in the migration doc are still open, both needing a browser
with real auth: confirming the 34 store readers against URL hydration, and the
end-to-end runtime verify (deep links, invite join, not-found/no-access,
impersonation exit).

## Landmarks and patrols

- **A landmark is a named place in or near a site** (nursery, school, water
  source), a point or a drawn area, in `site_landmark`. It is not an
  intervention: no capture flow and no approval. Web only. It is added from
  the Sites page's full screen map (owner or admin) and shown on the overview
  map too. Private by default; never serve a private one from a public
  endpoint.
- **A patrol is recorded offline on the phone and uploaded once, whole**, when
  the user asks: from the tile on the home map, the Patrols screen or the
  patrol's details. All three go through `src/patrol/usePatrolUpload.ts`. The
  main sync does not touch patrols.
  The upload is idempotent on (project, `clientId`). On the web, contributors
  see only their own patrols.
- The background location task is defined in `src/patrol/patrolTracking.ts` and
  must be imported at the top of `App.tsx`. Android uses a foreground service,
  without `ACCESS_BACKGROUND_LOCATION`, on purpose. Changing any of this needs
  a native rebuild.
- **On Android, "tracking is running" does not mean it records.** After a
  reboot, an app update or a kill by the OS the task comes back without its
  foreground service. So `startPatrolTracking` always starts it again there,
  and `useAppStartup` does that each time the app is opened. Fix times are
  satellite time and the patrol's start and end are phone time;
  `src/patrol/fixClock.ts` lines them up when the phone's clock is wrong.
- **A Garmin can record the route** (`src/patrol/PatrolGarmin.tsx`, mounted above
  the navigator so it outlives the patrol screen). The phone's GPS never stops:
  its fixes are left out while good Garmin points arrive and count again 20 s
  after the last one. `patrolTracking.ts` decides that on times, because Android
  stops JavaScript timers while the screen is off. A patrol and the Garmin tile
  on a map share the one native link, counted in `nativeTransport.ts`.
- Patrols stay on the phone after a logout, so each one keeps the `user_id` of
  the person who recorded it, and only that person sees and uploads it.

## Remeasurement reminders

- **The schedule is `project.metadata.remeasurement`**: on or off, months between
  visits, and an own frequency (or never) per site. Off by default. The old
  `project.revision_periodicity` and `tree.next_measurement_date` columns are not
  used by this.
- **Nothing is stored on a tree.** Due = last visit or planting date plus the
  frequency, worked out when read (`apps/server/src/remeasurement/`). The last
  visit comes from `tree_record`, because `last_measurement_date` is mostly empty.
- **Reminders scan every hour and need `REMEASUREMENT_REMINDERS=true`**, in one
  deployment only: a copied database holds the push tokens of real phones. Each
  person hears once about a tree becoming due, in their morning and at most once a
  week per project. What was announced is read from their `notifications` rows with
  category `remeasurement`, so do not hard-delete those. A
  reminder is never sent a second time, also not when the push failed or was not
  opened: it waits in the list and in the unread count.
- "Newly due" also counts from an approval, and, for a member given access to a site
  later, from that change (read from `audit_log`, the membership has no date for it).
- **The phone gets due dates from `GET /mobile/remeasurement/due`** and keeps them in
  a file (`apps/mobile/src/remeasurement/`), because it never learns about visits by
  others. `applyDueTrees` turns them into the stored flags the map reads. A skip
  stays on the phone.

## Site grid and water check

- **A site grid is per site**, 100 m cells named like D4 (columns run west to
  east, rows south to north). The server builds it once with PostGIS
  (`PUT /projects/:id/sites/:siteUid/grid`, owner or admin) and stores it in
  `site.metadata.grid`, so every client reads the same numbers. There is no
  table or migration. A record's cell is worked out when read, never saved.
  Only that route may write a grid. `parseSiteGrid` exists three times (server,
  web, mobile) and refuses a grid that is too large or has odd ranges, because
  every cell is drawn. Keep the three in step.
- Mobile gets grids in a project-level `siteGrids` map, not inside each site:
  older app builds spread a site straight into Realm, where an unknown key
  breaks their sync.
- **The water check** (`utils/map/waterCheck.ts`, mobile only) reads the
  vector tiles already on the map, so it also works in saved offline areas.
  The satellite style carries those shapes as near-invisible layers just for
  this. It asks, it never blocks: mangroves are planted in water. The question
  is the system alert on purpose: iOS cannot open one of our modals while
  another (averaging, Garmin, poor accuracy) is still closing.

## Public project page

A project can publish a one-page, unauthenticated summary of its work at
`/p/:slug` (the project uid also resolves). Built on
`feature/public-dashboard`.

**Users call it the "Impact Page"; the code calls it the public page.** Every
string a person reads (settings tab, editor, preview, product page, Swagger
tags) says "Impact Page". Identifiers, file and folder names, URLs (`/p/`,
`/embed/`, `/api/public-page/*`), response `code` strings and the stored
`project.metadata.publicPage` key keep the old name on purpose: renaming them
would break saved settings, shared links and API clients. Use "Impact Page" in
any new copy.

- **Opt in is explicit and off by default.** The switch is
  `project.metadata.publicPage.enabled`, read through
  `resolvePublicPageSettings` in
  `apps/server/src/public-page/public-page.types.ts`. It is deliberately **not**
  `project.isPublic`, which defaults to `true` on every row and would put every
  project on the open internet on day one.
- **Site polygons only.** `geoDetail` is pinned to `'site'` in the resolver,
  so a stored value cannot widen what is published. Individual tree
  coordinates are never served, and every theme prints that rule in a visible
  caption rather than only in code.
- **A biodiversity claim needs a source.** `scientific_species.is_native`
  defaults to `true` and `pollinator_friendly` to `false` on every row, and
  the enrichment columns (`conservation_status`, `carbon_sequestration`,
  `family`, `gbif_id`, `verified_at`) are empty across all ~60k rows. So
  `loadSpecies` nulls every biodiversity field unless the row has provenance
  (`verified_at`, `data_source` or `gbif_id`), and publishes
  `totals.speciesAssessed`. Blocks drop the Native and Conservation columns,
  the badges and the summary line when that count is zero, rather than
  printing a column default as a finding. It is a gate, not a switch: enrich
  the table with a source and the fields reappear on their own.
- **Published records only**: the aggregate read goes through
  `publishedInterventionFilter` / `publishedSiteFilter` and
  `fieldInterventionsOnly`, so nothing pending or rejected and no monitoring
  plot reaches the page.
- A project whose page is off answers the same 404 as one that does not
  exist, so the endpoint cannot be used to enumerate private projects.
- **Nothing about single contributors is published unless
  `showContributorNames` is on**, not even initials: a contributor can be a
  child. Off (the default), the server sends only how many people took part
  (`people.members` is empty). On, it sends names and faces, and a user who is
  `isPrivate` as initials. The client cannot leak what it was never given.
- **The hero cover is picked in this order** (`loadCover`): the page's own
  `publicPage.coverImage` (uploaded in Settings > Public page), then
  `project.image`, then the "Project images" gallery (`image` table,
  primary-marked first, then newest, never `isPrivate` rows). The middle step
  rarely fires: nothing in the app writes `project.image`, only migrated
  projects carry one. Gallery add/delete drops the public-page cache
  (`dropPublicPageCache` in `projects.service.ts`, keys from
  `publicPageCacheKeys`) and pings `/api/public-page/revalidate`, so a new
  cover shows immediately. The photo wall is separate: tree, then
  intervention, then site photos, never the gallery.
- **Custom images are filenames, never URLs.** The cover and the `image`
  block (repeatable, uploaded from the layout editor) store only the bare
  filename the presign upload returns, in the `project` folder, and it must
  match `PUBLIC_PAGE_IMAGE_FILENAME` (`<ms timestamp>-<random>.<ext>`, raster
  types a browser can show; HEIC is refused). This is a security boundary:
  `cdnUrl` passes any `http(s)://` value straight through, so a free string
  would let a stored layout point a public page at any image on the internet.
  The rule is enforced three times - the DTO on save, the sanitizer and
  resolver on read, and `ImageBlock` on render - and
  `apps/server/scripts/public-page-image-check.ts` covers the first two.
  Keep the regex mirrored in `apps/web/src/components/public-page/types.ts`.
  An upload is not a publish: the file goes to storage when chosen, but only a
  layout or settings save puts its name on the page.
- **The photos block can be given a chosen set** ("Choose photos" in the
  editor): up to 12 `{ folder, image, caption? }` picks in the block's
  `content.photos`, from `GET /api/projects/:id/public-page/photos` (owner or
  admin; published tree, intervention and site photos plus non-private gallery
  images, paged) or uploaded on the spot. A stored pick is only a claim:
  `resolvePhotoPicks` re-checks every field-photo pick against the project's
  own published, not-deleted records each time the page is built and returns
  the survivors as `photoPicks`, so a photo from another project, or one whose
  record was later deleted or rejected, simply does not show. With no
  surviving picks the block falls back to the newest photos. Field-photo
  names follow the looser `PUBLIC_PAGE_FIELD_PHOTO_FILENAME` (migrated
  records use older naming); `project` uploads keep the strict rule. The
  folder decides the rule, so the DTO uses one custom validator over the pick:
  `@ValidateIf` would switch off *every* validator on the property, not just
  one.
- **Do not run a bounded-repeat regex over a large table in Postgres.**
  `image ~* '...{0,200}...'` on the ~45k-row `tree` table cost ~2s per call
  (the planner filtered before the project join); `*` plus a
  `length(...) <= n` check matched the same rows in ~30ms. The photo list uses
  the coarse SQL form and then applies the exact JS rule to what comes back.

**Server**: `apps/server/src/public-page/`. `GET /api/public-page/:slugOrUid`
is `@Public()`, IP-rate-limited to 60/min, envelope-wrapped, cached 5 minutes.
Misses are negative-cached for 60s (most traffic to a public endpoint is for
pages that do not exist, and each miss would otherwise cost a project lookup),
and this is the one enveloped route that answers a real HTTP 404 with the 404
envelope rather than HTTP 200: a CDN must not cache "not found" as a success.
Hits carry `Cache-Control: public, max-age=60, s-maxage=300,
stale-while-revalidate=600`; misses `max-age=15, s-maxage=60`, so a page that
was just switched on appears through a CDN within a minute.
`GET`/`PATCH /api/projects/:id/public-page/settings` is owner-or-admin and
merges into `metadata` rather than replacing it. The settings controller is
separate from the public one on purpose: that class carries a class-level
`@Public()`. `apps/server/scripts/public-page-smoke.ts` builds the full
payload for any project read-only (no flag flip, no cache) and prints a
summary per section - the quickest way to see what a project's page would
hold. `scripts/` is excluded in `tsconfig.build.json`; keep it that way or
`nest build` shifts its dist layout and `node dist/main` breaks.

**Search engines may index `dash.treemapper.app` and nothing else**, decided per
request by the host (`next.config.ts` headers and `lib/searchIndexing.ts`, kept
in step), because every deployment runs the same build. Invite links and
signed-in screens carry `noindex` there too. Do not add those to `robots.ts`: a
crawler that may not open a page never sees its `noindex`. `app/sitemap.ts`
lists every published Impact Page from `GET /api/public-page`; nothing links to
them, so that is how crawlers find them.

Page copy must not promise what a project's data does not show: many trees have
no photo and no position of their own, so no "every tree was photographed".

**`fetchPublicPage` answers null only for a 404 and throws on anything else.**
Next keeps the last good page when a rebuild throws, but caches "not found" for
5 minutes, so turning a 429 or a 500 into null takes a live page down. Next's
own server-side calls also skip the 60/min limit (`skipInternal` on
`IpRateLimitGuard`): they all come from one address, so visitors would share one
budget.

**Every write that changes or takes down a page must drop its cache.** On the
server that is `ProjectCacheService.invalidatePublicPage(uid, slug)`, after the
commit: settings, project edit, delete, suspend and transfer do it. On the web it
is `revalidatePublicPage` (`components/public-page/revalidate.ts`), after the
save. A new write path needs both, or a deleted or suspended project stays
public for minutes.

**Species named "Unknown" are not species.** `splitUnidentified` takes them out of
the count and puts their trees in one last row without a name.

The three cache layers tier up: Nest in-memory (5 min) -> CDN via the headers
above -> Next ISR, which statically regenerates `/p/[slug]` and its three file
routes every 5 minutes. A save also POSTs
`/api/public-page/revalidate` (unauthenticated on purpose: it can only ask
Next to rebuild a `/p` path, and the backend cache absorbs the rebuild), so
enable/disable/theme changes show immediately instead of on the next timer.

**Web**: `apps/web/src/components/public-page/` plus `app/p/[slug]/`. The
architecture is one data payload and four skins:

- `themes.ts` is the whole theme system. A theme is a token set, an ordered
  block list and a copy tone, nothing else. Adding a fifth theme is an entry
  in `THEMES`, with no new markup.
- `blocks/` holds the shared components. Every theme uses the same ones and
  they branch only on `spec.variant` where the layout, not the styling,
  genuinely differs. `blocks/index.ts` is the registry; themes name blocks by
  id and never import one.
- `copy.ts` holds the wording per tone (`formal` / `warm` / `simple`).
  `resolveCopy` flattens it to plain strings before rendering: blocks do not
  call functions, and functions cannot cross the server/client boundary
  anyway.
- Styling is `--pp-*` custom properties set on the page wrapper. The page must
  not inherit the app's `--radius: 0` or its fonts, so it declares its own
  scale and loads its own faces (`fonts.ts`), attaching only the variables the
  chosen theme lists.
- Only two client components: the map and the share buttons. The share buttons
  take four plain strings, not the payload. An earlier version passed the
  whole copy object and serialised every heading on the page into the HTML,
  including ones its theme never rendered.
- **Previews are protected and live outside `/p/`.** `/preview/:projectUid/:theme`
  renders any of the four themes, including for a page that is not published,
  which is exactly why it must not be served by the open endpoint. It is a
  client component so it can send the bearer token, and its data comes from
  `GET /api/projects/:id/public-page/preview`, owner or admin behind
  `ProjectPermissionsGuard`. It takes a project **uid**, not a slug, because
  the guard resolves membership by uid. Unauthenticated, the server renders
  only a spinner: no project name and no figures reach the HTML. `robots.ts`
  disallows `/preview/` in production and the route sets its own `noindex`.
  Do not move it back under `/p/`: that namespace is public and the preview
  ignores the `enabled` flag.
- `sites.geojson` and `data.json` route handlers re-serve exactly what the
  page was rendered from.

**Arranging the page.** A theme's block list is the default, not the ceiling. A
project can save its own order per theme in
`project.metadata.publicPage.layouts[theme]`; `resolveLayout` in
`components/public-page/layout.ts` picks the saved list or falls back to the
theme's own. Three rules hold it together:

- **An override, never a copy.** A project that has arranged nothing stores
  nothing and keeps following its theme as the theme improves. Saving an
  arrangement that happens to match the theme *clears* the override rather than
  pinning today's version of it (`matchesDefault` in `layout.ts`).
- **Per theme.** A block's variant is a theme decision (`numbers` is `display`
  in Story and `rules` in Report) and Full splits its blocks across two
  surfaces, so one shared order could carry neither.
- **Bad data falls back, it never blanks.** Both sides clean a stored layout
  instead of trusting it: `sanitizePublicPageBlocks` on the server,
  `resolveLayout` on the web. An unknown block id is dropped, a repeated key
  reassigned, text trimmed to length, and a layout left with nothing in it is
  discarded so the theme default renders.

The editor **is** the preview (`components/public-page/editor/`), reached from
`/preview/:projectUid/:theme`. `PublicProjectPageView` takes an optional
`blocks` list and a `wrapBlock` callback, and that pair is the entire seam: the
editor puts a toolbar around each real block rather than drawing a stand-in, so
what is arranged is the page a visitor gets. Two things in there are
deliberate and will look like omissions. Nothing moves during a drag -- these
blocks are hundreds of pixels tall, so a drop line marks the landing place and
the page reflows once, on drop -- and a block's own content takes no pointer
events while editing, or the map pans under the cursor and links navigate
away mid-drag. Saving `layouts: { <theme>: null }` resets that theme.

Two blocks exist for arranging rather than for any theme default: `timeline`
(the quarterly chart, which the Work block still shows inline in its `split`
variant through a shared `TimelineChart`, so there is one copy of it) and
`text`, the only block whose words a person types. That text is plain, rendered
as text nodes, length-capped by the server, and travels *inside* the layout, so
there is no second place page copy can live.

**Previewing without the backend**: set `PUBLIC_PAGE_SAMPLE=true` with
`NODE_ENV=development` and `fetchPublicPage` returns the fixture in
`components/public-page/sample.ts` instead of calling the API. Double gated so
it cannot reach a deployed build. Every figure in it is invented; do not put it
in front of a partner.

**Turning it on**: project settings, "Impact Page" tab
(`settings/component/PublicPageSection.tsx`, owner or admin). Publishing
asks for confirmation and lists what becomes visible, and so does turning
contributor names on, because full names go on the open internet. No consent is
stored per person, so page copy must never say that people agreed. Theme and
cover save immediately. `automaticCover` in the settings answer is the cover the
page uses when none is chosen; it is read only.
Each theme card links to its preview at `/preview/:projectUid/:theme`, which
works whether or not the page is live and is also where the blocks are
arranged.

## Mobile app architecture

`apps/mobile` is the largest workspace (~750 files) and shares nothing with
web or server. Expo 55 / RN 0.83, bare workflow (checked-in `android/` and
`ios/`), app version in `app.json` (3.0.6), bundle id `org.pftp.treemapper`.

- **Realm is the primary store, not a cache.** `src/db/schema/` (~40 object
  schemas) is the local model; `schemaVersion` is **36** in
  `src/db/RealmProvider.tsx`, and `src/db/migrations.ts` holds the hand-written
  migrations (v24, v27 both backfill a new `sync_status`). Bumping a schema
  means bumping that version. `appRealm` is a module-level singleton so
  non-React code (sync helpers, session manager) can write without a hook.
- **Redux Toolkit holds session and UI state only** (`src/store/slice/*`:
  app, user, project, gps, map bounds, sample tree, sync, take-picture, temp),
  persisted with redux-persist. Field data lives in Realm.
- **Sync is a derived priority queue, not a diff.**
  `utils/helpers/syncHelper.ts` walks unsynced Realm interventions and emits
  typed ops (`intervention`, `singleTree`, `sampleTree`, `treeImage`,
  `remeasurementData`, `remeasurementStatus`, `skipRemeasurement`,
  `plannedTree`) with a priority, and each record walks a status machine
  (`PENDING_DATA_UPLOAD` -> `PENDING_SAMPLE_TREE` -> `PENDING_TREE_IMAGE` ->
  `SYNCED`). `components/intervention/SyncIntervention.tsx` drives it;
  monitoring plots have their own pair
  (`SyncMonitoringPlot.tsx` + `monitoringPlotSyncHelper.ts`).
- **Failures are triaged, and that distinction matters.** A 4xx other than
  401/408/429 means the server read the payload and rejected it, so retrying
  the same bytes can never work: the record is **quarantined** by setting
  `fix_required`, dropped from the sync queue, and shown as "Fix Required"
  until the user edits it (editing resets it to `"NO"`). 5xx and network
  errors -- which `customFetch` reports as status 500 -- stay queued.
  So the server must never answer a fault of its own with a 400: a write the
  app syncs ends its `catch` in `toSyncException`
  (`apps/server/src/common/utils/db-error.ts`). It gives 400 only for a record
  the database refused or a date that does not exist, 503 for a database fault
  and 500 for any other error, a bug of ours included. So check what a phone
  sends and throw a `BadRequestException` for it: a bad value that only makes
  the code crash stays in the queue and is sent again for ever.
  `INCOMPLETE_DATA` is no refusal: it marks a downloaded record with gaps, and a
  visit on it still goes out. Ask for the queue with `SENDABLE_FILTER` and
  `NEEDS_FIX_FILTER` (`syncHelper.ts`), not with a query of your own.
- **Every upload carries the phone's own id, so a repeat is saved once.** The
  app sends `clientId`, the same on every try. For an intervention (a single
  tree included) and a plot it is `intervention.idempotency_key`. A sample tree
  is a `tree` row with no such column, so its `uid` is made from the parent and
  the `clientId` (`mobile/client-tree-uid.ts`) and the unique index on
  `tree.uid` does the rest. Do not change that recipe. A visit keeps it in
  `tree_record.metadata`. App versions up to 3.0.9 send no id for single trees,
  sample trees and visits to them, and can still double those.
  - Two tries can run at the same moment. Lock the parent row (`FOR UPDATE`)
    first, then look for the repeat in the same transaction.
  - A repeated plot or plant can hold visits, observations and photos noted
    since the first try, and the phone counts them as sent after the answer. So
    the server stores what it does not know yet (`addWhatIsNew`,
    `addNewVisits`).
  - On the phone an edited visit or observation gets a new id, or the server
    would skip the correction. After an upload mark only what was in it as sent,
    never what was noted while it ran.
- **A record made on this phone keeps its own ids for good.** After the upload
  its server id is only in `location_id` (trees: `sloc_id`), while a downloaded
  record uses the server id everywhere. So never look a record up by
  `intervention_id` alone: `findOwnRecord` in
  `interventionHelper/storedRecord.ts` finds both kinds. A Refresh goes through
  `mergeServerRecord` there. It takes over what the dashboard can edit and
  leaves the photo, the visits, the form answers and the own ids alone. A
  record that is not fully synced is skipped. `interventionExists` answers
  false for own records on purpose, see the comment there.
- **A single tree takes its server ids in one Realm write** (`updateSingleTreeStatus`):
  two writes left a tree without an id when the app closed in between, and its photo
  waited for ever. `repairHalfUploadedTrees` frees such trees from older versions at
  every start by using the id of the record, which the photo and visit routes also
  accept for a single tree. Never send such a tree again: those versions sent no
  `clientId`, so the server would save it twice.
- **A photo whose file is gone does not hold its record back.** Ask `photoFileExists`
  (`fileSystemHelper.ts`) before an upload. It says no only when the file is surely
  gone, and then the record goes without the photo.
- **Read a typed plot number through `decimalText`** (`validationHelper.ts`): many phone
  keyboards write 1,5, and `Number('1,5')` is not a number.
- **A site drawn on the phone is saved there first** (`src/sites/`). The phone
  picks its uid and the server saves it under that (`clientId` in
  `CreateSiteDto`), so the id never changes and records can use it at once. Until
  it is uploaded the row has `not_uploaded`, and every project refresh must keep
  it. Sites go up before records: the server answers 404 for an unknown site, and
  the app would quarantine the record. So records in a waiting site wait too.
- **Data of a project the person no longer has is removed from the phone**
  (`hooks/useGoneProjects.ts`, `db/goneProjects.ts`), but only what the server has
  as well. It asks `GET /mobile/user/project-ids`, not the project list, which
  leaves out observers. That route must follow the same rule as the record
  download, or records are removed and downloaded again for ever. A project that
  is new on the phone gets its own records only
  (`GET /mobile/project/interventions?project=`), because the check for new records
  never reaches old ones. The loops are in `interventionHelper/recordDownload.ts`.
  What is still to fetch is kept in `appState.projectsToFetch`, so a download that is
  cut off goes on from there. The server names the project back in its answer; an
  older one does not, and then the phone downloads everything as before.
- **Sizes are stored in metres and centimetres.** Some people see feet and
  inches (`nonISUCountries`). Save a size field through `sizeToStore`
  (`utils/constants/measurements.ts`): it converts only what the person typed
  and keeps a size nobody touched exactly as it was.
- **Plot refresh keeps unsent work** (`applyServerPlots`, `mergePlants`).
  Inside a Realm write, a query result is live and also holds rows created a
  moment ago, and creating an object whose primary key exists throws unless an
  update mode is passed. Both have broken this refresh before.
  Do not keep Realm objects in React state: drawing one that was deleted closes
  the app. Filter while rendering (`EcosystemList.tsx`).
- **Two backends.** `EXPO_PUBLIC_API_ENDPOINT_MOBILE` is the TreeMapper server
  and serves nearly everything; `EXPO_PUBLIC_API_ENDPOINT` is the **old**
  Plant-for-the-Planet backend and is used for only three things (species
  read/write, delete account). `.env.sample` documents the second but not the
  first, so a fresh clone silently posts to `undefined/...`.
- Auth is `react-native-auth0` with the credentials kept in the native store.
  `api/sessionManager.ts` owns one shared `refreshSession()` used by both the
  proactive expiry check and the reactive 401 retry in `customFetch`, with an
  in-flight promise so concurrent callers refresh once. **A failed refresh logs
  out only when Auth0 has rejected the session** (`isSessionDead`: no stored
  credentials, or `RENEW_FAILED`), and that logout wipes synced local data.
  Everything else keeps the user signed in on the cached token. That list is
  an allowlist on purpose. "Log out unless offline" is the wrong test, because
  field users with weak signal still show as connected while the request times
  out, and on iOS a network failure arrives as `UNKNOWN_ERROR`, not
  `NO_NETWORK`. Logging out in the field is the worst case: the user needs
  signal for a browser sign-in before they can capture again.
- Navigation is one big `createNativeStackNavigator` (`src/navigation/
  RootNavigator.tsx`, ~60 screens) over a bottom-tab home. Deep links come in
  through `applinks:treemapper.app` / `dev.treemapper.app`.
- **Additional Data is retired; Forms replaced it.** The on-device form builder
  (sidebar "Additional Data", its metadata key/value tab, and the JSON
  import/export) is gone: the sidebar entry is removed and `AdditionalData`,
  `AdditionDataElement`, `SelectElement`, `LocalForm`, `ImportForm` and
  `MetaDataElement` are no longer registered in `RootNavigator`. The capture
  flow now goes straight to `DynamicForm` (the built-in per-intervention-type
  form from `setUpIntervention` in `utils/helpers/formHelper/selectIntervention`,
  which was never part of Additional Data).
  Extra fields come from `ProjectForm`, defined on the web dashboard.
  The screen and component files are deleted, but the route names are still in
  `RootStackParamList`, so navigating to one compiles and fails at runtime.
  Answers already captured on an intervention
  (`Intervention.form_data`) are left alone and still upload.
- **The definitions an older build created are kept, and offered for sync.** A
  device that used the builder still holds its forms in
  `RealmSchema.AdditionalDetailsForm`, and nothing deletes them: an earlier
  launch-time wipe (`db/legacyAdditionalDataCleanup.ts`) was removed before it
  reached a release, because those forms are the only copy their author has.
  `LegacyFormsView` lists them, `LegacyFormSyncView` pushes one into a
  project's Forms, and `FormsView` carries the banner that leads there. The
  write is the ordinary `POST /projects/:uid/forms` the dashboard uses, so
  there is no migration endpoint and the usual owner/admin-or-`manage_form`
  rule applies; the form is created **published**. `utils/helpers/formHelper/
  legacyFormConverter.ts` does the mapping and is lossy on purpose: `HEADING`
  becomes a section boundary, `GAP` has no target and is dropped, `YES_NO`
  becomes a two-option radio, and the old `key` is gone because a form answer
  is now keyed by `slugifyLabel(field.label)`. It returns every dropped element
  so the review screen can name them. A synced row is stamped with
  `migrated_at` / `migrated_form_id` and stays as history. The metadata tab's
  key/value rows are deliberately left where they are: they were default values,
  not a form, and that job belongs to the per-intervention metadata card now.
- **Extra data is added per intervention, from the review screen.** The two
  cards on `InterventionPreviewView` (`InterventionAdditionalData` and
  `InterventionMetaData`) each carry an Add button that opens
  `AddInterventionDataView` (label, value, unit, public/private). The additional
  card appends a `FormElement` to `Intervention.additional_data`; the metadata
  card writes an entry into `Intervention.meta_data`. Both are gated on
  `status === 'INITIALIZED'`, because there is no API to change an intervention
  once it uploads -- a field added later would never leave the device. Keys are
  slugged through `formHelper/slugifyLabel.ts`, the one definition forms and
  metadata share, and a repeated label on the additional side gets a numeric
  suffix because `handleAdditionalData` keys the upload payload by `key`.
  The metadata card lists every public entry plus the private ones the user
  typed here (`elementType: 'metaData'`); private form answers stay with the
  form that collected them rather than being repeated on every preview.
- **Guided tours are a card, not an overlay.** "Show me how" (`GuidedToursView`,
  from the side drawer) lists eight walkthroughs from `hooks/useTourCatalog.ts`;
  each entry's `begin` navigates and calls `startGuide`. The steps are data in
  `src/guide/guides.ts`, the state is `src/guide/guideStore.ts`, and the only UI
  is `components/guide/GuideCard.tsx` (mounted once in `App.tsx`, above the
  navigator) plus `GuideTarget`, which draws a ring around its own children.
  Nothing blocks a touch, so the user does the real thing and the card follows.
  **The step shown is derived, never counted**: the first step whose `screens`
  holds the focused route (fed by `NavigationContainer.onStateChange`), whose
  `showWhen` holds and whose `doneWhen` does not. Screens report conditions with
  `useGuideSignal` (live state, cleared on unmount: "a pin is placed") or
  `guideEvent` (one-shot: "the intervention was saved"). So back, abandoning
  halfway and detours all land on the right instruction, and `stopGuide`
  leaves nothing behind, because screens hold no walkthrough state. Action
  steps have no Next button on purpose; only explain-only steps
  (`acknowledge`) get "Got it". A step that should advance needs a condition
  from the screen, not a button. `@wrack/react-native-tour-guide` replaced this
  before: it put a press-blocking overlay over everything but a spotlight hole
  and kept its own step counter, which is what made actions fail and the text
  drift from the screen. It is no longer imported.
- **Garmin GPS: the JS half is built, the native half is not.** A Garmin
  device tile sits on every map that captures a coordinate (`PointMarkerMap`,
  `PolygonMarkerMap`, `SiteCreationMap`, `CreatePlotMapDetail`,
  `PlannedTreeLocationView`), opens a modal and drops the point the watch
  sends onto the marker. The watch app is published and its contract is
  `PROTOCOL.md` in `Plant-for-the-Planet-org/treemapper-garmin`, which also
  carries a working Kotlin reference (`android-demo/.../WatchLink.kt`).
  `src/garmin/protocol.ts` mirrors that file; keep the two in step, and treat
  the watch as fixed, because it is already in the store.
  The constraint that shapes the whole flow is a platform limit:
  `Position.enableLocationEvents()` is restricted to device apps and widgets,
  so a Connect IQ background service cannot turn the receiver on and the watch
  app must be in the **foreground** to give a fresh fix. The phone can launch
  it remotely, but then pays the whole cold acquisition, which runs to tens of
  seconds under canopy. That is why `useGarminFix` has two separate waiting
  states (`waking`, `acquiring`) and shows live quality through both.
  Three things are easy to get wrong here:
  **the watch only speaks when spoken to** -- `ready` answers `hello` or
  `ping` and is otherwise sent just once, at app start, so a phone that stops
  pinging freezes its quality readout; **quality is an enum, not metres**
  (0-4, no metric accuracy exists on Connect IQ) and the phone owns the policy,
  so a point below 3 is offered with a warning rather than refused, because
  under canopy 2 may be the best reading all day -- note the user-facing words
  deliberately differ from Garmin's enum names, 3 reads "Good" and 4 reads
  "Excellent" since both are fine to record on, and the mock never reports
  below 3 unless its `poor` scenario is asked for by name; and **optional fields are
  absent, not null**, so read a missing key as null.
  `createGarminTransport` returns the native link if it exists, a mock in
  development, and **null in a release build** -- the tile hides rather than
  producing a coordinate that would be indistinguishable from a surveyed one.
  `setMockScenario` in `src/garmin/mockTransport.ts` picks which failure to
  rehearse, and `setMockDevice` sets the model the simulation claims to be
  (default `GPSMAP H1i Plus`, Garmin's current flagship handheld). **Vocabulary
  is split on purpose**: `protocol.ts` says "watch" wherever `PROTOCOL.md`
  does and the wire value `src: "watch"` keeps that spelling because the
  published Connect IQ app sends it, while everything a user reads says
  "device" or "your Garmin" -- Connect IQ runs on handhelds as well as
  watches, and handhelds are what field teams carry. Do not reconcile the two
  by renaming the wire. The native module is specified in `src/garmin/nativeTransport.ts`:
  Android is a local Expo module over
  `com.garmin.connectiq:ciq-companion-app-sdk` from Maven Central, needing a
  `<queries>` entry for `com.garmin.android.apps.connectmobile` (without it
  the SDK cannot see Garmin Connect on Android 11+ and fails as "service
  unavailable"); iOS needs a framework downloaded by hand from Garmin's
  developer portal plus the Garmin Connect URL-scheme handoff, so it is not a
  package install. Provenance is kept: `garminMetaData.ts` writes private
  "GPS Source" / "GPS Quality" entries on the intervention (on confirm for a
  tree point, as each corner is taken for a boundary); see the GPS entry below.
- **GPS: one watch, one set of limits, and a record of how each point was
  taken.** `useLocationPermission` owns the only expo-location watch
  (refcounted through `track: true`). The store keeps a converged "best
  recent" fix; `subscribeToLiveFixes` hands every raw reading to averaging and
  to the walked boundary. `src/gps/constants.ts` holds the limits the tile, the
  warnings, the track filter and averaging all read (green under 10 m, poor at
  30 m). Things that are easy to get wrong:
  - The store's `last_fix_at` is the phone's *receive* time, not the fix time.
    Android's fix time comes from the satellites, and a drifted clock (or the
    GNSS week-rollover bug) made every reading look stale.
  - On the tree screen a GPS pin follows the best recent reading until the user
    taps, averages or takes a Garmin fix, and the poor-accuracy check judges
    the pin, not the header. A pin dropped once on the first fix used to be
    saved under a later, better header figure.
  - Provenance is written on confirm into `meta_data.app.location`
    (structured) plus private "GPS Source" / "GPS Accuracy" entries. Sites
    (`metadata.app.location`, through CreateSiteDto's existing `metadata`) and
    plots (`meta_data.app.location`, synced as the plot's metadata) use the
    same place, so one reader covers all three.
    `InterventionPreviewView.setupMetaData` must merge `app`, never replace it.
    Per-tree accuracy is the tree's `location_accuracy` and syncs as
    `metadata.app.locationAccuracy`, which the server copies into
    `tree.accuracy` (`apps/server/src/mobile/location-accuracy.ts`). Do not
    make it a top-level field: the planned-tree endpoint validates with
    `forbidNonWhitelisted`, any server older than the field would answer 400,
    and the app quarantines a record on any 4xx.
  - Use `components/map/AccurateUserLocation`, not `<UserLocation accuracy />`.
    The library draws the circle at a fixed 100 points per metre at zoom 22,
    ignoring latitude; the true figure is about 54 at the equator, so the
    circle was roughly twice too large in the tropics.
  - On Android, Maplibre runs on the `google` location engine (an option of
    its config plugin in `app.json`), so the blue dot and expo-location both
    come from the fused provider. Changing it needs a native rebuild.
  - Crosshair screens (intervention boundary, site, plot) follow the user
    through `hooks/useFollowUser.ts`: Maplibre's native camera tracking, which
    both platforms end on a pan and report through
    `onTrackUserLocationChange` (null = stopped); the locate button resumes it.
    While following, a point is the latest live reading, not the map centre.
    Stop following before any imperative camera move (fitBounds, a Garmin
    fix, the walk's own `course` mode), or tracking pulls the camera back.
  - "Am I at this tree?" (remeasurement) is `src/gps/proximity.ts`: 20 m plus
    the phone's and the tree's errors combined, capped at 30 m, and "unsure"
    rather than "far" when the reading is too weak or old to say.
  - Walked boundaries drop weak readings, jitter and jumps
    (`src/gps/trackFilter.ts`) and keep the screen on while recording
    (`KeepScreenOn`). They record in the foreground only; patrols are the
    background-capable tracker.
  - Averaging (`src/gps/averaging.ts`, the Average button on
    `PinAccuracyBar`) is on every screen that marks a point. On the tree and
    planned-tree screens it moves the pin, which is then confirmed. On
    boundary and site corners, the plot centre and plot plants there is no
    pin, so "Use this point" commits the point at once, the way a Garmin fix
    does, through the same path as a tapped corner (spacing rule,
    back-at-corner-A question, draft). Corners record `source: 'average'`.
    Plot plants have no provenance field, so theirs is not recorded.
- **Offline maps download from a server-built style, never a local file.**
  MapLibre downloads an area from a style *URL*, and on Android it fetches
  that URL through OkHttp, which drops a `file://` URL without an error: the
  pack sits "active" at 0% forever (iOS happens to read `file://`, so this
  looks Android-only). Inline style JSON is not supported either. So
  `src/offlineMap/offlineStyle.ts` sends the tile and glyph templates from the
  two live styles to `GET /api/external/offline-map-style`
  (`apps/server/src/offline-map-style/`), which echoes them into a minimal
  style. Things that are easy to get wrong:
  - **Tiles are found offline by exact URL template**, plus `tileSize` and
    `scheme`. That is why the app sends its templates rather than the server
    keeping a copy. Changing `EXPO_PUBLIC_OFFLINE_LINK`, the Esri URLs in
    `mapStyleOutput.json`, or the satellite `tileSize` orphans every area
    already saved. A new tile host must also be added to
    `OFFLINE_STYLE_ALLOWED_HOSTS` on the server, or the style request is a 400.
  - The server endpoint must deploy before an app build that uses it. The app
    fetches the style once before creating a pack (`checkOfflineStyle`),
    because a pack whose style fails to load never errors; it just waits.
  - **One pack per area holds everything**: satellite photos, the vector
    basemap and its label fonts. The fonts matter: without glyphs a vector tile
    cannot finish layout, so the Map view would stay blank offline. The water
    check (`utils/map/waterCheck.ts`) reads the same vector tiles.
  - 256 px raster tiles are fetched one zoom deeper than the pack's zoom
    (MapLibre rounds `z + 1`), which `tiles.ts` mirrors for its size estimate.
    The Mapbox 6000-tile limit does not apply to `https` templates; the app
    caps an area itself (`MAX_RASTER_TILES`).
  - **The pack database is the catalogue**, not Realm: each area's name,
    date and detail level ride in pack metadata (`offlineAreaStore.ts`). The
    Realm `OfflineMap` table is legacy, read only to list and clean up what
    the previous screen saved. That screen passed the satellite *tile*
    template as the style URL; Esri answered with a JPEG, the "style" parsed
    as empty, and every area it saved completed instantly with no tiles. Its
    delete called `invalidatePack`, which re-validates and frees nothing.
  - Progress events are lossy (iOS throttles all packs on one timer; Android
    can drop the final "complete" if it lands within 300 ms of the last
    event), so the store also polls status while a screen is watching.
    Downloads do not survive an app restart on either platform; an unfinished
    area reads "Stopped" with a Continue button rather than resuming unasked.
- **Store reviews use the store's own card and nothing else.**
  `components/rating/AppRatingGate.tsx` requests it through
  `expo-store-review` right after a save (`registerRatingEvent()` in
  `InterventionPreviewView` and `TreeRemeasurementView`), once the rule in
  `utils/helpers/appHelper/appRating.ts` says a review is due (a week since
  first use, several active days, a few saves, months between asks). Do not
  add a screen of our own before it: Google's In-App Review rules forbid any
  question before or while the card shows, naming "Do you like the app?" as
  the example, and Apple's guideline 5.6.1 disallows custom review prompts.
  That is why the old "Enjoying TreeMapper?" pre-prompt and the sidebar
  "Rate the app" entry are gone. Nor may the card be fired from a button: the
  stores cap how often it appears and never say whether it did, so a tap can
  do nothing. Testing: an iOS dev build shows it every time, TestFlight
  never; Android shows it only in a build installed from Play (internal
  testing track or internal app sharing).
- 6 languages are live (de, en, es, fr, mg, pt-BR), unlike web, which is
  English-only. **A folder under `src/locales/languages` is not a live
  language**: it also needs an import, a `resources` entry and a
  `SUPPORTED_LANGUAGES` row in `src/locales/index.ts`, plus a
  `MOMENT_SUPPORTED_LOCALES` entry for dates. `it` has files but none of that.
  Missing keys fall back to English silently, so compare key counts against
  `en`, and check values too: until 2026-12-14 most of `fr` was untranslated
  English copies. A key defined in two JSON files resolves to the file spread
  last in that language's `index.ts`.
- Crash reporting is Bugsnag, for JavaScript errors only (`@bugsnag/expo` does
  not see native crashes; those are in App Store Connect and Play Console). It
  starts first in `App.tsx`, before the database opens. Debug builds and
  `EXPO_PUBLIC_APP_ENV=staging` report nothing. Console lines, request URLs and
  the IP address are left out on purpose (`utils/bugsnag/bugsnag.config.ts`).
- Analytics is PostHog; push is Firebase Cloud
  Messaging (`@react-native-firebase/messaging`, with Notifee drawing
  foreground notifications on Android; `src/utils/pushNotifications.ts`).
  PostHog runs with `disableGeoip: true` (in `App.tsx`): the SDK's default
  lets PostHog add city, postal code and coordinates from the IP address,
  and the consent text promises no locations. The web dashboard does the same.
  Touch capture sends only `testID` and `ph-label` (`propsToCapture`): the
  library's default also sends the text under the finger.

## Deployment

Heroku, **container stack**, one dyno running **both** apps. `heroku.yml`
builds `Dockerfile` and the release runs `yarn start`, which is `concurrently`
starting `next start` on `$PORT` and the Nest server on `3001`. That is why the
browser calls the relative `/api/server/*` and `next.config.ts` rewrites it to
the local Nest process -- never point the client at an absolute API origin.

- `NEXT_PUBLIC_*` vars are **hardcoded in `heroku.yml`**, not set with
  `heroku config:set`. On the container stack Heroku config vars are not
  available during `docker build`, and `heroku.yml` has no variable
  substitution, so a `config:set` value never reaches the client bundle. Only
  three are live: `NEXT_PUBLIC_AUTH0_CLIENT_ID`, `NEXT_PUBLIC_CDN_BASE`,
  `NEXT_PUBLIC_MODE`.
- `apps/mobile` is excluded from both the slug (`.slugignore`) and the image
  (`.dockerignore`), and the Dockerfile `rm -rf`s it. Mobile ships through Expo,
  not Heroku.
- The deps stage runs `node scripts/check-pinned-deps.js` **before**
  `yarn install --frozen-lockfile`, because yarn 1 only validates the root
  manifest against the lockfile (see Dependency pinning).
- Swagger is served at `/api/docs` in non-production only. Every address except
  `dash.treemapper.app` answers with `X-Robots-Tag: noindex`.
- **The root `start` script is load-bearing; keep both flags.**
  `concurrently --kill-others` stops the other app and exits when either one
  dies, so Heroku restarts the dyno. Without it, a dead API left Next
  answering every API call with a 500 while Heroku still saw a healthy dyno,
  until the next daily restart. The API runs as `exec node`, not through
  `yarn start:prod`, so concurrently's SIGTERM reaches Nest itself and
  `enableShutdownHooks()` runs, and its heap is capped by
  `--max-old-space-size=${SERVER_MAX_OLD_SPACE_MB:-256}`. The container stack
  gets none of the Node buildpack's memory defaults, so an uncapped V8 sizes
  its heap from the host, collects garbage lazily, and the 512 MB dyno swaps
  (R14) until Heroku kills it at 2x quota (R15). Raise the config var when the
  dyno size goes up.
- `CacheService.set(key, value, ttl)` takes **milliseconds** (cache-manager
  7). A bare `300` is 300 ms, not 5 minutes.

## TreeMatch server architecture

Rewritten 2026-07-30 against the 2026-07-28 TTC contract. All three TreeMatch
tables land in one migration here, `0007_overrated_colleen_wing`. The 0006-0009
numbers in the original write-up belong to `feature/treematch`, which kept its
own migration folder and does not line up with this branch.

**Ownership is the whole design**: TTC owns contributions, their absolute
`unitsAllocated` totals, and the `ignored` / `ignoreReason` flags. TreeMapper
owns trees and interventions. Nothing from TTC is mirrored here.

One table, `treematch_allocation`: one row per (`ttc_contribution_id`,
`intervention_id`) pair holding `units` in centi-units (100 = 1 tree, TTC's
scale; convert only at the API boundary, via `treematch/match-math.ts`). No FK
on the contribution id -- there is nothing local to point at. No `project_id`
(join `intervention`), no `created_by_id`, no `deleted_at`: there is no
allocation history and no audit trail by design. It exists for one reason, so
TreeMapper knows how many of its own trees are already claimed.

Four routes, all **owner or admin of the project** (see below): `GET .../interventions`,
`GET .../contributions` (thin TTC proxy, passes `ignored` through),
`POST .../matches`, `PATCH .../contributions/:contributionId/ignore` (proxy of
the TTC endpoint).

**Owner or admin, but the membership has to be real (changed 2026-09-07).**
Every route carries `@ProjectRoles('owner', 'admin')` and `MATCHER_ROLES` is
`['owner', 'admin']`, so the role rule now matches the rest of the app. It was
owner-only between 2026-08-03 and 2026-09-07.

The part that stays narrower is *where the role comes from*.
`ProjectPermissionsGuard` falls back to the workspace: someone who owns or
admins the workspace but holds no `project_member` row gets a synthesized
membership with `role: 'admin'`. Right for most of the app, wrong here, because
matching claims trees and writes absolute totals to TTC and **there is no
unmatch route**. So the guard now stamps `viaWorkspaceAdmin: true` on that
synthesized membership (`ProjectGuardResponse`, an optional field nothing else
reads), and `TreeMatchAccessGuard` -- listed after `ProjectPermissionsGuard` in
every `@UseGuards` on the controller -- rejects it with a 403.

The two halves must move together. `TreeMatchAccessGuard` covers the project in
the path; `assertCanMatchFrom` covers the other projects a cross-project match
reads trees from, and it excludes workspace roles for free, because neither
`getUserProject` nor `getMemberRoleFromUid` reads `workspace_member`. Widening
one without the other opens a hole.

Guard order is load-bearing: `TreeMatchAccessGuard` reads `request.membership`,
so it throws rather than passing if it ever runs first.

`POST .../matches` takes pairs only -- `{ matches: [{ contributionId,
interventionUid, trees }] }`. It never receives absolute totals: the server
derives each contribution's new total as `SUM(units)` over its own rows, so the
client cannot be stale and there is no 409 staleness check. One transaction:
`pg_advisory_xact_lock` per contribution (ascending) -> `SELECT ... FOR UPDATE`
on the locations (ascending; same eligibility rule as the read, so a plot or an
incomplete capture is a 404) -> capacity check against `total_tree_count * 100`
-> upsert the pairs -> derive the totals -> TTC `PUT`. The TTC call is inside the
transaction on purpose: any failure rolls the whole thing back, so TreeMapper
never claims trees TTC has not accepted, and that removes all sync state, pending
rows and compensation logic.

**Cross-project matching is allowed**: TTC only cares that a contribution's total
is right, not which project holds the trees, so the locations in a `POST
.../matches` body may live in any project. The route guards only clear the
project in the path (the contributions side), so
`TreeMatchService.authorizeSourceProjects` checks every other project the target
locations belong to, using the same membership resolution the guard uses
(`project_member`) and the same owner-or-admin rule. It runs *before* the transaction on purpose:
those lookups need their own pool connection, and taking one while holding the
row locks could starve the pool. The in-transaction filter then trusts only that
pre-authorized set, so a soft-deleted project's locations read as not found.

**TTC serializes the contributions endpoint**, so plan reads around it. Measured
against `app-development.plant-for-the-planet.org`: ~700ms sequentially, and four
concurrent requests complete in ~450ms steps for a 2.7s wall time. Separate curl
processes on separate TCP connections queue the same way, so this is upstream,
not our axios agent, the Nest server or the Next dev rewrite (the interventions
route, which is local Postgres, stays at 20-60ms while interleaved with it). The
practical rule: extra contributions calls do not overlap, they stack, so call
count multiplies latency roughly linearly. Anything that fans out over pages is
not viable here, and a short-TTL server-side cache is the obvious next lever if
this endpoint gets busier.

Deliberately not built: unmatch (a `DELETE` plus the same derived write-back)
and any reconciliation job -- the absolute derived write-back is the
convergence mechanism. The TTC ignore endpoint is not project-scoped, so the
proxy cannot verify the contribution belongs to the project in the path.

## TreeMatch auto-match (server)

Rebuilt 2026-07-31 on top of the write path above, not beside it (same
migration, `0007_overrated_colleen_wing`). `apps/server/src/treematch/automatch/`. Backend only so far; the web editor
(`RulesDialog.tsx`) is still parked and unimported.

Two tables, both pure additions. `treematch_rule` is the ordered per-project
rule list: `position`, `enabled`, `label`, and the whole rule body in a
`definition` jsonb. Jsonb rather than a column per field because the condition
catalogue keeps growing (see `docs/treematch-automatch-rules.md`) and the
database never queries inside it; the old table needed a migration and a CHECK
edit for every new condition. Saving replaces the whole list, so rows are
hard-deleted and reinserted at positions 0..n-1 and rule uids churn -- safe,
because nothing points at a rule row. No `deleted_at` and no `created_by_id` on
purpose. `treematch_automatch_run` holds one row per run with both the plan and
the outcome; the partial unique index on `(project_id) WHERE status IN
('planning','planned','applying')` is the concurrency guard and the "one open
plan per project" rule at once. `treematch_allocation` is untouched: no
`source` column and no run id, so rows a run wrote are indistinguishable from
hand-made ones.

**A run plans, then stops.** `POST .../automatch/runs` returns 202 with a run
uid and nothing has reached TTC; the client polls the run until its status
leaves `planning`, then `POST .../runs/:runUid/apply` writes. Apply is
literally `TreeMatchService.createMatches(...)` -- same advisory locks, same
lock order, same capacity check, same derived totals, same in-transaction TTC
PUT. Auto-match adds no second way to write an allocation, which is also why
`MAX_PLAN_PAIRS` is defined as `MAX_MATCH_PAIRS`: a plan is always appliable in
one request, so the all-or-nothing guarantee survives. A 409 on apply means
capacity moved; the run is marked failed and the user runs again.

The apply body may carry `pairs`, a subset of the stored plan, which is how the
review dialog drops links before writing. Only the (contributionId,
interventionUid) key is matched; **tree amounts always come from the stored
plan**, so the request can narrow the write but never widen it or change an
amount. An entry naming no stored pair is a 400 and the run goes back to
`planned` rather than losing the plan.

**`MAX_MATCH_PAIRS` is 2000, raised from 200 on 2026-08-02.** That was only safe
because the write path stopped issuing a round trip per pair: the advisory locks
are now one statement over `unnest($1::bigint[])` (ordered in-query, so the lock
order that prevents deadlocks is unchanged) and the allocation upsert is one
multi-row insert using `excluded.units`. Both were a loop before, so 2000 pairs
meant ~4000 sequential round trips with every row lock already held. Two things
are still unverified at this size: TTC's own request limit (nothing in the
contract states one) and how long the transaction holds locks while waiting on
that PUT. If matching starts timing out under load, this is the first place to
look.

> ⚠️ Passing a bare JS array into a drizzle `sql` template does **not** produce a
> Postgres array: it expands to a row constructor, `($1, $2, $3)`, so
> `unnest(${ids}::bigint[])` is invalid SQL and fails at runtime, not at
> compile time. Use `sql.param(ids)`, which binds the whole list as one
> parameter. Check any new raw `sql` with `new PgDialect().sqlToQuery(...)` or
> `.toSQL()` before trusting it.

**The sweep is bounded by local capacity, not by TTC.** Free trees are summed
locally first; if the total is zero the run finishes with an empty plan and
makes no TTC call at all. Otherwise it pages TTC only until the open donations
it has collected cover that capacity, with a **100-page ceiling per signature**
(10,000 donations, ~70s; raised from 20 on 2026-08-02).

Reading everything is still not on offer and cannot be: 172k contributions is
~1,720 pages, ~20 minutes, and every extra rule signature stacks another sweep.
What replaced the short cap is visibility and control -- the run row carries a
`progress` jsonb rewritten after every page (per-list page counts, donations
read, usable count), and `stop_requested` lets the user cut the sweep short and
plan with what it has. The flag is read between pages, so a stop lands within
about one page. Both are pure additions. A full sweep is not an option: 172k contributions at ~700ms per
serialized page is ~20 minutes, and each distinct `when.sweep` stacks on top.
Sweep direction defaults to `+paymentDate` (true FIFO); `scan: 'newest'` on the
run body is the escape hatch for a project whose oldest pages are all matched
already, where oldest-first would spend the whole page budget skipping them.
The single upstream ask that would make this cheap is an "unallocated only"
filter on TTC's contributions endpoint.

`automatch-planner.ts` is pure -- no DI, no DB, no clock (`now` is passed in) --
and covered by `automatch-planner.spec.ts`. Consumption state is shared across
rules, so a donation selected by two rules can never be spent twice. A rule with
`action: 'skip'` is the exclusion rule: it claims its donations and places
nothing. A preferred site that has been deleted makes the rule match nothing and
fall through rather than failing the run.

**`allocationPriority` is a rule condition, not a gate (changed 2026-08-02).**
Until then the planner refused any donation whose priority was not `automatic`
or `first`, an allowlist inherited from the original design so `manual` stayed
under human control. It was the wrong gate: **every** contribution sampled on
`app-development` came back `manual` (four projects, 100 each on 2026-07-31, and
a 371-donation individual sweep on 2026-08-02 in which not one was anything
else), so the allowlist excluded the entire backend and auto-match was
structurally unable to place anything. A run reading 371 donations that manual
matching happily lists is the symptom.

It is now an ordinary entry in `RULE_FILTER_FIELDS`, so a project that wants the
old behaviour writes it as a rule: an exclusion rule with
`{ field: 'allocationPriority', op: 'eq', value: 'manual' }` and `action: 'skip'`
holds those donations back from every later rule including the catch-all. The
value is deliberately **not** validated against TTC's three known values -- that
narrowing is exactly the mistake the allowlist made, and a priority TTC adds
later must not break a stored rule or a running plan.

Consequence worth stating plainly: auto-match will now consume `manual`
donations, and **there is no unmatch route**, so a wrong plan cannot be undone
in the app. The plan review dialog is the only stop before the write.

**Not on a queue, on purpose.** Bull is installed but its only processor
(`analytics`) is commented out, the Redis config is wired through one module,
and local dev has no Redis and no `REDIS_URL`. Planning runs in-process as a
floating promise; the run row is the coordination point. A crashed process
leaves a stale row that the next run takes over (`planning` after 5 min,
`applying` after 10, `planned` after its `expires_at`).

**A run narrates itself in the server log.** Every line is prefixed with the run
uid (`[tmar_...]`), because planning is async and runs from different projects
interleave. The default level is the whole story, about a dozen lines: the rules
it loaded, local capacity, one line per TTC list swept (pages, donations, open
trees, why it stopped), one line per rule, and the outcome. An empty plan always
ends in a `warn` that names the reason. `filteredOut` also prints the priority
histogram, because a rule filtering on `allocationPriority` is the easiest way
to reject everything by accident and is invisible otherwise.

The reason counting lives in the planner, not the service: `planAutomatch`
returns a `diagnostics` block (per-rule drop counts by reason, priority
histogram, capacity) because the planner is pure and cannot log. Nothing reads
`diagnostics` to make a decision, so adding to it is always safe.

**The sweep reports every page at the default level**, with its own timing and a
running "collected / target". It looks noisy for a phase that is mostly waiting,
and that is the point: the sweep is the slow part (TTC serializes pages at
~0.7s, and a list runs to 20 of them), so two lists means half a minute in which
a quieter log shows nothing at all and the run reads as frozen. Putting these
behind a flag was the first version and it was wrong.

Set `TREEMATCH_AUTOMATCH_DEBUG=true` in `apps/server/.env` for the extra tier: a
per-page `allocationPriority` histogram, which shows the spread at source rather
than only in the summary.

A project can have more free trees than any sweep could ever cover (816 has 7.6M
across 1760 locations). `wantedCenti` is then unreachable, so every list burns
its full 20-page budget and the run always costs the worst case. The page-cap
warn fires for each list; it is a design limit, not a fault.

**An empty plan carries a reason code.** `TreematchAutomatchPlan.empty` is set
whenever a run places nothing: a `reason` from `TreematchAutomatchEmptyReason`
plus the counts behind it. A code, not a sentence, because the server log and
the review dialog word it for different readers -- `describeEmptyReason` for the
log, `explainEmpty` in `AutomatchPlanDialog.tsx` for the user, where each reason
also carries what to do next. No migration was needed: `plan` is jsonb, which is
the point of storing it that way.

There is no sweep cursor. A run always starts at page 1, oldest first, so
**re-running reads exactly the same donations** -- TTC has no "unallocated only"
filter, so matching or ignoring what it found does not move the window either.
The truncation notice in the dialog used to promise a re-run would "pick up
where the free trees run out", which was never true. Only `scan: 'newest'` reads
different pages, and the web client never sends it.

## TreeMatch client (apps/web)

Updated 2026-07-30 for the rewrite above. `apps/web/src/app/(dashboard)/project/
[projectUid]/treematch/` plus `overview/component/GlobalMap.tsx` and the
ForestCloud tab of `settings/page.tsx`. Plain `useState` + the shared fetchers,
no TanStack Query on this screen.

> ⚠️ **Currently hidden from the nav.** `DashboardSidebar.tsx` has
> `const showTreeMatch = false`, so the whole "Matching" group is gone from the
> sidebar. Everything below still works and a direct URL still reaches the
> page; flip that one line to bring the entry back. The other gate on the
> entry, `selectedProject.isPlatform`, is unreachable while the flag is false.

**Split into hooks and panes on 2026-08-03** (`page.tsx` was 1553 lines and 32
`useState` calls). `page.tsx` is now the role gate plus a composition root:
`component/hooks/useTreematchLocations` and `useTreematchDonations` own one pane
of data each, `useMatchSelection` reads both and hands each pane back what is
ticked and what may not be ticked, `useAutomatchRun` holds the rules and the run,
and `useFeedback` holds the two page-level message lines. `StatsRibbon`,
`LocationsPane` and `DonationsPane` are the markup.

**Owner or admin since 2026-09-07**, matching the server. Three places carry the
gate and all three use `isProjectAdmin` from `@/lib/projectAccess`: the sidebar
entry, the page's own check (so a direct URL gets the same answer), and the
source-project picker in `useTreematchLocations`, which lists every project the
user owns or admins rather than only the ones they own. All three are UX gates.
The server is stricter in one way the client cannot see: a project reached only
through a workspace role can still appear in the picker, and the write refuses
it.

Two seams are worth knowing before changing any of it:

- **The panes never reference each other.** They meet only in
  `useMatchSelection`. Each pane exposes a `generation` counter that changes when
  its list is *replaced* rather than appended to; the selection clears itself off
  that signal, and the map refits its bounds off the same one. Do not add a
  direct call from one pane's hook into the other.
- **The client-side donation filters live in `DonationsPane`, not the data
  hook**, because they need the selection (selected rows stay in view), and the
  selection is derived from the very list the hook owns. Putting them in the hook
  makes the dependency circular.

- **Ignored donations are a second server view**, not a client filter: the tab
  fetches `?ignored=true` with its own pagination, and the default view never
  contains ignored rows. It is loaded when the tab is first opened, never on
  mount, because every contributions call is a serialized ~700ms TTC round trip
  (see the server section) and an eager fetch doubled time-to-first-paint for a
  pane nobody was looking at. The tab therefore shows no count until it has been
  opened once. Ignoring drops the row from the list it leaves and marks the list
  it joins stale; that one reloads on the next visit, not immediately.
- **Only three of the five donation filters are server-side.** Sort, donor type
  and country map to TTC parameters and cover the whole project. The donation
  reference search and the match-state filter are client-side over the loaded
  pages *only*, because TTC's contributions endpoint has no reference search and
  no allocation-state filter. This is a real limitation, not a stopgap that can
  be closed locally: fetching every page to filter properly is impossible at
  scale (one project has 172k contributions, and TTC serves ~1 page per 700ms
  serialized). The UI states the scope inline and the empty state distinguishes
  "no match in what is loaded" from "nothing here"; fixing it for real needs a
  TTC-side `search` plus allocation-state filter.
- **`donation.amount` is in minor units** (100 = one euro/dollar/peso), the same
  hundredths scale as `units`, despite reading like a plain amount. Render it
  through `toMajorAmount` in `component/types.ts`, never raw. Getting this wrong
  showed a €14,013 donation as €1,401,300. Every currency seen on this endpoint
  (EUR, USD, GBP, CHF, MXN, PLN, CZK, RUB, AED) has two decimals; a zero-decimal
  currency such as JPY would need TTC's scale confirmed first.
- **Requests are deduplicated by key while in flight** (`inFlight` ref in
  `page.tsx`). React StrictMode double-invokes every mount effect in dev, and
  each duplicate costs another serialized TTC round trip. Refetches that follow
  a write pass `force = true` so they are never swallowed.
- **The match write sends pairs only** and takes the response's `applied` map
  (TTC's accepted absolute totals) as truth for the donation side. The location
  side has no per-location number in the response, so it is bumped optimistically
  and corrected by the next fetch. A 409 means a location no longer has that many
  trees free (refetch the left pane); anything else came from TTC (refetch the
  right). `MAX_MATCH_PAIRS` (2000, mirrored in `component/types.ts`) is enforced in
  the confirm dialog rather than split across requests, which would give up the
  all-or-nothing guarantee.
- **Auto-match is live again** (2026-07-31). An "Auto-match" button in the
  shared top bar opens `RulesDialog.tsx`; running it opens
  `AutomatchPlanDialog.tsx`, which is deliberately built like
  `MatchConfirmDialog` because applying a plan is the same write. The button
  reads "Review plan" instead when a run is left open, since a planned run holds
  the project's only run slot until it is applied or discarded. The rule types
  moved from `RulesDialog.tsx` into `types.ts` now that they describe live API.
  - **The rules dialog can be closed while a run is planning.** Planning is
    server-side and took 60s on the 172k-donation project, so trapping the user
    behind a spinner is wrong; the page keeps polling and opens the plan when it
    is ready. Only a save holds the dialog.
  - **The plan list is editable before it is applied.** `AutomatchPlanDialog`
    keeps a set of removed pair keys (keyed, not indexed, so it survives
    re-ordering) and sends only what is left. Removing a whole donation takes
    all of its links, because one donation can be split across locations. The
    per-rule breakdown is deliberately *not* adjusted by removals: it describes
    what the planner decided, not what the user kept.
  - **Progress while reading is a component, not a spinner.**
    `AutomatchProgressPanel` draws a bar per donation list from the run's
    `progress` field, which the existing 1.5s poll already fetches. The elapsed
    counter ticks locally, because progress only moves when a page lands (~0.7s)
    and a frozen counter reads as a stall.
  - **The editor writes at most one condition per rule**, though the API accepts
    ten. A deeper editor needs no server change.
  - A rule's preferred site must belong to the *donations'* project, not the
    left pane's: auto-match fills this project's locations only, while the left
    pane can be pointed at another project. `ruleSites` is fetched separately
    for that reason; do not reuse `sites`.
  - **Every success arrives as envelope `statusCode: 200`**, whatever the HTTP
    code. `POST .../automatch/runs` answers 202 on the wire but 200 in the body
    (`ResponseInterceptor`), and only failures carry the real code. Check for
    200, not 202.
  - Refs that stop background work must be set true on mount, not only cleared
    on unmount: StrictMode's mount/cleanup/mount left the run poller's
    `pollAlive` false for the whole session and every poll gave up silently.
- Gone from the UI, all of it data the API does not have: the donation
  `status` (public/private) badge, the `allocationPriority` chip (an auto-match
  concept), the `blocked` and `legacy` intervention badges plus the map's
  "Blocked" legend entry, the plant-location private badge and the
  public/private filter, and the overview map's "supporting donations" list
  (donation refs live only in TTC and there is no per-intervention donor read).
- `treematchStore` is deleted. The TreeMatch page no longer has an on/off gate;
  the ForestCloud settings toggle is local state until a real per-project flag
  exists on the server.
- Unit numbers can be fractional (TTC works in hundredths), so tree quantities
  render through `fmtTrees` (decimals only when there are any) and counts
  through `fmtNum`.

## Token injection (previewing the authed app)

The web dashboard is auth-gated behind Auth0. A normal `npm run dev` login works,
but **Claude Code's preview browser cannot complete the Auth0 redirect flow**, so
authed pages bounce to login.

"Inject the token" (in this repo) means: seed a bearer token into the preview
browser so the app behaves as if the user is logged in. `localStorage.access_token`
is the only thing that gates "logged in" -- `AuthInitializer` reads it via
`getValidStoredToken()`, puts it in the Zustand auth store, and every backend call
then sends `Authorization: Bearer <token>`
(`packages/shared-core/fetchApi/customFetch.ts`). Seeding that one key = logged in.

The way to do it is the **`/dev-token` page**, not an env var:

1. Check auth in the preview (is `localStorage.access_token` empty / is the page
   on login?). If it is already present, do nothing.
2. If it is empty, open `http://localhost:3000/dev-token`, paste a valid Auth0
   access token, and press save. The page validates the JWT shape and its
   expiry, writes `localStorage.access_token`, and redirects to `/`.
3. Ask the user for a fresh token when you need one. Never invent one, and
   never print one in chat.

`apps/web/src/app/dev-token/page.tsx` is deliberately **untracked** (listed in
`.git/info/exclude`) and calls `notFound()` unless `NODE_ENV=development`, so it
cannot ship. Do not commit it, and do not add a route that serves a token.

An older `BEARER_TOKEN` env-var flow is gone: there is no such key in
`apps/web/.env` and nothing reads it.

## What NOT to do

- Do not commit secrets or `.env` files.
- Do not share live customer or production data in chat.
- Do not use `--no-verify` to bypass hooks.
- Do not commit unless explicitly asked.
- Do not remove `TODO` comments without asking first -- they mark known gaps that need future work.
- Do not remove commented-out code that describes a planned or stubbed feature extension without asking first -- it carries intent that may not be obvious from context.
