import { useState } from 'react';
import {
  Activity, Dna, Loader2, Palette, Puzzle, ShoppingCart, Target, Wand2,
} from 'lucide-react';
import { Card, EmptyState, SectionTitle } from '../ui';
import {
  captureStructure, diffStructures, fetchCdx,
  type ExtractedStructure, type StructureDiff,
} from '../engine/snapshot';
import { buildBrandDNA, evolutionScoreLabel, type BrandDNA } from '../engine/dna';

type State = {
  url: string;
  yearA: string;
  yearB: string;
  a: ExtractedStructure;
  b: ExtractedStructure;
  diff: StructureDiff;
  dna: BrandDNA;
};

async function captureClosest(url: string, year: string): Promise<ExtractedStructure> {
  const list = await fetchCdx(url, year, year, 12, 'timestamp:6');
  const chosen = list.length ? list[Math.floor(list.length / 2)] : (await fetchCdx(url, undefined, year, 6, 'timestamp:8')).slice(-1)[0];
  if (!chosen) throw new Error(`Sin snapshots para ${url} cerca de ${year}.`);
  return captureStructure(chosen);
}

export function BrandDNAView() {
  const [url, setUrl] = useState('facebook.com');
  const [yearA, setYearA] = useState('2004');
  const [yearB, setYearB] = useState('2024');
  const [loading, setLoading] = useState(false);
  const [phase, setPhase] = useState('');
  const [error, setError] = useState('');
  const [state, setState] = useState<State | null>(null);

  async function analyze() {
    if (!url.trim()) return;
    setLoading(true);
    setError('');
    setState(null);
    try {
      setPhase('Capturando primer snapshot...');
      const a = await captureClosest(url, yearA);
      setPhase('Capturando segundo snapshot...');
      const b = await captureClosest(url, yearB);
      setPhase('Extrayendo Brand DNA...');
      const diff = diffStructures(a, b);
      const years = Number(yearB) - Number(yearA);
      const dna = buildBrandDNA(a, b, diff, years);
      setState({ url, yearA, yearB, a, b, diff, dna });
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : 'No se pudo completar el analisis.');
    } finally {
      setLoading(false);
      setPhase('');
    }
  }

  return (
    <div className="space-y-6">
      <Card className="relative overflow-hidden bg-gradient-to-br from-violet-950 via-slate-950 to-indigo-950 text-white">
        <div className="absolute -left-20 top-0 h-72 w-72 rounded-full bg-fuchsia-500/20 blur-3xl" />
        <div className="grid gap-8 lg:grid-cols-[0.9fr_1.1fr]">
          <div>
            <SectionTitle icon={Dna} title="Brand DNA Engine" description="Decodifica la identidad, estrategia y evolucion de una marca a partir de su historial web real." />
            <p className="text-sm leading-7 text-slate-300">Fusiona DOM Intelligence con inferencia de negocio: color retention, arquitectura de navegacion, modelo de contenido, superficies de monetizacion, estrategia de conversion y el KPI propio Evolution Score™.</p>
          </div>
          <div className="rounded-[1.5rem] border border-white/10 bg-white/10 p-4">
            <p className="text-xs font-black uppercase tracking-[0.22em] text-fuchsia-300">Configuracion</p>
            <div className="mt-4 grid gap-3 md:grid-cols-[1fr_0.35fr_0.35fr]">
              <label className="block"><span className="text-xs font-bold uppercase tracking-[0.2em] text-slate-400">URL</span><input value={url} onChange={(e) => setUrl(e.target.value)} className="mt-2 w-full rounded-2xl bg-white px-3 py-3 text-sm font-bold text-slate-950 outline-none" /></label>
              <label className="block"><span className="text-xs font-bold uppercase tracking-[0.2em] text-slate-400">Ano A</span><input value={yearA} onChange={(e) => setYearA(e.target.value)} className="mt-2 w-full rounded-2xl bg-white px-3 py-3 text-sm font-bold text-slate-950 outline-none" /></label>
              <label className="block"><span className="text-xs font-bold uppercase tracking-[0.2em] text-slate-400">Ano B</span><input value={yearB} onChange={(e) => setYearB(e.target.value)} className="mt-2 w-full rounded-2xl bg-white px-3 py-3 text-sm font-bold text-slate-950 outline-none" /></label>
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-2">{['facebook.com', 'apple.com', 'nike.com', 'amazon.com', 'spotify.com'].map((ex) => <button key={ex} onClick={() => setUrl(ex)} className="rounded-full border border-white/10 px-3 py-1.5 text-xs font-bold text-slate-300 transition hover:border-fuchsia-300 hover:text-white">{ex}</button>)}</div>
              <button onClick={analyze} disabled={loading} className="inline-flex items-center gap-2 rounded-2xl bg-fuchsia-300 px-5 py-3 text-sm font-black text-slate-950 transition hover:bg-white disabled:opacity-60">{loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />} Decode DNA</button>
            </div>
            {loading && phase && <p className="mt-3 flex items-center gap-2 text-xs font-bold text-fuchsia-200"><Activity className="h-3.5 w-3.5 animate-pulse" /> {phase}</p>}
          </div>
        </div>
      </Card>

      {error && <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm font-semibold text-amber-800">{error}</div>}
      {!state && !loading && <EmptyState title="Sin Brand DNA todavia" description="Elige un dominio y dos anos para decodificar su ADN de marca desde HTML archivado real." />}

      {state && (
        <div className="space-y-6">
          <Card className="bg-slate-950 text-white">
            <div className="grid gap-8 lg:grid-cols-[1fr_auto] lg:items-center">
              <div>
                <p className="text-xs font-black uppercase tracking-[0.22em] text-fuchsia-300">Evolution Score™</p>
                <div className="mt-3 flex items-baseline gap-4">
                  <span className="text-8xl font-black tracking-[-0.06em]">{state.dna.evolutionScore}</span>
                  <div>
                    <p className="text-2xl font-black">{evolutionScoreLabel(state.dna.evolutionScore)}</p>
                    <p className="text-sm text-slate-400">{state.url} · {state.yearA} - {state.yearB}</p>
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                {Object.entries(state.dna.evolutionScoreBreakdown).map(([k, v]) => (
                  <div key={k} className="rounded-2xl border border-white/10 bg-white/5 p-3 text-center">
                    <p className="text-2xl font-black">{v}</p>
                    <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">{k}</p>
                  </div>
                ))}
              </div>
            </div>
          </Card>

          <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-4">
            <DnaTile icon={Palette} title="Color retention" value={state.dna.colorRetentionYears ? `${state.dna.colorRetentionYears} anos` : 'Cambio'} helper={state.dna.colorStability}>
              <div className="mt-3 flex gap-2">{state.dna.primaryColors.map((c) => <span key={c} className="h-8 w-8 rounded-full border border-white/20 shadow-sm" style={{ background: c }} title={c} />)}</div>
            </DnaTile>
            <DnaTile icon={Puzzle} title="Navegacion" value={state.dna.navigationPattern} helper={state.dna.navigationTransition} />
            <DnaTile icon={Target} title="Conversion" value={state.dna.conversionStrategy} helper={state.dna.conversionStrategyTransition} />
            <DnaTile icon={ShoppingCart} title="Monetizacion" value={state.dna.monetizationStrategy} helper={state.dna.monetizationTransition}>
              <p className="mt-2 text-xs text-slate-500">{state.dna.monetizationSurfaces} superficies detectadas</p>
            </DnaTile>
          </div>

          <Card>
            <SectionTitle icon={Activity} title="Narrativa ejecutiva" description="Resumen derivado directamente del DOM y la diff real." />
            <ul className="space-y-2">
              {state.dna.narrative.map((line, index) => (
                <li key={index} className="rounded-2xl border border-slate-100 bg-slate-50 p-4 text-sm leading-6 text-slate-700">{line}</li>
              ))}
            </ul>
          </Card>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <SectionTitle icon={Activity} title="Complejidad de interfaz" description="Puntuacion compuesta de nodos, scripts, formularios, CTAs y navegacion." />
              <div className="flex items-end gap-6">
                <div><p className="text-5xl font-black text-slate-950">{state.dna.complexityScore}</p><p className="text-xs font-black uppercase tracking-[0.2em] text-slate-400">score actual</p></div>
                <div className="flex-1"><div className="h-4 rounded-full bg-slate-100"><div className="h-4 rounded-full bg-violet-600" style={{ width: `${state.dna.complexityScore}%` }} /></div><p className="mt-2 text-sm font-bold text-slate-600">Delta: +{state.dna.complexityDeltaPct}%</p></div>
              </div>
            </Card>
            <Card>
              <SectionTitle icon={Puzzle} title="Madurez de stack" description="Era tecnologica inferida de las firmas detectadas en el HTML." />
              <div className="flex items-center gap-3">
                <span className="rounded-2xl bg-slate-950 px-4 py-2 text-sm font-black text-white">{state.dna.stackMaturity}</span>
                <p className="text-sm text-slate-600">{state.dna.stackMaturity === 'ai-era' ? 'Stack moderno con signals de IA, Service Workers o frameworks recientes.' : state.dna.stackMaturity === 'modern' ? 'SPA/componentizado con React/Vue/Webpack.' : state.dna.stackMaturity === 'growing' ? 'Web intermedia con jQuery o tracking basico.' : 'Web temprana: scripts minimos, Flash o HTML estatico.'}</p>
              </div>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}

function DnaTile({ icon: Icon, title, value, helper, children }: { icon: typeof Palette; title: string; value: string; helper: string; children?: React.ReactNode }) {
  return (
    <Card>
      <div className="flex items-start gap-3">
        <div className="rounded-2xl bg-violet-600 p-2.5 text-white"><Icon className="h-5 w-5" /></div>
        <div>
          <p className="text-xs font-black uppercase tracking-[0.18em] text-slate-400">{title}</p>
          <p className="mt-1 text-xl font-black text-slate-950">{value}</p>
          <p className="mt-1 text-xs leading-5 text-slate-500">{helper}</p>
        </div>
      </div>
      {children}
    </Card>
  );
}
