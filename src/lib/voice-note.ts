// Fixed-format 16-bit mono PCM. No client-supplied file header or codec is served.
export const voiceRate = 16000;
export const voiceSeconds = 30;
export const voiceLimit = voiceRate * 2 * voiceSeconds;
export function waveAudio(samples: Uint8Array) {
  const bytes = new Uint8Array(44 + samples.length);
  const view = new DataView(bytes.buffer);
  const label = (i: number, s: string) => bytes.set(new TextEncoder().encode(s), i);
  label(0, 'RIFF');
  view.setUint32(4, 36 + samples.length, true);
  label(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, voiceRate, true);
  view.setUint32(28, voiceRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  label(36, 'data');
  view.setUint32(40, samples.length, true);
  bytes.set(samples, 44);
  return bytes;
}

export function encodeVoice(channel: Float32Array) {
  const length = Math.min(channel.length, voiceLimit / 2);
  const data = new Uint8Array(length * 2);
  const view = new DataView(data.buffer);
  for (let i = 0; i < length; i++)
    view.setInt16(i * 2, Math.round(Math.max(-1, Math.min(1, channel[i])) * 32767), true);
  return data;
}
