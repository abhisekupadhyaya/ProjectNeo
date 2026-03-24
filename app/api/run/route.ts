import { NextResponse } from 'next/server';
import {
  dispatchRunAction,
  type RunAction,
} from '@/lib/agent/agent-runtime';
import { ProjectNotFoundError } from '@/lib/store/json/project-store';

const ACTIONS: ReadonlySet<string> = new Set([
  'start',
  'pause',
  'stop',
  'resume',
]);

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
  const projectId = typeof o.projectId === 'string' ? o.projectId.trim() : '';
  const actionRaw = typeof o.action === 'string' ? o.action.trim() : '';

  if (!projectId) {
    return NextResponse.json(
      { error: 'projectId (non-empty string) is required' },
      { status: 400 }
    );
  }
  if (!ACTIONS.has(actionRaw)) {
    return NextResponse.json(
      {
        error:
          'action must be one of: start, pause, stop, resume',
      },
      { status: 400 }
    );
  }

  try {
    const project = await dispatchRunAction(
      projectId,
      actionRaw as RunAction
    );
    return NextResponse.json(project);
  } catch (e) {
    if (e instanceof ProjectNotFoundError) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }
    const message = e instanceof Error ? e.message : String(e);
    const bad =
      message.includes('Cannot start') ||
      message.includes('Resume requires') ||
      message.includes('paused; use');
    return NextResponse.json(
      { error: message },
      { status: bad ? 409 : 500 }
    );
  }
}
