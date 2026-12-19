import { useMemo, useState } from 'react';
import { Archive, CalendarDays, Download, ExternalLink, FileJson, History, Link as LinkIcon, Loader2, Search } from 'lucide-react';
import { Card, EmptyState, SectionTitle, classNames, downloadFile, fetchSnapshots, formatTimestamp, getYear, snapshotsToCSV, waybackUrl, type Snapshot } from '../ui';

export function ArchiveExplorerView() {
  const [url, setUrl] = useState('facebook.com');
  const [from, setFrom] = useState('2006');
  const [to, setTo] = useState('2026');
  const [snapshots, setSnapshots] = useState<Snapshot[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const yearCounts = useMemo(() => snapshots.reduce<Record<string, number>>((acc, snapshot) => {
    const year = getYear(snapshot.timestamp);
    acc[year] = (acc[year] || 0) + 1;
    return acc;
  }, {}), [snapshots]);

  const monthGrid = useMemo(() => {
    const counts = Array.from({ length: 12 }, (_, index) => ({ month: index + 1, count: 0 }));
    snapshots.forEach((snapshot) => {
      const month = Number(snapshot.timestamp.slice(4, 6));
      if (month >= 1 && month <= 12) counts[month - 1].count += 1;
    });
    return counts;
  }, [snapshots]);

  async function searchArchive() {
    if (!url.trim()) return;
    setLoading(true);
    setError('');
    setSnapshots([]);
    try {
      const data = await fetchSnapshots(url, from, to, 48);
      if (!data.length) setError('No se encontraron snapshots 200 para ese dominio y rango. Prueba con facebook.com, youtube.com o twitter.com.');
      setSnapshots(data);
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : 'No fue posible consultar Wayback CDX.');
    } finally {
      setLoading(false);
    }
  }

  function exportJSON() {
    if (!snapshots.length) return;
    downloadFile(`${url.replace(/[^a-z0-9]/gi, '_')}_snapshots.json`, JSON.stringify(snapshots, null, 2), 'application/json');
  }
  function exportCSV() {
    if (!snapshots.length) return;
    downloadFile(`${url.replace(/[^a-z0-9]/gi, '_')}_snapshots.csv`, snapshotsToCSV(snapshots), 'text/csv');
  }

  return (
    <div className="space-y-6">
      <Card className="relative overflow-hidden bg-slate-950 text-white">
        <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-cyan-400 via-violet-400 to-fuchsia-400" />
        <div className="grid gap-8 lg:grid-cols-[0.9fr_1.1fr]">
          <div>
            <SectionTitle icon={Archive} title="Archive Explorer" description="Consulta en vivo el indice CDX de Wayback Machine por URL, ano y tipo de captura." />
            <p className="text-sm leading-7 text-slate-300">Esta vista convierte la API CDX en una herramienta visual: timeline, calendario por meses, distribucion por ano y exportacion en JSON o CSV.</p>
          </div>
          <div className="rounded-[1.5rem] border border-white/10 bg-white/10 p-4">
            <div className="grid gap-3 md:grid-cols-[1fr_0.35fr_0.35fr_auto]">
              <label className="block">
                <span className="text-xs font-bold uppercase tracking-[0.2em] text-slate-400">URL</span>
                <div className="mt-2 flex items-center gap-2 rounded-2xl bg-white px-3 py-3 text-slate-950">
                  <LinkIcon className="h-4 w-4 text-slate-400" />
                  <input value={url} onChange={(event) => setUrl(event.target.value)} className="w-full bg-transparent text-sm font-bold outline-none" placeholder="facebook.com" />
                </div>
              </label>
              <label className="block"><span className="text-xs font-bold uppercase tracking-[0.2em] text-slate-400">Desde</span><input value={from} onChange={(event) => setFrom(event.target.value)} className="mt-2 w-full rounded-2xl bg-white px-3 py-3 text-sm font-bold text-slate-950 outline-none" /></label>
              <label className="block"><span className="text-xs font-bold uppercase tracking-[0.2em] text-slate-400">Hasta</span><input value={to} onChange={(event) => setTo(event.target.value)} className="mt-2 w-full rounded-2xl bg-white px-3 py-3 text-sm font-bold text-slate-950 outline-none" /></label>
              <button onClick={searchArchive} disabled={loading} className="mt-7 inline-flex h-[46px] items-center justify-center gap-2 rounded-2xl bg-cyan-300 px-5 text-sm font-black text-slate-950 transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-60">
                {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />} Buscar
              </button>
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-2">
                {['facebook.com', 'youtube.com', 'instagram.com', 'twitter.com', 'myspace.com', 'fotolog.com', 'tuenti.com', 'nike.com'].map((example) => (
                  <button key={example} onClick={() => setUrl(example)} className="rounded-full border border-white/10 px-3 py-1.5 text-xs font-bold text-slate-300 transition hover:border-cyan-300 hover:text-white">{example}</button>
                ))}
              </div>
              <div className="flex gap-2">
                <button onClick={exportJSON} disabled={!snapshots.length} className={classNames('inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-black transition', snapshots.length ? 'bg-white text-slate-950 hover:bg-cyan-300' : 'bg-white/10 text-slate-500 cursor-not-allowed')}>
                  <FileJson className="h-3.5 w-3.5" /> JSON
                </button>
                <button onClick={exportCSV} disabled={!snapshots.length} className={classNames('inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-black transition', snapshots.length ? 'bg-white text-slate-950 hover:bg-cyan-300' : 'bg-white/10 text-slate-500 cursor-not-allowed')}>
                  <Download className="h-3.5 w-3.5" /> CSV
                </button>
              </div>
            </div>
          </div>
        </div>
      </Card>

      {error && <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm font-semibold text-amber-800">{error}</div>}

      <div className="grid gap-6 lg:grid-cols-[0.75fr_1.25fr]">
        <Card>
          <SectionTitle icon={CalendarDays} title="Calendario Wayback" description="Densidad mensual de snapshots encontrados en la consulta actual." />
          {snapshots.length ? (
            <div className="grid grid-cols-3 gap-3">
              {monthGrid.map((month) => {
                const opacity = Math.min(1, 0.16 + month.count / 8);
                return <div key={month.month} className="rounded-2xl border border-slate-100 p-4 text-center" style={{ background: `rgba(14, 165, 233, ${opacity})` }}><p className="text-xs font-black uppercase tracking-[0.16em] text-slate-600">Mes {month.month}</p><p className="mt-2 text-2xl font-black text-slate-950">{month.count}</p></div>;
              })}
            </div>
          ) : <EmptyState title="Sin calendario todavia" description="Ejecuta una busqueda CDX para convertir snapshots reales en un calendario visual." />}
        </Card>

        <Card>
          <SectionTitle icon={History} title="Snapshots Historicos" description="Resultados 200 colapsados por dia. Abre cada captura directamente en Wayback." />
          {snapshots.length ? (
            <div className="space-y-5">
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-2xl bg-slate-50 p-4"><p className="text-xs font-bold uppercase tracking-[0.2em] text-slate-400">Capturas</p><p className="mt-2 text-3xl font-black text-slate-950">{snapshots.length}</p></div>
                <div className="rounded-2xl bg-slate-50 p-4"><p className="text-xs font-bold uppercase tracking-[0.2em] text-slate-400">Primer ano</p><p className="mt-2 text-3xl font-black text-slate-950">{getYear(snapshots[0].timestamp)}</p></div>
                <div className="rounded-2xl bg-slate-50 p-4"><p className="text-xs font-bold uppercase tracking-[0.2em] text-slate-400">Ultimo ano</p><p className="mt-2 text-3xl font-black text-slate-950">{getYear(snapshots[snapshots.length - 1].timestamp)}</p></div>
              </div>

              <div className="max-h-[460px] space-y-3 overflow-auto pr-2">
                {snapshots.map((snapshot) => (
                  <a key={`${snapshot.timestamp}-${snapshot.digest}`} href={waybackUrl(snapshot)} target="_blank" rel="noreferrer" className="group grid gap-4 rounded-2xl border border-slate-100 bg-white p-4 transition hover:-translate-y-0.5 hover:border-cyan-200 hover:shadow-lg md:grid-cols-[92px_1fr_auto]">
                    <div className="rounded-2xl bg-slate-950 px-3 py-3 text-center text-white"><p className="text-lg font-black">{getYear(snapshot.timestamp)}</p><p className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">snapshot</p></div>
                    <div><p className="text-sm font-black text-slate-950">{formatTimestamp(snapshot.timestamp)}</p><p className="mt-1 line-clamp-1 text-xs text-slate-500">{snapshot.original}</p><p className="mt-2 text-xs font-semibold text-slate-400">{snapshot.mimetype || 'mimetype desconocido'} - status {snapshot.statuscode}</p></div>
                    <ExternalLink className="h-5 w-5 text-slate-300 transition group-hover:text-cyan-500" />
                  </a>
                ))}
              </div>

              <div className="rounded-2xl bg-slate-50 p-4"><p className="text-xs font-bold uppercase tracking-[0.2em] text-slate-400">Distribucion por ano</p><div className="mt-3 flex flex-wrap gap-2">{Object.entries(yearCounts).map(([year, count]) => <span key={year} className="rounded-full bg-white px-3 py-1 text-xs font-black text-slate-700 shadow-sm">{year}: {count}</span>)}</div></div>
            </div>
          ) : <EmptyState title="Busca una red social" description="Prueba con facebook.com, instagram.com o nike.com para ver una linea temporal real de capturas historicas." />}
        </Card>
      </div>
    </div>
  );
}
