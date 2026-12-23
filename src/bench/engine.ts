// The clock and the speaker. With sound off the loop still runs on the screen's clock.
import workletUrl from './processor.ts?worker&url';
import type { Sample, VoiceData } from './synth';

export const X = { playing: true, soundOn: false, bpm: 150, beats: 16, held: 0, tRef: 0 };

let ac: AudioContext | null = null;
let node: AudioWorkletNode | null = null;
let voices: VoiceData[] = [];
let recDone: ((r: { audio: Float32Array; startBeat: number } | null) => void) | null = null;

export const clock = () => (X.soundOn && ac ? ac.currentTime : performance.now() / 1000);
X.tRef = clock();
const wrap = (b: number) => ((b % X.beats) + X.beats) % X.beats;
export const beat = () => (X.playing ? wrap(((clock() - X.tRef) * X.bpm) / 60) : X.held);

const sync = () => node?.port.postMessage({ type: 'transport', playing: X.playing && X.soundOn, tRef: X.tRef, bpm: X.bpm, beats: X.beats });

/** Change tempo, loop length or clock without the playhead jumping. */
export function rebase(change?: () => void) {
  X.held = beat(); change?.(); X.held = wrap(X.held);
  X.tRef = clock() - (X.held * 60) / X.bpm;
  sync();
}
export function toggle() {
  if (X.playing) { X.held = beat(); X.playing = false; } else { X.tRef = clock() - (X.held * 60) / X.bpm; X.playing = true; }
  sync();
}
export const seek = (b: number) => rebase(() => { X.held = b; });

/** Uploaded sounds, by id. The speaker thread gets its own copy. */
export const samples = new Map<string, Sample>();
export function setSample(id: string, s: Sample) {
  samples.set(id, s);
  node?.port.postMessage({ type: 'sample', id, data: s.data, sr: s.sr });
}
/** Read an audio file into one channel, at most 12 seconds. */
export async function decode(file: File): Promise<Sample> {
  const a = await ensure(), buf = await a.decodeAudioData(await file.arrayBuffer());
  const n = Math.min(buf.length, buf.sampleRate * 12), data = new Float32Array(n);
  for (let ch = 0; ch < buf.numberOfChannels; ch++) { const d = buf.getChannelData(ch); for (let i = 0; i < n; i++) data[i] += d[i] / buf.numberOfChannels; }
  return { data, sr: buf.sampleRate };
}

export function setVoices(v: VoiceData[]) {
  voices = v;
  node?.port.postMessage({ type: 'voices', voices, beats: X.beats });
}

async function ensure(): Promise<AudioContext> {
  if (!ac) {
    ac = new AudioContext();
    await ac.audioWorklet.addModule(workletUrl);
    node = new AudioWorkletNode(ac, 'bench', { numberOfInputs: 0, outputChannelCount: [1] });
    node.port.onmessage = (e) => { recDone?.(e.data); recDone = null; };
    node.connect(ac.destination);
    for (const [id, s] of samples) node.port.postMessage({ type: 'sample', id, data: s.data, sr: s.sr });
    node.port.postMessage({ type: 'voices', voices, beats: X.beats });
  }
  if (ac.state !== 'running') await ac.resume();
  return ac;
}

export async function setSound(on: boolean) {
  if (on) await ensure();
  rebase(() => { X.soundOn = on; });
}

/** Capture exactly one pass of the loop as it plays, then line it up so it starts on beat 0. */
export async function record(): Promise<{ audio: Float32Array; sr: number } | null> {
  if (!X.soundOn) await setSound(true);
  if (!X.playing) toggle();
  const sr = ac!.sampleRate, n = Math.round((X.beats * 60 * sr) / X.bpm), bpm = X.bpm;
  node!.port.postMessage({ type: 'rec', samples: n });
  const r = await new Promise<{ audio: Float32Array; startBeat: number } | null>((res) => { recDone = res; });
  if (!r) return null;
  const s0 = Math.round((r.startBeat * 60 * sr) / bpm), out = new Float32Array(n);
  for (let p = 0; p < n; p++) out[p] = r.audio[(((p - s0) % n) + n) % n];
  return { audio: out, sr };
}
export function cancelRecord() {
  node?.port.postMessage({ type: 'rec', samples: 0 });
  recDone?.(null); recDone = null;
}

// Takes loop on their own clock, kept in phase with each other.
const live = new Map<string, AudioBufferSourceNode>();
let t0 = 0;
export const takeOn = (id: string) => live.has(id);
export const anyTakeOn = () => live.size > 0;
export async function playTake(id: string, audio: Float32Array, sr: number) {
  const a = await ensure();
  if (live.has(id)) return;
  const buf = a.createBuffer(1, audio.length, sr);
  buf.getChannelData(0).set(audio);
  const src = a.createBufferSource(), g = a.createGain();
  src.buffer = buf; src.loop = true; g.gain.value = 0.9;
  src.connect(g).connect(a.destination);
  if (!live.size) t0 = a.currentTime;
  src.start(0, (a.currentTime - t0) % buf.duration);
  live.set(id, src);
}
export function stopTake(id: string) {
  live.get(id)?.stop();
  live.delete(id);
}
