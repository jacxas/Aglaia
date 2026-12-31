import { useEffect, useState, type FormEvent } from 'react';
import { Crown, KeyRound, Loader2, ShieldCheck, X, Copy, Check } from 'lucide-react';

interface Whoami {
  role: 'creator' | 'user' | 'guest';
  recognized: boolean;
  name: string | null;
  telegramLinked: boolean;
  recognitionAvailable: boolean;
  privileges: string[];
}

const PRIVACY_ENV_SNIPPET = 'AGLAIA_CREATOR_KEY="mi-clave-secreta"';

/**
 * Sello del Creador: reconoce al operador como creador de Aglaia.
 * - Si está reconocido: muestra el nombre y cantidad de prerrogativas con opción de retirar.
 * - Si NO hay ninguna clave configurada en el servidor (recognitionAvailable === false):
 *   abre una guía clara explicando cómo definir AGLAIA_CREATOR_KEY en .env, en lugar de
 *   pedir una contraseña que siempre será rechazada.
 * - Si hay clave configurada: permite presentarla vía /api/creator/present (cookie HttpOnly).
 */
export default function CreatorSeal({ theme }: { theme: 'light' | 'dark' }) {
  const [whoami, setWhoami] = useState<Whoami | null>(null);
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copiedSnippet, setCopiedSnippet] = useState(false);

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
        setError(data?.error || 'La clave no coincide.');
      }
    } catch {
      setError('No se pudo contactar al servidor.');
    } finally {
      setBusy(false);
    }
  };

  const withdraw = async () => {
    await fetch('/api/creator/withdraw', { method: 'POST' }).catch(() => {});
    load();
  };

  const copySnippet = () => {
    navigator.clipboard?.writeText(PRIVACY_ENV_SNIPPET).catch(() => {});
    setCopiedSnippet(true);
    setTimeout(() => setCopiedSnippet(false), 1800);
  };

  if (!whoami) return null;

  if (whoami.recognized) {
    return (
      <div
        className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs whitespace-nowrap shrink-0 ${
          theme === 'light'
            ? 'bg-amber-50/80 text-amber-900 border-amber-300/80'
            : 'bg-yellow-950/30 text-yellow-300 border-yellow-700/40'
        }`}
        title={`Reconocido como ${whoami.name}`}
      >
        <Crown size={13} className="shrink-0" />
        <span className="font-medium">{whoami.name}</span>
        <span className="opacity-50" aria-hidden="true">·</span>
        <span className="font-mono tabular-nums opacity-80">{whoami.privileges.length} permisos</span>
        <button
          type="button"
          onClick={withdraw}
          className="ml-1 underline decoration-dotted underline-offset-2 hover:opacity-75 cursor-pointer text-[11px]"
          title="Retirar el sello en este navegador"
        >
          Retirar
        </button>
      </div>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setError(null);
          setOpen(true);
        }}
        className={`flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
          theme === 'light'
            ? 'bg-white hover:bg-zinc-50 text-zinc-700 border-zinc-200'
            : 'bg-zinc-900/70 hover:bg-zinc-800/80 text-zinc-300 border-zinc-800 hover:text-yellow-300'
        }`}
        title={
          whoami.recognitionAvailable
            ? 'Identificarse con la clave del Creador'
            : 'Ver cómo configurar la clave del Creador'
        }
      >
        <ShieldCheck size={14} className="shrink-0" />
        <span>{whoami.recognitionAvailable ? 'Sello del Creador' : 'Configurar Sello'}</span>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <div
            className={`w-full max-w-md rounded-2xl border p-6 sm:p-7 relative shadow-2xl ${
              theme === 'light'
                ? 'bg-white border-zinc-200 text-zinc-900'
                : 'bg-[#101012] border-zinc-800 text-zinc-100'
            }`}
          >
            <button
              type="button"
              onClick={() => setOpen(false)}
              className={`absolute top-4 right-4 p-1.5 rounded-lg transition-colors cursor-pointer ${
                theme === 'light' ? 'text-zinc-500 hover:bg-zinc-100' : 'text-zinc-400 hover:bg-zinc-800'
              }`}
              aria-label="Cerrar"
            >
              <X size={16} />
            </button>

            <div className="flex items-center gap-3 mb-4">
              <div
                className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${
                  theme === 'light'
                    ? 'bg-amber-50 border-amber-200 text-amber-700'
                    : 'bg-yellow-950/30 border-yellow-700/40 text-yellow-400'
                }`}
              >
                <Crown size={18} />
              </div>
              <div>
                <h2 className="text-base font-semibold tracking-tight">Sello del Creador</h2>
                <p className={`text-xs ${theme === 'light' ? 'text-zinc-500' : 'text-zinc-400'}`}>
                  {whoami.recognitionAvailable
                    ? 'Identificación con clave privada'
                    : 'Clave aún no configurada'}
                </p>
              </div>
            </div>

            {!whoami.recognitionAvailable ? (
              <div className="space-y-4">
                <p className={`text-sm leading-relaxed ${theme === 'light' ? 'text-zinc-600' : 'text-zinc-300'}`}>
                  No existe ninguna clave fija de fábrica. Para activar el Sello del Creador, define
                  tu propia clave en el archivo <code className="font-mono text-xs">.env</code> y
                  reinicia el servidor.
                </p>

                <div
                  className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border font-mono text-xs ${
                    theme === 'light'
                      ? 'bg-zinc-50 border-zinc-200 text-zinc-800'
                      : 'bg-black/50 border-zinc-800 text-yellow-200'
                  }`}
                >
                  <code className="truncate">{PRIVACY_ENV_SNIPPET}</code>
                  <button
                    type="button"
                    onClick={copySnippet}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-sans font-medium transition-colors cursor-pointer shrink-0 ${
                      theme === 'light'
                        ? 'bg-white border border-zinc-200 text-zinc-700 hover:bg-zinc-100'
                        : 'bg-zinc-800 text-zinc-200 hover:bg-zinc-700'
                    }`}
                  >
                    {copiedSnippet ? <Check size={12} /> : <Copy size={12} />}
                    {copiedSnippet ? 'Copiado' : 'Copiar'}
                  </button>
                </div>

                <p className={`text-xs leading-relaxed ${theme === 'light' ? 'text-zinc-500' : 'text-zinc-400'}`}>
                  Si ya usas <code className="font-mono">AGLAIA_API_KEY</code> sin definir una clave
                  de Creador separada, tu clave de API ya te reconoce automáticamente como Creador.
                </p>

                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className={`w-full py-2.5 px-4 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                    theme === 'light'
                      ? 'bg-zinc-900 hover:bg-zinc-800 text-white'
                      : 'bg-zinc-100 hover:bg-white text-zinc-950'
                  }`}
                >
                  Entendido
                </button>
              </div>
            ) : (
              <form onSubmit={submit} className="space-y-4">
                <p className={`text-sm leading-relaxed ${theme === 'light' ? 'text-zinc-600' : 'text-zinc-400'}`}>
                  Ingresa la clave que definiste en <code className="font-mono text-xs">AGLAIA_CREATOR_KEY</code>{' '}
                  para desbloquear privilegios de administración y política en vivo.
                </p>
                <div>
                  <label
                    className={`block text-xs font-medium mb-1.5 ${
                      theme === 'light' ? 'text-zinc-700' : 'text-zinc-300'
                    }`}
                    htmlFor="creator-key"
                  >
                    Clave del Creador
                  </label>
                  <div className="relative">
                    <KeyRound
                      size={14}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500"
                    />
                    <input
                      id="creator-key"
                      type="password"
                      value={key}
                      onChange={(e) => setKey(e.target.value)}
                      placeholder="Escribe tu clave secreta"
                      autoFocus
                      className={`w-full border rounded-xl pl-9 pr-3 py-2.5 text-sm outline-none transition-colors ${
                        theme === 'light'
                          ? 'bg-zinc-50 border-zinc-300 text-zinc-900 focus:border-amber-600 placeholder:text-zinc-400'
                          : 'bg-black/60 border-zinc-700 text-zinc-100 focus:border-yellow-500 placeholder:text-zinc-600'
                      }`}
                    />
                  </div>
                </div>
                {error && (
                  <p className="text-xs text-rose-500 font-medium" role="alert">
                    {error}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={busy || !key.trim()}
                  className="w-full flex items-center justify-center gap-2 bg-yellow-600 hover:bg-yellow-500 disabled:opacity-40 text-zinc-950 font-semibold text-xs py-2.5 px-4 rounded-xl transition-colors cursor-pointer disabled:cursor-not-allowed"
                >
                  {busy ? <Loader2 size={14} className="animate-spin" /> : <Crown size={14} />}
                  Confirmar identidad
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
}
