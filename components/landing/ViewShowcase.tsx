import Image from "next/image";

const views = [
  { title: "3D", image: "model", description: "Orbit your furnished model. See every room take shape.", alt: "Live RoomSketch 3D model with furnished rooms and a central corridor" },
  { title: "Plan", image: "floorplan", description: "A clear view of the layout, room by room.", alt: "RoomSketch floor plan of a courtyard home with labelled rooms and furniture" },
  { title: "X-ray", image: "transparent", description: "Look beyond the walls. See how your spaces connect.", alt: "RoomSketch X-ray view revealing furnished rooms around a courtyard" },
  { title: "Walk", image: "interior", description: "At eye level, through the doors, into your design.", alt: "RoomSketch Walk Mode inside a living room overlooking a lit courtyard" },
  { title: "Presentation exports", image: "exports", src: "/preview-assets/snapshot-exports.webp", description: "Bring plans, isometric views, and snapshots together in one presentation set.", alt: "RoomSketch export panel with 2D plans, isometric snapshots, and a presentation ZIP download", contain: true },
  { title: "Share & explore", image: "sharing", src: "/preview-assets/workspace-sharing.webp", description: "Send a link. Let anyone explore and walk through your design in their browser.", alt: "Shared RoomSketch project with floor selection, 2D and 3D views, and Walk Mode", contain: true },
];

export default function ViewShowcase() {
  return (
    <section id="views" className="view-showcase landing-grid" aria-labelledby="views-title">
      <div className="showcase-heading">
        <span className="section-kicker">A new perspective</span>
        <h2 id="views-title">One design. Every point of view.</h2>
        <p>Explore every angle, create a presentation, and invite others inside your design.</p>
      </div>
      <div className="view-grid">
        {views.map((view, index) => (
          <article className="view-card" key={view.image}>
            <div className="view-card-image" data-contain={view.contain || undefined}>
              <Image src={view.src ?? `/landing/view-${view.image}.webp`} alt={view.alt} width={960} height={640} sizes="(max-width: 599px) 90vw, (max-width: 959px) 45vw, (max-width: 1280px) 30vw, 384px" />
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
