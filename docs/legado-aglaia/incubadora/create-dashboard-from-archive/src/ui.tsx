import type { ElementType, ReactNode } from 'react';
import { Archive, TrendingUp } from 'lucide-react';

export function classNames(...classes: Array<string | false | null | undefined>) {
  return classes.filter(Boolean).join(' ');
}

export function formatTimestamp(timestamp: string) {
  if (timestamp.length < 8) return timestamp;
  const year = timestamp.slice(0, 4);
  const month = timestamp.slice(4, 6);
  const day = timestamp.slice(6, 8);
  const hour = timestamp.slice(8, 10) || '00';
  const minute = timestamp.slice(10, 12) || '00';
  return `${day}/${month}/${year} ${hour}:${minute}`;
}

export function getYear(timestamp: string) {
  return timestamp.slice(0, 4);
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <section className={classNames('motion-rise rounded-[2rem] border border-white/70 bg-white/85 p-6 shadow-[0_24px_70px_rgba(15,23,42,0.08)] backdrop-blur', className)}>
      {children}
    </section>
  );
}

export function SectionTitle({ icon: Icon, title, description }: { icon: ElementType; title: string; description: string }) {
  return (
    <div className="mb-6 flex items-start gap-3">
      <div className="rounded-2xl bg-slate-950 p-2.5 text-white shadow-lg shadow-slate-900/20">
        <Icon className="h-5 w-5" />
      </div>
      <div>
        <h2 className="text-xl font-black tracking-tight text-slate-950">{title}</h2>
        <p className="mt-1 text-sm leading-6 text-slate-500">{description}</p>
      </div>
    </div>
  );
}

export function Stat({ icon: Icon, label, value, helper, tone }: { icon: ElementType; label: string; value: string; helper: string; tone: string }) {
  return (
    <div className="motion-rise rounded-[1.75rem] border border-white/70 bg-white/85 p-5 shadow-[0_18px_55px_rgba(15,23,42,0.08)] backdrop-blur transition duration-300 hover:-translate-y-1 hover:shadow-[0_22px_70px_rgba(15,23,42,0.12)]">
      <div className="flex items-start justify-between gap-4">
        <div className={classNames('rounded-2xl p-3 text-white', tone)}>
          <Icon className="h-5 w-5" />
        </div>
        <TrendingUp className="h-4 w-4 text-emerald-500" />
      </div>
      <div className="mt-5">
        <p className="text-3xl font-black tracking-tight text-slate-950">{value}</p>
        <p className="mt-1 text-sm font-bold text-slate-700">{label}</p>
        <p className="mt-1 text-xs leading-5 text-slate-500">{helper}</p>
      </div>
    </div>
  );
}

export function EmptyState({ title, description }: { title: string; description: string }) {
  return (
    <div className="rounded-[1.5rem] border border-dashed border-slate-300 bg-slate-50 p-8 text-center">
      <Archive className="mx-auto h-9 w-9 text-slate-400" />
      <h3 className="mt-4 text-lg font-black text-slate-900">{title}</h3>
      <p className="mx-auto mt-2 max-w-xl text-sm leading-6 text-slate-500">{description}</p>
    </div>
  );
}

export type Snapshot = {
  timestamp: string;
  original: string;
  statuscode: string;
  mimetype: string;
  digest: string;
};

export function waybackUrl(snapshot: Snapshot) {
  return `https://web.archive.org/web/${snapshot.timestamp}/${snapshot.original}`;
}

export async function fetchSnapshots(url: string, from?: string, to?: string, limit = 36, collapse = 'timestamp:8'): Promise<Snapshot[]> {
  const params = new URLSearchParams({
    url: url.trim(),
    output: 'json',
    fl: 'timestamp,original,statuscode,mimetype,digest',
    filter: 'statuscode:200',
    collapse,
    limit: String(limit),
  });
  if (from && from.trim()) params.set('from', from.trim());
  if (to && to.trim()) params.set('to', to.trim());

  const response = await fetch(`https://web.archive.org/cdx/search/cdx?${params.toString()}`);
  if (!response.ok) throw new Error('La API de Wayback no respondio correctamente.');
  const data = (await response.json()) as string[][];
  return (Array.isArray(data) ? data.slice(1) : [])
    .filter((row) => row[0] && row[1])
    .map(([timestamp, original, statuscode, mimetype, digest]) => ({ timestamp, original, statuscode, mimetype, digest }));
}

export function downloadFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(link.href);
}

export function snapshotsToCSV(snapshots: Snapshot[]) {
  const header = 'timestamp,original,statuscode,mimetype,digest,wayback_url';
  const rows = snapshots.map((s) => [s.timestamp, s.original, s.statuscode, s.mimetype, s.digest, waybackUrl(s)].map((v) => `"${(v ?? '').replace(/"/g, '""')}"`).join(','));
  return [header, ...rows].join('\n');
}
