// ─── NEXUS v25 · Discover View ────────────────────────────────────────────────
import { useState, useMemo } from "react";
import type { Project, NodeCategory } from "../types";
import { ProjectCard } from "../components/ProjectCard";
import { ManifestDrawer } from "../components/ManifestDrawer";
import { HeroBanner } from "../components/HeroBanner";


const CATEGORIES: { id: NodeCategory | "all"; label: string }[] = [
  { id: "all",        label: "All" },
  { id: "generative", label: "Generative" },
  { id: "inference",  label: "Inference" },
  { id: "agent",      label: "Agents" },
  { id: "multimodal", label: "Multimodal" },
  { id: "tooling",    label: "Tooling" },
];

interface Props {
  projects: Project[];
  activeId: string | null;
  query: string;
  onInstall: (p: Project) => void;
  onLaunch: (p: Project) => void;
  onStop: (p: Project) => void;
}

export function Discover({ projects, activeId, query, onInstall, onLaunch, onStop }: Props) {
  const [filter, setFilter]   = useState<NodeCategory | "all">("all");
  const [manifest, setManifest] = useState<Project | null>(null);

  const visible = useMemo(() => {
    return projects.filter((p) => {
      const matchCat = filter === "all" || p.category === filter;
      const q = query.toLowerCase();
      const matchQ  = !q || p.name.toLowerCase().includes(q) || p.tagline.toLowerCase().includes(q) || p.stack.some((s) => s.toLowerCase().includes(q));
      return matchCat && matchQ;
    });
  }, [projects, filter, query]);

  const installed = projects.filter((p) => p.status !== "idle").length;

  return (
    <>
      <div className="p-8 max-w-[1400px] mx-auto">
        {/* Hero — streamed text, magnetic accents */}
        <HeroBanner totalNodes={projects.length} installedCount={installed} />

        {/* Category filter */}
        <div className="flex items-center gap-2 mb-7 flex-wrap">
          {CATEGORIES.map((cat) => {
            const active = filter === cat.id;
            return (
              <button
                key={cat.id}
                onClick={() => setFilter(cat.id)}
                className={[
                  "px-3.5 py-1.5 rounded-xl text-xs font-medium border transition-all duration-200",
                  active
                    ? "bg-gradient-to-r from-cyan-500/15 to-violet-500/15 border-cyan-500/30 text-cyan-300"
                    : "border-slate-800/50 text-slate-500 hover:text-slate-300 hover:border-slate-700/60",
                ].join(" ")}
              >
                {cat.label}
                {cat.id !== "all" && (
                  <span className="ml-1.5 text-[10px] font-mono opacity-60">
                    {projects.filter((p) => p.category === cat.id).length}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Grid */}
        {visible.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-24 text-slate-600">
            <div className="text-4xl mb-4 opacity-30">⬡</div>
            <div className="text-sm font-medium">No nodes match your query</div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-4">
            {visible.map((project) => (
              <ProjectCard
                key={project.id}
                project={project}
                isInstalling={activeId === project.id}
                onInstall={() => onInstall(project)}
                onLaunch={() => onLaunch(project)}
                onStop={() => onStop(project)}
                onViewManifest={() => setManifest(project)}
              />
            ))}
          </div>
        )}
      </div>

      {manifest && (
        <ManifestDrawer
          project={manifest}
          onClose={() => setManifest(null)}
          onInstall={() => onInstall(manifest)}
        />
      )}
    </>
  );
}
