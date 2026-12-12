"use client";

import { Armchair, Box, DraftingCompass, Moon, Play, Ruler, Sun, X } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import styles from "./RoomHero.module.css";

export function RoomPreview({ plan, model }: { plan: ReactNode; model: ReactNode }) {
  const [flat, setFlat] = useState(false);
  const [furnished, setFurnished] = useState(true);
  const [measured, setMeasured] = useState(true);
  const [night, setNight] = useState(false);

  return (
    <div className={styles.preview} role="group" aria-label="Interactive living room illustration">
      <div className={styles.stage} data-flat={flat} data-furnished={furnished} data-measured={measured} data-night={night}
        role="img" aria-label={`${flat ? "Overhead floor plan" : "Isometric cutaway"} of ${furnished ? "a living room with a sofa, lounge chair and coffee table" : "an empty living room"}${measured ? ", 5.4 by 4.2 metres" : ""}${night ? " at night" : ""}`}>
        <div className={styles.model}>{model}</div>
        <div className={styles.plan}>{plan}</div>
      </div>
      <div className={styles.tools}>
        <button type="button" aria-pressed={flat} onClick={() => setFlat(true)}>
          <DraftingCompass /> 2D plan
        </button>
        <button type="button" aria-pressed={!flat} onClick={() => setFlat(false)}>
          <Box /> 3D view
        </button>
        <span className={styles.divider} />
        <button type="button" className={styles.layer} aria-pressed={furnished}
          aria-label="Furniture" onClick={() => setFurnished(!furnished)}>
          <Armchair />
          <span aria-hidden="true">{furnished ? "Hide" : "Show"} furniture</span>
        </button>
        <button type="button" className={styles.layer} aria-pressed={measured}
          aria-label="Measurements" onClick={() => setMeasured(!measured)}>
          <Ruler />
          <span aria-hidden="true">{measured ? "Hide" : "Show"} measurements</span>
        </button>
        <button type="button" className={styles.layer} aria-pressed={night}
          aria-label="Night lighting" onClick={() => setNight(!night)}>
          {night ? <Sun /> : <Moon />}
          <span aria-hidden="true">{night ? "Daylight" : "Night lighting"}</span>
        </button>
      </div>
    </div>
  );
}

export function WatchDemo() {
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  return (
    <>
      <button type="button" className={styles.demo} aria-haspopup="dialog" onClick={() => {
        dialog.current?.showModal();
        void video.current?.play().catch(() => {});
      }}>
        <Play size={15} fill="currentColor" /> Watch demo
      </button>
      <dialog className={styles.dialog} ref={dialog} aria-label="RoomSketch walkthrough"
        onClick={event => { if (event.target === event.currentTarget) dialog.current?.close(); }}
        onClose={() => video.current?.pause()}>
        <button type="button" aria-label="Close demo" onClick={() => dialog.current?.close()}><X size={21} /></button>
        <video ref={video} src="/initial-hero-video.mp4" controls playsInline muted preload="none" />
      </dialog>
    </>
  );
}
