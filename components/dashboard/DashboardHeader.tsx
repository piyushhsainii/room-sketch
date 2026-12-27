"use client";

import { Plus } from "lucide-react";
import styles from "./Dashboard.module.css";

export default function DashboardHeader({ count, loading, error, onNewProject }: {
  count: number;
  loading: boolean;
  error: string | null;
  onNewProject: () => void;
}) {
  return (
    <header className={styles.top}>
      <h1>Projects</h1>
      <span>{loading ? "Loading…" : error ? "Unavailable" : count}</span>
      <button type="button" onClick={onNewProject}>
        <Plus size={17} aria-hidden /> New project
      </button>
    </header>
  );
}
