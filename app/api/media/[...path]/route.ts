import { createReadStream } from 'fs';
import fs from 'fs/promises';
import path from 'path';
import { getAppSingleton } from '@/lib/server/app-singleton';
import { isResolvedPathInsideRoot } from '@/lib/server/safe-data-path';

export const runtime = 'nodejs';

type RouteContext = { params: Promise<{ path: string[] }> };

const MIME_BY_EXT: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
};

function guessMime(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  return MIME_BY_EXT[ext] ?? 'application/octet-stream';
}

export async function GET(request: Request, context: RouteContext) {
  const { path: segments } = await context.params;
  if (!segments?.length) {
    return new Response('Not found', { status: 404 });
  }

  const dataDir = getAppSingleton().config.getDataDir();
  const mediaRoot = path.resolve(path.join(dataDir, 'media'));
  const safeParts = segments.map((s) => decodeURIComponent(s));
  const abs = path.resolve(path.join(mediaRoot, ...safeParts));

  if (!isResolvedPathInsideRoot(abs, mediaRoot)) {
    return new Response('Forbidden', { status: 403 });
  }

  let stat;
  try {
    stat = await fs.stat(abs);
    if (!stat.isFile()) {
      return new Response('Not found', { status: 404 });
    }
  } catch {
    return new Response('Not found', { status: 404 });
  }

  const mime = guessMime(abs);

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
        const { Readable } = await import('stream');
        const nodeStream = createReadStream(abs, { start, end });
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

  const { Readable } = await import('stream');
  const nodeStream = createReadStream(abs);
  return new Response(Readable.toWeb(nodeStream) as BodyInit, {
    headers: {
      'Content-Type': mime,
      'Content-Length': String(stat.size),
      'Accept-Ranges': 'bytes',
    },
  });
}
