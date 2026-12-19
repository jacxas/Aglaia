import { useState } from 'react';
import {
  Bot, Brain, Code2, ExternalLink, FileDown, Loader2, Minus, Palette, Plus, Search,
  Sparkles, Type, Wand2,
} from 'lucide-react';
import { Card, EmptyState, SectionTitle, classNames, downloadFile } from '../ui';
import {
  buildEvolutionReport, captureStructure, diffStructures, fetchCdx,
  type CdxSnapshot, type ExtractedStructure, type StructureDiff,
} from '../engine/snapshot';

type AIState = {
  a: ExtractedStructure;
  b: ExtractedStructure;
  diff: StructureDiff;
  report: string[];
};

async function captureClosest(url: string, year: string): Promise<ExtractedStructure> {
  const list = await fetchCdx(url, year, year, 12, 'timestamp:6');
  if (!list.length) {
    // fallback: busca el snapshot mas cercano sin filtro de anio
    const any = await fetchCdx(url, undefined, year, 8, 'timestamp:8');
    if (!any.length) throw new Error(`Sin snapshots para ${url} cerca de ${year}.`);
    return captureStructure(any[any.length - 1]);
  }
  // toma el snapshot del medio del anio para mayor estabilidad
  const chosen: CdxSnapshot = list[Math.floor(list.length / 2)];
  return captureStructure(chosen);
}

