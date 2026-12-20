import { useEffect, useState, type FormEvent } from 'react';
import { Crown, KeyRound, Loader2, ShieldCheck, X } from 'lucide-react';

interface Whoami {
  role: 'creator' | 'user' | 'guest';
  recognized: boolean;
  name: string | null;
  telegramLinked: boolean;
  recognitionAvailable: boolean;
  privileges: string[];
}

const PRIVILEGE_LABELS: Record<string, string> = {
  voice: 'Voz de linaje',
  policy: 'Política viva',
  autoallow: 'Auto-ejecución auditada',
  audit: 'Auditoría soberana',
  sessions: 'Autoridad sobre sesiones',
  telegram: 'Enlace directo Telegram',
};

/**
 * Sello del Creador: reconoce al operador como creador de Aglaia.
 * Presenta AGLAIA_CREATOR_KEY vía /api/creator/present (cookie HttpOnly).
 * Si el backend no está accesible o el reconocimiento no está configurado,
 * el componente se retira discretamente de la interfaz.
 */
export default function CreatorSeal({ theme }: { theme: 'light' | 'dark' }) {
  const [whoami, setWhoami] = useState<Whoami | null>(null);
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = () => {
    fetch('/api/creator/whoami')
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((data: Whoami) => setWhoami(data))
      .catch(() => setWhoami(null));
  };

  useEffect(load, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!key.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/creator/present', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: key.trim() }),
      });
      if (res.ok) {
        setKey('');
        setOpen(false);
        load();
      } else {
        const data = await res.json().catch(() => ({}));
        setError(data?.error || 'El sello no coincide.');
      }
    } catch {
      setError('No se pudo contactar al backend.');
    } finally {
      setBusy(false);
    }
  };

  const withdraw = async () => {
    await fetch('/api/creator/withdraw', { method: 'POST' }).catch(() => {});
    load();
  };

  // Sin respuesta del backend (auth bloqueada o caída): no estorba.
  if (!whoami) return null;

  if (whoami.recognized) {
    return (
      <div
        className={`flex items-center gap-2 px-4 py-2 rounded-xl border font-mono text-xs uppercase tracking-wider ${
          theme === 'light'
            ? 'bg-yellow-50 text-yellow-800 border-yellow-300'
            : 'bg-yellow-950/40 text-yellow-400 border-yellow-900/40 shadow-[0_0_18px_rgba(212,175,55,0.15)]'
        }`}
        title={`Reconocido como ${whoami.name}`}
      >
        <Crown size={14} />
        <span>Creador: {whoami.name}</span>
        <span className="text-yellow-600/60">· {whoami.privileges.length} prerrogativas</span>
        <button
          onClick={withdraw}
          className="ml-1 underline decoration-dotted underline-offset-2 hover:opacity-70 cursor-pointer"
          title="Retirar el sello en este navegador"
        >
          retirar
        </button>
      </div>
    );
  }

  // Reconocimiento disponible pero no presentado: invitación sobria.
  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className={`flex items-center gap-2 px-4 py-2 rounded-xl border font-mono text-xs uppercase tracking-wider transition-all duration-200 cursor-pointer ${
          theme === 'light'
            ? 'bg-white hover:bg-zinc-50 text-zinc-900 border-zinc-300'
            : 'bg-zinc-950 hover:bg-zinc-900 text-yellow-500 border-yellow-950/20'
        }`}
        title="Presentar el Sello del Creador"
      >
        <ShieldCheck size={14} />
        Sello del Creador
      </button>

      {open && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center px-4">
          <div className="w-full max-w-sm rounded-xl border border-yellow-900/40 bg-black/90 backdrop-blur px-8 py-9 shadow-[0_0_60px_rgba(212,175,55,0.08)] relative">
            <button
              onClick={() => setOpen(false)}
              className="absolute top-3 right-3 text-zinc-500 hover:text-zinc-300 cursor-pointer"
              aria-label="Cerrar"
            >
              <X size={16} />
            </button>
            <form onSubmit={submit}>
              <div className="flex items-center justify-center mb-6">
                <div className="w-12 h-12 rounded-full bg-gradient-to-tr from-yellow-600 via-yellow-400 to-yellow-700 shadow-[0_0_24px_rgba(212,175,55,0.45)] flex items-center justify-center">
                  <Crown size={20} className="text-zinc-900" />
                </div>
              </div>
              <h2 className="text-center font-title text-lg tracking-[0.3em] text-gold/90 mb-1">
                SELLO DEL CREADOR
              </h2>
              <p className="text-center text-[11px] uppercase tracking-[0.25em] text-zinc-500 mb-7">
                Identifíquese ante Aglaia
              </p>
              <label className="block text-[10px] uppercase tracking-widest text-zinc-400 mb-2" htmlFor="creator-key">
                Clave del Creador
              </label>
              <div className="relative">
                <KeyRound size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-600" />
                <input
                  id="creator-key"
                  type="password"
                  value={key}
                  onChange={(e) => setKey(e.target.value)}
                  placeholder="AGLAIA_CREATOR_KEY"
                  autoFocus
                  className="w-full bg-zinc-900/80 border border-yellow-900/40 rounded-lg pl-9 pr-3 py-2.5 text-sm text-zinc-200 placeholder-zinc-600 focus:outline-none focus:border-yellow-600/60 focus:ring-1 focus:ring-yellow-600/30"
                />
              </div>
              {error && <p className="mt-3 text-xs text-red-400">{error}</p>}
              <button
                type="submit"
                disabled={busy || !key.trim()}
                className="mt-6 w-full flex items-center justify-center gap-2 bg-gradient-to-r from-yellow-600 to-yellow-500 hover:from-yellow-500 hover:to-yellow-400 disabled:opacity-40 text-zinc-950 font-bold uppercase tracking-widest text-xs py-2.5 rounded-lg transition-all cursor-pointer disabled:cursor-not-allowed"
              >
                {busy ? <Loader2 size={14} className="animate-spin" /> : <Crown size={14} />}
                Presentar el sello
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
