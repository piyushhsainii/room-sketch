import styles from './HeroShowcase.module.css';

const illustrations = [
  {
    id: 'personal', label: 'Personal', detail: 'Courtyard homes & multi-floor living',
    alt: 'An isometric two-storey courtyard home, with its two floor plans on a drafting sheet transforming into a furnished cutaway model',
    width: 1774, height: 887,
  },
  {
    id: 'commercial', label: 'Commercial', detail: 'Workplaces, cafés & shared spaces',
    alt: 'A detailed two-level office and café with a central atrium, meeting rooms and terrace, connected to its matching floor plan',
    width: 1122, height: 1402,
  },
  {
    id: 'industrial', label: 'Industrial', detail: 'Production floors & logistics',
    alt: 'An isometric industrial facility with assembly lines, storage racks, loading docks and a mezzanine office, connected to its matching floor plan',
    width: 1122, height: 1402,
  },
] as const;

/** An isolated visual experiment; Hero2 retains the original art as its fallback. */
export default function HeroShowcase() {
  return <div className={styles.showcase} role="group" aria-label="From floor plans to 3D: personal, commercial and industrial spaces">
    {illustrations.map(illustration => <figure key={illustration.id} className={`${styles.figure} ${styles[illustration.id]}`}>
      <figcaption className={styles.caption}>
        <span className={styles.label}>{illustration.label}</span>
        <span className={styles.detail}>{illustration.detail}</span>
      </figcaption>
      {/* These transparent assets are pre-encoded so the hero needs no runtime image processing. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className={styles.art} src={`/landing/hero-showcase-v1/${illustration.id}-960.webp`}
        srcSet={`/landing/hero-showcase-v1/${illustration.id}-480.webp 480w, /landing/hero-showcase-v1/${illustration.id}-960.webp 960w, /landing/hero-showcase-v1/${illustration.id}-1600.webp ${illustration.id === 'personal' ? 1600 : 1122}w`}
        sizes={illustration.id === 'personal' ? '(min-width: 1280px) min(50vw, 40rem, 66svh), (min-width: 900px) 33vw, 92vw' : '(min-width: 1280px) min(22vw, 17.6rem, 40svh), (min-width: 900px) 33vw, 44vw'}
        width={illustration.width} height={illustration.height} alt={illustration.alt}
        loading={illustration.id === 'personal' ? 'eager' : 'lazy'} decoding="async" fetchPriority={illustration.id === 'personal' ? 'high' : 'auto'} />
    </figure>)}
  </div>;
}
