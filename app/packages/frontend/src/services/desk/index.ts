import { MemoryDeskService } from './memory';
import { RayfinDeskService } from './rayfin';
import type { DeskService } from './types';

export * from './types';

/** Preview mode: dev server only, with VITE_DESK_PREVIEW=1. A production build can never enter it. */
export function isPreviewMode(): boolean {
  return import.meta.env.DEV === true && import.meta.env.VITE_DESK_PREVIEW === '1';
}

let service: DeskService | undefined;

export function getDeskService(): DeskService {
  if (!service) service = isPreviewMode() ? new MemoryDeskService() : new RayfinDeskService();
  return service;
}

/** Tests only. */
export function setDeskServiceForTests(s: DeskService | undefined) { service = s; }
