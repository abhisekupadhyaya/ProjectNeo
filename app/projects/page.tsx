import Link from 'next/link';
import { getAppSingleton } from '@/lib/server/app-singleton';

export const dynamic = 'force-dynamic';
import { Badge } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import styles from './projects.module.css';

export default async function ProjectsPage() {
  const { projectStore } = getAppSingleton();
  const projects = await projectStore.list({ sort: 'newest' });

  return (
    <div className={styles.page}>
      <div className={styles.head}>
        <div>
          <h1>Projects</h1>
          <p className={styles.sub}>
            Newest runs first. Open a project to monitor the agent or review output.
          </p>
        </div>
        <Link href="/projects/new" className={styles.newLink}>
          New project
        </Link>
      </div>

      {projects.length === 0 ? (
        <Card className={styles.empty}>
          <p>No projects yet.</p>
          <Link href="/projects/new">Create your first scene</Link>
        </Card>
      ) : (
        <ul className={styles.grid}>
          {projects.map((p) => (
            <li key={p.id}>
              <Link href={`/projects/${p.id}`} className={styles.cardLink}>
                <Card className={styles.projectCard}>
                  <div className={styles.cardTop}>
                    <h2>{p.name || 'Untitled'}</h2>
                    <Badge status={p.status} />
                  </div>
                  <p className={styles.promptPreview}>
                    {p.prompt.slice(0, 120)}
                    {p.prompt.length > 120 ? '…' : ''}
                  </p>
                  <time dateTime={p.createdAt} className={styles.time}>
                    {new Date(p.createdAt).toLocaleString()}
                  </time>
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
