import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ExternalLink, Ghost, Skull, Timer, Users } from 'lucide-react';
import { Card, SectionTitle, classNames } from '../ui';
import { internetGraveyard } from '../data';

export function GraveyardView() {
  const [selected, setSelected] = useState(internetGraveyard[0]);

  const lifespanData = internetGraveyard.map((platform) => ({
    name: platform.name,
    vida: (platform.died ?? 2026) - platform.born,
    pico: platform.peak,
    color: platform.color,
  }));

  return (
    <div className="space-y-6">
      <Card className="overflow-hidden bg-gradient-to-br from-slate-950 via-slate-900 to-black text-white">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <SectionTitle icon={Skull} title="Internet Graveyard" description="El museo de las redes sociales que cambiaron internet y luego se apagaron." />
            <p className="text-sm leading-7 text-slate-300">No es nostalgia, es inteligencia. Aprender por que murieron Vine, MySpace, Google+ u Orkut explica como sobreviven las redes actuales y donde se abriran las proximas oportunidades.</p>
          </div>
          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="rounded-2xl border border-white/10 bg-white/5 p-4"><p className="text-3xl font-black">{internetGraveyard.filter((p) => p.died).length}</p><p className="text-xs text-slate-400">cerradas</p></div>
            <div className="rounded-2xl border border-white/10 bg-white/5 p-4"><p className="text-3xl font-black">{internetGraveyard.reduce((acc, p) => acc + p.peakUsers, 0)}M</p><p className="text-xs text-slate-400">usuarios pico totales</p></div>
            <div className="rounded-2xl border border-white/10 bg-white/5 p-4"><p className="text-3xl font-black">{Math.max(...internetGraveyard.map((p) => (p.died ?? 2026) - p.born))}</p><p className="text-xs text-slate-400">anos de vida record</p></div>
          </div>
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-[1.3fr_0.7fr]">
        <Card>
          <SectionTitle icon={Ghost} title="Linea de vida" description="Anos activos de cada plataforma desaparecida." />
          <div className="h-[360px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={lifespanData} margin={{ left: 0, right: 16, top: 8, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#334155', fontWeight: 700 }} />
                <YAxis tick={{ fontSize: 12, fill: '#64748b' }} unit="a" />
                <Tooltip cursor={{ fill: '#f8fafc' }} contentStyle={{ borderRadius: 18, border: '0', boxShadow: '0 18px 50px rgba(15,23,42,0.15)' }} formatter={(value) => [`${value} anos`, 'Vida activa']} />
                <Bar dataKey="vida" radius={[12, 12, 0, 0]} barSize={36}>
                  {lifespanData.map((entry) => <Cell key={entry.name} fill={entry.color} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card>
          <SectionTitle icon={Users} title="Pico de usuarios" description="Millones de usuarios maximos alcanzados antes del declive." />
          <div className="space-y-3">
            {internetGraveyard.map((platform) => {
              const maxUsers = Math.max(...internetGraveyard.map((p) => p.peakUsers));
              const width = Math.max(8, (platform.peakUsers / maxUsers) * 100);
              return (
                <button key={platform.name} onClick={() => setSelected(platform)} className={classNames('flex w-full items-center gap-3 rounded-2xl border p-3 text-left transition', selected.name === platform.name ? 'border-slate-900 bg-slate-50' : 'border-slate-100 bg-white hover:border-slate-200')}>
                  <div className="h-8 w-8 rounded-2xl" style={{ background: platform.color }} />
                  <div className="flex-1">
                    <div className="flex items-center justify-between"><p className="text-sm font-black text-slate-950">{platform.name}</p><p className="text-xs font-bold text-slate-500">{platform.peakUsers}M</p></div>
                    <div className="mt-2 h-2 rounded-full bg-slate-100"><div className="h-2 rounded-full" style={{ width: `${width}%`, background: platform.color }} /></div>
                  </div>
                </button>
              );
            })}
          </div>
        </Card>
      </div>

      <Card>
        <div className="grid gap-6 lg:grid-cols-[0.9fr_1.1fr]">
          <div>
            <div className="mb-4 inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-black uppercase tracking-[0.22em] text-white" style={{ background: selected.color }}>
              <Ghost className="h-3.5 w-3.5" /> ficha
            </div>
            <h2 className="text-5xl font-black tracking-tight text-slate-950">{selected.name}</h2>
            <p className="mt-3 text-sm leading-7 text-slate-600">{selected.vibe}</p>

            <div className="mt-6 grid grid-cols-3 gap-3 text-center">
              <div className="rounded-2xl bg-slate-50 p-4"><p className="text-xs font-bold uppercase tracking-[0.2em] text-slate-400">Nacio</p><p className="mt-2 text-2xl font-black text-slate-950">{selected.born}</p></div>
              <div className="rounded-2xl bg-slate-50 p-4"><p className="text-xs font-bold uppercase tracking-[0.2em] text-slate-400">Pico</p><p className="mt-2 text-2xl font-black text-slate-950">{selected.peak}</p></div>
              <div className="rounded-2xl bg-slate-50 p-4"><p className="text-xs font-bold uppercase tracking-[0.2em] text-slate-400">{selected.died ? 'Murio' : 'Activa'}</p><p className="mt-2 text-2xl font-black text-slate-950">{selected.died ?? '2026'}</p></div>
            </div>

            <a href={selected.archiveUrl} target="_blank" rel="noreferrer" className="mt-6 inline-flex items-center gap-2 rounded-2xl bg-slate-950 px-5 py-3 text-sm font-black text-white transition hover:bg-cyan-600">Ver ultimo snapshot <ExternalLink className="h-4 w-4" /></a>
          </div>

          <div>
            <SectionTitle icon={Timer} title="Causa de muerte" description="Por que se apago la plataforma y que aprendio el ecosistema." />
            <div className="rounded-[1.5rem] border border-slate-100 bg-slate-50 p-5">
              <p className="text-sm leading-7 text-slate-700">{selected.cause}</p>
            </div>

            <div className="mt-5 rounded-[1.5rem] border border-slate-900 bg-slate-950 p-5 text-white">
              <p className="text-xs font-black uppercase tracking-[0.22em] text-cyan-300">Hook viral</p>
              <p className="mt-3 text-sm leading-7 text-slate-200">"Asi era {selected.name} en {selected.peak}: la red social que tenia {selected.peakUsers} millones de usuarios y desaparecio en {selected.died ?? 'silencio'}."</p>
              <p className="mt-3 text-xs text-slate-400">Formato listo para Reels, Shorts y TikTok.</p>
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}
