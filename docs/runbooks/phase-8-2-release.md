# Phase 8.2 release lifecycle

> **Status:** canonical operator procedure for the final Convex cutover
>
> **Scope:** final-source local validation, staging promotion, rollback readiness, production smoke, and retired-service shutdown
>
> **Update when:** the release lifecycle, deployment targets, proof thresholds, rollback boundary, or retirement order changes
>
> **Verification:** `scripts/validatePreStagingLocal.mjs`, the Phase 8.2 acceptance ledger, the retained release manifest, and target-environment deployment records

Current work is local-only. Staging, production, and external service retirement each require explicit
authorization against the completed evidence from the preceding stage. Never use a promotion environment
to discover an application correctness failure that the local stack can exercise.

```mermaid
flowchart LR
  Source["One final local source state"] --> Local["R01-R08 lifecycle + V15 local"]
  Local --> Approval1{"Staging authorization"}
  Approval1 --> Staging["R09 + V15 managed"]
  Staging --> Decision{"Explicit service-retirement decision"}
  Decision --> Approval2{"Production and retirement authorization"}
  Approval2 --> Production["R10 bounded smoke"]
  Production --> Audit["Final ledger and retirement audit"]
  Staging -->|correctness failure| Source
  Production -->|smoke failure| Rollback["Restore prior accepted deployments"]
```

## Final local source

**Current (D213, 2026-11-06):** the pre-staging correctness gate is one full CI run on the RC tip,
with every workflow green:

- `gh workflow run tests.yml --ref ci/<rc> -f full=true`;
- Live backend on the same tip;
- `gh workflow run browser-journeys.yml --ref ci/<rc>`, which runs every CI proof (browser, native and
  auth confirmation) and then the post-proof SRD audit.

