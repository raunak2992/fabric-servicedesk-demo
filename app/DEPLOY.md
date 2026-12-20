# Deploy ServiceDesk Ops to Fabric

Everything here runs on your own machine, signed in with your own Fabric account.
Nothing in this repo holds a key, token or connection string, and none should be added.

## 0. Before you start

- Node 20 or later. Run `npx -y npm@11 install` once from `app/` (npm 10 crashed on this scaffold).
- A Fabric workspace on a capacity that allows Fabric Apps (the trial capacity works).
- Contributor or higher on that workspace, and read access to the `ServiceDesk_SemanticModel` model.

## 1. Check it builds

```bash
cd app
npm run typecheck
npm test
npm run lint
npm run build
```

Run them one after another, not in parallel: they share TypeScript build output.

## 2. Try it without Fabric (optional)

```bash
npm run -w @rayfin-app/frontend dev:preview
```

Opens the app with in-memory demo tickets and no sign-in. A yellow banner says so.
Preview mode only exists on the dev server; a production build can never enter it.

## 3. Sign in

```bash
npx rayfin login
```

## 4. Register the semantic model connector

The Insights tab reads the Power BI model through a connector named `servicedesk`.

```bash
npx rayfin connector add \
  --type fabric-semanticmodel \
  --name servicedesk \
  --workspace-id <WORKSPACE_ID_OF_THE_MODEL> \
  --item-id <SEMANTIC_MODEL_ID> \
  --auth delegated
```

`delegated` runs each query as the person using the app, so row-level security and
model permissions still apply. Fill the two ids from the model's URL in the Fabric portal.

Optional probe, under your own identity: `npx rayfin connector invoke` with the KPI query
from `packages/frontend/src/queries/insights/kpis.dax`. This proves the DAX, not the
deployed path; only the deployed app rendering the Insights tab proves that.

## 5. Dry run, then deploy

```bash
npx rayfin up -n --workspace "<WORKSPACE NAME>"
npx rayfin up --workspace "<WORKSPACE NAME>"
```

Read the dry run's target before the real run. The first deploy creates the SQL database,
the functions, file storage and the hosted site.

If the Insights tab says the connector did not answer, re-apply it alone:

```bash
npx rayfin up connector apply
```

If attachments fail with a storage error, re-apply storage:

```bash
npx rayfin up storage apply
```

## 6. First run

1. Open the app item in the workspace.
2. Set your display name.
3. On the Team tab, press **Add 40 demo tickets** so the SLA views have data.
   Each row is flagged `isDemo`.
4. Share the item with the people who should use it (Run and interact permission).

## 7. What to check after deploy

- SLA today shows six numbers and a "Next to breach" list.
- Open a ticket, take it, resolve it with a summary. The activity list gains two lines.
- Attach a small file and download it again.
- Insights shows 100,000 tickets and 28.1% breach (the live model, 20 Dec 2026).
- Run escalation check. Breached high tickets move to urgent.

## Known limits

See the About tab in the app. In short: no roles, the workflow is checked by a function
but the table stays writable through the data API, writes are not transactional, no timers.
