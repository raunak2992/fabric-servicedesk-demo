import { blob, mb, role, StorageObject } from '@microsoft/rayfin-core';

/**
 * Ticket attachments in OneLake. Every desk member can read every file (tickets
 * are shared), upload as themselves, and delete only their own files.
 * Uploads keep onConflict 'error'; the app gives each upload a unique path.
 */
@blob({ maxSize: mb(10) })
@role('authenticated', 'read')
@role('authenticated', 'create', {
  policy: (claims, item) => claims.sub.eq(item.owner_id),
})
@role('authenticated', 'delete', {
  policy: (claims, item) => claims.sub.eq(item.owner_id),
})
export class Attachment extends StorageObject {}
