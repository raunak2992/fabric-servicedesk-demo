import {
  HOUR_MS, canTransition, computeDeskStats, computeDueAt, isReopen, makeTicketRef, slaState, slaTargetHours,
} from '@rayfin-app/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { MemoryDeskService } from '@/services/desk/memory';

import { parseHash } from './router';

const NOW = new Date('2026-12-20T12:00:00Z');
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * HOUR_MS);

describe('SLA rules', () => {
  it('scales base hours by plan', () => {
    expect(slaTargetHours('urgent', 'standard')).toBe(4);
    expect(slaTargetHours('high', 'gold')).toBe(18);
    expect(slaTargetHours('low', 'platinum')).toBe(36);
    expect(computeDueAt(NOW, 'medium', 'standard').getTime() - NOW.getTime()).toBe(48 * HOUR_MS);
  });

  it('classifies open tickets as on track, at risk or breached', () => {
    const due = (created: Date, h: number) => new Date(created.getTime() + h * HOUR_MS);
    const c1 = hoursAgo(10);
    expect(slaState({ status: 'open', createdAt: c1, dueAt: due(c1, 48) }, NOW).state).toBe('on_track');
    const c2 = hoursAgo(40); // 8 of 48 hours left = 16.7%, under the 25% line
    expect(slaState({ status: 'in_progress', createdAt: c2, dueAt: due(c2, 48) }, NOW).state).toBe('at_risk');
    const c3 = hoursAgo(50);
    const s3 = slaState({ status: 'on_hold', createdAt: c3, dueAt: due(c3, 48) }, NOW);
    expect(s3.state).toBe('breached');
    expect(s3.msLeft).toBe(-2 * HOUR_MS);
  });

  it('judges closed tickets by when they closed, not by now', () => {
    const c = hoursAgo(100);
    const dueAt = new Date(c.getTime() + 24 * HOUR_MS);
    expect(slaState({ status: 'resolved', createdAt: c, dueAt, resolvedAt: new Date(c.getTime() + 20 * HOUR_MS) }, NOW).state).toBe('met');
    expect(slaState({ status: 'resolved', createdAt: c, dueAt, resolvedAt: new Date(c.getTime() + 30 * HOUR_MS) }, NOW).state).toBe('breached');
  });

  it('allows only the workflow moves', () => {
    expect(canTransition('open', 'resolved')).toBe(true);
    expect(canTransition('resolved', 'closed_no_action')).toBe(false);
    expect(canTransition('resolved', 'in_progress')).toBe(true);
    expect(isReopen('resolved', 'in_progress')).toBe(true);
    expect(isReopen('open', 'in_progress')).toBe(false);
  });

  it('formats refs as SD-date-code', () => {
    expect(makeTicketRef(NOW, () => 0)).toMatch(/^SD-20261220-[A-Z0-9]{4}$/);
  });

  it('computes desk numbers from tickets', () => {
    const mk = (status: 'open' | 'resolved', createdH: number, targetH: number, resolvedAfterH?: number, csat?: number) => {
      const createdAt = hoursAgo(createdH);
      return {
        status, createdAt, dueAt: new Date(createdAt.getTime() + targetH * HOUR_MS), assigneeName: null,
        resolvedAt: resolvedAfterH == null ? null : new Date(createdAt.getTime() + resolvedAfterH * HOUR_MS),
        resolutionHours: resolvedAfterH ?? null, csatScore: csat ?? null, priority: 'medium' as const,
      };
    };
    const s = computeDeskStats([
      mk('open', 1, 48), mk('open', 40, 48), mk('open', 60, 48),
      mk('resolved', 30, 48, 10, 4), mk('resolved', 50, 24, 30, 2),
    ], NOW, true);
    expect(s.open).toBe(3);
    expect(s.onTrack).toBe(1);
    expect(s.atRisk).toBe(1);
    expect(s.breachedOpen).toBe(1);
    expect(s.resolvedLast7d).toBe(2);
    expect(s.metLast7d).toBe(1);
    expect(s.csatAvg7d).toBe(3);
  });
});

