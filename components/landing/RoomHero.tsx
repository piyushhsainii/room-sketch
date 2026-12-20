import { paymentGateEnabled } from "@/lib/payment-gate";
import { PLANS } from "@/lib/plan";
import { isWaitlistMode } from "@/lib/flags";
import StartSketchingCta from "./StartSketchingCta";
import WaitlistForm from "./Waitlistform";
import { RoomPreview, WatchDemo } from "./RoomPreview";
import { Cutaway, FloorPlan } from "./RoomIllustration";
import styles from "./RoomHero.module.css";

export default function RoomHero() {
  return (
    <section className={styles.hero} aria-labelledby="hero-title">
      <div className={styles.copy}>
        <h1 id="hero-title">
          Draw your plan.<br />
          Walk it in <span>3D<svg aria-hidden="true" viewBox="0 0 130 19" fill="currentColor">
            <path d="M2 11C24 3 82 -2 123 3Q132 5 125 7C76 5 41 9 6 15Q0 16 2 11Z" />
            <path d="M33 16C55 10 98 7 116 10Q120 12 116 12C93 11 62 14 34 18Z" />
          </svg></span>.
        </h1>
        <p className={styles.intro}>
          Sketch a floor plan, arrange furniture, and walk through your space in 3D. All in your browser.
        </p>
        {isWaitlistMode ? (
          <div className={styles.waitlist}>
            <WaitlistForm />
            <p>Coming soon · One email when we launch</p>
          </div>
        ) : (
          <>
            <div className={styles.actions}>
              <StartSketchingCta />
              <WatchDemo />
            </div>
            <p className={styles.note}>{paymentGateEnabled() ? `${PLANS.free.projectLimit} free project` : "Unlimited projects during development"} <span>·</span> No credit card required</p>
          </>
        )}
      </div>
      <RoomPreview plan={<FloorPlan />} model={<Cutaway />} />
    </section>
  );
}
