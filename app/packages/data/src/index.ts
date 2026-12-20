import { Ticket } from './Ticket.js';
import { TicketComment } from './TicketComment.js';
import { TicketEvent } from './TicketEvent.js';
import { TicketAttachment } from './TicketAttachment.js';
import { TeamMember } from './TeamMember.js';
import type { UniversalAppSchema } from '@rayfin-app/shared';

/**
 * The app's Rayfin data schema. Keep in step with `UniversalAppSchema` in
 * @rayfin-app/shared, which types `client.data.<Entity>`.
 */
export type { UniversalAppSchema };
export { Ticket, TicketComment, TicketEvent, TicketAttachment, TeamMember };

export const schema = [Ticket, TicketComment, TicketEvent, TicketAttachment, TeamMember];
