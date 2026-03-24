import { subscribeProjectEvents } from '@/lib/runtime/project-event-bus';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type RouteContext = { params: Promise<{ projectId: string }> };

/**
 * Server-Sent Events stream for trace steps, project status, and asset ids.
 */
export async function GET(request: Request, context: RouteContext) {
  const { projectId } = await context.params;
  if (!projectId?.trim()) {
    return new Response('Missing projectId', { status: 400 });
  }

  const encoder = new TextEncoder();
  const signal = request.signal;

  const stream = new ReadableStream({
    start(controller) {
      const send = (obj: unknown) => {
        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify(obj)}\n\n`)
        );
      };

      send({ type: 'connected', projectId });

      const interval = setInterval(() => {
        send({ type: 'heartbeat', t: Date.now() });
      }, 25000);

      const unsub = subscribeProjectEvents(projectId, (event) => {
        send(event);
      });

      const close = () => {
        clearInterval(interval);
        unsub();
        try {
          controller.close();
        } catch {
          /* ignore */
        }
      };

      signal.addEventListener('abort', close, { once: true });
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  });
}
