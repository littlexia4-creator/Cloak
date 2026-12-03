const MAX_SCREENSHOT_LENGTH = 35 * 1024 * 1024;
export const MAX_COMBINED_IMAGE_LENGTH = 45 * 1024 * 1024;
const MAX_SCREENSHOTS_PER_TURN = 5;
export const MAX_PROMPT_LENGTH = 10000;
const MAX_ANSWER_LENGTH = 100000;

export interface SolutionTurn {
  images: string[];
  prompt: string;
  answer: string;
}

export function isImageList(images: unknown): images is string[] {
  return Array.isArray(images) && images.length > 0 && images.length <= MAX_SCREENSHOTS_PER_TURN &&
    images.every(image => typeof image === 'string' && image.startsWith('data:image/png;base64,') && image.length <= MAX_SCREENSHOT_LENGTH);
}

export function isSolutionTurn(turn: unknown): turn is SolutionTurn {
  const candidate = turn as Partial<SolutionTurn> | null | undefined;
  return Boolean(candidate && isImageList(candidate.images) &&
    typeof candidate.prompt === 'string' && candidate.prompt.length <= MAX_PROMPT_LENGTH &&
    typeof candidate.answer === 'string' && candidate.answer.length > 0 && candidate.answer.length <= MAX_ANSWER_LENGTH);
}

export function totalImageLength(images: readonly string[]): number {
  return images.reduce((total, image) => total + image.length, 0);
}
