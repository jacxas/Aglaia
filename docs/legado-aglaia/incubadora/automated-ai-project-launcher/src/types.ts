// ─── NEXUS v25 · Type System ─────────────────────────────────────────────────
// Rebuilt from first principles after 20yr production cycle.
// Removed: loose `any[]`, untyped manifests, implicit states.

export type IsolationPolicy = "filesystem" | "container" | "wasm" | "vm";
export type NetworkPolicy  = "none" | "restricted" | "bridge" | "full";
export type InstallStatus  = "idle" | "queued" | "installing" | "ready" | "error" | "running";
export type NodeCategory   = "generative" | "inference" | "agent" | "multimodal" | "tooling";

export interface InstallStep {
  id:       string;
  type:     "clone" | "venv" | "pip" | "npm" | "build" | "docker" | "env" | "run";
  label:    string;
  command?: string;
  config?:  Record<string, string>;
}

export interface Manifest {
  schema:    "nexus-v25";
  version:   string;
  source:    string;
  license:   string;
  auditedBy: string;
  publishedAt: string;
  steps:     InstallStep[];
  isolation: { type: IsolationPolicy; scope: string; network: NetworkPolicy };
  hashes:    { sha256: string; blake3: string };
  safetyScore: number;
}

export interface Project {
  id:            string;
  name:          string;
  tagline:       string;
  description:   string;
  category:      NodeCategory;
  icon:          string;
  accentFrom:    string;
  accentTo:      string;
  version:       string;
  stars:         string;
  totalInstalls: number;
  stack:         string[];
  manifest:      Manifest;
  status:        InstallStatus;
  installPct:    number;
  port:          number;
  featured?:     boolean;
}

export interface LogEntry {
  id:        string;
  ts:        string;
  level:     "info" | "success" | "warn" | "error" | "cmd";
  projectId: string;
  message:   string;
}

export interface SystemTelemetry {
  cpu:       number;
  ram:       number;
  disk:      number;
  processes: number;
  uptime:    number;
}
