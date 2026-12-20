# Insights queries

The Insights tab runs three DAX queries through the `servicedesk` connector.
Each was executed against the live `ServiceDesk_SemanticModel` (Fabric trial, workspace FabricDemo) on 20 Dec 2026.
Data: synthetic public Kaggle service desk dataset, 100,000 tickets, 2022 to 2025.

## kpis.dax

| Tickets | Resolved | SLA Breach % | Avg Resolution (h) | Avg CSAT | Reopen Rate | Backlog (end of period) |
|---|---|---|---|---|---|---|
| 100,000 | 60,113 | 28.1% | 45.0 | 3.20 | 5.0% | 39,943 |

## breach-by-priority.dax

| Priority | Breach % | Tickets |
|---|---|---|
| urgent | 64.0% | 5,087 |
| high | 27.2% | 19,865 |
| medium | 26.4% | 35,313 |
| low | 25.4% | 39,735 |

## backlog-by-year.dax

| Year | Backlog at year end |
|---|---|
| 2022 | 9,890 |
| 2023 | 19,886 |
| 2024 | 29,832 |
| 2025 | 39,943 |

## Notes

- All 100,000 rows have a CSAT score, so the 3.20 average is over every ticket, not a responding subset.
- Preview mode shows these recorded numbers, labelled as such, because it has no connector.
