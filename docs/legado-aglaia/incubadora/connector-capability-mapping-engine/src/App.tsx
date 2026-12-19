import { useState, useMemo, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { diagnose, type Diagnosis } from "./data/engine";
import { DIMENSIONS, CONNECTORS, PRESETS, type Connector } from "./data/model";

type View = "diagnosis" | "dimensions" | "connectors" | "reality";

export default function App() {
  const [selected, setSelected] = useState<string[]>([]);
  const [step, setStep] = useState<"select" | "diagnose">("select");
  const [view, setView] = useState<View>("diagnosis");

  const d = useMemo(() => diagnose(selected), [selected]);

  const toggle = useCallback((id: string) => {
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  }, []);

  const loadPreset = (ids: string[]) => {
    setSelected(ids);
    setStep("diagnose");
  };

  return (
    <div className="min-h-screen bg-[#080a10] text-white">
      <BG />

      <header className="sticky top-0 z-50 border-b border-white/[0.06] backdrop-blur-2xl bg-[#080a10]/80">
        <div className="mx-auto max-w-5xl px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-xl bg-gradient-to-br from-violet-500 to-fuchsia-500 flex items-center justify-center shadow-lg shadow-violet-500/20">
              <span className="text-sm font-bold">◈</span>
            </div>
            <div>
              <div className="font-semibold text-sm tracking-tight leading-none">Capacitas</div>
              <div className="text-[10px] text-white/40">Motor de diagnóstico dimensional</div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {selected.length > 0 && (
              <span className="text-xs text-white/50 px-2.5 py-1 rounded-full bg-white/[0.04] border border-white/[0.08]">
                {d.visibleDimensions.length}/{d.totalDimensions} dimensiones visibles
              </span>
            )}
            <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 text-[11px]">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
              Fase 1
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-6 md:py-10">
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="text-center mb-10">
          <h1 className="text-3xl md:text-5xl font-bold tracking-tight leading-tight mb-4">
            <span className="text-white">¿Qué dimensiones de tu organización</span>
            <br />
            <span className="bg-gradient-to-r from-violet-400 via-fuchsia-400 to-pink-400 bg-clip-text text-transparent">
              estás sin ver?
            </span>
          </h1>
          <p className="text-white/50 max-w-2xl mx-auto text-sm md:text-base leading-relaxed">
            El activo no es tener 1000 conectores. Es poder observar{" "}
            <strong className="text-white/70">{d.totalDimensions} dimensiones distintas</strong> de una organización.
            <br />
            <span className="text-white/30">Algunos conectores revelan dimensiones que ningún otro puede mostrar.</span>
          </p>
          {step === "select" && (
            <button
              onClick={() => { loadPreset(PRESETS[0].connectors); setView("reality"); }}
              className="mt-5 inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/[0.04] border border-white/[0.08] hover:bg-white/[0.08] hover:border-amber-500/30 transition text-xs text-white/60 hover:text-white"
            >
              <span>⚖️</span>
              <span>Ver la paradoja del arranque</span>
              <span className="text-white/30">→</span>
            </button>
          )}
        </motion.div>

        <div className="flex items-center justify-center gap-3 mb-8">
          <Step n={1} label="Seleccionar" active={step === "select"} done={step === "diagnose"} onClick={() => setStep("select")} />
          <div className="w-8 h-px bg-white/20" />
          <Step n={2} label="Diagnosticar" active={step === "diagnose"} done={false} onClick={() => selected.length > 0 && setStep("diagnose")} />
        </div>

        <AnimatePresence mode="wait">
          {step === "select" ? (
            <motion.div key="sel" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -12 }}>
              <div className="mb-6">
                <div className="text-xs text-white/40 mb-2">Prueba con una empresa real:</div>
                <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
                  {PRESETS.map((p) => (
                    <button key={p.id} onClick={() => loadPreset(p.connectors)}
                      className="px-3 py-2.5 rounded-xl bg-white/[0.04] border border-white/[0.08] hover:bg-white/[0.08] hover:border-violet-500/30 transition text-left group">
                      <div className="flex items-center gap-1.5 mb-1">
                        {p.connectors.slice(0, 4).map((id) => {
                          const c = CONNECTORS.find((x) => x.id === id);
                          return c ? <Logo key={id} c={c} size="small" /> : null;
                        })}
                        {p.connectors.length > 4 && <span className="text-[10px] text-white/30">+{p.connectors.length - 4}</span>}
                      </div>
                      <div className="text-xs font-medium group-hover:text-violet-300 transition">{p.name}</div>
                      <div className="text-[10px] text-white/35 leading-tight">{p.description}</div>
                      {p.hiddenDimensions.length > 0 && (
                        <div className="text-[9px] text-rose-300/60 mt-1">Ciego a {p.hiddenDimensions.length} dimensiones</div>
                      )}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
                {CONNECTORS.map((c) => {
                  const active = selected.includes(c.id);
                  const dimCount = c.uniqueDimensions.length;
                  return (
                    <button key={c.id} onClick={() => toggle(c.id)} className={`p-4 rounded-xl border transition-all text-left relative ${
                      active ? "bg-violet-500/10 border-violet-500/30 shadow-lg shadow-violet-500/10"
                      : "bg-white/[0.02] border-white/[0.06] hover:bg-white/[0.04] hover:border-white/[0.12]"
                    }`}>
                      {dimCount > 0 && (
                        <div className="absolute top-2 right-2 text-[9px] px-1.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-300">
                          +{dimCount} única{dimCount > 1 ? "s" : ""}
                        </div>
                      )}
                      <Logo c={c} size="large" />
                      <div className="font-medium text-sm mt-2">{c.name}</div>
                      <div className="text-[10px] text-white/40 mt-0.5 leading-snug">{c.description}</div>
                    </button>
                  );
                })}
              </div>

              <div className="text-center">
                <button onClick={() => setStep("diagnose")} disabled={selected.length === 0}
                  className={`px-8 py-3 rounded-2xl font-medium transition-all ${selected.length > 0 ? "bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white shadow-xl shadow-violet-500/25 hover:shadow-violet-500/40 hover:scale-[1.02]" : "bg-white/5 text-white/30 cursor-not-allowed"}`}>
                  Diagnosticar ({selected.length})
                </button>
              </div>
            </motion.div>
          ) : (
            <motion.div key="diag" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -12 }}>
              <div className="flex flex-col md:flex-row items-start md:items-center justify-between mb-6 gap-3">
                <button onClick={() => setStep("select")} className="text-sm text-white/50 hover:text-white transition">← Cambiar</button>
                <div className="flex items-center gap-0.5 p-1 rounded-xl bg-white/[0.03] border border-white/[0.06]">
                  {[
                    ["diagnosis", "Diagnóstico"],
                    ["dimensions", "Dimensiones"],
                    ["connectors", "Conectores"],
                    ["reality", "Realidad"],
                  ].map(([id, label]) => (
                    <button key={id} onClick={() => setView(id as View)} className={`px-3 py-1.5 rounded-lg text-xs transition ${view === id ? "bg-white/[0.08] text-white" : "text-white/50 hover:text-white/80"}`}>{label}</button>
                  ))}
                </div>
                <div className="flex items-center gap-1 flex-wrap">
                  {d.activeConnectors.map((c) => (
                    <button key={c.id} onClick={() => toggle(c.id)} className="h-7 w-7 rounded-lg bg-white/[0.05] border border-white/[0.08] flex items-center justify-center text-xs hover:bg-rose-500/20 hover:border-rose-500/30 transition" title={`Quitar ${c.name}`}>
                      <Logo c={c} size="tiny" />
                    </button>
                  ))}
                </div>
              </div>

              <AnimatePresence mode="wait">
                {view === "diagnosis" && <motion.div key="a" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}><Diag d={d} onToggle={toggle} /></motion.div>}
                {view === "dimensions" && <motion.div key="b" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}><DimView d={d} onToggle={toggle} /></motion.div>}
                {view === "connectors" && <motion.div key="c" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}><ConnView d={d} onToggle={toggle} /></motion.div>}
                {view === "reality" && <motion.div key="d" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}><RealityView /></motion.div>}
              </AnimatePresence>
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      <footer className="border-t border-white/[0.06] mt-12">
        <div className="mx-auto max-w-5xl px-6 py-5 text-xs text-white/30 text-center">
          Capacitas · Diagnóstico dimensional · "El activo no es tener 1000 conectores, es poder observar 15 dimensiones de una organización"
        </div>
      </footer>
    </div>
  );
}

