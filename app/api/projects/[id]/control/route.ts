import { NextResponse } from 'next/server';
import { createDefaultProjectStore } from '@/lib/store/default-store';
import { ProjectNotFoundError } from '@/lib/store/json/project-store';

type RouteContext = { params: Promise<{ id: string }> };

/** Set pause/stop flags (only keys present in body are applied). */
export async function POST(request: Request, context: RouteContext) {
  const { id } = await context.params;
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
  const flags: { pauseRequested?: boolean; stopRequested?: boolean } = {};
  if (typeof o.pauseRequested === 'boolean') {
    flags.pauseRequested = o.pauseRequested;
  }
  if (typeof o.stopRequested === 'boolean') {
    flags.stopRequested = o.stopRequested;
  }
  if (Object.keys(flags).length === 0) {
    return NextResponse.json(
      { error: 'Provide pauseRequested and/or stopRequested (boolean)' },
      { status: 400 }
    );
  }

  try {
    const store = createDefaultProjectStore();
    await store.setControlFlags(id, flags);
    const project = await store.getById(id);
    return NextResponse.json(project);
  } catch (e) {
    if (e instanceof ProjectNotFoundError) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }
    throw e;
  }
}

/** Clear pause and stop request flags. */
export async function DELETE(_request: Request, context: RouteContext) {
  const { id } = await context.params;
  try {
    const store = createDefaultProjectStore();
    await store.clearControlFlags(id);
    const project = await store.getById(id);
    return NextResponse.json(project);
  } catch (e) {
    if (e instanceof ProjectNotFoundError) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }
    throw e;
  }
}
