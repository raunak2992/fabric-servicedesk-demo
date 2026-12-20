import type {
  Channel, CustomerSegment, IssueType, ProductArea, Region, SlaPlan, TicketEventType, TicketPriority, TicketStatus,
} from './domain.js';

/** Record contracts. Keep aligned with the decorated entities in @rayfin-app/data. */
export interface TicketRecord {
  id: string;
  ref: string;
  title: string;
  description: string;
  status: TicketStatus;
  priority: TicketPriority;
  slaPlan: SlaPlan;
  productArea: ProductArea;
  issueType: IssueType;
  channel: Channel;
  region: Region;
  customerSegment: CustomerSegment;
  requester_id: string;
  requesterName: string;
  assignee_id?: string | null;
  assigneeName?: string | null;
  targetHours: number;
  createdAt: Date;
  updatedAt: Date;
  dueAt: Date;
  resolvedAt?: Date | null;
  resolutionHours?: number | null;
  resolutionSummary?: string | null;
  reopened: boolean;
  escalated: boolean;
  csatScore?: number | null;
  isDemo: boolean;
}

export interface TicketCommentRecord {
  id: string;
  ticketId: string;
  body: string;
  author_id: string;
  authorName: string;
  createdAt: Date;
}

export interface TicketEventRecord {
  id: string;
  ticketId: string;
  type: TicketEventType;
  fromValue?: string | null;
  toValue?: string | null;
  actor_id: string;
  actorName: string;
  createdAt: Date;
}

export interface TicketAttachmentRecord {
  id: string;
  ticketId: string;
  objectPath: string;
  fileName: string;
  sizeBytes: number;
  contentType: string;
  uploader_id: string;
  uploaderName: string;
  createdAt: Date;
}

export interface TeamMemberRecord {
  id: string;
  user_id: string;
  displayName: string;
  team?: string | null;
  createdAt: Date;
}

export type UniversalAppSchema = {
  Ticket: TicketRecord;
  TicketComment: TicketCommentRecord;
  TicketEvent: TicketEventRecord;
  TicketAttachment: TicketAttachmentRecord;
  TeamMember: TeamMemberRecord;
};

/** Actions the server function accepts. */
export type TicketAction =
  | { kind: 'set_status'; to: TicketStatus; resolutionSummary?: string }
  | { kind: 'assign'; assigneeId: string | null; assigneeName: string | null }
  | { kind: 'set_priority'; to: TicketPriority }
  | { kind: 'rate'; score: number };

export type ActionResult = {
  ok: boolean;
  error?: string;
  ticket?: { id: string; status: TicketStatus; priority: TicketPriority; assigneeName: string | null; updatedAt: string };
  eventsWritten: number;
};

export type DeskStats = {
  open: number;
  unassigned: number;
  atRisk: number;
  breachedOpen: number;
  breachedOpenUrgent: number;
  onTrack: number;
  resolvedLast7d: number;
  metLast7d: number;
  medianResolutionHours7d: number | null;
  csatAvg7d: number | null;
  csatCount7d: number;
  openByAgent: { name: string; count: number }[];
  scanned: number;
  complete: boolean;
  computedAt: string;
};

export type EscalationResult = {
  checked: number;
  escalated: { id: string; ref: string }[];
  complete: boolean;
};
