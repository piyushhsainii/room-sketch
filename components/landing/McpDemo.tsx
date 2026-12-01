"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ArrowRight, Check, CheckCheck, Circle, ListTree, LoaderCircle, Terminal } from "lucide-react";
import { IconBrandOpenai } from "@tabler/icons-react";
import { RoomSketchLogo } from "@/components/ui/RoomSketchLogo";

const LOGS = [
  { tool: "get_project", title: "Open project", text: "Read the current floor plan", time: "0.2s" },
  { tool: "get_build_schema", title: "Read building rules", text: "Check dimensions and room constraints", time: "0.4s" },
  { tool: "preview_workspace_build", title: "Preview the study", text: "Place the desk beside the window", time: "1.1s" },
  { tool: "save_workspace_build", title: "Save approved layout", text: "Keep the design editable in RoomSketch", time: "0.6s" },
];
const DURATIONS = [1000, 1200, 1500, 1500, 1800, 1500, 3600];
const ASSISTANTS = ["Codex", "Claude", "ChatGPT"] as const;
type Assistant = typeof ASSISTANTS[number];

function AssistantIcon({ name, size = 17 }: { name: Assistant; size?: number }) {
  if (name === "ChatGPT") return <IconBrandOpenai size={size} stroke={1.7} aria-hidden="true" />;
  if (name === "Codex") return <Terminal size={size} strokeWidth={1.8} aria-hidden="true" />;
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className="mcp-claude-icon">
    <path d="M12 2v6M12 16v6M2 12h6M16 12h6M5 5l4 4M15 15l4 4M5 19l4-4M15 9l4-4M8 2.8l2.3 5.6M13.7 15.6l2.3 5.6M2.8 16l5.6-2.3M15.6 10.3l5.6-2.3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
  </svg>;
}

function subscribeToMotion(callback: () => void) {
  const query = window.matchMedia("(prefers-reduced-motion: reduce)");
  query.addEventListener("change", callback);
  return () => query.removeEventListener("change", callback);
}
const motionSnapshot = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export default function McpDemo() {
  const [step, setStep] = useState(2);
  const [assistant, setAssistant] = useState<Assistant>("Codex");
  const [inView, setInView] = useState(false);
  const [pageHidden, setPageHidden] = useState(false);
  const frame = useRef<HTMLDivElement>(null);
  const reducedMotion = useSyncExternalStore(subscribeToMotion, motionSnapshot, () => false);
  const phase = reducedMotion ? 6 : step;
  const connected = phase >= 2;
  const completed = phase === 6;
  const activeIndex = Math.max(0, phase - 2);

  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { threshold: 0.15 });
    if (frame.current) observer.observe(frame.current);
    function onVisibilityChange() { setPageHidden(document.hidden); }
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => { observer.disconnect(); document.removeEventListener("visibilitychange", onVisibilityChange); };
  }, []);

  useEffect(() => {
    if (reducedMotion || !inView || pageHidden) return;
    const timer = setTimeout(() => setStep((current) => (current + 1) % DURATIONS.length), DURATIONS[step]);
    return () => clearTimeout(timer);
  }, [step, reducedMotion, inView, pageHidden, assistant]);

  return (
    <div className="mcp-console" ref={frame} aria-label="RoomSketch agent activity demo">
      <div className="mcp-console-header">
        <div className="mcp-console-brand"><span className="mcp-brand-mark"><RoomSketchLogo variant="mark" width={23} alt="" /></span><span>RoomSketch<span>Agent workspace</span></span></div>
        <span className="mcp-demo-label">MCP demo</span>
      </div>
      <div className="mcp-assistant-picker" aria-label="Choose demo assistant">
        {ASSISTANTS.map((name) => (
          <button type="button" key={name} aria-pressed={assistant === name} onClick={() => { setAssistant(name); setStep(0); }}>
            <AssistantIcon name={name} />{name}
          </button>
        ))}
      </div>
      <div className="mcp-connection-status" data-connected={connected}>
        <span className="mcp-provider-name"><AssistantIcon name={assistant} size={15} />{assistant}</span>
        <ArrowRight size={14} aria-hidden="true" />
        <span className="mcp-server-name">RoomSketch MCP</span>
        <span className="mcp-status-detail">{connected ? <Check size={12} aria-hidden="true" /> : <LoaderCircle size={12} className="mcp-spinner" aria-hidden="true" />}{connected ? "Connected" : "Connecting"}</span>
      </div>
      <div className="mcp-demo-prompt"><span>YOUR REQUEST</span><p>Add a study with a desk by the window.<br />Preview it, then save the approved layout.</p></div>
      <div className="mcp-log-panel">
        <div className="mcp-activity-header"><span><ListTree size={16} aria-hidden="true" />Agent activity</span><span><i data-complete={completed} />{completed ? "4 / 4 complete" : connected ? "Run in progress" : "Connecting MCP"}</span></div>
        <ol className="mcp-activity-log" aria-label="Agent workflow steps">
          {LOGS.map((log, index) => {
            const done = completed || (connected && index < activeIndex);
            const running = connected && !completed && index === activeIndex;
            const status = done ? "done" : running ? "running" : "queued";
            return <li key={log.tool} data-status={status}>
              <span className="mcp-log-marker">{done ? <Check size={13} aria-hidden="true" /> : running ? <LoaderCircle size={13} className="mcp-spinner" aria-hidden="true" /> : <Circle size={10} aria-hidden="true" />}</span>
              <div className="mcp-log-copy"><div><strong>{log.title}</strong><span className="mcp-log-state">{done ? log.time : running ? "Running" : "Queued"}</span></div><p>{log.text}</p><code>{log.tool}</code></div>
            </li>;
          })}
        </ol>
        <div className="mcp-demo-result" data-complete={completed}>
          {completed ? <CheckCheck size={16} aria-hidden="true" /> : <ListTree size={16} aria-hidden="true" />}
          <span>{completed ? "Layout saved. Yours to keep editing." : "Plan → preview → save. Every step, right here."}</span>
        </div>
      </div>
    </div>
  );
}
