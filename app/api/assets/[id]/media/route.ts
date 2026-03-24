import { createReadStream } from 'fs';
import fs from 'fs/promises';
import { Readable } from 'stream';
import { NextResponse } from 'next/server';
import { getAppSingleton } from '@/lib/server/app-singleton';
import { isResolvedPathInsideRoot } from '@/lib/server/safe-data-path';
import { createDefaultAssetStore } from '@/lib/store/default-store';
import { AssetNotFoundError, AssetMediaMissingError } from '@/lib/store/json/asset-store';

export const runtime = 'nodejs';

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: RouteContext) {
  const { id } = await context.params;
  const store = createDefaultAssetStore();
  let mediaPath: string;
  try {
    mediaPath = await store.getMediaPath(id);
  } catch (e) {
    if (e instanceof AssetNotFoundError || e instanceof AssetMediaMissingError) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }
    throw e;
  }

  const dataDir = getAppSingleton().config.getDataDir();
  if (!isResolvedPathInsideRoot(mediaPath, dataDir)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const asset = await store.getById(id);
  const mime = asset?.mimeType ?? 'application/octet-stream';
  const stat = await fs.stat(mediaPath);

  const range = request.headers.get('range');
  if (range) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
    if (m) {
      const start = m[1] ? parseInt(m[1], 10) : 0;
      const end = m[2] ? parseInt(m[2], 10) : stat.size - 1;
      if (
        Number.isFinite(start) &&
        Number.isFinite(end) &&
        start >= 0 &&
        end < stat.size &&
        start <= end
      ) {
        const chunkSize = end - start + 1;
        const nodeStream = createReadStream(mediaPath, { start, end });
        return new Response(Readable.toWeb(nodeStream) as BodyInit, {
          status: 206,
          headers: {
            'Content-Type': mime,
            'Content-Length': String(chunkSize),
            'Content-Range': `bytes ${start}-${end}/${stat.size}`,
            'Accept-Ranges': 'bytes',
          },
        });
      }
    }
  }

  const nodeStream = createReadStream(mediaPath);
  return new Response(Readable.toWeb(nodeStream) as BodyInit, {
    headers: {
      'Content-Type': mime,
      'Content-Length': String(stat.size),
      'Accept-Ranges': 'bytes',
    },
  });
}