function BG() {
  return (
    <div className="pointer-events-none fixed inset-0 z-0">
      <div className="absolute inset-0 bg-[radial-gradient(60%_50%_at_50%_-5%,rgba(139,92,246,0.2),transparent_60%),radial-gradient(30%_40%_at_100%_0%,rgba(56,189,248,0.1),transparent_50%),radial-gradient(30%_40%_at_0%_100%,rgba(236,72,153,0.08),transparent_50%)]" />
    </div>
  );
}

function Logo({ c, size }: { c: Connector; size: "tiny" | "small" | "large" }) {
  const cls = {
    tiny: "h-4 w-4",
    small: "h-5 w-5",
    large: "h-8 w-8",
  }[size];
  // Simple Icons SVGs are monochrome. We use CSS brightness/invert to show them
  // as white on dark backgrounds, with a subtle brand color tint.
  return (
    <img
      src={c.icon}
      alt={c.name}
      className={`${cls} brightness-0 invert opacity-90`}
      loading="lazy"
    />
  );
}

function Step({ n, label, active, done, onClick }: { n: number; label: string; active: boolean; done: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick} className="flex items-center gap-2">
      <div className={`h-7 w-7 rounded-full flex items-center justify-center text-xs font-medium border transition ${active ? "bg-violet-500 border-violet-400 text-white" : done ? "bg-emerald-500/20 border-emerald-500/40 text-emerald-300" : "border-white/15 text-white/40"}`}>
        {done ? "✓" : n}
      </div>
      <span className={`text-xs ${active ? "text-white" : "text-white/40"}`}>{label}</span>
    </button>
  );
}

