import { Check, Crown, Rocket, Sparkles } from 'lucide-react';
import { Card, SectionTitle, classNames } from '../ui';
import { pricingTiers } from '../data';

export function PricingView() {
  return (
    <div className="space-y-6">
      <Card className="bg-gradient-to-br from-slate-950 via-indigo-950 to-violet-950 text-white">
        <div className="grid gap-8 lg:grid-cols-[0.9fr_1.1fr]">
          <div>
            <SectionTitle icon={Crown} title="Plan comercial" description="Como se monetiza la plataforma de inteligencia historica digital." />
            <p className="text-sm leading-7 text-slate-300">El producto tiene cuatro capas con disposicion a pagar muy distinta: curiosos, creators, agencias e investigacion. Cada capa desbloquea funciones que aumentan en valor sin canibalizar la anterior.</p>
          </div>
          <div className="rounded-[1.5rem] border border-white/10 bg-white/10 p-5">
            <p className="text-xs font-black uppercase tracking-[0.22em] text-cyan-300">Estrategia clave</p>
            <ul className="mt-3 space-y-3 text-sm text-slate-200">
              <li className="flex gap-2"><Sparkles className="mt-0.5 h-4 w-4 text-cyan-300" /> Archive AI bloqueado en Pro: hook directo al upgrade.</li>
              <li className="flex gap-2"><Sparkles className="mt-0.5 h-4 w-4 text-cyan-300" /> Agency desbloquea white label y workspaces.</li>
              <li className="flex gap-2"><Sparkles className="mt-0.5 h-4 w-4 text-cyan-300" /> Enterprise vende dataset y API privada, alto ARR.</li>
            </ul>
          </div>
        </div>
      </Card>

      <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-4">
        {pricingTiers.map((tier) => (
          <div key={tier.name} className={classNames('motion-rise relative flex flex-col rounded-[2rem] border p-6 shadow-[0_24px_70px_rgba(15,23,42,0.08)] backdrop-blur transition duration-300', tier.highlight ? 'border-cyan-300 bg-slate-950 text-white' : 'border-white/70 bg-white/85 text-slate-950')}>
            {tier.highlight && <span className="absolute -top-3 left-6 inline-flex items-center gap-1 rounded-full bg-cyan-300 px-3 py-1 text-xs font-black uppercase tracking-[0.18em] text-slate-950"><Rocket className="h-3 w-3" /> Mas vendido</span>}
            <p className={classNames('text-xs font-black uppercase tracking-[0.22em]', tier.highlight ? 'text-cyan-300' : 'text-slate-400')}>{tier.name}</p>
            <div className="mt-3 flex items-baseline gap-1">
              <span className="text-4xl font-black tracking-tight">{tier.price}</span>
              <span className={classNames('text-sm font-bold', tier.highlight ? 'text-slate-300' : 'text-slate-500')}>{tier.period}</span>
            </div>
            <p className={classNames('mt-3 text-sm font-bold', tier.highlight ? 'text-slate-300' : 'text-slate-600')}>{tier.audience}</p>

            <ul className="mt-5 flex-1 space-y-3">
              {tier.features.map((feature) => (
                <li key={feature} className="flex items-start gap-2 text-sm">
                  <div className={classNames('mt-0.5 rounded-full p-1', tier.highlight ? 'bg-cyan-300 text-slate-950' : 'bg-slate-900 text-white')}><Check className="h-3 w-3" /></div>
                  <span className={tier.highlight ? 'text-slate-200' : 'text-slate-700'}>{feature}</span>
                </li>
              ))}
            </ul>

            <button className={classNames('mt-6 inline-flex items-center justify-center gap-2 rounded-2xl px-5 py-3 text-sm font-black transition', tier.highlight ? 'bg-cyan-300 text-slate-950 hover:bg-white' : 'bg-slate-950 text-white hover:bg-cyan-600')}>
              {tier.cta}
            </button>
          </div>
        ))}
      </div>

      <Card>
        <SectionTitle icon={Sparkles} title="Por que esta combinacion gana" description="La capa historica es el moat. La capa de IA es el upsell. Los analytics son el funnel." />
        <div className="grid gap-4 md:grid-cols-3">
          {[
            { area: 'Originalidad', score: '9/10', text: 'Pocos productos combinan analytics, Wayback e IA en un solo dossier visual.' },
            { area: 'Monetizacion', score: '10/10', text: 'Cuatro tiers con jobs claros: gratis, pro, agencia, enterprise.' },
            { area: 'Viralidad', score: '10/10', text: 'Museum y Time Machine producen clips listos para TikTok, Shorts y Reels.' },
          ].map((card) => (
            <div key={card.area} className="rounded-[1.5rem] border border-slate-100 bg-slate-50 p-5">
              <p className="text-xs font-black uppercase tracking-[0.22em] text-slate-400">{card.area}</p>
              <p className="mt-3 text-4xl font-black text-slate-950">{card.score}</p>
              <p className="mt-3 text-sm leading-6 text-slate-600">{card.text}</p>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
