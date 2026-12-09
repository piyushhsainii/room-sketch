import Image from "next/image";

const views = [
  { title: "3D", image: "model", description: "Orbit your furnished model. See every room take shape.", alt: "Live RoomSketch 3D model with furnished rooms and a central corridor" },
  { title: "Plan", image: "floorplan", description: "A clear view of the layout, room by room.", alt: "RoomSketch floor plan of a courtyard home with labelled rooms and furniture" },
  { title: "X-ray", image: "transparent", description: "Look beyond the walls. See how your spaces connect.", alt: "RoomSketch X-ray view revealing furnished rooms around a courtyard" },
  { title: "Walk", image: "interior", description: "At eye level, through the doors, into your design.", alt: "RoomSketch Walk Mode inside a living room overlooking a lit courtyard" },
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
              <Image src={`/landing/view-${view.image}.webp`} alt={view.alt} width={960} height={640} sizes="(max-width: 599px) 90vw, (max-width: 1280px) 45vw, 592px" />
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
