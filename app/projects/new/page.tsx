import { NewProjectForm } from './NewProjectForm';
import styles from '../projects.module.css';

export default function NewProjectPage() {
  return (
    <div className={styles.page}>
      <div className={styles.head}>
        <div>
          <h1>New project</h1>
          <p className={styles.sub}>
            Pick generation models, set quality dimensions, then describe your scene.
            The agent runs autonomously until it finishes or you stop it.
          </p>
        </div>
      </div>
      <NewProjectForm />
    </div>
  );
}
