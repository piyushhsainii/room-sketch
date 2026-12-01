import Link from "next/link";
import { ArrowRight, Camera, Footprints, Layers, Link2, Palette, Users } from "lucide-react";

interface Item {
  code: string;
  title: string;
  desc: string;
  tags: string[];
  image: string;
}

const ITEMS: Item[] = [
  {
    code: "A-101",
    title: "Floor plan → live 3D",
    desc: "Draw rooms, walls, doors, and stairs to scale. See every edit take shape instantly in the live 3D model.",
    tags: ["Node editor", "Real units", "Real-time 3D sync"],
    image: "/preview-assets/workspace-plan-model.webp",
  },
  {
    code: "A-150",
    title: "Snapshot exports",
    desc: "Capture top-down, isometric, front, and side views. Export individual snapshots or a complete presentation set.",
    tags: ["2D + 3D export", "Any angle", "Per floor/room"],
    image: "/preview-assets/workspace-exports.webp",
  },
  {
    code: "A-401",
    title: "Materials",
    desc: "Choose from 50+ finishes for walls, floors, and furniture. Compare materials together in the live 3D view.",
    tags: ["50+ materials", "Per-room control", "Pro"],
    image: "/preview-assets/workspace-materials.webp",
  },
  {
    code: "A-301",
    title: "Walkthrough",
    desc: "Step inside at eye level. Check sightlines, furniture placement, and the feel of moving from room to room.",
    tags: ["Walk Mode", "Pro"],
    image: "/preview-assets/workspace-walkthrough.webp",
  },
  {
    code: "A-501",
    title: "Live shareable link",
    desc: "Let clients explore your design in their browser. Orbit, zoom, or walk through the model without an account.",
    tags: ["Interactive 3D", "No sign-up", "Active floor"],
    image: "/preview-assets/workspace-sharing.webp",
  },
  {
    code: "A-601",
    title: "Community spotlight",
    desc: "Discover layouts and finishes from other creators. Open a public project and explore the design in 3D.",
    tags: ["Featured designs", "Community showcase"],
    image: "/preview-assets/workspace-community.webp",
  },
];

export default function Capabilities() {
  return (
    <section
      id="capabilities"
      className="capabilities landing-grid"
      aria-labelledby="capabilities-title"
    >
      <div className="capabilities-heading">
        <h2 id="capabilities-title">
          Every sheet you need, in one editor.
        </h2>
        <p>
          Like a real drawing set, each part of RoomSketch is numbered and cross-referenced —
          plan, model, finishes, walkthrough, revisions.
        </p>
      </div>

      <div className="capabilities-grid">
        {ITEMS.map((item, i) => (
          <Row key={item.code} item={item} index={i} />
        ))}
      </div>
    </section>
  );
}

const ICONS = [Layers, Camera, Palette, Footprints, Link2, Users];
const LABELS = ["Plan & model", "Presentation", "Finishes", "Walk Mode", "Collaboration", "Community"];

function Row({ item, index }: { item: Item; index: number }) {
  const Icon = ICONS[index];
  return (
    <article className="capability-row" data-reversed={index % 2 === 1}>
      <div className="capability-copy">
        <div className="capability-eyebrow">
          <Icon size={14} strokeWidth={1.7} aria-hidden="true" />
          <span>{LABELS[index]}</span>
        </div>
        <h3>{item.title}</h3>
        <p>{item.desc}</p>
        <Link className="capability-link" href={index === 5 ? "/community" : "/projects/new"}>
          {index === 5 ? "Explore the community" : "Start designing"}
          <ArrowRight size={13} aria-hidden="true" />
        </Link>
      </div>
      <div className="capability-visual">
        <div className="capability-image">
          <img src={item.image} alt={item.title} loading="lazy" decoding="async" width={2048} height={927} />
        </div>
        <ul className="capability-tags" aria-label={`${item.title} features`}>
          {item.tags.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      </div>
    </article>
  );
}
