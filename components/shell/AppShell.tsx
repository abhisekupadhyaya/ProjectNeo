import Link from 'next/link';
import styles from './AppShell.module.css';

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <div className={styles.wrap}>
      <header className={styles.header}>
        <Link href="/projects" className={styles.brand}>
          <span className={styles.brandMark} aria-hidden />
          <span>Studio</span>
        </Link>
        <nav className={styles.nav} aria-label="Main">
          <Link href="/projects">Projects</Link>
          <Link href="/projects/new" className={styles.cta}>
            New project
          </Link>
        </nav>
      </header>
      <main className={styles.main}>{children}</main>
    </div>
  );
}