export function ArchiveAIView() {
  const [url, setUrl] = useState('apple.com');
  const [yearA, setYearA] = useState('2002');
  const [yearB, setYearB] = useState('2024');
  const [loading, setLoading] = useState(false);
  const [phase, setPhase] = useState('');
  const [error, setError] = useState('');
  const [state, setState] = useState<AIState | null>(null);

  async function analyze() {
    if (!url.trim()) return;
    setLoading(true);
    setError('');
    setState(null);
    try {
      setPhase(`Capturando ${url} en ${yearA}...`);
      const a = await captureClosest(url, yearA);
      setPhase(`Capturando ${url} en ${yearB}...`);
      const b = await captureClosest(url, yearB);
      setPhase('Parseando DOM y generando diff...');
      const diff = diffStructures(a, b);
      const report = buildEvolutionReport(a, b, diff);
      setState({ a, b, diff, report });
      setPhase('');
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : 'No fue posible completar el analisis. Wayback o CORS pueden estar limitando la captura; reintenta o cambia de dominio/anio.');
    } finally {
      setLoading(false);
    }
  }

  function exportReport() {
    if (!state) return;
    const payload = {
      url,
      generatedAt: new Date().toISOString(),
      snapshotA: state.a,
      snapshotB: state.b,
      diff: state.diff,
      narrative: state.report,
    };
    downloadFile(`${url.replace(/[^a-z0-9]/gi, '_')}_evolution.json`, JSON.stringify(payload, null, 2), 'application/json');
  }

  return (
    <div className="space-y-6">
      <Card className="relative overflow-hidden bg-gradient-to-br from-indigo-950 via-slate-950 to-violet-950 text-white">
        <div className="absolute -right-20 top-0 h-72 w-72 rounded-full bg-cyan-400/20 blur-3xl" />
        <div className="grid gap-8 lg:grid-cols-[0.9fr_1.1fr]">
          <div>
            <SectionTitle icon={Brain} title="Archive AI — Intelligence Layer" description="Pipeline real: CDX -> Snapshot HTML -> DOM Parser -> Visual Diff -> Reporte." />
            <p className="text-sm leading-7 text-slate-300">No son mockups. Esta vista descarga el HTML archivado real de dos epocas, lo parsea con DOMParser y deriva los cambios de branding, UX, tecnologia y SEO directamente del documento.</p>
            <div className="mt-5 grid grid-cols-2 gap-2 text-xs font-bold text-slate-300">
              {['CDX API', 'Snapshot Fetcher', 'DOM Parser', 'Visual Extractor', 'Diff Engine', 'Evolution Report'].map((step, index) => (
                <div key={step} className="flex items-center gap-2 rounded-2xl border border-white/10 bg-white/5 px-3 py-2">
                  <span className="grid h-5 w-5 place-items-center rounded-full bg-cyan-300 text-[10px] font-black text-slate-950">{index + 1}</span>
                  {step}
                </div>
              ))}
            </div>
          </div>
          <div className="rounded-[1.5rem] border border-white/10 bg-white/10 p-4">
            <p className="text-xs font-black uppercase tracking-[0.22em] text-cyan-300">Configuracion</p>
            <div className="mt-4 grid gap-3 md:grid-cols-[1fr_0.35fr_0.35fr]">
              <label className="block"><span className="text-xs font-bold uppercase tracking-[0.2em] text-slate-400">URL</span><input value={url} onChange={(event) => setUrl(event.target.value)} className="mt-2 w-full rounded-2xl bg-white px-3 py-3 text-sm font-bold text-slate-950 outline-none" placeholder="apple.com" /></label>
              <label className="block"><span className="text-xs font-bold uppercase tracking-[0.2em] text-slate-400">Ano A</span><input value={yearA} onChange={(event) => setYearA(event.target.value)} className="mt-2 w-full rounded-2xl bg-white px-3 py-3 text-sm font-bold text-slate-950 outline-none" /></label>
              <label className="block"><span className="text-xs font-bold uppercase tracking-[0.2em] text-slate-400">Ano B</span><input value={yearB} onChange={(event) => setYearB(event.target.value)} className="mt-2 w-full rounded-2xl bg-white px-3 py-3 text-sm font-bold text-slate-950 outline-none" /></label>
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-2">{['apple.com', 'nike.com', 'amazon.com', 'bbc.com', 'github.com'].map((example) => <button key={example} onClick={() => setUrl(example)} className="rounded-full border border-white/10 px-3 py-1.5 text-xs font-bold text-slate-300 transition hover:border-cyan-300 hover:text-white">{example}</button>)}</div>
              <button onClick={analyze} disabled={loading} className="inline-flex items-center gap-2 rounded-2xl bg-cyan-300 px-5 py-3 text-sm font-black text-slate-950 transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-60">{loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />} Analyze Evolution</button>
            </div>
            {loading && phase && <p className="mt-3 flex items-center gap-2 text-xs font-bold text-cyan-200"><Search className="h-3.5 w-3.5 animate-pulse" /> {phase}</p>}
          </div>
        </div>
      </Card>

      {error && <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm font-semibold text-amber-800">{error}</div>}

      {!state && !loading && <EmptyState title="Sin analisis todavia" description="Captura un dominio en dos anos. Archive AI descarga el HTML archivado real y deriva la evolucion desde el DOM." />}

      {state && (
        <div className="space-y-6">
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <MetricCard icon={Code2} tone="bg-violet-600" label="Complejidad DOM" value={`${state.diff.deltas.domComplexityPct >= 0 ? '+' : ''}${state.diff.deltas.domComplexityPct}%`} helper={`${state.a.domNodes} -> ${state.b.domNodes} nodos`} />
            <MetricCard icon={Bot} tone="bg-fuchsia-600" label="Scripts" value={`${state.diff.deltas.scripts >= 0 ? '+' : ''}${state.diff.deltas.scripts}`} helper={`${state.a.scripts} -> ${state.b.scripts}`} />
            <MetricCard icon={Sparkles} tone="bg-emerald-600" label="Cambios totales" value={`${state.diff.navAdded.length + state.diff.navRemoved.length + state.diff.ctasAdded.length + state.diff.ctasRemoved.length + state.diff.techAdded.length + state.diff.techRemoved.length}`} helper="Nav + CTAs + tech" />
            <MetricCard icon={FileDown} tone="bg-blue-600" label="Peso HTML" value={`${(state.b.htmlBytes / 1024).toFixed(0)} KB`} helper={`antes ${(state.a.htmlBytes / 1024).toFixed(0)} KB`} />
          </div>

          <Card>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <SectionTitle icon={Brain} title={`Dossier real: ${state.a.url}`} description={`Derivado del HTML archivado en ${state.a.timestamp.slice(0, 4)} y ${state.b.timestamp.slice(0, 4)}.`} />
              <button onClick={exportReport} className="inline-flex items-center gap-2 rounded-2xl bg-slate-950 px-4 py-2 text-sm font-black text-white transition hover:bg-cyan-600"><FileDown className="h-4 w-4" /> Exportar JSON</button>
            </div>
            <ul className="space-y-2">
              {state.report.map((line, index) => (
                <li key={index} className="rounded-2xl border border-slate-100 bg-slate-50 p-4 text-sm leading-6 text-slate-700">{line}</li>
              ))}
            </ul>
          </Card>

          <div className="grid gap-6 lg:grid-cols-2">
            <DiffPanel title="Agregado" tone="emerald" items={[
              ...state.diff.navAdded.map((x) => `Nav: ${x}`),
              ...state.diff.ctasAdded.map((x) => `CTA: ${x}`),
              ...state.diff.techAdded.map((x) => `Tech: ${x}`),
            ]} />
            <DiffPanel title="Removido" tone="rose" items={[
              ...state.diff.navRemoved.map((x) => `Nav: ${x}`),
              ...state.diff.ctasRemoved.map((x) => `CTA: ${x}`),
              ...state.diff.techRemoved.map((x) => `Tech: ${x}`),
            ]} />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <SnapshotCard label="Antes" structure={state.a} />
            <SnapshotCard label="Despues" structure={state.b} />
          </div>
        </div>
      )}
    </div>
  );
}

