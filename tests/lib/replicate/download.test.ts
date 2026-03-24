import { describe, expect, it } from 'vitest';
import { collectOutputUrls, downloadMedia } from '@/lib/replicate/download';

describe('collectOutputUrls', () => {
  it('collects string URLs', () => {
    expect(collectOutputUrls('https://a/x.jpg')).toEqual(['https://a/x.jpg']);
  });

  it('collects nested arrays', () => {
    expect(
      collectOutputUrls([['https://a/a.mp4'], 'https://b/b.png'])
    ).toEqual(['https://a/a.mp4', 'https://b/b.png']);
  });

  it('decodes data URIs', async () => {
    const uri = 'data:image/png;base64,YWJj';
    const { buffer, mimeType } = await downloadMedia(uri);
    expect(mimeType).toBe('image/png');
    expect(buffer.toString()).toBe('abc');
  });
});
