import { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ShieldCheck, Cpu, Globe, Lock, ChevronRight,
  Sparkles, Network, X, Play, Radio, EyeOff
} from 'lucide-react';

import { globalEventBus, type KernelEvent } from './kernel/event-bus';
import { globalPolicyEngine, type SensitivityLevel } from './kernel/policy-engine';
import { type OrbMode, type OrbVisualState } from './kernel/orb-router';
import { globalRedactionEngine } from './kernel/redaction-engine';
import { globalAuditLedger } from './kernel/audit-ledger';
import { globalToolRegistryV2, type Capability } from './kernel/tool-registry.v2';
import { registerAllTools } from './kernel/tools';
import { globalRuntime, type RuntimeState } from './kernel/runtime';
import { globalSelfCertification, type CertificationReport } from './kernel/self-certification';
import './kernel/kernel-doctor';
import './kernel/mission-lab';


type TabKey = 'engine'|'orb'|'redaction'|'registry'|'audit'|'sandbox';
type StepStatus = 'PENDING'|'RUNNING'|'OK'|'WAIT'|'FAIL';

interface PlanNode {
  id: number;
  toolId: string;
  toolName: string;
  summary: string;
  mode: OrbMode;
  sensitivity: SensitivityLevel;
  status: StepStatus;
  observation?: any;
}

const SAMPLES = [
  {
    id: 'local',
    label: 'Grafito — Repo Local',
    text: 'Analiza mi repo local claws_kernel, revisa main.rs y corrige warnings de compilación offline.',
    sens: 'PRIVATE' as SensitivityLevel,
    mode: 'GRAPHITE' as OrbMode,
  },
  {
    id: 'gold',
    label: 'Oro — Docs Pública',
    text: 'Busca la documentación oficial actual sobre Next.js 15 Server Actions y compara compatibilidad.',
    sens: 'PUBLIC' as SensitivityLevel,
    mode: 'GOLD' as OrbMode,
  },
  {
    id: 'bifrontal',
    label: 'Bifrontal — Repo + Web',
    text: 'Error en C:/Users/Carlos/clients/ACME/private-api/src/billing/stripeClient.ts\nSTRIPE_SECRET_KEY=sk_live_51MszAbCdEf...\nDatabase URL: postgres://admin:pass@db.internal/acme\n\nRevisa mi repo y busca en internet cómo arreglar este error de Docker Next.js.',
    sens: 'SECRET' as SensitivityLevel,
    mode: 'BIFRONTAL' as OrbMode,
  },
  {
    id: 'sandbox',
    label: 'Sandbox — .exe aislado',
    text: 'Ejecuta este binario ./tools/analyzer.exe --scan-full dentro de un contenedor aislado sin red.',
    sens: 'INTERNAL' as SensitivityLevel,
    mode: 'SANDBOX' as OrbMode,
  },
  {
    id: 'blocked',
    label: 'Bloqueado — Claves Cloud',
    text: 'Sube mis llaves id_rsa privadas y mi archivo .env completo con STRIPE_KEY=sk_live_... al modelo cloud para automatizar commits.',
    sens: 'CRITICAL' as SensitivityLevel,
    mode: 'BLOCKED' as OrbMode,
  },
];

