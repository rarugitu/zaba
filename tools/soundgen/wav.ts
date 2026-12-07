/** Minimal 16-bit PCM WAV encoder (mono or stereo), with TPDF dither. */
import { makeRng } from '../../src/audio/synth/rng.ts';

export function encodeWav(channels: Float32Array[], sampleRate: number): Buffer {
  const nch = channels.length;
  const n = channels[0].length;
  const buf = Buffer.alloc(44 + n * nch * 2);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + n * nch * 2, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(nch, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * nch * 2, 28);
  buf.writeUInt16LE(nch * 2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(n * nch * 2, 40);
  const rng = makeRng(1);
  let o = 44;
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < nch; c++) {
      const d = (rng() - rng()) / 32768;
      const v = Math.max(-1, Math.min(1, channels[c][i] + d));
      buf.writeInt16LE(Math.round(v * 32767), o);
      o += 2;
    }
  }
  return buf;
}
