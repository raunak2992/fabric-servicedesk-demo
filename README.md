# fabric-servicedesk-demo
## ServiceDesk Ops

A write-back Microsoft Fabric App for a service desk, in [`app/`](app/). It shows live SLA state,
lets the team work tickets (status, assignment, priority, comments, attachments, rating), runs
server functions for the workflow and an escalation check, and reads four years of history from a
Power BI semantic model through a connector.

- Deploy: [`app/DEPLOY.md`](app/DEPLOY.md)
- Try without Fabric: `cd app && npx -y npm@11 install && npm run -w @rayfin-app/frontend dev:preview`
- Limits: see the About tab in the app

All data is synthetic. Not a production system.
