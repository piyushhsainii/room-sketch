"use client";

import { useState } from "react";
import { Armchair, Trees, House, HardHat, PanelsTopLeft, Ruler, Building2, DraftingCompass, Clapperboard, PersonStanding, Code2, Bot, Blocks, KeyRound, Gamepad2, Video, Pause, Play } from "lucide-react";

const audiences = [
  { label: "Interior designers", icon: Armchair },
  { label: "Landscapers", icon: Trees },
  { label: "Homeowners", icon: House },
  { label: "General contractors", icon: HardHat },
  { label: "Roofers", icon: PanelsTopLeft },
  { label: "Civil engineers", icon: Ruler },
  { label: "Property developers", icon: Building2 },
  { label: "Architects", icon: DraftingCompass },
  { label: "Content creators", icon: Clapperboard },
  { label: "Life-sim builders", icon: PersonStanding },
  { label: "Developers", icon: Code2 },
  { label: "Robotics researchers", icon: Bot },
  { label: "Digital twin companies", icon: Blocks },
  { label: "Real estate agents", icon: KeyRound },
  { label: "Game designers", icon: Gamepad2 },
  { label: "Production teams", icon: Video },
];

export default function AudienceStrip() {
  const [paused, setPaused] = useState(false);
  return (
    <section id="use-cases" className="audience-section" aria-labelledby="audience-title" data-paused={paused}>
      <div className="audience-heading">
        <span className="section-kicker">Made for your imagination</span>
        <h2 id="audience-title">For everyone who thinks in spaces.</h2>
      </div>
      <div className="audience-window">
        {[audiences.slice(0, 8), audiences.slice(8)].map((row, index) => (
          <div className="audience-track" key={index}>
            {[0, 1].map((copy) => (
              <ul className="audience-row" key={copy} aria-hidden={copy === 1 ? true : undefined}>
                {row.map(({ label, icon: Icon }) => (
                  <li key={label}><span className="audience-icon"><Icon size={29} strokeWidth={1.2} aria-hidden="true" /></span><span>{label}</span></li>
                ))}
              </ul>
            ))}
          </div>
        ))}
      </div>
      <button type="button" className="audience-pause" aria-pressed={paused} onClick={() => setPaused(!paused)}>
        {paused ? <Play size={12} aria-hidden="true" /> : <Pause size={12} aria-hidden="true" />}
        {paused ? "Resume scrolling" : "Pause scrolling"}
      </button>
    </section>
  );
}