function Diag({ d, onToggle }: { d: Diagnosis; onToggle: (id: string) => void }) {
  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-6">
        <div className="grid md:grid-cols-[260px_1fr] gap-6">
          <div className="flex flex-col items-center">
            <div className="relative h-44 w-44">
              <svg className="h-44 w-44 -rotate-90">
                <circle cx="88" cy="88" r="74" stroke="rgba(255,255,255,0.06)" strokeWidth="14" fill="none" />
                <motion.circle cx="88" cy="88" r="74" stroke={d.healthScore > 70 ? "#34d399" : d.healthScore > 40 ? "#fbbf24" : "#f43f5e"} strokeWidth="14" fill="none" strokeLinecap="round" initial={{ pathLength: 0 }} animate={{ pathLength: d.healthScore / 100 }} transition={{ duration: 1.2 }} strokeDasharray="0 1" />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <div className="text-5xl font-bold">{d.healthScore}</div>
                <div className="text-xs text-white/50">Salud operacional</div>
              </div>
            </div>
            <div className="w-full mt-4 space-y-2">
              <Bar label="Dimensiones" value={d.coverage} color="violet" />
              <Bar label="Reglas OK" value={d.triggeredRules.length > 0 ? Math.round((d.triggeredRules.filter((r) => r.resolved).length / d.triggeredRules.length) * 100) : 100} color="emerald" />
            </div>
          </div>

          <div className="space-y-5">
            <div>
              <div className="text-xs text-white/40 uppercase tracking-wider mb-1">Cobertura dimensional</div>
              <div className="text-3xl font-bold">{d.coverage}%</div>
              <div className="text-xs text-white/40">{d.visibleDimensions.length} de {d.totalDimensions} dimensiones visibles</div>
            </div>
            <div>
              <div className="text-xs text-white/40 uppercase tracking-wider mb-2">Dimensiones visibles</div>
              <div className="flex flex-wrap gap-2">
                {d.visibleDimensions.map((dim) => (
                  <span key={dim.id} className="px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 text-xs flex items-center gap-1.5">
                    <span className="text-xs">{dim.icon}</span> {dim.name}
                  </span>
                ))}
              </div>
            </div>
            <div>
              <div className="text-xs text-white/40 uppercase tracking-wider mb-2">Dimensiones ciegas</div>
              <div className="flex flex-wrap gap-2">
                {d.blindDimensions.map((dim) => (
                  <span key={dim.id} className={`px-2.5 py-1 rounded-lg text-xs border ${dim.hiddenByDefault ? "bg-rose-500/[0.08] border-rose-500/15 text-rose-300/80" : "bg-amber-500/[0.06] border-amber-500/15 text-amber-300/70"}`}>
                    {dim.name}
                  </span>
                ))}
              </div>
            </div>
            {d.recommendations.length > 0 && (
              <div>
                <div className="text-xs text-white/40 uppercase tracking-wider mb-2">Top recomendaciones</div>
                <div className="space-y-2">
                  {d.recommendations.slice(0, 3).map((rec, i) => (
                    <div key={i} className="flex items-start gap-2 text-sm">
                      <span className="text-violet-400 font-medium">{i + 1}.</span>
                      <span className="text-white/80">{rec.title}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {d.recommendations.length > 0 && (
        <div className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-semibold text-sm">Recomendaciones</h3>
            <span className="text-xs text-white/40">Basado en reglas, no IA</span>
          </div>
          <div className="space-y-3">
            {d.recommendations.map((rec, i) => (
              <motion.div key={i} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.06 }}
                className="rounded-xl border border-white/[0.06] bg-gradient-to-b from-white/[0.03] to-transparent p-4">
                <div className="flex items-start gap-3">
                  <Badge p={rec.priority} />
                  <div className="flex-1">
                    <div className="text-sm font-medium">{rec.title}</div>
                    <div className="text-xs text-white/40 mt-0.5">Dimensión: {rec.missingDimension.name}</div>
                    <div className="text-xs text-white/60 mt-1 italic">"{rec.analogy}"</div>
                    <div className="flex flex-wrap gap-2 mt-2">
                      {rec.suggestedConnectors.map((c) => (
                        <button key={c.id} onClick={() => onToggle(c.id)}
                          className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/[0.05] border border-white/[0.08] hover:border-violet-500/40 hover:bg-violet-500/10 transition text-xs"
                        >
                          <img src={CONNECTORS.find((x) => x.id === c.id)?.icon || ""} alt={c.name} className="h-3 w-3 brightness-0 invert opacity-80" />
                          <span className="text-white/70">{c.name}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </motion.div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function Bar({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div>
      <div className="flex justify-between text-[11px] mb-1"><span className="text-white/50">{label}</span><span className="text-white/70">{value}%</span></div>
      <div className="h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
        <motion.div className="h-full rounded-full" style={{ backgroundColor: color === "violet" ? "#8b5cf6" : "#10b981" }} initial={{ width: 0 }} animate={{ width: `${value}%` }} transition={{ duration: 0.8 }} />
      </div>
    </div>
  );
}

function Badge({ p }: { p: string }) {
  return <span className={`shrink-0 text-[10px] px-1.5 py-0.5 rounded-md border font-medium uppercase tracking-wide ${p === "critical" ? "bg-rose-500/20 border-rose-500/40 text-rose-300" : "bg-amber-500/20 border-amber-500/40 text-amber-300"}`}>{p}</span>;
}

function DimView({ d, onToggle }: { d: Diagnosis; onToggle: (id: string) => void }) {
  return (
    <div className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-5 md:p-6">
      <h3 className="font-semibold text-base mb-4">{d.totalDimensions} dimensiones observables</h3>
      <p className="text-xs text-white/50 mb-5">Cada dimensión es un lente distinto sobre tu organización</p>
      <div className="space-y-3">
        {DIMENSIONS.map((dim) => {
          const isVisible = d.visibleDimensions.some((v) => v.id === dim.id);
          const connectors = CONNECTORS.filter((c) => c.dimensions.includes(dim.id) && !d.activeConnectors.some((ac) => ac.id === c.id));
          return (
            <div key={dim.id} className={`rounded-xl border p-4 transition ${isVisible ? "border-emerald-500/20 bg-emerald-500/[0.04]" : dim.hiddenByDefault ? "border-rose-500/15 bg-rose-500/[0.03]" : "border-amber-500/15 bg-amber-500/[0.03]"}`}>
              <div className="flex items-start justify-between gap-4">
                <div className="flex-1">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-lg">{dim.icon}</span>
                    <span className="font-medium text-sm">{dim.name}</span>
                    {dim.hiddenByDefault && !isVisible && <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-rose-500/15 border border-rose-500/25 text-rose-300">oculta por defecto</span>}
                    {isVisible && <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/25 text-emerald-300">visible ✓</span>}
                  </div>
                  <div className="text-xs text-white/70">{dim.whatItReveals}</div>
                  {!isVisible && <div className="text-xs text-rose-300/60 mt-1">⚠ {dim.blindWithout}</div>}
                </div>
                {!isVisible && connectors.length > 0 && (
                  <div className="flex gap-1.5 shrink-0">
                    {connectors.slice(0, 2).map((c) => (
                      <button key={c.id} onClick={() => onToggle(c.id)} className="flex items-center gap-1 px-2 py-1 rounded-lg bg-white/[0.05] border border-white/[0.08] hover:border-violet-500/40 hover:bg-violet-500/10 transition text-xs">
                        <img src={c.icon} alt={c.name} className="h-3 w-3 brightness-0 invert opacity-80" />
                        <span>{c.name}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function ConnView({ d, onToggle }: { d: Diagnosis; onToggle: (id: string) => void }) {
  return (
    <div className="rounded-2xl border border-white/[0.08] bg-white/[0.02] overflow-hidden">
      <div className="p-5 border-b border-white/[0.06]">
        <h3 className="font-semibold text-sm">Conectores por dimensiones que revelan</h3>
        <p className="text-xs text-white/40 mt-0.5">El valor de un conector = cuántas dimensiones únicas abre</p>
      </div>
      <div className="divide-y divide-white/[0.04]">
        {[...CONNECTORS].sort((a, b) => {
          const aActive = d.activeConnectors.some((c) => c.id === a.id);
          const bActive = d.activeConnectors.some((c) => c.id === b.id);
          if (aActive !== bActive) return aActive ? -1 : 1;
          return b.uniqueDimensions.length - a.uniqueDimensions.length;
        }).map((c) => {
          const isActive = d.activeConnectors.some((ac) => ac.id === c.id);
          return (
            <div key={c.id} className={`flex items-center gap-4 px-5 py-4 transition ${isActive ? "bg-violet-500/[0.04]" : "hover:bg-white/[0.02]"}`}>
              <img src={c.icon} alt={c.name} className="h-8 w-8 brightness-0 invert opacity-90" />
              <div className="flex-1">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-sm">{c.name}</span>
                  {c.uniqueDimensions.length > 0 && <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-300">único en {c.uniqueDimensions.length} dim.</span>}
                </div>
                <div className="flex gap-1.5 mt-1.5 flex-wrap">
                  {c.dimensions.map((dId) => {
                    const dim = DIMENSIONS.find((x) => x.id === dId);
                    return dim ? <span key={dId} className="text-xs" title={dim.name}>{dim.icon}</span> : null;
                  })}
                </div>
              </div>
              <button onClick={() => onToggle(c.id)} className={`px-3 py-1.5 rounded-lg text-xs border transition ${isActive ? "bg-rose-500/10 border-rose-500/30 text-rose-300 hover:bg-rose-500/20" : "bg-white/[0.04] border-white/[0.08] text-white/60 hover:bg-violet-500/10 hover:border-violet-500/30"}`}>
                {isActive ? "Quitar" : "Añadir"}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function RealityView() {
  const [phase, setPhase] = useState(0);
  const tensions = [
    { v: '"Conecto 1000 servicios y descubro patrones ocultos"', r: "Primero necesitas 1000 conectores funcionando", e: "Empieza con 10. Si las recomendaciones son útiles, valida sin escribir 990 conectores más." },
    { v: '"La IA diagnostica capacidades ausentes"', r: "Primero necesitas mapear qué capacidad representa cada conector", e: "El mapa lo haces tú a mano. 10 conectores × 2 dimensiones = 20 entradas. Esto es tu IP." },
    { v: '"Vendo comprensión, no integración"', r: "Primero necesitas datos reales de integración para entrenar esa comprensión", e: "El diagnóstico funciona sin integración real. Reglas estáticas → validación → datos → ML." },
  ];
  const phases = [
    { name: "Núcleo", weeks: "1-4", tasks: ["Tabla maestra de 10 conectores", "Motor de reglas v0.1", "Output con cobertura + recomendaciones", "Probar con 3 empresas reales"], done: [true, true, true, false] },
    { name: "Triángulo de Oro", weeks: "5-12", tasks: ["Elegir 1 triángulo", "OAuth 2.0 para 3-4 conectores", "Orquestación con n8n", "Webhook + cola Redis"], done: [false, false, false, false] },
    { name: "Diferenciación", weeks: "3-6 meses", tasks: ["Migrar a grafo de dimensiones", "Detección de islas/fragilidad", "Índice de Salud completo", "Predicciones ML"], done: [false, false, false, false] },
    { name: "Monetización", weeks: "10+ conns / 50+ users", tasks: ["Freemium: diagnóstico gratis", "$X/mes por conector", "$0.01 por ejecución", "Enterprise: diagnóstico + onboarding"], done: [false, false, false, false] },
  ];
  const traps = [
    { bad: '"Voy a soportar 100 conectores el primer año"', good: "No. 10 bien hechos > 100 a medias." },
    { bad: '"La IA lo hará todo"', good: "La IA es capa 3, no capa 1. Primero reglas, luego ML." },
    { bad: '"Los usuarios quieren más conectores"', good: "Quieren menos problemas. Uno que resuelve 3 > 3 que resuelven 1." },
    { bad: '"Necesito ser mejor que Zapier"', good: "No compitas con Zapier. Compite con la ignorancia de qué dimensiones faltan." },
  ];

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-5 md:p-6">
        <h3 className="font-semibold text-base mb-4 flex items-center gap-2"><span>⚖️</span> La paradoja del arranque</h3>
        <div className="space-y-3">
          {tensions.map((t, i) => (
            <motion.div key={i} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.1 }} className="rounded-xl border border-white/[0.06] overflow-hidden">
              <div className="grid md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-white/[0.06]">
                <div className="p-4"><div className="text-[10px] uppercase tracking-wider text-violet-300/80 mb-1">Visión</div><p className="text-sm text-white/80 italic">{t.v}</p></div>
                <div className="p-4 bg-rose-500/[0.02]"><div className="text-[10px] uppercase tracking-wider text-rose-300/80 mb-1">Realidad</div><p className="text-sm text-white/80">{t.r}</p></div>
              </div>
              <div className="px-4 py-3 bg-emerald-500/[0.04] border-t border-emerald-500/15">
                <div className="text-[10px] uppercase tracking-wider text-emerald-300 mb-1">🪜 Cómo salir</div>
                <p className="text-sm text-white/90">{t.e}</p>
              </div>
            </motion.div>
          ))}
        </div>
      </div>

      <div className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-5 md:p-6">
        <h3 className="font-semibold text-base mb-4">Roadmap honesto</h3>
        <div className="grid grid-cols-4 gap-1 mb-5">
          {phases.map((p, i) => (
            <button key={i} onClick={() => setPhase(i)} className={`p-3 rounded-xl border text-left transition ${phase === i ? "bg-violet-500/10 border-violet-500/30" : i === 0 ? "bg-emerald-500/[0.04] border-emerald-500/15" : "bg-white/[0.02] border-white/[0.06]"}`}>
              <div className="text-[10px] text-white/40">Sem {p.weeks}</div>
              <div className="text-xs font-medium mt-0.5">{p.name}</div>
              <div className="mt-2 flex gap-0.5">{p.done.map((d, di) => <div key={di} className={`h-1 flex-1 rounded-full ${d ? "bg-emerald-500" : "bg-white/[0.08]"}`} />)}</div>
            </button>
          ))}
        </div>
        <AnimatePresence mode="wait">
          <motion.div key={phase} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} className="rounded-xl border border-white/[0.06] bg-gradient-to-b from-white/[0.03] to-transparent p-5">
            <div className="flex items-baseline justify-between mb-3">
              <h4 className="font-semibold">Fase {phase + 1}: {phases[phase].name}</h4>
              <span className="text-xs text-white/40">Sem {phases[phase].weeks}</span>
            </div>
            <div className="space-y-2">
              {phases[phase].tasks.map((t, i) => (
                <div key={i} className="flex items-center gap-3 px-3 py-2 rounded-lg bg-white/[0.02]">
                  <div className={`h-4 w-4 rounded-full border-2 flex items-center justify-center shrink-0 ${phases[phase].done[i] ? "bg-emerald-500 border-emerald-400" : "border-white/20"}`}>
                    {phases[phase].done[i] && <svg className="h-2 w-2 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="4"><polyline points="20 6 9 17 4 12" /></svg>}
                  </div>
                  <span className={`text-xs ${phases[phase].done[i] ? "text-white/80" : "text-white/50"}`}>{t}</span>
                </div>
              ))}
            </div>
            <div className="mt-3 text-xs text-white/50">
              {phase === 0 && "Si las recomendaciones son útiles, el núcleo está validado. Sin código de integración."}
              {phase === 1 && "1 flujo end-to-end para tus empresas piloto. Stack: PostgreSQL + Redis + n8n. Sin IA."}
              {phase === 2 && "Decir cosas que Zapier nunca podrá decir. Ahora sí: capa ML."}
              {phase === 3 && "Cobrar la recomendación, no el conector. El grafo es tu IP."}
            </div>
          </motion.div>
        </AnimatePresence>
      </div>

      <div className="rounded-2xl border border-amber-500/15 bg-amber-500/[0.03] p-5">
        <h3 className="font-semibold text-base mb-3 text-amber-100">⚠️ Trampas documentadas</h3>
        <div className="grid md:grid-cols-2 gap-3">
          {traps.map((t, i) => (
            <div key={i} className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
              <div className="flex items-start gap-2"><span className="text-rose-400">✗</span><p className="text-xs text-white/60 italic">{t.bad}</p></div>
              <div className="flex items-start gap-2 mt-2 pt-2 border-t border-white/[0.04]"><span className="text-emerald-400">→</span><p className="text-xs text-white/90">{t.good}</p></div>
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-2xl border border-violet-500/20 bg-gradient-to-br from-violet-500/[0.08] to-fuchsia-500/[0.05] p-5">
        <h3 className="font-semibold mb-3">Tu próximo paso concreto (esta semana)</h3>
        <ol className="space-y-2">
          {["Abre un Google Sheet o usa la Tabla Maestra.", "Lista 20 conectores que conozcas bien.", "Mapea cada uno a 1-2 dimensiones organizacionales.", "Escribe 10 reglas tipo 'Si X y Y, entonces falta Z'.", "Prueba con 3 empresas reales: pide a amigos qué usan."].map((s, i) => (
            <li key={i} className="flex items-start gap-3 text-xs">
              <span className="h-5 w-5 rounded-full bg-violet-500/20 border border-violet-500/40 flex items-center justify-center text-violet-200 font-medium shrink-0">{i + 1}</span>
              <span className="text-white/80 pt-0.5">{s}</span>
            </li>
          ))}
        </ol>
        <p className="mt-4 text-xs text-white/60"><strong className="text-white/90">Si son útiles</strong>: validaste el núcleo. <strong className="text-white/90">Si no</strong>: ajusta el mapa antes de código.</p>
      </div>
    </div>
  );
}