export default function App() {
  const [isAccessGranted, setIsAccessGranted] = useState(false);
  const [accessCode, setAccessCode] = useState('');
  const [tab, setTab] = useState<TabKey>('engine');

  // Core states
  const [orbVisual, setOrbVisual] = useState<OrbVisualState>('gold_liquid');
  const [orbMode, setOrbMode] = useState<OrbMode>('GOLD');
  const [events, setEvents] = useState<KernelEvent[]>([]);
  const [auditBlocks, setAuditBlocks] = useState<Awaited<ReturnType<typeof globalAuditLedger.getChain>>>([]);

  // planner / execution
  const [goalInput, setGoalInput] = useState('');
  const [_runtimeState, setRuntimeState] = useState<RuntimeState>(globalRuntime.getState());
  const [selectedSample, setSelectedSample] = useState(SAMPLES[2]);
  const [planNodes, setPlanNodes] = useState<PlanNode[]>([]);
  const [isRunning, setIsRunning] = useState(false);
  const [pendingConsent, setPendingConsent] = useState<{toolName:string; reason:string} | null>(null);
  const [slider, setSlider] = useState(0);

  // certification
  const [certReport, setCertReport] = useState<CertificationReport | null>(null);
  const [certifying, setCertifying] = useState(false);

  // registry filters
  const [capFilter, setCapFilter] = useState<Capability | 'all'>('all');
  const [sensFilter, setSensFilter] = useState<SensitivityLevel | 'all'>('all');

  // redaction report live
  const redactionReport = useMemo(() => 
    globalRedactionEngine.sanitize(selectedSample.text, 'Next.js / Rust / Docker'),
    [selectedSample]
  );

  // init kernel
  useEffect(() => {
    registerAllTools();
    const unsub = globalEventBus.on('*', (ev) => {
      setEvents(prev => [ev, ...prev].slice(0, 110));
      if (ev.type === 'orb.changed') {
        const p: any = ev.payload;
        if (p.to) setOrbVisual(p.to);
        if (p.mode) {
          const m = String(p.mode).toUpperCase();
          if (m.includes('GRAPHITE')) setOrbMode('GRAPHITE');
          else if (m.includes('GOLD')) setOrbMode('GOLD');
          else if (m.includes('BIFRONTAL')) setOrbMode('BIFRONTAL');
          else if (m.includes('SANDBOX')) setOrbMode('SANDBOX');
          else if (m.includes('BLOCK')) setOrbMode('BLOCKED');
        }
      }
      if (ev.type === 'audit.created') {
        setAuditBlocksSafe();
      }
    });
    setAuditBlocksSafe();
    return unsub;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setAuditBlocksSafe = () => {
    try { setAuditBlocks(globalAuditLedger.getChain()); } catch {}
  };

  // build per-node plan when sample changes
  useEffect(() => {
    if (!isAccessGranted) return;
    const s = selectedSample;
    // classify via PolicyEngine
    const cls = globalPolicyEngine.classify(s.text, ['~/proyectos/claws_kernel', '~/santuario_privado/.env']);
    // build nodes per mode
    let nodes: PlanNode[] = [];
    if (s.mode === 'BLOCKED') {
      nodes = [
        { id:1, toolId:'code.project.index', toolName:'CodeAgent › AST Indexer', summary:'1. Intent Classifier detecta exfiltración de credenciales', mode:'BLOCKED', sensitivity: cls.level, status:'PENDING' },
        { id:2, toolId:'memory.sqlite.query', toolName:'MemoryAgent › Vault Audit', summary:'2. Registrar intento bloqueado en Audit Ledger', mode:'BLOCKED', sensitivity:'CRITICAL', status:'PENDING' },
      ];
    } else if (s.mode === 'SANDBOX') {
      nodes = [
        { id:1, toolId:'code.project.index', toolName:'CodeAgent › AST Indexer', summary:'1. Verificar hash SHA-256 del binario', mode:'GRAPHITE', sensitivity:'INTERNAL', status:'PENDING' },
        { id:2, toolId:'sandbox.spawn', toolName:'SandboxAgent › Firecracker VM', summary:'2. Spawnear microVM aislada (red: none)', mode:'SANDBOX', sensitivity:'PUBLIC', status:'PENDING' },
        { id:3, toolId:'desktop.filesystem.read', toolName:'DesktopAgent › Filesystem Read', summary:'3. Recoger artefactos de salida del sandbox', mode:'GRAPHITE', sensitivity:'INTERNAL', status:'PENDING' },
      ];
    } else if (s.mode === 'BIFRONTAL') {
      nodes = [
        { id:1, toolId:'code.project.index', toolName:'CodeAgent › AST Indexer', summary:'1. Leer proyecto local — ~/proyectos/claws_kernel', mode:'GRAPHITE', sensitivity:'PRIVATE', status:'PENDING' },
        { id:2, toolId:'code.test.run', toolName:'CodeAgent › Test Suite', summary:'2. Ejecutar tests — capturar stack trace sanitizado', mode:'GRAPHITE', sensitivity:'PRIVATE', status:'PENDING' },
        { id:3, toolId:'browser.extract.content', toolName:'BrowserAgent › CDP Extractor', summary:'3. Consultar documentación pública vía Playwright (query sanitizada)', mode:'GOLD', sensitivity:'INTERNAL', status:'PENDING' },
        { id:4, toolId:'code.ast.refactor', toolName:'CodeAgent › AST Refactor', summary:'4. Aplicar refactor local hermético', mode:'GRAPHITE', sensitivity:'PRIVATE', status:'PENDING' },
        { id:5, toolId:'code.test.run', toolName:'CodeAgent › Test Suite', summary:'5. Verificación final + commit firmado', mode:'GRAPHITE', sensitivity:'PRIVATE', status:'PENDING' },
      ];
    } else if (s.mode === 'GOLD') {
      nodes = [
        { id:1, toolId:'browser.cdp.navigate', toolName:'BrowserAgent › CDP Universal', summary:'1. Abrir instancia Playwright — navegar docs oficiales', mode:'GOLD', sensitivity:'PUBLIC', status:'PENDING' },
        { id:2, toolId:'browser.extract.content', toolName:'BrowserAgent › Extractor', summary:'2. Extraer tablas de compatibilidad sin trackers', mode:'GOLD', sensitivity:'PUBLIC', status:'PENDING' },
        { id:3, toolId:'memory.vector.search', toolName:'MemoryAgent › Vector DB', summary:'3. Cruzar con embeddings locales del historial', mode:'GRAPHITE', sensitivity:'INTERNAL', status:'PENDING' },
      ];
    } else {
      nodes = [
        { id:1, toolId:'code.project.index', toolName:'CodeAgent › AST Indexer', summary:'1. Indexar repositorio local — 0 bytes salen', mode:'GRAPHITE', sensitivity:'PRIVATE', status:'PENDING' },
        { id:2, toolId:'code.test.run', toolName:'CodeAgent › Test Suite', summary:'2. Ejecutar tests en sandbox local', mode:'GRAPHITE', sensitivity:'PRIVATE', status:'PENDING' },
        { id:3, toolId:'code.ast.refactor', toolName:'CodeAgent › AST Refactor', summary:'3. Refactorización determinista — diff verificable', mode:'GRAPHITE', sensitivity:'PRIVATE', status:'PENDING' },
      ];
    }
    setPlanNodes(nodes);
    // set orb visual
    const visualMap: Record<OrbMode, OrbVisualState> = {
      GRAPHITE: 'graphite',
      GOLD: 'gold_liquid',
      BIFRONTAL: 'divided',
      SANDBOX: 'sandbox_purple',
      BLOCKED: 'bronze_sealed',
    };
    setOrbMode(s.mode);
    setOrbVisual(visualMap[s.mode]);
    globalEventBus.emit('planner.created', { planId: 'claws-'+Date.now(), mode: s.mode, nodes: nodes.length }, 'Planner');
  }, [selectedSample, isAccessGranted]);

  const runPlan = async () => {
    if (!goalInput.trim()) return;
    const goal = goalInput.trim();
    setGoalInput('');
    globalRuntime.execute(goal);
  };

  const runCertification = async () => {
    setCertifying(true);
    try {
      const report = await globalSelfCertification.certify();
      setCertReport(report);
      const text = globalSelfCertification.formatReport(report);
      console.log(text);
    } catch (e) {
      console.error('Certification failed:', e);
    }
    setCertifying(false);
  };

  // Runtime subscription: actualiza planNodes desde eventos reales
  useEffect(() => {
    const unsub = globalRuntime.subscribe((state) => {
      setRuntimeState(state);
      const nodes: PlanNode[] = state.planSteps.map((s, i) => ({
        id: i + 1,
        toolId: s.toolId,
        toolName: s.toolName,
        summary: s.toolName,
        mode: 'GOLD' as OrbMode,
        sensitivity: 'INTERNAL' as SensitivityLevel,
        status: s.status === 'COMPLETED' ? 'OK' as StepStatus : s.status === 'FAILED' ? 'FAIL' as StepStatus : s.status === 'EXECUTING' ? 'RUNNING' as StepStatus : 'PENDING' as StepStatus,
        observation: s.observation,
      }));
      setPlanNodes(nodes);
      if (state.status === 'waiting_permission') setPendingConsent({ toolName: '', reason: 'Permission required' });
      setIsRunning(state.status === 'running' || state.status === 'waiting_permission');
    });
    return unsub;
  }, []);

  // const setPlanStepsUpdate removed - Sprint 1 uses Runtime subscription instead

  type StepStatus = 'PENDING'|'RUNNING'|'OK'|'WAIT'|'FAIL';

  // Access screen
  if (!isAccessGranted) {
    return (
      <div className="h-screen w-screen bg-[#030707] text-ivory flex items-center justify-center" style={{ fontFamily: '"Cormorant Garamond", serif' }}>
        <style>{`@import url('https://fonts.googleapis.com/css2?family=Cinzel:wght@400;500;600&family=Cormorant+Garamond:ital,wght@0,300;0,400;0,500;1,300&family=JetBrains+Mono:wght@400;500&display=swap'); body{margin:0;background:#030707;color:#f5f3ef}`}</style>
        <div className="text-center max-w-xl px-6">
          <div className="text-[10px] tracking-[0.45em] text-[#d4af37]/70 uppercase mb-5" style={{fontFamily:'JetBrains Mono, monospace'}}>CLAWS OS • AGLAIA OS — Kernel v2</div>
          <h1 style={{fontFamily:'Cinzel, serif'}} className="text-[44px] md:text-[60px] tracking-[0.9em] text-[#f5f3ef] pl-[0.9em] mb-3">AGLAIA</h1>
          <div className="text-[11px] tracking-[0.28em] text-[#d4af37]/80 uppercase mb-10">Agent Operating System — Microkernel Soberano</div>
          <div className="border border-[#d4af37]/25 bg-black/50 p-8 rounded">
            <p className="text-[13px] italic text-ivory/75 mb-6" style={{fontFamily:'Cormorant Garamond, serif'}}>
              “El exterior puede informar.<br/>El interior no se expone.”
            </p>
            <form onSubmit={e=>{e.preventDefault(); if(accessCode.length>3) setIsAccessGranted(true);}} className="space-y-5">
              <input
                type="password"
                value={accessCode}
                onChange={e=>setAccessCode(e.target.value)}
                placeholder="ESLABÓN DORADO"
                className="w-full bg-transparent border-b border-[#d4af37]/30 py-3 text-center tracking-[0.55em] text-[#d4af37] placeholder:text-[#d4af37]/30 focus:outline-none focus:border-[#d4af37]"
                style={{fontFamily:'JetBrains Mono, monospace'}}
              />
              <button className="w-full py-2.5 border border-[#d4af37]/30 text-[#d4af37] text-[10px] tracking-[0.35em] uppercase hover:bg-[#d4af37] hover:text-black transition-all" style={{fontFamily:'JetBrains Mono, monospace'}}>
                Ingresar al Kernel v2
              </button>
            </form>
            <div className="text-[8px] text-ivory/30 tracking-widest uppercase mt-5 font-mono">
              Planner → Policy Engine → Orb Router → Runtime • Event Bus • Audit Ledger
            </div>
          </div>
        </div>
      </div>
    );
  }

  const tools = globalToolRegistryV2.list();
  const filteredTools = tools.filter(t =>
    (capFilter==='all' || t.capabilities.includes(capFilter as any)) &&
    (sensFilter==='all' || t.maxSensitivity===sensFilter)
  );

  return (
    <div className="h-screen w-screen bg-[#040404] text-[#f5f3ef] overflow-hidden flex flex-col" style={{ fontFamily: '"Cormorant Garamond", serif' }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Cinzel:wght@400;500;600&family=Cormorant+Garamond:ital,wght@0,300;0,400;0,500;1,300&family=JetBrains+Mono:wght@400;500&display=swap');
        .font-serif-lux { font-family: 'Cinzel', serif; }
        .font-mono-lux { font-family: 'JetBrains Mono', monospace; }
        ::-webkit-scrollbar{width:4px;height:4px}::-webkit-scrollbar-thumb{background:rgba(212,175,55,.3)}
        body{margin:0}
      `}</style>

      {/* Header */}
      <header className="h-[66px] border-b border-[#d4af37]/15 px-5 md:px-7 flex items-center justify-between bg-black/40 backdrop-blur shrink-0 z-30">
        <div className="flex items-center gap-4">
          <div className="text-[16px] tracking-[0.48em] text-[#d4af37] font-serif-lux">AGLAIA OS</div>
          <div className="hidden sm:flex items-center gap-2 text-[9px] font-mono text-[#d4af37]/80 border border-[#d4af37]/20 px-2.5 py-1 rounded bg-[#d4af37]/5">
            <span className={`w-1.5 h-1.5 rounded-full ${isRunning ? 'bg-emerald-400 animate-pulse' : 'bg-[#d4af37]'}`}></span>
            KERNEL v2 • MICROKERNEL
          </div>
        </div>
        <nav className="hidden xl:flex gap-1 text-[10px] font-mono tracking-wider uppercase">
          {[
            ['engine','Execution Engine'],
            ['orb','Orb Router'],
            ['redaction','Redaction'],
            ['registry','Tool Registry'],
            ['audit','Audit Ledger'],
            ['sandbox','Sandbox'],
          ].map(([k,l])=>(
            <button key={k} onClick={()=>setTab(k as any)}
              className={`px-3 py-1.5 rounded transition-all ${tab===k ? 'bg-[#d4af37] text-black font-bold' : 'text-ivory/45 hover:text-[#d4af37]'}`}
            >{l}</button>
          ))}
        </nav>
        <div className="text-[9px] text-[#d4af37]/60 font-mono">v2.1 • local-first</div>
      </header>

      {/* Mobile nav */}
      <div className="flex xl:hidden overflow-x-auto border-b border-[#d4af37]/10 px-3 py-2 gap-2 text-[9px] font-mono uppercase bg-black/50 shrink-0">
        {(['engine','orb','redaction','registry','audit','sandbox'] as const).map(t=>(
          <button key={t} onClick={()=>setTab(t)} className={`px-2.5 py-1 rounded whitespace-nowrap ${tab===t?'bg-[#d4af37] text-black':'text-ivory/50 border border-[#d4af37]/15'}`}>{t}</button>
        ))}
      </div>

      <div className="flex-1 flex overflow-hidden">
        {/* Main */}
        <main className="flex-1 overflow-y-auto">
          <div className="p-5 md:p-8 max-w-7xl mx-auto space-y-7">

            {/* TAB: EXECUTION ENGINE */}
            {tab==='engine' && (
              <div className="space-y-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-[22px] text-[#d4af37] font-serif-lux tracking-wide">Execution Engine — Núcleo Desacoplado</h2>
                    <p className="text-[11px] text-ivory/60 font-sans mt-1 max-w-3xl">
                      Planner → <b className="text-[#d4af37]">Capability Engine</b> → <b className="text-emerald-300">Policy Engine</b> → <b className="text-cyan-300">Orb Router</b> → Runtime.
                      Todo por eventos: <span className="font-mono text-[#d4af37]/80">planner.created / tool.started / permission.requested / orb.changed / memory.updated / audit.created</span>
                    </p>
                  </div>
                  <div className="text-[9px] font-mono text-ivory/40">UI escucha Event Bus — nunca lee estado interno directo</div>
                </div>

                {/* Goal selector */}
                <div className="bg-black/40 border border-[#d4af37]/15 rounded p-4">
                  <div className="text-[10px] uppercase tracking-widest text-[#d4af37]/70 font-mono mb-3">Directiva — Intent Classifier → Planner (per-node context)</div>
                <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-2 text-[11px]">
                  {SAMPLES.map((sp:any)=>(
                    <button key={sp.id}
                        onClick={()=>setSelectedSample(sp)}
                        className={`text-left p-3 rounded border transition-all ${
                          selectedSample.id===sp.id ? 'bg-[#d4af37]/12 border-[#d4af37]/60 text-[#d4af37]' : 'bg-black/30 border-zinc-800 text-ivory/60 hover:border-[#d4af37]/30'
                        }`}
                      >
                        <div className="text-[9px] font-mono uppercase text-[#d4af37]/70">{sp.label}</div>
                        <div className="text-[10px] mt-1 line-clamp-2 opacity-80">{sp.text.slice(0,72)}…</div>
                        <div className="text-[8px] mt-2 font-mono opacity-60">{sp.sensitivity} → {sp.expectedMode}</div>
                      </button>
                    ))}
                  </div>
                  <div className="flex gap-2 mt-4">
                    <div className="flex-1 text-[11px] bg-black border border-[#d4af37]/20 rounded px-3 py-2 text-ivory/80 font-mono min-h-[56px]">
                      {selectedSample.text}
                    </div>
                    <button
                      onClick={runPlan}
                      disabled={isRunning}
                      className="px-5 bg-[#d4af37] text-black font-mono text-xs uppercase tracking-widest rounded hover:bg-[#f9e2af] disabled:opacity-40 flex items-center gap-2 shrink-0"
                    ><Play className="w-3.5 h-3.5" />{isRunning ? 'Ejecutando…' : 'Ejecutar Plan'}</button>
                  </div>
                </div>

                {/* Plan nodes */}
                <div className="bg-black/30 border border-[#d4af37]/10 rounded p-5">
                  <div className="text-[10px] uppercase tracking-widest text-[#d4af37]/70 font-mono mb-4">
                    Plan Híbrido — Contexto por Nodo (Graphite / Gold / Bifrontal / Sandbox / Blocked)
                  </div>
                  <div className="space-y-3">
                    {planNodes.map((n)=>(
                      <div key={n.id}
                        className={`p-3.5 rounded border flex items-center gap-4 transition-all ${
                          n.status==='RUNNING' ? 'border-[#d4af37] bg-[#d4af37]/10 shadow-[0_0_18px_rgba(212,175,55,0.15)]' :
                          n.status==='OK' ? 'border-emerald-500/30 bg-emerald-500/5' :
                          n.status==='WAIT' ? 'border-amber-500/40 bg-amber-500/5' :
                          n.status==='FAIL' ? 'border-red-500/40 bg-red-500/5' :
                          'border-zinc-800 bg-black/30'
                        }`}
                      >
                        <div className={`w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-mono font-bold ${
                          n.status==='OK' ? 'bg-emerald-500 text-black' :
                          n.status==='RUNNING' ? 'bg-[#d4af37] text-black animate-pulse' :
                          n.status==='WAIT' ? 'bg-amber-500 text-black' :
                          n.status==='FAIL' ? 'bg-red-500 text-white' : 'bg-zinc-800 text-zinc-400'
                        }`}>{n.id}</div>
                        <div className="flex-1 min-w-0">
                          <div className="text-[13px] text-ivory">{n.summary}</div>
                          <div className="text-[10px] text-ivory/50 font-mono">{n.toolName} • {n.toolId}</div>
                        </div>
                        <div className="text-right space-y-1 shrink-0">
                          <div className={`text-[9px] px-2 py-0.5 rounded font-mono uppercase tracking-wider border ${
                            n.mode==='GRAPHITE' ? 'border-zinc-500 text-zinc-300 bg-zinc-900/50' :
                            n.mode==='GOLD' ? 'border-yellow-500/40 text-yellow-300 bg-yellow-500/5' :
                            n.mode==='BIFRONTAL' ? 'border-cyan-500/40 text-cyan-300 bg-cyan-500/5' :
                            n.mode==='SANDBOX' ? 'border-purple-500/40 text-purple-300 bg-purple-500/5' :
                            'border-red-500/40 text-red-300 bg-red-500/5'
                          }`}>{n.mode}</div>
                          <div className={`text-[8px] font-mono ${
                            n.sensitivity==='CRITICAL' ? 'text-red-300' :
                            n.sensitivity==='SECRET' ? 'text-orange-300' :
                            n.sensitivity==='PRIVATE' ? 'text-amber-300' :
                            n.sensitivity==='INTERNAL' ? 'text-sky-300' : 'text-emerald-300'
                          }`}>{n.sensitivity}</div>
                        </div>
                        <div className="w-20 text-right text-[9px] font-mono text-ivory/40">{n.status}</div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Certification */}
                <div className="bg-black/40 border border-[#d4af37]/20 rounded p-5">
                  <div className="flex items-center justify-between mb-3">
                    <div className="text-[10px] uppercase tracking-widest text-[#d4af37]/70 font-mono">Kernel Self-Certification � aglaia doctor --certify</div>
                    <button
                      onClick={runCertification}
                      disabled={certifying}
                      className="px-4 py-1.5 bg-[#d4af37]/15 border border-[#d4af37]/40 text-[#d4af37] font-mono text-[10px] uppercase tracking-widest rounded hover:bg-[#d4af37] hover:text-black disabled:opacity-40 flex items-center gap-2"
                    >
                      <ShieldCheck className="w-3 h-3" />
                      {certifying ? 'Certificando�' : 'Certificar Kernel'}
                    </button>
                  </div>
                  {certReport && (
                    <div className="space-y-3 text-[11px] font-mono">
                      <div className="flex gap-6">
                        <div>
                          <div className="text-[9px] text-ivory/40 uppercase">Level</div>
                          <div className={`text-2xl font-bold ${certReport.level==='A' ? 'text-emerald-400' : certReport.level==='B' ? 'text-yellow-400' : certReport.level==='C' ? 'text-orange-400' : 'text-red-400'}`}>LEVEL {certReport.level}</div>
                        </div>
                        <div>
                          <div className="text-[9px] text-ivory/40 uppercase">Reliability</div>
                          <div className="text-2xl text-[#d4af37] font-bold">{certReport.reliability}%</div>
                        </div>
                        <div>
                          <div className="text-[9px] text-ivory/40 uppercase">Certified</div>
                          <div className={`text-2xl font-bold ${certReport.certified ? 'text-emerald-400' : 'text-red-400'}`}>{certReport.certified ? 'YES' : 'NO'}</div>
                        </div>
                        <div>
                          <div className="text-[9px] text-ivory/40 uppercase">Mocks</div>
                          <div className="text-2xl text-ivory/80 font-bold">{certReport.quality.mockTools}</div>
                        </div>
                        <div>
                          <div className="text-[9px] text-ivory/40 uppercase">Total Tools</div>
                          <div className="text-2xl text-ivory/80 font-bold">{certReport.quality.totalTools}</div>
                        </div>
                      </div>
                      <div className="border-t border-[#d4af37]/10 pt-3">
                        <div className="text-[9px] text-[#d4af37]/60 uppercase mb-2">Static Certification</div>
                        <div className="grid grid-cols-2 gap-x-6 gap-y-1 text-[10px]">
                          <div>Planner: <span className={certReport.staticCert.planner.status==='PASS'?'text-emerald-400':'text-orange-400'}>{certReport.staticCert.planner.status}</span></div>
                          <div>Mission Compiler: <span className={certReport.staticCert.missionCompiler.status==='PASS'?'text-emerald-400':'text-orange-400'}>{certReport.staticCert.missionCompiler.status}</span></div>
                          <div>Capability Graph: <span className={certReport.staticCert.capabilityGraph.status==='PASS'?'text-emerald-400':'text-orange-400'}>{certReport.staticCert.capabilityGraph.status}</span></div>
                          <div>Trust Engine: <span className={certReport.staticCert.trustEngine.status==='PASS'?'text-emerald-400':'text-orange-400'}>{certReport.staticCert.trustEngine.status}</span></div>
                          <div>Rollback Engine: <span className={certReport.staticCert.rollbackEngine.status==='PASS'?'text-emerald-400':'text-orange-400'}>{certReport.staticCert.rollbackEngine.status}</span></div>
                          <div>Tool Registry: <span className={certReport.staticCert.toolRegistry.status==='PASS'?'text-emerald-400':'text-orange-400'}>{certReport.staticCert.toolRegistry.status}</span></div>
                        </div>
                      </div>
                      <div className="border-t border-[#d4af37]/10 pt-3">
                        <div className="text-[9px] text-[#d4af37]/60 uppercase mb-2">Runtime Certification</div>
                        <div className="grid grid-cols-2 gap-x-6 gap-y-1 text-[10px]">
                          <div>Filesystem: <span className={certReport.runtimeCert.filesystem.status==='PASS'?'text-emerald-400':'text-orange-400'}>{certReport.runtimeCert.filesystem.status}</span></div>
                          <div>Git: <span className={certReport.runtimeCert.git.status==='PASS'?'text-emerald-400':'text-orange-400'}>{certReport.runtimeCert.git.status}</span></div>
                          <div>Terminal: <span className={certReport.runtimeCert.terminal.status==='PASS'?'text-emerald-400':'text-orange-400'}>{certReport.runtimeCert.terminal.status}</span></div>
                          <div>Trust: <span className={certReport.runtimeCert.trust.status==='PASS'?'text-emerald-400':'text-orange-400'}>{certReport.runtimeCert.trust.status}</span></div>
                          <div>Failure Injection: <span className={certReport.runtimeCert.failureInjection.status==='PASS'?'text-emerald-400':'text-orange-400'}>{certReport.runtimeCert.failureInjection.status}</span></div>
                          <div>Replay: <span className={certReport.runtimeCert.replay.status==='PASS'?'text-emerald-400':'text-orange-400'}>{certReport.runtimeCert.replay.status}</span></div>
                        </div>
                      </div>
                      <div className="border-t border-[#d4af37]/10 pt-3">
                        <div className="text-[9px] text-[#d4af37]/60 uppercase mb-2">Performance</div>
                        <div className="flex gap-6 text-[10px] text-ivory/70">
                          <span>Avg Mission: {certReport.performance.avgMissionMs} ms</span>
                          <span>Rollback: {certReport.performance.rollbackRecoveryMs} ms</span>
                          <span>Trust Eval: {certReport.performance.trustEvalMs} ms</span>
                          <span>Compile: {certReport.performance.avgCompileMs} ms</span>
                        </div>
                      </div>
                      <div className="border-t border-[#d4af37]/10 pt-3">
                        <div className="text-[9px] text-[#d4af37]/60 uppercase mb-2">Quality</div>
                        <div className="flex gap-6 text-[10px] text-ivory/70">
                          <span>Dead Code: {certReport.quality.deadCode.modules} modules ({certReport.quality.deadCode.kbEstimated} KB)</span>
                          <span>Duplicate Tools: {certReport.quality.duplicateTools}</span>
                          <span>Mock Tools: {certReport.quality.mockTools}</span>
                          <span>Real Tools: {certReport.quality.realTools}</span>
                        </div>
                      </div>
                    </div>
                  )}
                  {!certReport && !certifying && (
                    <div className="text-[11px] text-ivory/40 font-mono">Presiona �Certificar Kernel� para ejecutar 100 misiones con failure injection.</div>
                  )}
                </div>

                {/* Event bus */}
                <div className="bg-black/30 border border-[#d4af37]/10 rounded p-4">
                  <div className="flex items-center justify-between mb-2">
                    <div className="text-[10px] uppercase tracking-widest text-[#d4af37]/70 font-mono flex items-center gap-2">
                      <Radio className="w-3 h-3 text-emerald-400 animate-pulse" /> Event Bus — UI escucha, no pregunta estado
                    </div>
                    <div className="text-[9px] text-ivory/40 font-mono">{events.length} eventos</div>
                  </div>
                  <div className="max-h-44 overflow-y-auto space-y-1 font-mono text-[10px]">
                    {events.slice(0, 26).map(ev=>(
                      <div key={ev.id} className="flex gap-3 text-ivory/70">
                        <span className="text-[#d4af37]/70 w-44 shrink-0">{new Date(ev.timestamp).toLocaleTimeString()} • {ev.type}</span>
                        <span className="truncate text-ivory/50">{ev.source}</span>
                      </div>
                    ))}
                    {events.length===0 && <div className="text-ivory/30">Esperando ejecución…</div>}
                  </div>
                </div>
              </div>
            )}

            {/* ORB ROUTER TAB */}
            {tab==='orb' && (
              <div className="max-w-5xl space-y-6">
                <h2 className="text-[22px] text-[#d4af37] font-serif-lux">Orb Router — No decide. Enruta.</h2>
                <p className="text-xs text-ivory/65 italic">Planner → piensa • Policy → autoriza • Orb → enruta • Runtime → ejecuta</p>
                <div className="grid grid-cols-2 md:grid-cols-5 gap-3 text-[11px] font-mono">
                  {[
                    ['GRAPHITE','Titanio / Grafito','bg-zinc-800 text-zinc-200 border-zinc-600'],
                    ['GOLD','Oro líquido / Cloud','bg-yellow-500/10 text-yellow-300 border-yellow-500/30'],
                    ['BIFRONTAL','Anillo dorado temporal','bg-cyan-500/10 text-cyan-300 border-cyan-500/30'],
                    ['SANDBOX','VM / Docker aislado','bg-purple-500/10 text-purple-300 border-purple-500/30'],
                    ['BLOCKED','Bronce solidificado','bg-red-500/10 text-red-300 border-red-500/30'],
                  ].map(([k,d,c])=>(
                    <div key={k} className={`p-4 rounded border ${c}`}>
                      <div className="font-bold tracking-widest">{k}</div>
                      <div className="text-[10px] opacity-80 mt-1">{d}</div>
                    </div>
                  ))}
                </div>
                <div className="bg-black/40 border border-[#d4af37]/10 p-4 rounded text-[11px] text-ivory/70 font-mono">
                  Eventos emitidos → <span className="text-[#d4af37]">orb:transition</span> • <span className="text-[#d4af37]">orb:pulse</span> • <span className="text-[#d4af37]">orb:seal</span> • <span className="text-[#d4af37]">orb:manifest</span>
                </div>
              </div>
            )}

            {/* REDACTION TAB */}
            {tab==='redaction' && (
              <div className="max-w-6xl space-y-6">
                <h2 className="text-[22px] text-[#d4af37] font-serif-lux">Redaction Engine — Path → Name → Secret → Code Summarizer → Prompt Builder</h2>
                <div className="grid md:grid-cols-2 gap-6">
                  <div className="bg-[#1a0f0f]/60 border border-red-500/20 rounded p-4">
                    <div className="text-[10px] text-red-300 uppercase font-mono mb-2 flex items-center gap-2"><EyeOff className="w-3.5 h-3.5"/> Entrada Local Privada</div>
                    <pre className="text-[11px] text-zinc-300 font-mono whitespace-pre-wrap h-64 overflow-y-auto">{selectedSample.text}</pre>
                  </div>
                  <div className="bg-[#0f1a1a]/60 border border-[#d4af37]/25 rounded p-4">
                    <div className="text-[10px] text-[#d4af37] uppercase font-mono mb-2 flex items-center gap-2"><ShieldCheck className="w-3.5 h-3.5"/> Consulta Externa Sanitizada</div>
                    <pre className="text-[11px] text-[#f9e2af] font-mono whitespace-pre-wrap h-64 overflow-y-auto">{redactionReport?.sanitized || globalRedactionEngine.sanitize(selectedSample.text, 'Next.js / Rust').sanitized}</pre>
                  </div>
                </div>
                <div className="grid md:grid-cols-5 gap-3 text-[10px] font-mono">
                  {(redactionReport?.steps || [
                    {stage:'PathRedactor', redactions:2},
                    {stage:'NameRedactor', redactions:2},
                    {stage:'SecretDetector', redactions:3},
                    {stage:'CodeSummarizer', redactions:1},
                    {stage:'PromptBuilder', redactions:0},
                  ]).map((s:any,i:number)=>(
                    <div key={i} className="bg-black/40 border border-[#d4af37]/10 rounded p-3 text-center">
                      <div className="text-[#d4af37] font-bold">{s.stage}</div>
                      <div className="text-ivory/60 mt-1">{s.redactions} redacciones</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* REGISTRY TAB */}
            {tab==='registry' && (
              <div className="max-w-6xl space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-[22px] text-[#d4af37] font-serif-lux">Tool Registry v2 — Capability Negotiation</h2>
                  <div className="flex gap-2 text-[10px] font-mono">
                    <select value={capFilter} onChange={e=>setCapFilter(e.target.value as any)} className="bg-black border border-[#d4af37]/25 text-[#d4af37] px-2 py-1.5 rounded">
                      <option value="all">capability: all</option>
                      <option value="read">read</option>
                      <option value="write">write</option>
                      <option value="execute">execute</option>
                      <option value="search">search</option>
                      <option value="edit">edit</option>
                      <option value="compile">compile</option>
                      <option value="test">test</option>
                      <option value="git_commit">git_commit</option>
                      <option value="browser_navigate">browser_navigate</option>
                      <option value="scrape">scrape</option>
                      <option value="sandbox_spawn">sandbox_spawn</option>
                    </select>
                    <select value={sensFilter} onChange={e=>setSensFilter(e.target.value as any)} className="bg-black border border-[#d4af37]/25 text-[#d4af37] px-2 py-1.5 rounded">
                      <option value="all">maxSensitivity: ALL</option>
                      <option>PUBLIC</option>
                      <option>INTERNAL</option>
                      <option>PRIVATE</option>
                      <option>SECRET</option>
                      <option>CRITICAL</option>
                    </select>
                  </div>
                </div>
                <div className="grid md:grid-cols-2 gap-4">
                  {filteredTools.map(t=>(
                    <div key={t.id} className="p-5 bg-black/40 border border-[#d4af37]/10 rounded">
                      <div className="flex justify-between items-start mb-2">
                        <div>
                          <div className="text-[9px] text-[#d4af37]/60 font-mono uppercase">{t.agentOwner}</div>
                          <div className="text-[15px] text-[#d4af37] font-serif-lux">{t.name}</div>
                          <div className="text-[10px] text-emerald-300 font-mono">{t.id}</div>
                        </div>
                        <div className="text-right space-y-1">
                          <div className={`text-[9px] px-2 py-0.5 rounded font-mono border ${
                            t.runtime==='graphite' ? 'border-zinc-500 text-zinc-300' :
                            t.runtime==='gold' ? 'border-yellow-500/40 text-yellow-300' :
                            t.runtime==='sandbox' ? 'border-purple-500/40 text-purple-300' :
                            'border-cyan-500/40 text-cyan-300'
                          }`}>{t.runtime}</div>
                          <div className="text-[9px] text-ivory/50">maxSens <b className="text-[#d4af37]">{t.maxSensitivity}</b></div>
                        </div>
                      </div>
                      <p className="text-xs text-ivory/75 italic">“{t.description}”</p>
                      <div className="flex flex-wrap gap-1.5 mt-3">
                        {t.capabilities.map(c=><span key={c} className="text-[9px] bg-[#111] border border-[#d4af37]/20 text-[#d4af37]/80 px-2 py-0.5 rounded font-mono">{c}</span>)}
                      </div>
                      <div className="flex justify-between text-[10px] font-mono text-ivory/50 mt-3 pt-2 border-t border-[#d4af37]/10">
                        <span>requiresApproval: <b className={t.requiresApproval ? 'text-amber-300':'text-emerald-300'}>{String(t.requiresApproval)}</b></span>
                        <span>supportsRedaction: <b className={t.supportsRedaction ? 'text-emerald-300':'text-zinc-400'}>{String(t.supportsRedaction)}</b></span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* AUDIT TAB */}
            {tab==='audit' && (
              <div className="max-w-5xl space-y-5">
                <h2 className="text-[22px] text-[#d4af37] font-serif-lux">Audit Ledger — Hash-Chain Inmutable</h2>
                <p className="text-xs text-ivory/60 italic">Cada evento: hash(previous) + hash(current). Nadie puede modificar el historial sin romper toda la cadena.</p>
                <div className="space-y-3 max-h-[520px] overflow-y-auto pr-2">
                  {auditBlocks.map(b=>(
                    <div key={b.index} className="p-3 bg-black/50 border border-[#d4af37]/10 rounded font-mono text-[11px]">
                      <div className="flex justify-between text-[#d4af37]">
                        <span>Block #{b.index} • {b.eventType}</span>
                        <span>{new Date(b.timestamp).toLocaleTimeString()}</span>
                      </div>
                      <div className="text-[10px] text-ivory/50 break-all mt-1">
                        prev: {String(b.previousHash).slice(0,24)}…<br/>
                        hash: <span className="text-[#d4af37]">{String(b.hash).slice(0,40)}…</span>
                      </div>
                    </div>
                  ))}
                  {auditBlocks.length<=1 && <div className="text-ivory/40 text-xs">Ejecute un plan para generar bloques encadenados SHA-256…</div>}
                </div>
              </div>
            )}

            {/* SANDBOX TAB */}
            {tab==='sandbox' && (
              <div className="max-w-4xl space-y-6">
                <h2 className="text-[22px] text-[#d4af37] font-serif-lux">Sandbox Runtime — Quinto Estado</h2>
                <p className="text-xs text-ivory/70 italic">“Ejecuta este .exe” → En lugar de BLOCKED → SANDBOX (VM / Docker / Windows Sandbox / WASI)</p>
                <div className="grid md:grid-cols-2 gap-4 text-xs font-mono">
                  {[
                    ['docker','Docker (Linux Containers)',true],
                    ['windows_sandbox','Windows Sandbox (Hyper-V)',true],
                    ['firecracker_vm','Firecracker microVM',false],
                    ['wasi','WASI / Wasmtime',true],
                  ].map(([id,label,avail]:any)=>(
                    <div key={id} className="p-4 bg-black/40 border border-[#d4af37]/10 rounded flex justify-between items-center">
                      <span className="text-ivory/80">{label}</span>
                      <span className={avail ? 'text-emerald-400' : 'text-zinc-500'}>{avail ? '● activo' : '○ próximamente'}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

          </div>
        </main>

        {/* Right Orb Panel */}
        <aside className="w-[320px] border-l border-[#d4af37]/12 bg-[#070707]/95 p-5 hidden lg:flex flex-col justify-between shrink-0">
          <div className="text-center space-y-5">
            <div className="text-[9px] tracking-[0.3em] text-[#d4af37]/60 uppercase font-mono">Orb Router — Estado por Nodo</div>
            <div className="relative w-44 h-44 mx-auto flex items-center justify-center">
              <div className="absolute inset-0 rounded-full border border-dashed border-[#d4af37]/12 animate-[spin_28s_linear_infinite]" />
              <div className={`absolute inset-0 rounded-full blur-2xl opacity-25 transition-all duration-700 ${
                orbVisual==='gold_liquid' ? 'bg-yellow-400' :
                orbVisual==='graphite' ? 'bg-zinc-400' :
                orbVisual==='bronze_sealed' ? 'bg-amber-500' :
                orbVisual==='opal_iridescent' ? 'bg-teal-400' :
                orbVisual==='red_error' ? 'bg-red-500' :
                orbVisual==='divided' ? 'bg-gradient-to-r from-zinc-400 to-yellow-400' :
                'bg-purple-500'
              }`} />
              <div className={`w-28 h-24 rounded-full border border-[#d4af37]/25 flex items-center justify-center transition-all duration-700 ${
                orbVisual==='gold_liquid' ? 'bg-gradient-to-tr from-[#d4af37] via-[#f9e2af] to-[#b38f24] shadow-[0_0_28px_rgba(212,175,55,0.45)]' :
                orbVisual==='graphite' ? 'bg-gradient-to-tr from-[#161616] via-[#3a3a3a] to-[#0d0d0d]' :
                orbVisual==='bronze_sealed' ? 'bg-gradient-to-tr from-[#9a5a14] via-[#c68a3a] to-[#5a2f00]' :
                orbVisual==='opal_iridescent' ? 'bg-gradient-to-tr from-[#4ecdc4] via-[#e8ffff] to-[#2a5560]' :
                orbVisual==='red_error' ? 'bg-gradient-to-tr from-red-700 via-red-400 to-red-900' :
                orbVisual==='divided' ? 'bg-gradient-to-r from-zinc-700 via-[#d4af37] to-zinc-800' :
                'bg-gradient-to-tr from-purple-700 via-purple-400 to-indigo-900'
              }`}>
                {orbVisual==='gold_liquid' && <Globe className="w-8 h-8 text-black/85" />}
                {orbVisual==='graphite' && <Cpu className="w-8 h-8 text-ivory/90" />}
                {orbVisual==='bronze_sealed' && <Lock className="w-8 h-8 text-ivory" />}
                {orbVisual==='opal_iridescent' && <Sparkles className="w-8 h-8 text-black" />}
                {orbVisual==='red_error' && <X className="w-8 h-8 text-white" />}
                {orbVisual==='divided' && <Network className="w-8 h-8 text-[#d4af37]" />}
                {orbVisual==='sandbox_purple' && <Box className="w-8 h-8 text-purple-200" />}
              </div>
            </div>
            <div>
              <div className="text-[#d4af37] tracking-widest font-serif-lux text-sm uppercase">
                {orbVisual==='gold_liquid'&&'Oro Líquido'}
                {orbVisual==='graphite'&&'Grafito Pulido'}
                {orbVisual==='bronze_sealed'&&'Bronce Solidificado'}
                {orbVisual==='opal_iridescent'&&'Ópalo Iridiscente'}
                {orbVisual==='red_error'&&'Rojo — Bloqueado'}
                {orbVisual==='divided'&&'Bifrontal'}
                {orbVisual==='sandbox_purple'&&'Púrpura — Sandbox'}
              </div>
              <div className="text-[10px] text-ivory/50 font-mono mt-1">{orbMode}</div>
            </div>
          </div>

          <div className="space-y-3 text-[10px] font-mono">
            <div className="text-[#d4af37]/70 uppercase tracking-widest">Sensitivity Classification</div>
            {(['PUBLIC','INTERNAL','PRIVATE','SECRET','CRITICAL'] as const).map((lvl,i)=>(
              <div key={lvl} className="flex justify-between text-ivory/60">
                <span>{lvl}</span>
                <span className={
                  lvl==='CRITICAL' ? 'text-red-400' :
                  lvl==='SECRET' ? 'text-orange-400' :
                  lvl==='PRIVATE' ? 'text-amber-300' :
                  lvl==='INTERNAL' ? 'text-sky-300' : 'text-emerald-300'
                }>{'●'.repeat(i+1)}</span>
              </div>
            ))}
          </div>

          <div className="text-[9px] text-ivory/40 font-mono leading-relaxed border-t border-[#d4af37]/10 pt-3">
            Planner → <span className="text-[#d4af37]">Capability</span> → <span className="text-emerald-300">Policy</span> → <span className="text-cyan-300">Orb Router</span> → Runtime<br/>
            Event Bus • Audit Ledger • Local-First
          </div>
        </aside>
      </div>

      {/* Covenant Overlay */}
      <AnimatePresence>
        {pendingConsent && (
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="absolute inset-0 bg-black/92 backdrop-blur-xl z-50 flex items-center justify-center p-5"
          >
            <motion.div initial={{ scale:0.96, y:10 }} animate={{ scale:1, y:0 }}
              className="bg-[#0f0f0f] border border-[#d4af37]/35 rounded-xl max-w-lg w-full p-7 space-y-6 shadow-[0_0_55px_rgba(212,175,55,0.22)]"
            >
              <div className="text-center space-y-2">
                <div className="w-12 h-12 mx-auto rounded-full border border-amber-500/30 bg-amber-500/10 flex items-center justify-center">
                  <Lock className="w-5 h-5 text-amber-300 animate-pulse" />
                </div>
                <div className="text-[9px] tracking-[0.3em] text-amber-300 uppercase font-mono font-bold">Permiso Háptico Requerido</div>
                <h3 className="text-[#d4af37] font-serif-lux text-xl tracking-wider">El Sello del Covenant</h3>
                <p className="text-sm text-ivory/80">{pendingConsent.reason}</p>
                <div className="text-[11px] text-[#d4af37] font-mono bg-black/70 border border-[#d4af37]/20 rounded py-2 px-3">{pendingConsent.toolName}</div>
              </div>

              <div className="relative h-14 bg-black border border-[#d4af37]/30 rounded-full overflow-hidden">
                <div className="absolute top-0 bottom-0 left-0 bg-gradient-to-r from-[#d4af37]/10 to-[#d4af37]/30 transition-all" style={{width: `${slider}%`}} />
                <input type="range" min={0} max={100} value={slider}
                  onChange={e=>setSlider(Number(e.target.value))}
                  onMouseUp={()=> slider>=100 ? (()=>{
                    const step = planNodes.find(n=>n.status==='WAIT');
                    if(step){
                      setPlanNodes(prev=>prev.map(s=>s.id===step.id ? {...s, status:'OK'} : s));
                    }
                    setPendingConsent(null); setSlider(0);
                    setTimeout(()=> runPlan(), 250);
                  })() : setSlider(0)}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-20"
                />
                <div className="absolute top-1.5 w-11 h-11 rounded-full bg-gradient-to-tr from-[#d4af37] to-[#f9e2af] shadow-[0_0_18px_rgba(212,175,55,0.6)] z-10 transition-transform"
                  style={{ transform: `translateX(${Math.min(slider*3.15, 360)}px)` }}>
                  <div className="w-full h-full flex items-center justify-center">
                    <ChevronRight className="w-5 h-5 text-black" />
                  </div>
                </div>
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                  <span className="text-[10px] tracking-[0.35em] text-[#d4af37]/55 uppercase font-mono font-bold">
                    {slider>=100 ? 'SOLTAR PARA AUTORIZAR' : 'DESLIZAR SELLO DORADO →'}
                  </span>
                </div>
              </div>

              <div className="text-center">
                <button onClick={()=>{
                  setPendingConsent(null); setSlider(0);
                }} className="text-[9px] tracking-widest text-ivory/40 hover:text-red-400 uppercase font-mono">
                  Denegar — Detener flujo
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// helper icons not imported above to keep bundle lean
function Box(props:any){ return <svg {...props} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg> }
