import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Loader2, Swords, Trophy } from 'lucide-react';
import { Card, EmptyState, SectionTitle, classNames } from '../ui';
import { fetchCdx, captureStructure, type ExtractedStructure } from '../engine/snapshot';

type CompetitorRow = {
  domain: string;
  redesigns: number;
  firstYear: string;
  lastYear: string;
  totalSnapshots: number;
  domNodes: number;
  scripts: number;
  tech: string[];
  mobileFirst: boolean;
  usesAI: boolean;
  color: string;
};

const PALETTE = ['#2563eb', '#dc2626', '#059669', '#d97706', '#7c3aed'];

// estima rediseños contando digests unicos (cambios de contenido) a lo largo del tiempo
async function analyzeDomain(domain: string, color: string): Promise<CompetitorRow> {
  const history = await fetchCdx(domain, undefined, undefined, 200, 'digest');
  const recent = await fetchCdx(domain, '2023', '2026', 6, 'timestamp:8');
  const latest = recent.length ? recent[recent.length - 1] : history[history.length - 1];

  let structure: ExtractedStructure | null = null;
  try {
    if (latest) structure = await captureStructure(latest);
  } catch {
    structure = null;
  }

  const uniqueDigests = new Set(history.map((s) => s.digest)).size;
  const years = history.map((s) => s.timestamp.slice(0, 4));

  return {
    domain,
    redesigns: Math.max(1, uniqueDigests),
    firstYear: years.length ? years[0] : '—',
    lastYear: years.length ? years[years.length - 1] : '—',
    totalSnapshots: history.length,
    domNodes: structure?.domNodes ?? 0,
    scripts: structure?.scripts ?? 0,
    tech: structure?.tech ?? [],
    mobileFirst: structure ? /viewport/i.test(structure.metaDescription) || structure.scripts > 10 : false,
    usesAI: structure ? structure.tech.includes('React') || structure.tech.includes('Webpack') : false,
    color,
  };
}

export function CompetitiveView() {
  const [domains, setDomains] = useState(['nike.com', 'adidas.com', 'puma.com']);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [rows, setRows] = useState<CompetitorRow[]>([]);

  function updateDomain(index: number, value: string) {
    setDomains((prev) => prev.map((d, i) => (i === index ? value : d)));
  }

  async function run() {
    const clean = domains.map((d) => d.trim()).filter(Boolean);
    if (!clean.length) return;
    setLoading(true);
    setError('');
    setRows([]);
    try {
      const results = await Promise.all(clean.map((d, i) => analyzeDomain(d, PALETTE[i % PALETTE.length])));
      setRows(results.sort((a, b) => b.redesigns - a.redesigns));
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : 'No fue posible comparar los competidores.');
    } finally {
      setLoading(false);
    }
  }

  const chartData = rows.map((r) => ({ name: r.domain.replace(/\.com$/, ''), value: r.redesigns, color: r.color }));

  return (
    <div className="space-y-6">
      <Card className="bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950 text-white">
        <div className="grid gap-8 lg:grid-cols-[0.9fr_1.1fr]">
          <div>
            <SectionTitle icon={Swords} title="Competitive Intelligence" description="Compara la velocidad de evolucion historica entre competidores reales." />
            <p className="text-sm leading-7 text-slate-300">Mide cuantas veces redisenaron su sitio (digests unicos en Wayback), su longevidad, su stack actual y su complejidad. Ideal para auditorias de marca y benchmarking competitivo.</p>
          </div>
          <div className="rounded-[1.5rem] border border-white/10 bg-white/10 p-4">
            <p className="text-xs font-black uppercase tracking-[0.22em] text-cyan-300">Dominios a comparar</p>
            <div className="mt-4 space-y-2">
              {domains.map((domain, index) => (
                <input key={index} value={domain} onChange={(e) => updateDomain(index, e.target.value)} className="w-full rounded-2xl bg-white px-3 py-3 text-sm font-bold text-slate-950 outline-none" placeholder={`competidor ${index + 1}`} />
              ))}
            </div>
            <button onClick={run} disabled={loading} className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-cyan-300 px-5 py-3 text-sm font-black text-slate-950 transition hover:bg-white disabled:opacity-60">{loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trophy className="h-4 w-4" />} Comparar evolucion</button>
          </div>
        </div>
      </Card>

      {error && <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm font-semibold text-amber-800">{error}</div>}
      {!rows.length && !loading && <EmptyState title="Sin comparacion todavia" description="Ingresa dos o tres competidores y mide quien evoluciona mas rapido segun su historico real en Wayback." />}

      {rows.length > 0 && (
        <>
          <Card>
            <SectionTitle icon={Trophy} title="Velocidad de evolucion" description="Versiones unicas archivadas (proxy de frecuencia de rediseno)." />
            <div className="h-[320px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ left: 0, right: 16, top: 8, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#334155', fontWeight: 700 }} />
                  <YAxis tick={{ fontSize: 12, fill: '#64748b' }} />
                  <Tooltip cursor={{ fill: '#f8fafc' }} contentStyle={{ borderRadius: 18, border: '0', boxShadow: '0 18px 50px rgba(15,23,42,0.15)' }} formatter={(value) => [`${value} versiones`, 'Evolucion']} />
                  <Bar dataKey="value" radius={[12, 12, 0, 0]} barSize={48}>{chartData.map((d) => <Cell key={d.name} fill={d.color} />)}</Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Card>
            <SectionTitle icon={Swords} title="Tabla comparativa" description="Datos derivados del indice CDX y del HTML mas reciente." />
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] border-collapse text-sm">
                <thead>
                  <tr className="text-left text-xs font-black uppercase tracking-[0.16em] text-slate-400">
                    <th className="px-3 py-3">Dominio</th>
                    <th className="px-3 py-3">Versiones</th>
                    <th className="px-3 py-3">Snapshots</th>
                    <th className="px-3 py-3">Activo desde</th>
                    <th className="px-3 py-3">Nodos DOM</th>
                    <th className="px-3 py-3">Scripts</th>
                    <th className="px-3 py-3">Stack</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.domain} className="border-t border-slate-100">
                      <td className="px-3 py-3"><span className="inline-flex items-center gap-2 font-black text-slate-950"><span className="h-3 w-3 rounded-full" style={{ background: row.color }} />{row.domain}</span></td>
                      <td className="px-3 py-3 font-black text-slate-950">{row.redesigns}</td>
                      <td className="px-3 py-3 text-slate-600">{row.totalSnapshots}</td>
                      <td className="px-3 py-3 text-slate-600">{row.firstYear}</td>
                      <td className="px-3 py-3 text-slate-600">{row.domNodes || '—'}</td>
                      <td className="px-3 py-3 text-slate-600">{row.scripts || '—'}</td>
                      <td className="px-3 py-3"><div className="flex flex-wrap gap-1">{row.tech.slice(0, 4).map((t) => <span key={t} className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-600">{t}</span>)}{!row.tech.length && <span className="text-slate-400">—</span>}</div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className={classNames('mt-4 rounded-2xl bg-slate-50 p-4 text-sm leading-6 text-slate-600')}>
              Lider en velocidad de evolucion: <strong>{rows[0].domain}</strong> con {rows[0].redesigns} versiones unicas archivadas. Una mayor frecuencia de rediseno suele indicar inversion sostenida en producto y marketing digital.
            </p>
          </Card>
        </>
      )}
    </div>
  );
}
