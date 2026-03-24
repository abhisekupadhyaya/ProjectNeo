import { NextResponse } from 'next/server';
import { getActiveRunnerProjectId } from '@/lib/agent/agent-runtime';
import { cleanupIfInterrupted } from '@/lib/cleanup/project-cleanup';
import { createDefaultProjectStore, createDefaultTraceStore } from '@/lib/store/default-store';
import { ProjectNotFoundError } from '@/lib/store/json/project-store';
import type { Project } from '@/lib/store/interfaces';

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: RouteContext) {
  const { id } = await context.params;
  const store = createDefaultProjectStore();
  const traceStore = createDefaultTraceStore();
  await cleanupIfInterrupted(
    id,
    store,
    traceStore,
    getActiveRunnerProjectId()
  );
  const project = await store.getById(id);
  if (!project) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }
  return NextResponse.json(project);
}

export async function PATCH(request: Request, context: RouteContext) {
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

  const patch = body as Partial<Project>;
  try {
    const store = createDefaultProjectStore();
    const project = await store.update(id, patch);
    return NextResponse.json(project);
  } catch (e) {
    if (e instanceof ProjectNotFoundError) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }
    const message = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  const { id } = await context.params;
  const store = createDefaultProjectStore();
  await store.delete(id);
  return new NextResponse(null, { status: 204 });
}
