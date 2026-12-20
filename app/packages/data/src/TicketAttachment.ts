import { date, entity, int, role, text, uuid } from '@microsoft/rayfin-core';

/** Points a ticket at a file in the Attachment storage folder. */
@entity()
@role('authenticated', 'read')
@role('authenticated', 'create', {
  policy: (claims, item) => claims.sub.eq(item.uploader_id),
})
export class TicketAttachment {
  @uuid() id!: string;
  @text({ max: 64 }) ticketId!: string;
  @text({ max: 400 }) objectPath!: string;
  @text({ max: 200 }) fileName!: string;
  @int() sizeBytes!: number;
  @text({ max: 120 }) contentType!: string;
  @text({ max: 200 }) uploader_id!: string;
  @text({ max: 120 }) uploaderName!: string;
  @date() createdAt!: Date;
}
