// ─── NEXUS v25 · Security View ────────────────────────────────────────────────
import type { Project } from "../types";
import { Panel, MiniBar, Badge, SectionHead } from "../components/Primitives";

interface Props { projects: Project[] }

const POLICIES = [
  {
    icon: "⬡",
    title: "Filesystem Sandbox Isolation",
    desc: "Every project installs into a fully scoped directory (~/nexus/sb/<id>/). No writes are permitted outside that boundary. Parent directory traversal is blocked at the kernel level.",
    checks: ["Read-only root FS", "Write-scoped to sandbox path", "No symlink escape", "chroot-equivalent boundary"],
    color: "#22d3ee",
  },
  {
    icon: "⟁",
    title: "Manifest Signature Verification",
    desc: "Before any code executes, the installation manifest is verified against both SHA-256 and BLAKE3 hashes published in the Nexus public registry. Tampering is immediately rejected.",
    checks: ["SHA-256 hash match", "BLAKE3 second factor", "Registry cross-reference", "Audit trail logged"],
    color: "#a855f7",
  },
  {
    icon: "◎",
    title: "Network Isolation Policies",
    desc: "Each project is assigned one of four network policies (none / restricted / bridge / full). Policies are enforced via iptables / nftables rules applied before the process starts.",
    checks: ["Policy applied before boot", "No policy escalation at runtime", "Egress allowlist only", "Outbound DNS filtering"],
    color: "#10b981",
  },
  {
    icon: "◈",
    title: "Dependency Environment Sealing",
    desc: "Python venvs, Node.js node_modules, and Docker layers are sealed inside the sandbox path. Global package managers (pip, npm, conda) are never invoked at the system level.",
    checks: ["Virtual env per project", "Zero global package writes", "Container layer caching", "Dependency hash pinning"],
    color: "#f59e0b",
  },
  {
    icon: "✦",
    title: "Post-Install Security Audit",
    desc: "After every installation, Nexus performs an automated audit: scanning for writes outside the sandbox, verifying network rules, and confirming no system service was modified.",
    checks: ["Filesystem diff scan", "Network rule verification", "Process tree inspection", "Report stored in audit log"],
    color: "#ec4899",
  },
  {
    icon: "⌬",
    title: "Human-Readable Transparency",
    desc: "All installation instructions live in open JSON manifests in a public git repository. Anyone can read, fork, audit, or dispute a manifest. No hidden scripts, ever.",
    checks: ["Public JSON manifests", "Git history preserved", "Community audit process", "Dispute & correction flow"],
    color: "#06b6d4",
  },
];

export function Security({ projects }: Props) {
  const installed = projects.filter((p) => p.status !== "idle");
  const avgSafety = installed.length
    ? Math.round(installed.reduce((a, p) => a + p.manifest.safetyScore, 0) / installed.length)
    : null;

  return (
    <div className="p-8 max-w-[1200px] mx-auto">
      <SectionHead
        title="Security Node"
        sub="Zero-trust architecture. Every layer is auditable, every execution is contained."
        action={avgSafety !== null ? <Badge label={`avg safety ${avgSafety}/100`} dot="emerald" /> : undefined}
      />

      {/* Score overview */}
      {installed.length > 0 && (
        <div className="mb-8 grid grid-cols-2 md:grid-cols-4 gap-4">
          {installed.map((p) => (
            <Panel key={p.id} className="p-4">
              <div className="flex items-center gap-2 mb-2">
                <span className="text-base">{p.icon}</span>
                <span className="text-xs font-medium text-slate-300 truncate">{p.name}</span>
              </div>
              <div className="flex justify-between text-[10px] font-mono text-slate-500 mb-1">
                <span>safety</span><span>{p.manifest.safetyScore}/100</span>
              </div>
              <MiniBar
                pct={p.manifest.safetyScore}
                color={p.manifest.safetyScore >= 95 ? "from-emerald-500 to-cyan-500" : "from-cyan-500 to-violet-500"}
              />
              <div className="mt-2 flex flex-wrap gap-1">
                <Badge label={p.manifest.isolation.type} dot="cyan" small />
                <Badge label={p.manifest.isolation.network} dot="amber" small />
              </div>
            </Panel>
          ))}
        </div>
      )}

      {/* Policy cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {POLICIES.map((pol) => (
          <Panel key={pol.title} className="p-5 space-y-4" glow="none">
            {/* Top accent */}
            <div
              className="absolute inset-x-0 top-0 h-0.5 rounded-t-2xl"
              style={{ background: `linear-gradient(90deg, ${pol.color}40, ${pol.color}90, ${pol.color}40)` }}
            />
            <div className="flex items-start gap-3">
              <div
                className="w-9 h-9 rounded-xl flex items-center justify-center text-base shrink-0 border"
                style={{
                  background: `${pol.color}15`,
                  borderColor: `${pol.color}30`,
                  color: pol.color,
                }}
              >
                {pol.icon}
              </div>
              <div>
                <div className="text-sm font-semibold text-slate-200">{pol.title}</div>
                <p className="text-[11px] text-slate-400 leading-relaxed mt-1">{pol.desc}</p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {pol.checks.map((chk) => (
                <div
                  key={chk}
                  className="flex items-center gap-1.5 text-[10px] text-slate-400 bg-slate-900/40 rounded-lg px-2.5 py-1.5 border border-slate-800/30"
                >
                  <span style={{ color: pol.color }} className="text-xs">✓</span>
                  {chk}
                </div>
              ))}
            </div>
          </Panel>
        ))}
      </div>
    </div>
  );
}
