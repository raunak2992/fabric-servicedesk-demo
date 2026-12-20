import type { SemanticModelQueryResult } from '@microsoft/rayfin-connector-fabric-semanticmodel';

export type Row = Record<string, unknown>;

/** Column names come back as "[Tickets]" or "dim_priority[priority]"; key rows by the bare name. */
export function rowsOf(result: SemanticModelQueryResult | undefined): Row[] {
  if (!result || result.status !== 'success') return [];
  const names = result.table.columns.map((c) => c.name.replace(/^.*\[(.*)\]$/, '$1'));
  return result.table.rows.map((r) => Object.fromEntries(names.map((n, i) => [n, r[i]])));
}
