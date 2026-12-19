import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { KeyRound, Loader2, Lock } from 'lucide-react';
import { BRAND } from '../brand';

type AuthState = 'checking' | 'locked' | 'open';

/**
 * Pantalla de desbloqueo cuando el backend corre con AGLAIA_API_KEY.
 * Si el server está en modo local (sin clave), entra directo.
 * Tras el login, la cookie HttpOnly viaja sola en los fetch same-origin.
 */
export default function AuthGate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>('checking');
  const [key, setKey] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch('/api/auth/check')
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((data: { authEnabled: boolean }) => setState('open'))
      .catch(() => setState('locked'));
  }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!key.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: key.trim() }),
      });
      if (res.ok) {
        setState('open');
        setKey('');
      } else {
        const data = await res.json().catch(() => ({}));
        setError(data?.error || 'Clave incorrecta.');
      }
    } catch {
      setError('No se pudo contactar al backend.');
    } finally {
      setBusy(false);
    }
  };

  if (state === 'open') return <>{children}</>;

  return (
    <div className="min-h-screen bg-zinc-950 flex items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <form
          onSubmit={submit}
          className="rounded-xl border border-yellow-900/40 bg-black/60 backdrop-blur px-8 py-9 shadow-[0_0_60px_rgba(212,175,55,0.08)]"
        >
          <div className="flex items-center justify-center mb-6">
            <div className="w-12 h-12 rounded-full bg-gradient-to-tr from-yellow-600 via-yellow-400 to-yellow-700 shadow-[0_0_24px_rgba(212,175,55,0.45)] flex items-center justify-center">
              {state === 'checking' ? (
                <Loader2 size={20} className="animate-spin text-zinc-900" />
              ) : (
                <Lock size={20} className="text-zinc-900" />
              )}
            </div>
          </div>

          <h1 className="text-center font-title text-2xl tracking-[0.3em] text-gold/90 mb-1">
            {BRAND.name.toUpperCase()}
          </h1>
          <p className="text-center text-[11px] uppercase tracking-[0.25em] text-zinc-500 mb-7">
            {BRAND.tagline}
          </p>

          <label className="block text-[10px] uppercase tracking-widest text-zinc-400 mb-2" htmlFor="aglaia-key">
            Clave del kernel
          </label>
          <div className="relative">
            <KeyRound size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-600" />
            <input
              id="aglaia-key"
              type="password"
              value={key}
              onChange={(e) => setKey(e.target.value)}
              autoFocus
              placeholder="AGLAIA_API_KEY"
              className="w-full bg-zinc-900/80 border border-zinc-700 rounded-md pl-9 pr-3 py-2.5 text-sm text-zinc-200 placeholder-zinc-600 outline-none focus:border-yellow-600/70 focus:ring-1 focus:ring-yellow-600/40 transition"
            />
          </div>

          {error && (
            <p className="mt-3 text-xs text-red-400/90 bg-red-950/40 border border-red-900/40 rounded px-3 py-2">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={busy || !key.trim()}
            className="mt-6 w-full rounded-md bg-gradient-to-tr from-yellow-600 to-yellow-500 text-zinc-950 font-semibold text-sm py-2.5 tracking-wide disabled:opacity-40 disabled:cursor-not-allowed hover:brightness-110 transition"
          >
            {busy ? 'Verificando…' : 'Desbloquear'}
          </button>

          <p className="mt-6 text-[10px] leading-relaxed text-zinc-600 text-center">
            El backend exige <code className="text-zinc-500">AGLAIA_API_KEY</code>.
            Definila en el <code className="text-zinc-500">.env</code> y usá la misma clave acá,
            o <code className="text-zinc-500">Authorization: Bearer</code> desde otros clientes.
          </p>
        </form>
      </div>
    </div>
  );
}
