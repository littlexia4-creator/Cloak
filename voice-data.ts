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