function MetricCard({ icon: Icon, tone, label, value, helper }: { icon: typeof Bot; tone: string; label: string; value: string; helper: string }) {
  return (
    <div className="motion-rise rounded-[1.75rem] border border-white/70 bg-white/85 p-5 shadow-[0_18px_55px_rgba(15,23,42,0.08)] backdrop-blur">
      <div className="flex items-start justify-between gap-4">
        <div className={`${tone} rounded-2xl p-3 text-white`}><Icon className="h-5 w-5" /></div>
        <Sparkles className="h-4 w-4 text-cyan-500" />
      </div>
      <p className="mt-5 text-3xl font-black tracking-tight text-slate-950">{value}</p>
      <p className="mt-1 text-sm font-bold text-slate-700">{label}</p>
      <p className="mt-1 text-xs leading-5 text-slate-500">{helper}</p>
    </div>
  );
}

function DiffPanel({ title, tone, items }: { title: string; tone: 'emerald' | 'rose'; items: string[] }) {
  const styles = tone === 'emerald'
    ? { border: 'border-emerald-100', bg: 'bg-emerald-50', text: 'text-emerald-800', chip: 'text-emerald-900', icon: <Plus className="h-4 w-4" /> }
    : { border: 'border-rose-100', bg: 'bg-rose-50', text: 'text-rose-800', chip: 'text-rose-900', icon: <Minus className="h-4 w-4" /> };
  return (
    <Card className={classNames('border', styles.border)}>
      <p className={classNames('flex items-center gap-2 text-sm font-black', styles.text)}>{styles.icon} {title} ({items.length})</p>
      {items.length === 0 ? (
        <p className="mt-3 rounded-2xl bg-slate-50 p-4 text-sm text-slate-500">Sin cambios detectados en esta categoria.</p>
      ) : (
        <ul className={classNames('mt-3 space-y-2', styles.bg, 'rounded-2xl p-3')}>
          {items.slice(0, 14).map((item) => <li key={item} className={classNames('rounded-xl bg-white px-3 py-2 text-sm font-bold', styles.chip)}>{item}</li>)}
        </ul>
      )}
    </Card>
  );
}

function SnapshotCard({ label, structure }: { label: string; structure: ExtractedStructure }) {
  return (
    <Card>
      <div className="mb-4 flex items-center justify-between">
        <div>
          <p className="text-xs font-black uppercase tracking-[0.22em] text-slate-400">{label}</p>
          <h3 className="text-3xl font-black text-slate-950">{structure.timestamp.slice(0, 4)}</h3>
        </div>
        <a href={structure.waybackViewUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-3 py-2 text-xs font-black text-slate-600 transition hover:bg-slate-950 hover:text-white">Ver snapshot <ExternalLink className="h-3 w-3" /></a>
      </div>

      <div className="space-y-3 text-sm">
        <Field icon={<Type className="h-3.5 w-3.5" />} label="Title" value={structure.title} />
        <Field icon={<Type className="h-3.5 w-3.5" />} label="Meta description" value={structure.metaDescription} />
        <Field icon={<Type className="h-3.5 w-3.5" />} label="H1" value={structure.h1.length ? structure.h1.join(' · ') : '(sin h1)'} />

        <div className="grid grid-cols-4 gap-2 text-center">
          {[['Nodos', structure.domNodes], ['Scripts', structure.scripts], ['Forms', structure.forms], ['Imgs', structure.images]].map(([k, v]) => (
            <div key={String(k)} className="rounded-2xl bg-slate-50 p-3"><p className="text-lg font-black text-slate-950">{v}</p><p className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">{k}</p></div>
          ))}
        </div>

        <div>
          <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.18em] text-slate-400"><Palette className="h-3.5 w-3.5" /> Paleta</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {structure.colors.length ? structure.colors.map((color) => (
              <span key={color} className="flex items-center gap-1.5 rounded-full bg-slate-50 px-2 py-1 text-xs font-bold text-slate-600">
                <span className="h-4 w-4 rounded-full border border-slate-200" style={{ background: color }} /> {color}
              </span>
            )) : <span className="text-xs text-slate-400">No se detectaron colores.</span>}
          </div>
        </div>

        {structure.tech.length > 0 && (
          <div>
            <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.18em] text-slate-400"><Code2 className="h-3.5 w-3.5" /> Tech detectada</p>
            <div className="mt-2 flex flex-wrap gap-2">{structure.tech.map((t) => <span key={t} className="rounded-full bg-slate-950 px-2.5 py-1 text-xs font-black text-white">{t}</span>)}</div>
          </div>
        )}
      </div>
    </Card>
  );
}

function Field({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-slate-100 bg-white p-3">
      <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.18em] text-slate-400">{icon} {label}</p>
      <p className="mt-1 line-clamp-2 text-sm font-semibold text-slate-700">{value}</p>
    </div>
  );
}
