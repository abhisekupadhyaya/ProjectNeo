import { NextResponse } from 'next/server';
import { createDefaultTraceStore } from '@/lib/store/default-store';

type RouteContext = { params: Promise<{ projectId: string }> };

export async function GET(_request: Request, context: RouteContext) {
  const { projectId } = await context.params;
  const store = createDefaultTraceStore();
  const trace = await store.getByProjectId(projectId);
  if (!trace) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }
  return NextResponse.json(trace);
}
