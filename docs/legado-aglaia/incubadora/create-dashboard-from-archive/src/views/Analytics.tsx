import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3, Clock, Compass, DollarSign, Globe, Sparkles, TrendingUp, Users } from 'lucide-react';
import { Card, SectionTitle, Stat } from '../ui';
import { demographicRadar, globalGrowth, mexicoPlatforms, platformReach, timeSpent } from '../data';

export function AnalyticsView() {
  return (
    <div className="space-y-6">
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <Stat icon={Users} label="Usuarios globales" value="5.25B" helper="64% de la poblacion mundial usa redes sociales" tone="bg-blue-600" />
        <Stat icon={Clock} label="Tiempo diario" value="2h 23m" helper="Promedio global por persona en redes sociales" tone="bg-violet-600" />
        <Stat icon={Compass} label="Plataformas activas" value="6.8" helper="Promedio mensual de redes usadas por usuario" tone="bg-fuchsia-600" />
        <Stat icon={DollarSign} label="Ad spend social" value="$276.7B" helper="83% del gasto ocurre en anuncios moviles" tone="bg-emerald-600" />
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.35fr_0.65fr]">
        <Card>
          <SectionTitle icon={BarChart3} title="Alcance Publicitario Global" description="Audiencias potenciales por plataforma en millones de usuarios." />
          <div className="h-[390px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={platformReach} layout="vertical" margin={{ left: 84, right: 24, top: 6, bottom: 6 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis type="number" tick={{ fontSize: 12, fill: '#64748b' }} />
                <YAxis dataKey="name" type="category" width={96} tick={{ fontSize: 12, fill: '#334155', fontWeight: 700 }} />
                <Tooltip cursor={{ fill: '#f8fafc' }} contentStyle={{ borderRadius: 18, border: '0', boxShadow: '0 18px 50px rgba(15,23,42,0.15)' }} formatter={(value) => [`${value}M`, 'Alcance']} />
                <Bar dataKey="users" radius={[0, 12, 12, 0]} barSize={24}>
                  {platformReach.map((item) => <Cell key={item.name} fill={item.color} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="bg-slate-950 text-white">
          <SectionTitle icon={Sparkles} title="Inteligencia Historica" description="Lo que pasa hoy + lo que paso antes = decisiones mejores." />
          <div className="space-y-4">
            {[
              ['Analytics', 'KPIs en vivo, demografia y ad spend por plataforma.'],
              ['Archivo', 'Snapshots reales desde la Wayback Machine via API CDX.'],
              ['IA', 'Resumenes automaticos de evolucion, cambios de UI y modelo de negocio.'],
              ['Defensibilidad', 'Memoria de internet curada, dificil de copiar y con valor compuesto.'],
            ].map(([title, text]) => (
              <div key={title} className="rounded-2xl border border-white/10 bg-white/5 p-4">
                <p className="text-sm font-black text-white">{title}</p>
                <p className="mt-1 text-sm leading-6 text-slate-300">{text}</p>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <SectionTitle icon={TrendingUp} title="Tendencia Global" description="Usuarios sociales y gasto publicitario, con proyeccion a 2028." />
          <div className="h-[330px]">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={globalGrowth} margin={{ left: 0, right: 10, top: 8, bottom: 0 }}>
                <defs>
                  <linearGradient id="usersGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#7c3aed" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#7c3aed" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="year" tick={{ fontSize: 12, fill: '#64748b' }} />
                <YAxis tick={{ fontSize: 12, fill: '#64748b' }} />
                <Tooltip contentStyle={{ borderRadius: 18, border: '0', boxShadow: '0 18px 50px rgba(15,23,42,0.15)' }} />
                <Area type="monotone" dataKey="users" name="Usuarios (M)" stroke="#7c3aed" strokeWidth={3} fill="url(#usersGradient)" />
                <Line type="monotone" dataKey="adSpend" name="Ad spend (B USD)" stroke="#10b981" strokeWidth={3} dot={{ r: 4 }} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card>
          <SectionTitle icon={Globe} title="Mexico: Plataformas Principales" description="Penetracion estimada entre internautas mayores de 16 anos." />
          <div className="h-[330px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={mexicoPlatforms} margin={{ left: 0, right: 10, top: 8, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b', fontWeight: 700 }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 12, fill: '#64748b' }} unit="%" />
                <Tooltip cursor={{ fill: '#f8fafc' }} contentStyle={{ borderRadius: 18, border: '0', boxShadow: '0 18px 50px rgba(15,23,42,0.15)' }} formatter={(value) => [`${value}%`, 'Uso']} />
                <Bar dataKey="value" radius={[12, 12, 0, 0]} barSize={34}>
                  {mexicoPlatforms.map((item) => <Cell key={item.name} fill={item.color} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <SectionTitle icon={Clock} title="Atencion por Plataforma" description="Minutos promedio diarios por usuario." />
          <div className="h-[320px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={timeSpent} layout="vertical" margin={{ left: 80, right: 24, top: 6, bottom: 6 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis type="number" tick={{ fontSize: 12, fill: '#64748b' }} unit="m" />
                <YAxis dataKey="name" type="category" width={92} tick={{ fontSize: 12, fill: '#334155', fontWeight: 700 }} />
                <Tooltip cursor={{ fill: '#f8fafc' }} contentStyle={{ borderRadius: 18, border: '0', boxShadow: '0 18px 50px rgba(15,23,42,0.15)' }} formatter={(value) => [`${value} min`, 'Tiempo diario']} />
                <Bar dataKey="minutes" radius={[0, 12, 12, 0]} barSize={24} fill="#0f172a" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card>
          <SectionTitle icon={Users} title="Generaciones y Plataformas" description="Uso relativo por generacion en plataformas clave." />
          <div className="h-[320px]">
            <ResponsiveContainer width="100%" height="100%">
              <RadarChart data={demographicRadar}>
                <PolarGrid stroke="#e2e8f0" />
                <PolarAngleAxis dataKey="platform" tick={{ fontSize: 12, fill: '#334155', fontWeight: 700 }} />
                <PolarRadiusAxis domain={[0, 100]} tick={{ fontSize: 10, fill: '#94a3b8' }} />
                <Radar name="Gen Z" dataKey="genZ" stroke="#7c3aed" fill="#7c3aed" fillOpacity={0.16} strokeWidth={2} />
                <Radar name="Millennials" dataKey="millennials" stroke="#06b6d4" fill="#06b6d4" fillOpacity={0.13} strokeWidth={2} />
                <Radar name="Gen X" dataKey="genX" stroke="#f59e0b" fill="#f59e0b" fillOpacity={0.12} strokeWidth={2} />
                <Tooltip contentStyle={{ borderRadius: 18, border: '0', boxShadow: '0 18px 50px rgba(15,23,42,0.15)' }} />
                <Legend />
              </RadarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>
    </div>
  );
}
