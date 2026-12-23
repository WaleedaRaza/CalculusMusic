type Key = { channel: number; note: number };

export type MidiNote = Key & ({ type: 'on'; velocity: number } | { type: 'off' });

export function decodeMidiNote(data: Uint8Array | null): MidiNote | null {
  if (!data || data.length !== 3) return null;

  const [status, note, velocity] = data;
  const command = status & 0xf0;
  const channel = status & 0x0f;
  if (command === 0x90 && velocity > 0) return { type: 'on', channel, note, velocity };
  if (command === 0x80 || command === 0x90) return { type: 'off', channel, note };
  return null;
}
