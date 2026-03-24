import { describe, expect, it } from 'vitest';
import {
  buildNanoBananaInput,
  normalizeNanoBananaResolution,
} from '@/lib/tools/adapters/nanobanana-input';

describe('normalizeNanoBananaResolution', () => {
  it('maps size hints', () => {
    expect(normalizeNanoBananaResolution('512px')).toBe('512px');
    expect(normalizeNanoBananaResolution('2048x2048')).toBe('2K');
    expect(normalizeNanoBananaResolution('')).toBe('1K');
  });
});

describe('buildNanoBananaInput', () => {
  it('text-to-image', () => {
    const input = buildNanoBananaInput({
      prompt: 'a sunset',
      referenceImageUris: [],
      aspectRatio: '16:9',
    });
    expect(input.prompt).toBe('a sunset');
    expect(input.image_input).toEqual([]);
    expect(input.aspect_ratio).toBe('16:9');
    expect(input.output_format).toBe('jpg');
  });

  it('edit mode uses match_input_image by default', () => {
    const input = buildNanoBananaInput({
      prompt: 'make it blue',
      referenceImageUris: ['data:image/jpeg;base64,xx'],
    });
    expect(input.image_input).toHaveLength(1);
    expect(input.aspect_ratio).toBe('match_input_image');
  });
});
