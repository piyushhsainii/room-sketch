"use client";

import { useEffect, useState } from "react";
import { parseProjectDraft, draftStorageKey, type ProjectDraft } from "@/lib/workspace/draft-transfer";

const localSources = new Set(["43176", "43178"]);
type Prepared = { draft: ProjectDraft; name: string };

export default function ImportProjectDraft({ source }: { source: string | null }) {
    const [prepared, setPrepared] = useState<Prepared | null>(null);
    const [error, setError] = useState("");
    useEffect(() => {
        if (!source || !localSources.has(source) || location.origin !== "http://localhost:3000" || !window.opener) return;
        const parent = window.opener;
        const origin = "http://127.0.0.1:" + source;
        function receive(event: MessageEvent) {
            if (event.origin !== origin || event.source !== parent || event.data?.type !== "roomsketch:draft:copy" ||
                event.data.version !== 1 || typeof event.data.draft !== "string") return;
            try {
                setPrepared({ draft: parseProjectDraft(event.data.draft), name: cleanName(event.data.name) });
                setError("");
            } catch {
                setError("The local preview couldn't provide a valid draft. You can choose its RoomSketch JSON file instead.");
            }
        }
        window.addEventListener("message", receive);
        parent.postMessage({ type: "roomsketch:draft:ready", version: 1 }, origin);
        return () => window.removeEventListener("message", receive);
    }, [source]);

    function cleanName(raw: unknown) {
        return typeof raw === "string" ? raw.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 80) || "Imported Project" : "Imported Project";
    }

    async function readFile(file?: File) {
        if (!file) return;
        try {
            if (file.size > 5_000_000) throw new Error("The draft file is bigger than 5 MB.");
            setPrepared({ draft: parseProjectDraft(await file.text()), name: cleanName(file.name.replace(/(?:\.roomsketch)?\.json$/i, "")) });
            setError("");
        } catch (error) {
            setPrepared(null);
            setError(error instanceof Error ? error.message : "This isn't a supported RoomSketch draft.");
        }
    }

    function openDraft() {
        if (!prepared) return;
        try {
            const id = crypto.randomUUID();
            localStorage.setItem(draftStorageKey(id), JSON.stringify(prepared.draft));
            location.assign("/projects/new?" + new URLSearchParams({ draft: id, name: prepared.name }));
        } catch {
            setError("RoomSketch couldn't store another draft in this browser. The original is unchanged.");
        }
    }

    return <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center px-6 py-12 text-neutral-900">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-800">RoomSketch</p>
        <h1 className="mt-2 text-3xl font-semibold">Open a copy of a local draft</h1>
        <p className="mt-4 text-sm text-neutral-700">Review the editable copy here, then sign in and save it to your dashboard if you want to keep it there. Nothing is uploaded on this page, and your original draft stays unchanged.</p>
        <label className="mt-6 block text-sm font-semibold" htmlFor="roomsketch-import">Choose a RoomSketch JSON file</label>
        <input className="mt-2 block w-full rounded border p-2 text-sm" id="roomsketch-import" type="file" accept=".json,application/json" onChange={event => void readFile(event.target.files?.[0])} />
        {prepared && <section className="mt-4 rounded border border-emerald-200 bg-emerald-50 p-4">
            <label className="block text-sm font-semibold" htmlFor="roomsketch-name">Project name</label>
            <input className="mt-2 w-full rounded border border-emerald-800 bg-white p-2 text-sm" id="roomsketch-name" value={prepared.name} maxLength={80} onChange={event => setPrepared({ ...prepared, name: event.target.value })} />
            <button className="mt-4 rounded-full bg-emerald-900 px-4 py-2 text-sm font-medium text-white" type="button" onClick={openDraft} disabled={!prepared.name.trim()}>Review editable draft</button>
        </section>}
        {error && <p role="alert" className="mt-4 text-sm text-red-800">{error}</p>}
    </main>;
}
