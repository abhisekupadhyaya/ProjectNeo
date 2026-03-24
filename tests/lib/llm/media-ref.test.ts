import { describe, expect, it } from 'vitest';
import type { MediaRef } from '@/lib/llm/media-ref';
import { serializeMediaRefForTrace } from '@/lib/llm/media-ref';

describe('serializeMediaRefForTrace', () => {
  it('strips bytes and uses pathRelativeToDataDir when under dataDir', () => {
    const ref: MediaRef = {
      assetId: 'a1',
      assetType: 'image',
      path: '/data/media/images/a1.jpg',
      mimeType: 'image/jpeg',
      bytes: Buffer.from('x'),
    };
    const out = serializeMediaRefForTrace(ref, { dataDir: '/data' });
    expect(out.bytes).toBeUndefined();
    expect(out.pathRelativeToDataDir).toBe('media/images/a1.jpg');
    expect(out.assetId).toBe('a1');
  });

  it('uses pathBasename when path outside dataDir', () => {
    const ref: MediaRef = {
      assetId: 'v1',
      assetType: 'video',
      path: '/tmp/out.mp4',
      mimeType: 'video/mp4',
    };
    const out = serializeMediaRefForTrace(ref, { dataDir: '/data' });
    expect(out.pathBasename).toBe('out.mp4');
    expect(out.pathRelativeToDataDir).toBeUndefined();
  });
});
