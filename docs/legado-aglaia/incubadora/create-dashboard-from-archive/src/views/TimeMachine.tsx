import { useState } from 'react';
import {
  ArrowLeftRight, ExternalLink, GitCompareArrows, Layers, Loader2, Palette, Telescope, Type,
} from 'lucide-react';
import { Card, EmptyState, SectionTitle, classNames } from '../ui';
import {
  captureStructure, diffStructures, fetchCdx,
  type ExtractedStructure, type StructureDiff,
} from '../engine/snapshot';

type DiffState = { a: ExtractedStructure; b: ExtractedStructure; diff: StructureDiff };

async function captureClosest(url: string, year: string): Promise<ExtractedStructure> {
  const list = await fetchCdx(url, year, year, 12, 'timestamp:6');
  const chosen = list.length ? list[Math.floor(list.length / 2)] : (await fetchCdx(url, undefined, year, 6, 'timestamp:8')).slice(-1)[0];
  if (!chosen) throw new Error(`Sin snapshots para ${url} cerca de ${year}.`);
  return captureStructure(chosen);
}

export function TimeMachineView() {
  const [url, setUrl] = useState('github.com');
  const [yearA, setYearA] = useState('2010');
  const [yearB, setYearB] = useState('2024');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [state, setState] = useState<DiffState | null>(null);

  async function compare() {
    if (!url.trim()) return;
    setLoading(true);
    setError('');
    setState(null);
    try {
      const a = await captureClosest(url, yearA);
      const b = await captureClosest(url, yearB);
      setState({ a, b, diff: diffStructures(a, b) });
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : 'No fue posible comparar los snapshots.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <Card className="bg-slate-950 text-white">
        <div className="grid gap-8 lg:grid-cols-[0.85fr_1.15fr]">
          <div>
            <SectionTitle icon={GitCompareArrows} title="Visual Diff Engine" description="GitHub-style diff entre dos versiones reales de un sitio archivado." />
            <p className="text-sm leading-7 text-slate-300">Captura el HTML de dos epocas y resalta lo que cambio: navegacion, CTAs, paleta, stack tecnico, SEO y complejidad estructural. Todo derivado del DOM real, no de plantillas.</p>
          </div>
          <div className="rounded-[2rem] border border-white/10 bg-white/5 p-5">
            <div className="grid gap-3 md:grid-cols-[1fr_0.3fr_0.3fr_auto]">
              <label className="block"><span className="text-xs font-bold uppercase tracking-[0.2em] text-slate-400">URL</span><input value={url} onChange={(e) => setUrl(e.target.value)} className="mt-2 w-full rounded-2xl bg-white px-3 py-3 text-sm font-bold text-slate-950 outline-none" /></label>
              <label className="block"><span className="text-xs font-bold uppercase tracking-[0.2em] text-slate-400">A</span><input value={yearA} onChange={(e) => setYearA(e.target.value)} className="mt-2 w-full rounded-2xl bg-white px-3 py-3 text-sm font-bold text-slate-950 outline-none" /></label>
              <label className="block"><span className="text-xs font-bold uppercase tracking-[0.2em] text-slate-400">B</span><input value={yearB} onChange={(e) => setYearB(e.target.value)} className="mt-2 w-full rounded-2xl bg-white px-3 py-3 text-sm font-bold text-slate-950 outline-none" /></label>
              <button onClick={compare} disabled={loading} className="mt-7 inline-flex h-[46px] items-center justify-center gap-2 rounded-2xl bg-cyan-300 px-5 text-sm font-black text-slate-950 transition hover:bg-white disabled:opacity-60">{loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowLeftRight className="h-4 w-4" />} Diff</button>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">{['github.com', 'apple.com', 'nike.com', 'amazon.com', 'bbc.com', 'spotify.com'].map((ex) => <button key={ex} onClick={() => setUrl(ex)} className="rounded-full border border-white/10 px-3 py-1.5 text-xs font-bold text-slate-300 transition hover:border-cyan-300 hover:text-white">{ex}</button>)}</div>
          </div>
        </div>
      </Card>

      {error && <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm font-semibold text-amber-800">{error}</div>}
      {!state && !loading && <EmptyState title="Sin comparacion todavia" description="Elige un dominio y dos anos para generar un diff visual real estilo GitHub." />}

      {state && (
        <>
          <Card>
            <SectionTitle icon={Layers} title="Resumen del diff" description="Cambios estructurales medidos directamente del DOM." />
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <DeltaTile label="Complejidad DOM" value={`${state.diff.deltas.domComplexityPct >= 0 ? '+' : ''}${state.diff.deltas.domComplexityPct}%`} positive={state.diff.deltas.domComplexityPct >= 0} />
              <DeltaTile label="Scripts" value={`${state.diff.deltas.scripts >= 0 ? '+' : ''}${state.diff.deltas.scripts}`} positive={state.diff.deltas.scripts >= 0} />
              <DeltaTile label="Imagenes" value={`${state.diff.deltas.images >= 0 ? '+' : ''}${state.diff.deltas.images}`} positive={state.diff.deltas.images >= 0} />
              <DeltaTile label="Links" value={`${state.diff.deltas.links >= 0 ? '+' : ''}${state.diff.deltas.links}`} positive={state.diff.deltas.links >= 0} />
            </div>
          </Card>

          <Card>
            <SectionTitle icon={Type} title="Historical SEO" description="Como cambiaron title, meta description y H1 entre versiones." />
            <div className="space-y-3">
              <SeoDiffRow label="Title" a={state.a.title} b={state.b.title} changed={state.diff.titleChanged} />
              <SeoDiffRow label="Meta description" a={state.a.metaDescription} b={state.b.metaDescription} changed={state.diff.metaChanged} />
              <SeoDiffRow label="H1" a={state.a.h1.join(' · ') || '(sin h1)'} b={state.b.h1.join(' · ') || '(sin h1)'} changed={state.diff.h1Changed} />
            </div>
          </Card>

          <div className="grid gap-6 lg:grid-cols-2">
            <DiffColumn title={`Navegacion ${state.a.timestamp.slice(0, 4)}`} items={state.a.navItems} removed={state.diff.navRemoved} />
            <DiffColumn title={`Navegacion ${state.b.timestamp.slice(0, 4)}`} items={state.b.navItems} added={state.diff.navAdded} />
          </div>

          <Card>
            <SectionTitle icon={Palette} title="Evolucion de paleta" description="Colores dominantes detectados en el CSS/HTML de cada version." />
            <div className="grid gap-6 md:grid-cols-2">
              <PaletteRow label={state.a.timestamp.slice(0, 4)} colors={state.a.colors} />
              <PaletteRow label={state.b.timestamp.slice(0, 4)} colors={state.b.colors} />
            </div>
          </Card>

          <Card>
            <SectionTitle icon={Telescope} title="Snapshots originales" description="Abre cada version en Wayback para verificar el diff." />
            <div className="grid gap-3 sm:grid-cols-2">
              {[state.a, state.b].map((s) => (
                <a key={s.timestamp} href={s.waybackViewUrl} target="_blank" rel="noreferrer" className="flex items-center justify-between rounded-2xl border border-slate-100 bg-white p-4 transition hover:border-cyan-200 hover:shadow">
                  <div><p className="text-lg font-black text-slate-950">{s.timestamp.slice(0, 4)}</p><p className="line-clamp-1 text-xs text-slate-500">{s.url}</p></div>
                  <ExternalLink className="h-4 w-4 text-slate-300" />
                </a>
              ))}
            </div>
          </Card>
        </>
      )}
    </div>
  );
}

function DeltaTile({ label, value, positive }: { label: string; value: string; positive: boolean }) {
  return (
    <div className="rounded-2xl border border-slate-100 bg-slate-50 p-4">
      <p className="text-xs font-bold uppercase tracking-[0.18em] text-slate-400">{label}</p>
      <p className={classNames('mt-2 text-3xl font-black', positive ? 'text-emerald-600' : 'text-rose-600')}>{value}</p>
    </div>
  );
}

function SeoDiffRow({ label, a, b, changed }: { label: string; a: string; b: string; changed: boolean }) {
  return (
    <div className={classNames('rounded-2xl border p-4', changed ? 'border-amber-200 bg-amber-50' : 'border-slate-100 bg-slate-50')}>
      <div className="flex items-center justify-between">
        <p className="text-xs font-black uppercase tracking-[0.18em] text-slate-500">{label}</p>
        <span className={classNames('rounded-full px-2 py-0.5 text-[10px] font-black uppercase', changed ? 'bg-amber-500 text-white' : 'bg-slate-200 text-slate-500')}>{changed ? 'cambio' : 'igual'}</span>
      </div>
      <div className="mt-3 grid gap-2 md:grid-cols-2">
        <p className="rounded-xl bg-white p-3 text-sm text-rose-700 line-through decoration-rose-300">{a}</p>
        <p className="rounded-xl bg-white p-3 text-sm font-semibold text-emerald-700">{b}</p>
      </div>
    </div>
  );
}

function DiffColumn({ title, items, added = [], removed = [] }: { title: string; items: string[]; added?: string[]; removed?: string[]; }) {
  const addedSet = new Set(added.map((x) => x.toLowerCase()));
  const removedSet = new Set(removed.map((x) => x.toLowerCase()));
  return (
    <Card>
      <h3 className="mb-3 text-lg font-black text-slate-950">{title}</h3>
      {items.length === 0 ? <p className="rounded-2xl bg-slate-50 p-4 text-sm text-slate-500">Sin navegacion detectada.</p> : (
        <ul className="space-y-2">
          {items.map((item) => {
            const isAdded = addedSet.has(item.toLowerCase());
            const isRemoved = removedSet.has(item.toLowerCase());
            return <li key={item} className={classNames('rounded-xl px-3 py-2 text-sm font-bold', isAdded ? 'bg-emerald-50 text-emerald-800' : isRemoved ? 'bg-rose-50 text-rose-800 line-through' : 'bg-slate-50 text-slate-700')}>{isAdded ? '+ ' : isRemoved ? '- ' : ''}{item}</li>;
          })}
        </ul>
      )}
    </Card>
  );
}

function PaletteRow({ label, colors }: { label: string; colors: string[] }) {
  return (
    <div>
      <p className="text-xs font-black uppercase tracking-[0.18em] text-slate-400">{label}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {colors.length ? colors.map((color) => (
          <div key={color} className="flex flex-col items-center gap-1">
            <span className="h-12 w-12 rounded-2xl border border-slate-200 shadow-sm" style={{ background: color }} />
            <span className="text-[10px] font-bold text-slate-500">{color}</span>
          </div>
        )) : <span className="text-sm text-slate-400">Sin colores detectados.</span>}
      </div>
    </div>
  );
}
