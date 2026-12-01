import Image from "next/image";

const views = [
  { title: "3D", image: "3d", description: "The whole model. Every angle, every detail.", alt: "Isometric view of a two-storey home and garden" },
  { title: "Plan", image: "plan", description: "A clear view of the layout, room by room.", alt: "Top-down furnished floor plan with living room and kitchen" },
  { title: "Exploded", image: "exploded", description: "Levels pulled apart. See how each storey connects.", alt: "A house with its floors separated to reveal each level" },
  { title: "X-ray", image: "xray", description: "Look beyond the walls. See the space within.", alt: "Transparent house showing furniture and interior routes" },
  { title: "Section", image: "section", description: "A slice through the building. A new perspective.", alt: "Vertical cutaway revealing the rooms across two floors" },
  { title: "Walk", image: "walk", description: "At eye level, through the doors, into your design.", alt: "Eye-level interior view through a doorway into a kitchen" },
];

export default function ViewShowcase() {
  return (
    <section id="views" className="view-showcase landing-grid" aria-labelledby="views-title">
      <div className="showcase-heading">
        <span className="section-kicker">A new perspective</span>
        <h2 id="views-title">One home. Every point of view.</h2>
        <p>From the first sketch to the smallest detail, see your space from every side.</p>
      </div>
      <div className="view-grid">
        {views.map((view, index) => (
          <article className="view-card" key={view.image}>
            <div className="view-card-image">
              <Image src={`/landing/view-${view.image}.webp`} alt={view.alt} width={412} height={308} sizes="(max-width: 599px) 90vw, (max-width: 959px) 45vw, 30vw" />
            </div>
            <div className="view-card-copy">
              <span className="view-number">{String(index + 1).padStart(2, "0")}</span>
              <h3>{view.title}</h3>
              <p>{view.description}</p>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
