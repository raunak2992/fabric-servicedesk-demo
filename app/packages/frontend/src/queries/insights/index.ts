import kpis from './kpis.dax?raw';
import breachByPriority from './breach-by-priority.dax?raw';
import backlogByYear from './backlog-by-year.dax?raw';

/**
 * Insights DAX, run through the `servicedesk` semantic model connector.
 * Each query was executed against the live model on 20 Dec 2026; results are in docs/insights-queries.md.
 */
export const INSIGHTS_CONNECTION = 'servicedesk';
export const insightsQueries = { kpis, breachByPriority, backlogByYear };
