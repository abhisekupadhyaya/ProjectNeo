import { NextResponse } from 'next/server';
import { createDefaultProjectStore } from '@/lib/store/default-store';
import type { ProjectCreate } from '@/lib/store/interfaces';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const sort = searchParams.get('sort') === 'oldest' ? 'oldest' : 'newest';
  const limitRaw = searchParams.get('limit');
  const limit =
    limitRaw === null || limitRaw === ''
      ? undefined
      : Math.max(0, parseInt(limitRaw, 10) || 0);

  const store = createDefaultProjectStore();
  const projects = await store.list({ sort, limit });
  return NextResponse.json(projects);
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }
  if (body === null || typeof body !== 'object') {
    return NextResponse.json({ error: 'Expected JSON object' }, { status: 400 });
  }
  const o = body as Record<string, unknown>;
  const createInput: ProjectCreate = {
    name: typeof o.name === 'string' ? o.name : '',
    prompt: typeof o.prompt === 'string' ? o.prompt : '',
    imageModelId: typeof o.imageModelId === 'string' ? o.imageModelId : '',
    videoModelId: typeof o.videoModelId === 'string' ? o.videoModelId : '',
    dimensions:
      o.dimensions !== null &&
      typeof o.dimensions === 'object' &&
      !Array.isArray(o.dimensions)
        ? (o.dimensions as Record<string, string>)
        : {},
    status:
      o.status === 'draft' || o.status === 'queued' ? o.status : undefined,
  };

  try {
    const store = createDefaultProjectStore();
    const project = await store.create(createInput);
    return NextResponse.json(project, { status: 201 });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
