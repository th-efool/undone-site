/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { emitRoomChange } from '../room-change';

// RealtimeDelivery.eventId is a foreign key to RealtimeEvent.id (not RealtimeEvent.eventId).
// Every studyroom emit must create the event with id === eventId, otherwise Postgres rejects
// the delivery row and the whole mutation (join, leave, kick, ban, role change) rolls back.
describe('studyroom realtime event identity', () => {
  it('emitRoomChange creates the event with id === eventId and delivers by that id', async () => {
    const tx: any = {
      realtimeStream: { upsert: vi.fn(async () => ({ id: 's1', generation: 2, eventCounter: 7 })) },
      realtimeEvent: { create: vi.fn() },
      realtimeDelivery: { create: vi.fn() },
    };
    await emitRoomChange(tx, 'room-1', 'room.governance.changed', { roomId: 'room-1' });
    const event = tx.realtimeEvent.create.mock.calls[0][0].data;
    const delivery = tx.realtimeDelivery.create.mock.calls[0][0].data;
    expect(event.id).toBe(event.eventId);
    expect(delivery.eventId).toBe(event.id);
    expect(delivery.destination).toBe('room:room-1:g2');
  });

  it.each([
    'environment.service.ts',
    'room-governance.service.ts',
    'room-management.service.ts',
    'session.service.ts',
    'sprint.service.ts',
    'studyroom.service.ts',
  ])('%s sets an explicit id on every realtimeEvent.create', (file) => {
    const source = readFileSync(join(__dirname, '..', file), 'utf8');
    const creates = source.split('realtimeEvent.create({').slice(1);
    expect(creates.length).toBeGreaterThan(0);
    for (const block of creates) {
      expect(block.slice(0, 400)).toMatch(/\bid: \w+,/);
    }
  });
});
