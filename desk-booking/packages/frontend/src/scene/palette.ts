import type { SpaceKind } from '@rayfin-app/shared';

/** Shared by the 3D scene and the legend, so a desk and its key always match. */
export const KIND_COLOR: Record<SpaceKind, string> = {
  window: '#2f7bff',
  quiet: '#9b4dff',
  team: '#ff2e8a',
  standing: '#12c48b',
  room: '#ffab2e',
};
export const BOOKED_COLOR = '#0d0a16';
