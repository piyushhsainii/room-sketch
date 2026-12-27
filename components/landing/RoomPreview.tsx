"use client";

import { Armchair, ArrowUpRight, Box, DraftingCompass, Moon, Play, Ruler, Sun, X } from "lucide-react";
import Image from "next/image";
import dynamic from "next/dynamic";
import Link from "next/link";
import { type ReactNode, useRef, useState } from "react";
import { isWaitlistMode } from "@/lib/flags";
import apartment from "./apartment.json";
import { launchVideo } from "./launchVideo";
import styles from "./RoomHero.module.css";
const LiveApartment = dynamic(() => import("./LiveApartment"), { ssr: false, loading: () => <div className={styles.stage}>Loading 3D…</div> });

export function RoomPreview({ plan, model }: { plan: ReactNode; model: ReactNode }) {
  const [flat, setFlat] = useState(false);
  const [furnished, setFurnished] = useState(true);
  const [measured, setMeasured] = useState(true);
  const [night, setNight] = useState(false);
  const [live, setLive] = useState(false);
  if (live) return <div className={styles.preview}><LiveApartment close={() => setLive(false)} /></div>;
  const finish = `${night ? "night" : "day"}${furnished ? "" : "-empty"}.webp`;

  return (
    <div className={styles.preview} role="group" aria-label="Interactive apartment preview">
      <div className={styles.stage} data-flat={flat} data-measured={measured} data-night={night}
        role="img" aria-label={`${flat ? "Floor plan" : "3D cutaway"} of ${furnished ? "a furnished" : "an empty"} one-bedroom apartment with an open kitchen, living area and bathroom${measured ? `, ${apartment.width} by ${apartment.depth} metres` : ""}${night ? " at night" : ""}`}>
        <div className={styles.model}>
          <Image src={`/landing/apartment/model-${finish}`} width={1440} height={1188} alt="" unoptimized loading="eager" fetchPriority="high" />
          {model}
        </div>
        <div className={styles.plan}>
          <Image src={`/landing/apartment/plan-${finish}`} width={1440} height={1188} alt="" unoptimized />
          {plan}
        </div>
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
      <div className={styles.links}>
      <button className={styles.edit} onClick={() => setLive(true)}><Box size={16}/> Explore 3D</button>
      {!isWaitlistMode && (
        <Link href="/projects/new?template=apartment" prefetch={false} className={styles.edit}>
          Edit this plan <ArrowUpRight size={15} />
        </Link>
      )}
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
      <dialog className={styles.dialog} ref={dialog} aria-label="RoomSketch product demo"
        onClick={event => { if (event.target === event.currentTarget) dialog.current?.close(); }}
        onClose={() => video.current?.pause()}>
        <button type="button" aria-label="Close demo" onClick={() => dialog.current?.close()}><X size={21} /></button>
        <video ref={video} {...launchVideo} />
      </dialog>
    </>
  );
}
