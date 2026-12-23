import { useEffect, useRef, useState } from 'react';
import workletUrl from './audio/test-tone-processor.ts?worker&url';
import { decodeMidiNote, type MidiNote } from './midi/notes';

type Ports = { inputs: MIDIInput[]; iac: MIDIOutput | undefined };
type AudioEngine = { context: AudioContext; node?: AudioWorkletNode };

function isAkai(port: MIDIInput) {
  return /akai|\bmpk\b/i.test(`${port.manufacturer} ${port.name}`);
}

function Status({ label, text, ready }: { label: string; text: string; ready: boolean }) {
  return (
    <span className="status">
      <span className={ready ? 'dot ready' : 'dot'} aria-hidden="true" />
      {label}: {text}
    </span>
  );
}

export function App() {
  const [midi, setMidi] = useState<MIDIAccess>();
  const [midiBusy, setMidiBusy] = useState(false);
  const [midiError, setMidiError] = useState('');
  const [ports, setPorts] = useState<Ports>({ inputs: [], iac: undefined });
  const [inputId, setInputId] = useState('');
  const [last, setLast] = useState<{ inputId: string; event: MidiNote }>();
  const [audioStatus, setAudioStatus] = useState<'idle' | 'starting' | 'ready' | 'error'>('idle');
  const [audioError, setAudioError] = useState('');
  const audio = useRef<AudioEngine | null>(null);

  const input = inputId
    ? ports.inputs.find((port) => port.id === inputId)
    : ports.inputs.find(isAkai) ?? ports.inputs[0];
  const lastNote = input && last?.inputId === input.id ? last.event : undefined;

  useEffect(() => () => {
    const engine = audio.current;
    audio.current = null;
    if (engine) void engine.context.close().catch(() => {});
  }, []);

  useEffect(() => {
    if (!midi) return;
    function refresh(access: MIDIAccess) {
      const inputs = [...access.inputs.values()].filter((port) => port.state === 'connected');
      const iac = [...access.outputs.values()].find((port) =>
        port.state === 'connected' && /\biac\b/i.test(`${port.manufacturer} ${port.name}`),
      );
      setPorts({ inputs, iac });
    }

    const onStateChange = () => refresh(midi);
    midi.addEventListener('statechange', onStateChange);
    refresh(midi);
    return () => midi.removeEventListener('statechange', onStateChange);
  }, [midi]);

  useEffect(() => {
    if (!input) return;
    // Assigning onmidimessage implicitly opens the selected input port.
    input.onmidimessage = (message) => {
      const event = decodeMidiNote(message.data);
      if (!event) return;
      audio.current?.node?.port.postMessage(event);
      setLast({ inputId: input.id, event });
    };
    return () => {
      input.onmidimessage = null;
      // The old device may never send note-off after it is switched or unplugged.
      audio.current?.node?.port.postMessage(null);
    };
  }, [input]);

  async function enableMidi() {
    if (!navigator.requestMIDIAccess) {
      setMidiError('Web MIDI is unavailable. Open this page in desktop Chrome on localhost.');
      return;
    }
    setMidiBusy(true);
    setMidiError('');
    try {
      setMidi(await navigator.requestMIDIAccess());
    } catch (error) {
      setMidiError(`Could not enable MIDI: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setMidiBusy(false);
    }
  }

  async function enableAudio() {
    if (audio.current) return;
    setAudioStatus('starting');
    setAudioError('');
    let engine: AudioEngine | undefined;
    try {
      const context = new AudioContext({ latencyHint: 'interactive' });
      audio.current = engine = { context };
      await context.resume();
      await context.audioWorklet.addModule(workletUrl);
      if (audio.current !== engine) return;

      const node = new AudioWorkletNode(context, 'test-tone', {
        numberOfInputs: 0,
        outputChannelCount: [1],
      });
      node.connect(context.destination);
      engine.node = node;
      setAudioStatus('ready');
    } catch (error) {
      if (engine && audio.current !== engine) return;
      audio.current = null;
      if (engine) void engine.context.close().catch(() => {});
      setAudioStatus('error');
      setAudioError(`Could not start audio: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  return (
    <>
      <header className="top-bar">
        <strong>Sound Bench</strong>
        <div className="connections" role="status">
          <Status label="MIDI input" ready={!!input} text={input?.name || (input ? 'Connected' : midi ? 'Not connected' : 'Not enabled')} />
          <Status label="Logic (IAC)" ready={!!ports.iac} text={ports.iac?.name || (ports.iac ? 'Detected' : midi ? 'Not detected' : 'Not checked')} />
        </div>
      </header>
      <main>
        <p className="eyebrow">M0 / AUDIO &amp; MIDI</p>
        <h1>Play a test tone</h1>
        <p>Enable audio and MIDI, then play a key on your Akai. Chrome makes the sound; Logic isn’t needed.</p>
        <section className="panel" aria-label="Test tone setup">
          <div className="actions">
            <button type="button" onClick={enableAudio} disabled={audioStatus === 'starting' || audioStatus === 'ready'}>
              {audioStatus === 'ready' ? 'Audio ready' : audioStatus === 'starting' ? 'Starting audio…' : 'Enable audio'}
            </button>
            <button type="button" onClick={enableMidi} disabled={midiBusy || !!midi}>
              {midi ? 'MIDI enabled' : midiBusy ? 'Waiting for MIDI…' : 'Enable MIDI'}
            </button>
          </div>
          {audioError && <p className="error" role="alert">{audioError}</p>}
          {midiError && <p className="error" role="alert">{midiError}</p>}
          {midi && (
            <label>
              MIDI input
              <select value={input?.id ?? ''} onChange={(event) => setInputId(event.target.value)} disabled={!ports.inputs.length}>
                {!input && <option value="">{ports.inputs.length ? 'Select an input' : 'No MIDI devices detected'}</option>}
                {ports.inputs.map((port) => <option key={port.id} value={port.id}>{port.name || port.id}</option>)}
              </select>
            </label>
          )}
          <p className="readout">
            Last MIDI message: {lastNote ? `Note ${lastNote.type} · key ${lastNote.note} · ch ${lastNote.channel + 1}` : '—'}
          </p>
        </section>
      </main>
    </>
  );
}
