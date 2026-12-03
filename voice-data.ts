export type VoiceSource = 'microphone' | 'system';
export interface VoiceMessage { source: VoiceSource; text: string; timestamp: number }

const MAX_MESSAGES = 20;
const MAX_TEXT_LENGTH = 4000;

export function voiceConversation(value: unknown): string {
  if (!Array.isArray(value) || value.length < 1 || value.length > MAX_MESSAGES) {
    throw new Error('Capture a voice conversation before requesting an answer.');
  }
  const messages: VoiceMessage[] = value.map((item: unknown) => {
    const message = item as Partial<VoiceMessage> | null;
    if (!message || (message.source !== 'microphone' && message.source !== 'system') ||
        typeof message.text !== 'string' || !message.text.trim() || message.text.length > MAX_TEXT_LENGTH ||
        typeof message.timestamp !== 'number' || !Number.isFinite(message.timestamp)) {
      throw new Error('The voice conversation contains an invalid message.');
    }
    return { source: message.source, text: message.text.trim(), timestamp: message.timestamp };
  });
  return messages.slice(-5).map(item => `${item.source === 'microphone' ? 'Candidate' : 'Interviewer'}: ${item.text}`).join('\n');
}

/** Convert a mono float audio segment into a 16-bit PCM WAV file. */
export function pcmWav(samples: Float32Array, inputRate: number): Uint8Array {
  if (!(samples instanceof Float32Array) || !Number.isFinite(inputRate) || inputRate < 8000 || inputRate > 192000 ||
      samples.length < 1 || samples.length > inputRate * 10) throw new Error('Invalid audio segment.');
  const outputRate = 16000;
  const outputLength = Math.floor(samples.length * outputRate / inputRate);
  if (outputLength < 1) throw new Error('Invalid audio segment.');
  const bytes = new Uint8Array(44 + outputLength * 2);
  const view = new DataView(bytes.buffer);
  function writeAscii(offset: number, value: string) { for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i)); }
  writeAscii(0, 'RIFF'); view.setUint32(4, 36 + outputLength * 2, true); writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true);
  view.setUint16(22, 1, true); view.setUint32(24, outputRate, true); view.setUint32(28, outputRate * 2, true);
  view.setUint16(32, 2, true); view.setUint16(34, 16, true); writeAscii(36, 'data'); view.setUint32(40, outputLength * 2, true);
  for (let i = 0; i < outputLength; i++) {
    const sourceIndex = i * inputRate / outputRate;
    const lower = Math.floor(sourceIndex);
    const upper = Math.min(samples.length - 1, lower + 1);
    const interpolated = samples[lower] + (samples[upper] - samples[lower]) * (sourceIndex - lower);
    const sample = Number.isFinite(interpolated) ? Math.max(-1, Math.min(1, interpolated)) : 0;
    view.setInt16(44 + i * 2, sample < 0 ? sample * 32768 : sample * 32767, true);
  }
  return bytes;
}
