"use client";

import Image from "next/image";
import { Lock, Plus } from "lucide-react";
import { WORKSPACE_TEMPLATES, type WorkspaceTemplate } from "./workspaceTemplates";
import { useGatedCreate } from "@/lib/hooks/useGatedCreate";
import styles from "./Dashboard.module.css";

export default function QuickStart({ onCreateFromTemplate, onBlankCanvas }: {
  onCreateFromTemplate: (template: WorkspaceTemplate) => void;
  onBlankCanvas: () => void;
}) {
  const { guard, atProjectLimit } = useGatedCreate();
  const Icon = atProjectLimit ? Lock : Plus;

  return (
    <section className={styles.start} aria-label="Quick start">
      <h2>Quick start</h2>
      <div className={styles.templates}>
        {WORKSPACE_TEMPLATES.map(template => (
          <button type="button" key={template.id} onClick={() => onCreateFromTemplate(template)}>
            <Image src={template.thumbnail} alt="" width={310} height={200} sizes="(max-width: 1190px) 150px, 210px" />
            <strong>{template.label}</strong>
            <span>{template.description}</span>
          </button>
        ))}
        <button type="button" className={styles.blank} onClick={() => guard(onBlankCanvas)}>
          <Icon aria-hidden size={34} strokeWidth={1.6} />
          <strong>Blank canvas</strong>
          <span>{atProjectLimit ? "Upgrade to start a new project" : "Start from scratch"}</span>
        </button>
      </div>
    </section>
  );
}
