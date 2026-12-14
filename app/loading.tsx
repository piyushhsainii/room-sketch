import { LayoutTemplate, LoaderCircle } from 'lucide-react';
import { RoomSketchLogo } from '@/components/ui/RoomSketchLogo';
import styles from './loading.module.css';

export default function Loading() {
  return <div className={styles.screen}>
    <header className={styles.header}><RoomSketchLogo width={136} /><span>Workspace</span></header>
    <main className={styles.main}>
      <div className={styles.panel} role="status" aria-live="polite" aria-atomic="true">
        <div className={styles.icon} aria-hidden="true"><LayoutTemplate /><span><LoaderCircle /></span></div>
        <p className={styles.eyebrow}>RoomSketch</p>
        <h1>Opening your workspace</h1>
        <p className={styles.description}>Getting everything ready for your next idea.</p>
        <div className={styles.track} aria-hidden="true"><span /></div>
        <p className={styles.hint}>This may take a moment.</p>
      </div>
    </main>
    <footer className={styles.footer}>A little space for your next big idea.</footer>
  </div>;
}
