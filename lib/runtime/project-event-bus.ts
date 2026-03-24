/**
 * In-process pub/sub for project-scoped SSE. One Next.js instance only.
 */
type Subscriber = (event: unknown) => void;

const byProject = new Map<string, Set<Subscriber>>();

export function subscribeProjectEvents(
  projectId: string,
  subscriber: Subscriber
): () => void {
  let set = byProject.get(projectId);
  if (!set) {
    set = new Set();
    byProject.set(projectId, set);
  }
  set.add(subscriber);
  return () => {
    set!.delete(subscriber);
    if (set!.size === 0) {
      byProject.delete(projectId);
    }
  };
}

export function emitProjectEvent(projectId: string, event: unknown): void {
  const set = byProject.get(projectId);
  if (!set) return;
  for (const sub of set) {
    try {
      sub(event);
    } catch {
      /* ignore subscriber errors */
    }
  }
}
