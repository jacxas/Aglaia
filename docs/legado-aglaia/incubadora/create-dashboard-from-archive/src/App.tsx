import { useState, type ElementType } from 'react';
import { Archive, BarChart3, Brain, Crown, Dna, ExternalLink, Skull, Swords, Telescope } from 'lucide-react';
import { sourceLinks } from './data';
import { classNames } from './ui';
import { AnalyticsView } from './views/Analytics';
import { ArchiveExplorerView } from './views/ArchiveExplorer';
import { TimeMachineView } from './views/TimeMachine';
import { ArchiveAIView } from './views/ArchiveAI';
import { BrandDNAView } from './views/BrandDNA';
import { CompetitiveView } from './views/Competitive';
import { GraveyardView } from './views/Graveyard';
import { PricingView } from './views/Pricing';

type Tab = 'analytics' | 'archive' | 'machine' | 'ai' | 'dna' | 'competitive' | 'graveyard' | 'pricing';

const TABS: Array<{ id: Tab; label: string; icon: ElementType; sub: string }> = [
  { id: 'analytics', label: 'Analytics', icon: BarChart3, sub: 'KPIs en vivo' },
  { id: 'archive', label: 'Archive Explorer', icon: Archive, sub: 'CDX en vivo' },
  { id: 'machine', label: 'Time Machine', icon: Telescope, sub: 'Visual diff real' },
  { id: 'ai', label: 'Archive AI', icon: Brain, sub: 'DOM intelligence' },
  { id: 'dna', label: 'Brand DNA', icon: Dna, sub: 'Evolution Score™' },
  { id: 'competitive', label: 'Competitive', icon: Swords, sub: 'Benchmarking real' },
  { id: 'graveyard', label: 'Internet Graveyard', icon: Skull, sub: 'Museum mode' },
  { id: 'pricing', label: 'Pricing', icon: Crown, sub: 'Plan comercial' },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<Tab>('analytics');

  return (
    <div className="min-h-screen overflow-hidden bg-[radial-gradient(circle_at_top_left,#e0f2fe_0,#f8fafc_32%,#eef2ff_62%,#fdf2f8_100%)] text-slate-950">
      <div className="pointer-events-none fixed left-10 top-10 h-56 w-56 rounded-full bg-cyan-300/30 blur-3xl" />
      <div className="pointer-events-none fixed bottom-0 right-0 h-72 w-72 rounded-full bg-fuchsia-300/30 blur-3xl" />

      <header className="relative border-b border-white/70 bg-white/70 backdrop-blur-xl">
        <div className="mx-auto max-w-7xl px-4 py-8">
          <div className="grid gap-8 lg:grid-cols-[1fr_auto] lg:items-end">
            <div>
              <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-black uppercase tracking-[0.22em] text-slate-500 shadow-sm">
                <span className="timeline-pulse h-2 w-2 rounded-full bg-cyan-400" />
                Internet Intelligence Platform
              </div>
              <h1 className="max-w-4xl text-5xl font-black tracking-[-0.05em] text-slate-950 md:text-7xl">
                The Historical Layer of the Web
              </h1>
              <p className="mt-5 max-w-3xl text-lg leading-8 text-slate-600">
                Convierte archivos historicos de cualquier dominio en inteligencia de marca, SEO, competencia y evolucion digital. Deja de mirar dashboards y empieza a entender el patron detras de internet.
              </p>
            </div>
            <div className="rounded-[2rem] border border-slate-200 bg-slate-950 p-5 text-white shadow-2xl shadow-slate-900/20">
              <p className="text-xs font-black uppercase tracking-[0.22em] text-cyan-300">Score producto</p>
              <div className="mt-4 grid grid-cols-3 gap-3 text-center">
                <div><p className="text-3xl font-black">9/10</p><p className="text-xs text-slate-400">Originalidad</p></div>
                <div><p className="text-3xl font-black">10/10</p><p className="text-xs text-slate-400">Monetizacion</p></div>
                <div><p className="text-3xl font-black">10/10</p><p className="text-xs text-slate-400">Viralidad</p></div>
              </div>
            </div>
          </div>
        </div>
      </header>

      <main className="relative mx-auto max-w-7xl px-4 py-8">
        <nav className="sticky top-3 z-20 mb-8 overflow-x-auto rounded-[1.5rem] border border-white/70 bg-white/80 p-2 shadow-[0_18px_55px_rgba(15,23,42,0.10)] backdrop-blur-xl">
          <div className="flex min-w-max gap-2">
            {TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={classNames(
                    'group flex items-center gap-3 rounded-2xl px-4 py-3 text-left transition duration-300',
                    isActive ? 'bg-slate-950 text-white shadow-lg shadow-slate-900/20' : 'text-slate-500 hover:bg-slate-100 hover:text-slate-950',
                  )}
                >
                  <Icon className="h-4 w-4" />
                  <div className="flex flex-col leading-tight">
                    <span className="text-sm font-black">{tab.label}</span>
                    <span className={classNames('text-[10px] font-bold uppercase tracking-[0.18em]', isActive ? 'text-cyan-300' : 'text-slate-400')}>{tab.sub}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </nav>

        {activeTab === 'analytics' && <AnalyticsView />}
        {activeTab === 'archive' && <ArchiveExplorerView />}
        {activeTab === 'machine' && <TimeMachineView />}
        {activeTab === 'ai' && <ArchiveAIView />}
        {activeTab === 'dna' && <BrandDNAView />}
        {activeTab === 'competitive' && <CompetitiveView />}
        {activeTab === 'graveyard' && <GraveyardView />}
        {activeTab === 'pricing' && <PricingView />}

        <footer className="mt-10 rounded-[2rem] border border-white/70 bg-white/75 p-6 text-sm text-slate-500 shadow-[0_18px_55px_rgba(15,23,42,0.08)] backdrop-blur">
          <div className="grid gap-4 lg:grid-cols-[1fr_auto] lg:items-center">
            <div>
              <p className="font-black text-slate-950">Social Time Machine</p>
              <p className="mt-1 leading-6">Plataforma de inteligencia historica digital. Fuentes: Wayback CDX, Internet Archive, DataReportal/Kepios, Statista, Talkwalker, El Economista.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {sourceLinks.map((source) => (
                <a key={source.label} href={source.href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-3 py-2 text-xs font-black text-slate-600 transition hover:bg-slate-950 hover:text-white">
                  {source.label} <ExternalLink className="h-3 w-3" />
                </a>
              ))}
            </div>
          </div>
        </footer>
      </main>
    </div>
  );
}
