import { inter } from "./fonts/inter";
import BenchStrip from "@/components/landing/BenchStrip";
import Capabilities from "@/components/landing/Capabilities";
import ComparisonStrip from "@/components/landing/ComparisonStrip";
import Faq from "@/components/landing/FAQ";
import FinalCta from "@/components/landing/FinalCta";
import Footer from "@/components/landing/Footer";
import Hero2 from "@/components/landing/Hero2";
import HowItWorks from "@/components/landing/HowItWorks";
import Nav from "@/components/landing/Nav";
import McpFeature from "@/components/landing/McpFeature";
import Pricing from "@/components/landing/Pricing";
import ScrollReveal from "@/components/landing/ScrollReveal";
import VideoShowcase from "@/components/landing/VideoShowcase";
import ViewShowcase from "@/components/landing/ViewShowcase";
import AudienceStrip from "@/components/landing/AudienceStrip";
import "./landing.css";

export default function Home() {
  return (
    <main className={`landing ${inter.variable}`}>
      <div className="landing-content">
        <ScrollReveal />
        <Nav />
        <Hero2 />
        <BenchStrip />
        <AudienceStrip />
        <VideoShowcase />
        <HowItWorks />
        <ViewShowcase />
        <Capabilities />
        <McpFeature />
        <ComparisonStrip />
        <Pricing />
        <Faq />
        <FinalCta />
        <Footer />
      </div>
    </main>
  );
}
