import type {
  ActionResult, Channel, CustomerSegment, DeskStats, EscalationResult, IssueType, ProductArea, Region, SlaPlan,
  TeamMemberRecord, TicketAction, TicketAttachmentRecord, TicketCommentRecord, TicketEventRecord, TicketPriority,
  TicketRecord, TicketStatus,
} from '@rayfin-app/shared';

export interface DeskUser { id: string; email: string }

export interface TicketQuery {
  status?: TicketStatus[];
  priority?: TicketPriority[];
  assignee?: 'me' | 'unassigned' | 'any';
  requester?: 'me' | 'any';
  search?: string;
  /** Only tickets due after this time (not yet breached, when combined with open statuses). */
  dueAfter?: Date;
  sort?: 'due_asc' | 'created_desc' | 'updated_desc';
  pageSize?: number;
  cursor?: string;
}

export interface TicketPage { items: TicketRecord[]; nextCursor?: string }

export interface NewTicketInput {
  title: string; description: string; priority: TicketPriority; slaPlan: SlaPlan; productArea: ProductArea;
  issueType: IssueType; channel: Channel; region: Region; customerSegment: CustomerSegment;
}

/** The seam between the UI and the data. One real implementation over Rayfin, one in-memory for preview and tests. */
export interface DeskService {
  readonly mode: 'fabric' | 'preview';
  getCurrentUser(): Promise<DeskUser>;
  getMyProfile(): Promise<TeamMemberRecord | null>;
  saveMyProfile(input: { displayName: string; team?: string }): Promise<TeamMemberRecord>;
  listTeam(): Promise<TeamMemberRecord[]>;
  listTickets(query: TicketQuery): Promise<TicketPage>;
  getTicket(id: string): Promise<TicketRecord | null>;
  createTicket(input: NewTicketInput): Promise<{ id: string; ref: string }>;
  applyAction(ticketId: string, action: TicketAction): Promise<ActionResult>;
  listComments(ticketId: string): Promise<TicketCommentRecord[]>;
  addComment(ticketId: string, body: string): Promise<TicketCommentRecord>;
  listEvents(ticketId: string): Promise<TicketEventRecord[]>;
  listAttachments(ticketId: string): Promise<TicketAttachmentRecord[]>;
  uploadAttachment(ticketId: string, file: File): Promise<TicketAttachmentRecord>;
  downloadAttachment(att: TicketAttachmentRecord): Promise<Blob>;
  getDeskStats(): Promise<DeskStats>;
  runEscalationCheck(): Promise<EscalationResult>;
  seedDemoTickets(count: number): Promise<number>;
}

/** Map the wire values the client can return (dates as strings, booleans as 'true'). */
export function normalizeTicket(raw: Record<string, unknown>): TicketRecord {
  const d = (v: unknown) => (v == null || v === '' ? null : v instanceof Date ? v : new Date(String(v)));
  const b = (v: unknown) => v === true || v === 'true';
  const n = (v: unknown) => (v == null || v === '' ? null : Number(v));
  return {
    ...(raw as unknown as TicketRecord),
    createdAt: d(raw.createdAt)!, updatedAt: d(raw.updatedAt)!, dueAt: d(raw.dueAt)!,
    resolvedAt: d(raw.resolvedAt), targetHours: Number(raw.targetHours), resolutionHours: n(raw.resolutionHours),
    csatScore: n(raw.csatScore), reopened: b(raw.reopened), escalated: b(raw.escalated), isDemo: b(raw.isDemo),
    assigneeName: (raw.assigneeName as string | null | undefined) ?? null,
    assignee_id: (raw.assignee_id as string | null | undefined) ?? null,
  };
}

export function toDateValue<T extends { createdAt: Date | string }>(row: T): T {
  return { ...row, createdAt: row.createdAt instanceof Date ? row.createdAt : new Date(row.createdAt) };
}
