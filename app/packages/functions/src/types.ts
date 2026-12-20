/**
 * Function schema types for RayfinClient.
 *
 * AUTO-GENERATED — do not edit manually.
 * Re-generated automatically when function source files change.
 *
 * If this file is not updating automatically, run:
 *   rayfin dev functions apply
 *
 * The schema is a closed object type: only the function names listed
 * below are accepted by RayfinClient.functions.<name>.invoke(...).
 * Adding, renaming, or changing the signature of a udf.func() call
 * regenerates this file and surfaces type errors at every consumer.
 *
 * IMPORTANT: This file must NOT import any Node.js packages — it is
 * resolved by the frontend app's TypeScript compiler.
 */

export type AppFunctionsSchema = {
  applyTicketAction: {
    input: { ticketId: string; action: { kind: 'set_status'; to: 'open' | 'in_progress' | 'on_hold' | 'resolved' | 'closed_no_action'; resolutionSummary?: undefined | string } | { kind: 'assign'; assigneeId: null | string; assigneeName: null | string } | { kind: 'set_priority'; to: 'low' | 'medium' | 'high' | 'urgent' } | { kind: 'rate'; score: number } };
    output: { ok: boolean; error?: undefined | string; ticket?: undefined | { id: string; status: 'open' | 'in_progress' | 'on_hold' | 'resolved' | 'closed_no_action'; priority: 'low' | 'medium' | 'high' | 'urgent'; assigneeName: null | string; updatedAt: string }; eventsWritten: number };
  };
  getDeskStats: {
    input: Record<string, never>;
    output: { open: number; unassigned: number; atRisk: number; breachedOpen: number; breachedOpenUrgent: number; onTrack: number; resolvedLast7d: number; metLast7d: number; medianResolutionHours7d: null | number; csatAvg7d: null | number; csatCount7d: number; openByAgent: { name: string; count: number }[]; scanned: number; complete: boolean; computedAt: string };
  };
  runEscalationCheck: {
    input: Record<string, never>;
    output: { checked: number; escalated: { id: string; ref: string }[]; complete: boolean };
  };
  createTicket: {
    input: { input: { title: string; description: string; priority: 'low' | 'medium' | 'high' | 'urgent'; slaPlan: 'standard' | 'gold' | 'platinum'; productArea: 'billing' | 'login_auth' | 'mobile_app' | 'analytics_dashboard' | 'api_integration' | 'data_export' | 'notifications'; issueType: 'bug' | 'how_to' | 'feature_request' | 'billing_problem' | 'account_access' | 'performance' | 'security_concern' | 'other'; channel: 'chat' | 'email' | 'in_app' | 'phone_transcript' | 'web_form'; region: 'NA' | 'EU' | 'APAC' | 'LATAM' | 'MEA'; customerSegment: 'individual' | 'small_business' | 'enterprise' | 'education' | 'non_profit' } };
    output: { ok: boolean; id?: undefined | string; ref?: undefined | string; error?: undefined | string };
  };
};