See [CI validation](../architecture/ci-validation.md). Step 4's local lifecycle is no longer a gate.
It stays a tool for the user's local review data and for reproducing a CI failure on this machine.
Performance (`vtt-load`, `v15-workload`) only records numbers here, as D210 says, and gates on staging
(PERF-2). `v15-workload` is not in the CI proof list, so run it with
`gh workflow run browser-journeys.yml --ref ci/<rc> -f proof=v15-workload`; the proof runner
(`scripts/runLocalConvexProof.ps1`) sets `V15_BROWSER_PROOF=1`. The RC gate runs and the latest V15
figures are recorded in the [v0.1.0 release](../releases/v0.1.0.md#validation).

1. Apply only the reviewed, explicitly approved local removal packets. Retain their before archives,
   manifests, hashes, native exit codes, and complete logs. Local deletion does not authorize deleting
   a managed service or its data.
2. Regenerate `yarn.lock` with `yarn install`, then review the workspace graph and zero scans. Do not
   preserve retired Supabase, SQL/Kysely, tRPC, GoRules, Rule Studio, product Netlify-function, or
   durable session-host compatibility.
3. Keep the existing Docker container, volume, and media helper. Do not create replacement
   infrastructure or restart Docker to clear fixtures.
4. Optional local reproduction (not a gate, D213): `yarn validate:pre-staging:local`. It cleans runtime outputs and builds the workspaces before
   generating artifacts, because the generators import compiled workspace packages. The build uses
   committed generated files; regeneration must preserve their exact bytes or the gate fails.
   Package and native Convex typechecks follow, separately from tests, with `GOMAXPROCS=2` and
   Turbo concurrency one. Convex test shards run serially, each in a separate process with one
   worker; every shard retains its own log and result. A failed shard stops later stages.
   Other package checks and all database/browser proofs remain serial. Package suites on the root
   Vitest config run with half the logical cores as workers: at one worker per core the authoring
   parity files, which each build the SRD source projection cold, time out from contention alone.
   R04.2 (complete rule-corpus and gameplay proof) is the `rules-runtime-tests` and
   `encounter-persistence-tests` package stages, which run against the `build` stage's `dist`
   output, together with the native Encounter, movement, passage, disarm, effects and VTT proofs.
   R05.2 (packaging and request audit, D75, D80) is the `build` stage plus the browser proof
   `signed-in-request-audit`: for seven signed-in pages (home, systems list and detail, characters,
   campaigns, notifications, settings profile) it reads the local backend's native function log
   around a script-free server render and requires no HTTP-client Convex call and exactly one
   `account:sessionForAuthSession` read (the root route's `/api/auth/session-snapshot`, PERF-8), then replays a hidden-then-visible window and requires no
   `/api/auth/get-session` request.
   R08.1 (a fresh, isolated Convex development deployment) is the guarded `convex-reset` stage: the
   runner resets the isolated local container before the schema push, then deploys and seeds it from
   the protected corpus, so every later stage starts from the seeded corpus alone. Step 3 rules out a
   replacement container.
   No stage pins signing keys: token verification uses the default remote JWKS (D232, which
   supersedes the earlier `convex-signing-keys` stage). Do not set a `JWKS` value on any deployment,
   managed ones included. The reset keeps the Better Auth `jwks` table, so the keys survive it.
   Before Convex codegen pushes a schema, the runner backs up and resets disposable local fixtures.
   Required fields and removed storage paths can reject old rows during that push; resetting after
   deployment would be too late. After package checks, the runner verifies source identity and deploys
   locally, reusing the verified generation and native typecheck. It verifies identity again before seed/audit, native
   transaction/replay/rollback/privacy proofs, complete browser journeys, and the frozen local workload.
   To checkpoint before the guarded reset, pass `--stop-after=srd-manifest`; resume with
   `--start-at=convex-reset --provenance-manifest=<checkpoint manifest>`. The final manifest must still
   pass every stage from the same source identity. `--list` prints the stages and commands without
   running anything.

   Prerequisites and evidence:
   - The `phase82-convex-local-linux` container serves instance `phase82-local-linux` at
     `http://127.0.0.1:3210`. The runner refuses any other target. It generates the admin key with
     `docker exec phase82-convex-local-linux ./generate_admin_key.sh` for each run and never writes or
     prints it. `scripts/resetLocalConvex.ps1` and `scripts/runLocalConvexProof.ps1` do the same.
   - The ignored `local-validation/local-convex/local.application.env` supplies the local URLs,
     `CONVEX_DEPLOYMENT=local:phase82-local-linux` and the local application secrets. Override it with
     `--local-env-file=<path under local-validation/>`. Yarn injects this file into every child and
     its values override the environment, so the runner rejects a file that stores
     `CONVEX_SELF_HOSTED_ADMIN_KEY` or a remote-only name with a non-loopback value.
   - Day-to-day deploy, seed and audit checks of a slice or merge run in CI on an ephemeral container
     (`.github/workflows/live-backend.yml`, ADR 0035 amendment 2026-10-15). This lifecycle stays local
     because it uses the user's local data, the Session Worker and the browser proofs.

- A change to the SRD corpus needs no backend reset: reseeding replaces a changed subject (for
  example a Class, Race, Equipment, Feat or Background), reusable definition, System, content source
  or catalogue in place and reports it as `replaced` (PLATFORM-18.T1 and T2, D120). The same holds in
  staging and production. The seed removes nothing: it refuses a stored record the corpus no longer
  holds, with a named reason, before it writes any subject or definition. A removed definition goes
  through `content/retiredDefinitions:run` first ([remove retired definitions](#remove-retired-definitions)).
  Two corpus changes still need a reset: a removed subject (deferred, see
  `docs/roadmap/future-enhancements.md`), and a System change that drops a vocabulary entry id stored
  data may name.
  - Convex codegen, deploy, seed and audit pass the self-hosted URL and generated key as explicit
    `--url`/`--admin-key` arguments. They never use the CLI's `--deployment local` backend.
  - The lifecycle manifest and stage logs go to `local-validation/pre-staging/<timestamp>/`
    (`PRE_STAGING_VALIDATION_DIR` may name another folder under `local-validation/`). Reset evidence
    goes to `local-validation/convex-reset/r08-reset-<attempt>.*` and native proof evidence to
    `local-validation/local-convex-proofs/<proof>.*`. Provenance manifests must sit under
    `local-validation/`.
  - The development drivers write their own browser output under
    `local-validation/local-convex-proofs/<topic>/`, for example
    `phase82-vtt-browser/playwright.log`, which the runner copies into the manifest folder, and
    `phase82-signed-in-request-audit/request-audit.json`, which the runner copies there as
    `r08-browser-signed-in-request-audit.json` after checking it was written by this proof and
    passed.
  - The drivers send Encounter commands, and Scene token moves, door changes and move undo, through
    the Session room, as the tabletop does (D42, D43), so the proof stages need the local Worker.
    Before the first proof stage the runner starts the documented Worker once on `127.0.0.1:8787`
    (refusing a port that is already in use), with its ticket, Worker and rules continuation
    secrets read in memory from the local Convex deployment. Before the first browser proof it
    starts the web app on `localhost:3000` the same way, with the local application environment
    and without the admin key. The web app is the production bundle, built with `vite build --mode
    proof` and served by `vite preview --mode proof`: the dev server's React development runtime
    and devtools load the browser enough to skew the V15 timings. The `proof` mode reads no `.env`
    files, so the bundle carries only the local environment the runner checked. It stops both process trees before the VTT browser proof, which
    starts its own Worker and web app, after a failure and at the end. Their output goes to
    `local-session-worker.log` and `local-web-app.log` in the manifest folder.
  - Before the first proof stage the runner also runs `scripts/localConvexFixtures.ps1 -Action
    start`, which idempotently serves the R2 substitute (host `127.0.0.1:8026`) and the email sink
    (container-only; it keeps the newest 50 messages, which `-Action mail` copies to
    `local-validation/local-email/`) from the Convex container and leaves them running. The local deployment must
    set `MAIL_DELIVERY_MODE=local` and `LOCAL_EMAIL_SINK_URL=http://127.0.0.1:8025/email`; see the
    [API README](../../apps/apis/README.md).
    The local deployment must also set `LIVE_SESSION_WORKER_URL=http://host.docker.internal:8787` (the container reaches the host Worker only through that name, never `127.0.0.1`), and the evidence folder name must stay short: the Worker's durable-object state path exceeds the Windows path limit in a worktree otherwise and the Session room upgrade fails with a 500.
  - A slice that adds one browser journey runs it outside the lifecycle with `node
    scripts/runLocalBrowserProof.mjs --name=<unique> --proof=<proof> [--deploy]` (in a heavy
    batch). It reuses the runner's environment checks, admin-key generation, fixtures and
    Worker/web start, optionally deploys the current source to the local container, never resets
    or reseeds it, and stops only the services it started. Evidence goes to
    `local-validation/browser-proof/<name>/` and the proof's usual packet.

5. Record the exact source identity, command order, environment identity, native exit codes, collector
   completion, thresholds, and artifact paths in one release manifest. Inspect proof artifacts only
   after both the command and collector finish.

A source, schema, generated artifact, fixture, test, or configuration change invalidates evidence from
the earliest affected stage. Repair locally and resume from that stage; do not repeat unrelated earlier
proofs merely because a later check failed.

## Review data

`node scripts/seedReviewData.mjs [--name=<evidence-name>]` builds the data for the user's UI review on the local Docker backend (the single-constant guard in `scripts/convexSelfHosted.mjs`; it never reaches Convex Cloud). Run it after the final reset, deploy and seed. It starts the Session Worker, provisions seven local-only review accounts (a GM, three players, a superadmin promoted with `authAdmin:setRole`, and two spare players who join no Campaign), and creates four named review Campaigns through product commands: a Character party against SRD Creatures, a Shield reaction and Hold Person Concentration, Fireball (point area) with Thunderwave (directed area), and a Manual-mode, standard-initiative sandbox whose Scene has walls, a door, terrain, per-player fog, dim and point light, hidden tokens and a Large creature. Each has members, a Scene with tokens and a started Encounter. The admin key is generated at run time and never printed; the log is `local-validation/review-data/<name>/seed.log`.

It is idempotent. A Campaign with its final `Review data ready` Session is skipped, so a re-run after a reset rebuilds the same names with the same rolls. A Campaign without that Session is a failed earlier run: reset the backend and run again. The scenarios are data in `apps/apis/tests/developmentReviewDataScenarios.ts`; `apps/apis/convex/encounters/reviewData.test.ts`, `reviewDataFireAndThunder.test.ts` and `reviewDataSandbox.test.ts` prove the build and the skip against the real room.

### Managed (staging) target

`node scripts/seedReviewData.mjs --managed --set=<N>` builds tester set N on a managed deployment. It needs the owner's approval for each run (ADR 0035); local data is set 0 and is unchanged. UAT round 1 does not use it: the owner runs UAT with their own accounts and external testers join at alpha (D235).

- **Set.** Five accounts, already verified, so sign-in needs no email: `<mailbox>+t<N>-gm`, `-p1`, `-p2`, `-p3`, `-spare` (for example `mekhit02+t3-gm@gmail.com`). The set owns its own copy of the four review Campaigns, with `(set N)` in each name. Sets never share accounts or Campaigns.
- **Environment (names only; values stay in the operator's shell, never in the repo or logs).** `CONVEX_URL`, `CONVEX_SITE_URL` (a `*.convex.cloud` deployment and its `.convex.site`), `REVIEW_MANAGED_CONFIRM` (the deployment name), `REVIEW_MANAGED_ADMIN_KEY` (a short-lived dashboard key with data write permission, `deployment:data:write`; the CI deploy-only key cannot run these calls; delete it after the run), `REVIEW_WORKER_CONTROL_SECRET`, `REVIEW_MAILBOX` (`name@domain`), optional `REVIEW_WEB_ORIGIN`. `CONVEX_DEPLOY_KEY` and the self-hosted variables must be unset.
- **Password.** Generated per set at run time and printed once, to the operator's terminal only (through a dedicated pipe, not the log file). It is never written to the repo, `local-validation` or any log.
- **Re-run.** A finished Campaign is skipped. Re-running an existing set needs `REVIEW_SET_PASSWORD` (the password printed at creation); without it the run stops.
- **New round.** A tester's next round uses a new set number (N+1): new accounts, a new password and clean Campaigns. The old set is simply no longer handed out; there is no rebuild or reset.
- **Not provisioned on a managed set.** Superadmin and the email sink; sign-up, password reset and email change are the testers' own flows.

## Staging promotion

After R08 and the local V15 portion are green, request authorization naming the exact Convex, web,
Worker, R2, and email targets plus the final local manifest. The [staging reference](#staging-reference)
below holds the target list, the read-only rollback captures to run first, and the bounded smoke
(`scripts/managedSmoke.mjs`) with its signed-in SSR CPU outcome check (D75, D233, gate C2). Then:

1. Confirm every target before deployment and preserve its current deployment identifier for rollback.
   Staging upgrades in place: its data is never emptied and loaded again (RELEASE-3.3). When a promotion
   changes the SRD corpus, the owner runs the internal action `content/seed:seed` with `{}` from the
   Convex dashboard after `Deploy Convex`; it replaces only the changed SRD records (D120), leaves
   everything users made alone, and audits the result. Rehearse it on local data first. Before the first promotion,
   confirm read-only in the Convex dashboard that staging has no deployed functions and no tables (system
   tables aside), as RELEASE-3.T4 requires. If either is not empty, stop and run a narrowing diff of the
   stored schema first. Record the Convex source commit
   each promotion deploys. The next promotion diffs the stored schema from that commit, ships a migration
   for each narrowing change, and rehearses it locally before it deploys. Deploy Convex only through the
   manual `Deploy Convex` workflow (`.github/workflows/deploy-convex.yml`), dispatched on the release ref.
   Its GitHub environments `convex-staging` and `convex-production` each hold `CONVEX_DEPLOY_KEY`, a
   deploy-only key for that deployment with no expiry (owner decision 2026-11-23); revoke it in the Convex
   dashboard if it leaks.

   A narrowing migration cannot ship in one deploy: Convex validates stored rows against the pushed
   schema, so the push fails while old-shape rows exist. Use two deploys:
   1. Transitional deploy. On a throwaway release-ref commit that is never merged, pass
      `{ schemaValidation: false }` as the second argument of `defineSchema` in
      `apps/apis/convex/schema.ts`, and dispatch `Deploy Convex` on that commit. Then the owner runs the
      migration runner (for example `characters/startingEquipmentChoiceMigration:run` with `{}`) from the
      Convex dashboard's Functions page: the deploy-only key cannot run internal mutations, and
      `convex deploy` has no `--run`. The runner starts the migration and returns; wait for it to
      finish (the dashboard shows the `migrations` component's state).
   2. Normal deploy. Dispatch `Deploy Convex` on the real release ref (validation on). It fails if any
      row still has the old shape, which is the check that the migration completed.

   Rehearse both deploys against the local container first, in the heavy lane, with
   `scripts/liveBackendValidation.mjs --steps=deploy` and `apps/apis/scripts/convexRunLocal.mjs
   <module:function>` (both generate the admin key at run time).

2. Build the Worker staging package with
   `yarn workspace @artificer-toolkit/session-worker build:staging`; deploy only through the pinned,
   official project tooling. Record the exact commands and native exits in the promotion manifest.
   `build:staging` and the `deploy:*` scripts first run `check:deployed-config`, which fails the release if
   any deployed Worker environment sets `LOCAL_CONTENT_SNAPSHOT_ORIGIN` (it enables the dev-only
   test-rolls route); also confirm in the Cloudflare dashboard that the variable is not set.
   The web app is its own Worker (ADR 0037); deploy it only through the manual `Deploy web Worker`
   workflow, as the [web Worker hosting runbook](web-worker-hosting.md) describes.
3. Verify managed environment variables, secrets, private R2 permissions/CORS, Resend delivery,
   Worker admission, public-network behavior, and the unchanged managed V15 workload.
4. Run one bounded R09 smoke against disposable fixtures and remove those fixtures through the product.
   `node scripts/managedSmoke.mjs run` then `evaluate` does this and the cold-isolate signed-in SSR CPU
   measurement; it refuses without an explicit staging web origin. Do not reset, patch, tune, or
   iteratively debug application behavior in staging.

A correctness failure returns to local implementation and the complete affected local lifecycle before
another promotion attempt. A managed integration/configuration failure may be corrected in the owning
managed configuration, with the correction and rerun recorded.

### Remove retired definitions

A release whose corpus dropped a canonical definition needs this before its seed. The owner runs the
internal action `content/retiredDefinitions:run` from the dashboard, with every live table closed:

1. With `{}`. It changes nothing and returns each retired definition (`id`, `label`, `family`) with every
   stored row that names it. `REPLACED_BY_SEED` is an SRD record the seed is about to write again without it,
   `REMOVED_TOGETHER` is another retired definition, and `IN_USE` is anything else.
2. Show the owner that list and ask. Approval of the deploy or of the seed is not approval of this.
3. With `{ "confirmedIds": ["<id>", …] }`, naming every definition on the list. It repeats the check and
   removes them together, or refuses and removes none when a row is `IN_USE` or a retired id is not confirmed.
   Running it again removes nothing.
4. Run the seed right away: until it finishes, SRD records name definitions that are gone.

Do not delete a definition or a reference by hand when it refuses. Stop and report the row.

### Effect-shape promotion (once, after m952)

This is the next promotion to staging. Its order comes from
[ADR 0043](../adr/0043-effect-path-results-array.md) and [ADR 0044](../adr/0044-spell-casting-time-stated-once.md).
**Do not run the m952 seed first, and do not patch m952.** That seed stopped on a timeout, and its batches
commit one by one, so staging may hold m949 and m952 SRD records side by side. The order below accepts that, and the
seed in step 6 replaces both.
`apps/apis/convex/content/releaseOrder.test.ts` runs steps 3 to 8 and the audit over a recorded store of that shape with a
homebrew Class, homebrew creatures, a Character and a 42-creature Blueprint.

Everything happens in one maintenance window. Every function below is internal: the owner runs it from the
dashboard's Functions page with exactly the arguments shown.

1. Close every live table and wait for its final checkpoint, end every running Encounter, and finish or cancel
   every open import. Then take a snapshot export of the deployment: it is the only way back after step 4.
2. Transitional deploy: dispatch `Deploy Convex` on a throwaway commit of the release ref with
   `{ schemaValidation: false }` in `apps/apis/convex/schema.ts` (step 1 above).
3. Two reports that change nothing:
   - `content/pathResultsMigration:run` with `{ "dryRun": true }`. `refusalCount` must be 0. Clear what it
     refuses in the app, or redeploy the previous code.
   - `content/retiredDefinitions:run` with `{}`. Expect six: "Breathing availability", the "Recharge 4–6",
     "Recharge 5–6" and "Recharge 6" lifecycles, and the "Recharge 5–6" and "Recharge 6" graphs. An `IN_USE` row that
     the first report converts (homebrew, a draft, a Blueprint, a Character's item or effect) clears in step 4.
     Stop on any other, while going back is still free.
4. `content/pathResultsMigration:run` with `{ "dryRun": false }`; `written` must be true. Then the same again: every
   `converted` count must be 0. If a run stops part-way, run it again.
5. Remove the retired definitions as [above](#remove-retired-definitions): `{}`, where no row may be `IN_USE` now,
   then the owner's confirmation, then `{ "confirmedIds": […] }`.
6. `content/seed:seed` with `{}`. If it stops part-way, run it again: it resumes.
7. `content/sourceMigrations:backfillAuthoringSources` with `{}`, and wait for it to finish.
8. Normal deploy: dispatch `Deploy Convex` on the release ref. It fails if a row still has an old shape; then
   stop and report the row, and leave the transitional deploy in place.
9. `content/seed:audit` with `{}`, then `contentSnapshots/migrations:rebuild` with `{}`. Deploy the Session Worker and
   the web app, then open the tables again.

After step 4 the previous code cannot read the store. Going back then means restoring the export of step 1.

## Run an admin function

Operator functions are internal: the dashboard's Functions page lists them, a browser client cannot
call them. In the Convex dashboard of the target deployment, open **Functions**, pick the function,
click **Run function**, paste the arguments as JSON and run. The same works from the CLI with
`npx convex run <module>:<function> '<json>'`. Accounts are addressed by sign-in email (any case,
spaces are trimmed); an unknown email fails with `No account has the email "…"`.

| Function                      | Arguments                                                | Use                                                                                               |
| ----------------------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `authAdmin:setRole`           | `{ "email": "owner@example.com", "role": "superadmin" }` | Grant or remove superadmin (`user`). Promotion needs a verified, active account.                  |
| `accountEntitlements:setTier` | `{ "email": "tester@example.com", "tier": "GM" }`        | Set an account's tier: `FREE`, `PLAYER`, `GM` or `PRO_GM`.                                        |
| `authInvitationsCli:invite`   | `{ "emails": ["new@example.com"] }`                      | Invite people to register while public sign-up is closed; returns who was invited and who failed. |

## Staging reference

Names only; values stay in the operator's shell, GitHub environments and Cloudflare/Convex dashboards.

- **Targets.** Convex deployment `beaming-pig-820`; web Worker `artificer-web-staging` at
  `staging.artificertoolkit.app`; Session Worker `artificer-live-session-staging` at
  `tabletop-staging.artificertoolkit.app`; R2 buckets `artificer-toolkit-vtt-staging` and
  `artificer-content-snapshots-staging`; GitHub environments `web-staging` and `convex-staging`.
- **Secrets and variables.** Each deployed surface has its own set; the Worker, Convex environment and
  GitHub environment lists live with their deploy workflows (`deploy-convex.yml`, `deploy-web.yml`) and
  `apps/session-worker` configuration. `AUTH_PROXY_SECRET` must be at least 64 characters.
- **First deploy (2026-11-19).** Convex deployed from `a4601721b99ddafa06ca6b1da006fde6b126c80e`, SRD
  seeded through the product's seed path, Session Worker deployed with `build:staging`.
- **Read-only rollback capture, before every deploy.** Per surface, record the current deployment
  identifier: Convex deployment history and deployed commit, the web and Session Worker version ids from
  the Cloudflare deployment history, the R2 bucket CORS and permission settings, and the Resend domain
  state. Restore only through the provider's own history (see Rollback).
- **Managed smoke.** `node scripts/managedSmoke.mjs run` against the staging web origin, then
  `node scripts/managedSmoke.mjs evaluate`. Thresholds: every invocation outcome `ok`, one CPU row per
  request, at least one cold request, and fixture cleanup `deleted`. Gate C2 judges CPU by outcome, not by
  a 10 ms percentile (D75, D233).
- **Schema pre-flight (RELEASE-3.T4).** The first promotion needs staging empty (no deployed functions,
  no tables). Later promotions diff the stored schema from the last deployed commit and ship a migration,
  rehearsed locally, for every narrowing change.

## Rollback

Before each managed deployment, record the prior accepted deployment identifiers and confirm that the
provider can restore them. If staging or production smoke fails:

1. Stop promotion and preserve the failed deployment, request IDs, logs, and fixture identities.
2. Restore the previous accepted web, Convex, and Worker deployments through their official deployment
   histories. Do not reset product data or delete the failed evidence.
3. Verify the prior deployment's health and access boundary with the smallest safe read-only smoke.
4. Return application fixes to local validation. A rollback does not make the failed source acceptable.

A change that cannot coexist with the prior deployment needs its own reviewed data rollback before
promotion; Phase 8.2 promotion must not improvise one in the target environment.

## Production and retirement

After R09 passes, record the explicit decision on retiring Supabase and the remaining managed legacy
services. Production and retirement require a new authorization naming the exact targets and retained
rollback state.

Before the production web deploy, switch the Cloudflare account to Workers Paid (D233; the owner
does this in the dashboard). Deploy the exact staging-accepted source, run the bounded R10 smoke with disposable fixtures, and keep
prior deployment identifiers available until the smoke passes. Retirement then proceeds in this order:

1. Disable legacy writes, schedules, hooks, and traffic while retaining read-only recovery access.
2. Verify current production reads/writes, auth, media, email, Worker traffic, and audit records use the
   Convex boundary and that no legacy requests remain.
3. Retain the approved export/backup and required audit evidence, then remove legacy secrets,
   functions, databases, storage, and projects only within the authorized scope.
4. Repeat the zero-traffic and product smoke checks and audit the unchanged acceptance ledger.

Do not infer retirement permission from local source deletion, a passing staging smoke, or this runbook.
The Phase 8.2 goal closes only when the authoritative ledger records 75/75 accepted.
