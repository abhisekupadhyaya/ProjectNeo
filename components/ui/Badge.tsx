import styles from './Badge.module.css';

const statusClass: Record<string, string> = {
  draft: styles.draft,
  queued: styles.queued,
  running: styles.running,
  paused: styles.paused,
  stopped: styles.stopped,
  failed: styles.failed,
  completed: styles.completed,
};

export function Badge({
  status,
}: {
  status: string;
}) {
  return (
    <span className={`${styles.badge} ${statusClass[status] ?? styles.draft}`}>
      {status}
    </span>
  );
}
