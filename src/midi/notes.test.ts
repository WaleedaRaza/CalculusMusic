import { describe, expect, it } from 'vitest';
import { decodeMidiNote } from './notes';

describe('decodeMidiNote', () => {
  it('preserves the channel, key, and velocity of a note-on', () => {
    expect(decodeMidiNote(Uint8Array.of(0x97, 69, 100))).toEqual({
      type: 'on', channel: 7, note: 69, velocity: 100,
    });
  });

  it.each([Uint8Array.of(0x87, 69, 64), Uint8Array.of(0x97, 69, 0)])(
    'decodes %s as a release',
    (packet) => {
      expect(decodeMidiNote(packet)).toEqual({ type: 'off', channel: 7, note: 69 });
    },
  );

  it('ignores non-note messages and incomplete packets', () => {
    expect(decodeMidiNote(Uint8Array.of(0xb0, 7, 100))).toBeNull();
    expect(decodeMidiNote(Uint8Array.of(0x90, 69))).toBeNull();
    expect(decodeMidiNote(null)).toBeNull();
  });
});
