"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ArrowRight, Check, CheckCheck, Circle, LoaderCircle, Pause, Play, Plug, RotateCcw, Terminal } from "lucide-react";

const LOGS = [
  { tool: "get_project", text: "Opened your RoomSketch project", time: "0.2s" },
  { tool: "get_build_schema", text: "Read room dimensions and building rules", time: "0.4s" },
  { tool: "preview_workspace_build", text: "Study layout ready for review", time: "1.1s" },
  { tool: "save_workspace_build", text: "Saved the approved layout", time: "0.6s" },
];
const DURATIONS = [1200, 1400, 1100, 1400, 1600, 1600, 4200];
function subscribeToMotion(callback: () => void) {
  const query = window.matchMedia("(prefers-reduced-motion: reduce)");
  query.addEventListener("change", callback);
  return () => query.removeEventListener("change", callback);
}
const motionSnapshot = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export default function McpDemo() {
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [assistant, setAssistant] = useState("Codex");
  const [inView, setInView] = useState(false);
  const [pageHidden, setPageHidden] = useState(false);
  const frame = useRef<HTMLDivElement>(null);
  const reducedMotion = useSyncExternalStore(subscribeToMotion, motionSnapshot, () => false);
  const phase = reducedMotion ? 6 : step;
  const connected = phase >= 2;
  const completed = phase === 6;
  const logCount = Math.max(0, Math.min(LOGS.length, phase - 1));

  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { threshold: 0.15 });
    if (frame.current) observer.observe(frame.current);
    function onVisibilityChange() { setPageHidden(document.hidden); }
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => { observer.disconnect(); document.removeEventListener("visibilitychange", onVisibilityChange); };
  }, []);

  useEffect(() => {
    if (!playing || reducedMotion || !inView || pageHidden) return;
    const timer = setTimeout(() => setStep((current) => (current + 1) % DURATIONS.length), DURATIONS[step]);
    return () => clearTimeout(timer);
  }, [step, playing, reducedMotion, inView, pageHidden]);

  return (
    <div className="mcp-console" ref={frame} aria-label="Interactive MCP connection demo">
      <div className="mcp-console-header">
        <span><Terminal size={15} aria-hidden="true" /> Agent workspace</span>
        <span className="mcp-demo-label">Interactive demo</span>
      </div>
      <div className="mcp-assistant-picker" aria-label="Choose demo assistant">
        {["Codex", "Claude Code"].map((name) => (
          <button type="button" key={name} aria-pressed={assistant === name} onClick={() => { setAssistant(name); setStep(0); }}>
            <Terminal size={13} aria-hidden="true" />{name}
          </button>
        ))}
      </div>
      <div className="mcp-connection-flow">
        <div className="mcp-flow-node"><span className="mcp-node-icon"><Terminal size={21} strokeWidth={1.5} /></span><span>{assistant}</span></div>
        <span className="mcp-flow-line" data-connected={connected}><ArrowRight size={15} aria-hidden="true" /></span>
        <div className="mcp-flow-node"><span className="mcp-node-icon" data-connected={connected}><Plug size={21} strokeWidth={1.5} /></span><span>RoomSketch</span></div>
      </div>
      <div className="mcp-connection-status" data-connected={connected}>
        {connected ? <Check size={13} /> : phase === 1 ? <LoaderCircle size={13} className="mcp-spinner" /> : <Circle size={10} />}
        <span>{connected ? "MCP connected" : phase === 1 ? "Establishing secure connection…" : "Ready to connect"}</span>
        <span className="mcp-status-detail">{connected ? "Tools available" : "roomsketch / mcp"}</span>
      </div>
      <div className="mcp-demo-prompt"><span>You</span><p>Add a study with a desk by the window.<br />Preview it, then save the approved layout.</p></div>
      <div className="mcp-activity-header"><span>Agent activity</span><span>{completed ? "Complete" : connected ? "Working" : "Waiting for connection"}</span></div>
      <ol className="mcp-activity-log" aria-label="Example agent activity">
        {LOGS.map((log, index) => (
          <li key={`${assistant}-${log.tool}`} data-visible={index < logCount} aria-hidden={index >= logCount}>
            <span className="mcp-log-check"><Check size={12} aria-hidden="true" /></span>
            <span><code>{log.tool}</code><span>{log.text}</span></span>
            <time>{log.time}</time>
          </li>
        ))}
      </ol>
      <div className="mcp-demo-result" data-complete={completed} aria-hidden={!completed}>
        <CheckCheck size={15} aria-hidden="true" /><span>Layout saved. Ready to open in the editor.</span>
      </div>
      <div className="mcp-console-footer">
        <span>Example workflow · no project changes</span>
        <div>
          {!reducedMotion && <button type="button" aria-label={playing ? "Pause demo" : "Play demo"} onClick={() => setPlaying(!playing)}>{playing ? <Pause size={13} /> : <Play size={13} />}</button>}
          <button type="button" aria-label="Replay demo" onClick={() => { setStep(0); setPlaying(true); }}><RotateCcw size={13} /></button>
        </div>
      </div>
    </div>
  );
}