describe('MemoryDeskService', () => {
  const svc = () => new MemoryDeskService({ now: () => NOW, seedCount: 0 });
  const input = {
    title: 'Invoice PDF is blank', description: 'Downloaded invoice opens as an empty page.', priority: 'high' as const,
    slaPlan: 'gold' as const, productArea: 'billing' as const, issueType: 'bug' as const, channel: 'email' as const,
    region: 'EU' as const, customerSegment: 'small_business' as const,
  };

  it('creates a ticket with the SLA due time and a created event', async () => {
    const s = svc();
    const { id } = await s.createTicket(input);
    const t = (await s.getTicket(id))!;
    expect(t.targetHours).toBe(18);
    expect(t.dueAt.getTime() - t.createdAt.getTime()).toBe(18 * HOUR_MS);
    expect((await s.listEvents(id)).map((e) => e.type)).toEqual(['created']);
  });

  it('refuses a skipped step and a resolve without summary', async () => {
    const s = svc();
    const { id } = await s.createTicket(input);
    expect((await s.applyAction(id, { kind: 'set_status', to: 'resolved' })).ok).toBe(false);
    expect((await s.applyAction(id, { kind: 'set_status', to: 'resolved', resolutionSummary: 'Regenerated the PDF.' })).ok).toBe(true);
    const r = await s.applyAction(id, { kind: 'set_status', to: 'closed_no_action' });
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/can't move/);
  });

  it('marks a reopen and logs it', async () => {
    const s = svc();
    const { id } = await s.createTicket(input);
    await s.applyAction(id, { kind: 'set_status', to: 'resolved', resolutionSummary: 'Fixed it.' });
    await s.applyAction(id, { kind: 'set_status', to: 'in_progress' });
    const t = (await s.getTicket(id))!;
    expect(t.reopened).toBe(true);
    expect(t.resolvedAt).toBeNull();
    expect((await s.listEvents(id)).map((e) => e.type)).toContain('reopened');
  });

  it('moves the due time when priority changes', async () => {
    const s = svc();
    const { id } = await s.createTicket(input);
    await s.applyAction(id, { kind: 'set_priority', to: 'urgent' });
    const t = (await s.getTicket(id))!;
    expect(t.targetHours).toBe(3);
  });

  it('only lets the requester rate, and only once resolved', async () => {
    const s = svc();
    const { id } = await s.createTicket(input);
    expect((await s.applyAction(id, { kind: 'rate', score: 5 })).ok).toBe(false);
    await s.applyAction(id, { kind: 'set_status', to: 'resolved', resolutionSummary: 'Fixed it.' });
    expect((await s.applyAction(id, { kind: 'rate', score: 5 })).ok).toBe(true);
  });

  it('escalates breached high tickets once', async () => {
    let now = NOW;
    const s = new MemoryDeskService({ now: () => now, seedCount: 0 });
    const { id } = await s.createTicket(input);
    now = new Date(NOW.getTime() + 20 * HOUR_MS);
    const r1 = await s.runEscalationCheck();
    expect(r1.escalated.map((e) => e.id)).toEqual([id]);
    expect((await s.getTicket(id))!.priority).toBe('urgent');
    expect((await s.runEscalationCheck()).escalated).toEqual([]);
  });

  it('rejects files over 10 MB', async () => {
    const s = svc();
    const { id } = await s.createTicket(input);
    const big = new File([new Uint8Array(10 * 1024 * 1024 + 1)], 'big.bin');
    await expect(s.uploadAttachment(id, big)).rejects.toThrow(/10 MB/);
  });
});

describe('routing and preview guard', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('parses hash routes', () => {
    expect(parseHash('#/ticket/abc')).toEqual({ page: 'ticket', id: 'abc' });
    expect(parseHash('#/nope')).toEqual({ page: 'desk' });
    expect(parseHash('')).toEqual({ page: 'desk' });
  });

  it('only enters preview on the dev server with the flag', async () => {
    const { isPreviewMode } = await import('@/services/desk');
    vi.stubEnv('DEV', false);
    vi.stubEnv('VITE_DESK_PREVIEW', '1');
    expect(isPreviewMode()).toBe(false);
    vi.stubEnv('DEV', true);
    expect(isPreviewMode()).toBe(true);
    vi.stubEnv('VITE_DESK_PREVIEW', '');
    expect(isPreviewMode()).toBe(false);
  });
});
