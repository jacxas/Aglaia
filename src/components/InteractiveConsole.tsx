import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  Send,
  Volume2,
  Loader2,
  Square,
  Globe,
  ExternalLink,
  Copy,
  Check,
  BookmarkPlus,
  Trash2,
  ChevronDown,
  ChevronUp,
  PanelRightClose,
  PanelRightOpen,
  FileText,
  ArrowUpRight,
  Command,
} from 'lucide-react';
import VisualOrbe, { OrbeMaterial } from './VisualOrbe';
import { GroundingSource, Message } from '../types';
import {
  type AccentPalette,
  type AglaiaAppearance,
  DEFAULT_APPEARANCE,
  MATERIAL_LABELS,
  PALETTE_LABELS,
  SHAPE_LABELS,
  TYPOGRAPHY_LABELS,
  type VoiceTypography,
} from '../appearance';

export interface DialogueAgentStep {
  toolName: string;
  args: Record<string, unknown>;
  status: string;
  result?: unknown;
  timestamp: string;
}

export interface ScratchpadPreview {
  title: string;
  content: string;
  updated_at: string;
}

interface InteractiveConsoleProps {
  messages: Message[];
  setMessages: React.Dispatch<React.SetStateAction<Message[]>>;
  onSpeakText: (text: string, voice: string) => Promise<string>;
  onSendMessage: (
    text: string,
    history: Message[],
    enableGoogleSearch?: boolean
  ) => Promise<{
    text: string;
    sources?: GroundingSource[];
    searchQueries?: string[];
    agentSteps?: DialogueAgentStep[];
    appearance?: AglaiaAppearance;
  }>;
  theme?: 'dark' | 'light';
  isThinking?: boolean;
  isSpeaking?: boolean;
  orbeMood?: string;
  orbeMaterial?: OrbeMaterial;
  appearance?: AglaiaAppearance;
  scratchpads?: ScratchpadPreview[];
  activeAgentSteps?: DialogueAgentStep[];
  onSaveNote?: (title: string, content: string) => Promise<void>;
  onClearChat?: () => Promise<void>;
  onResetAppearance?: () => Promise<void>;
  onOpenWorkspace?: () => void;
}

interface SlashCommand {
  command: string;
  label: string;
  description: string;
  template: string;
  enableSearch?: boolean;
}

const SLASH_COMMANDS: SlashCommand[] = [
  {
    command: '/buscar',
    label: 'Búsqueda en vivo',
    description: 'Consultar información actualizada con Google Search',
    template: 'Investigue en vivo: ',
    enableSearch: true,
  },
  {
    command: '/nota',
    label: 'Guardar nota',
    description: 'Pedir a Aglaia que archive una nota en SQLite',
    template: 'Guarde una nota titulada "idea-clave" con el siguiente contenido: ',
  },
  {
    command: '/calcular',
    label: 'Cálculo exacto',
    description: 'Evaluar una expresión numérica con herramienta real',
    template: 'Calcule con precisión: ',
  },
  {
    command: '/estado',
    label: 'Estado del servidor',
    description: 'Consultar memoria, notas y configuración real',
    template: 'Indíqueme el estado actual del servidor y cuántas notas hay guardadas.',
  },
  {
    command: '/adagio',
    label: 'Adagio clásico',
    description: 'Solicitar una sentencia breve de repertorio',
    template: 'Compártame un adagio clásico sobre la escasez y la claridad.',
  },
  {
    command: '/vestir',
    label: 'Elegir su forma',
    description: 'Pedir a Aglaia que elija su atuendo y geometría actual',
    template: 'Elige tú misma cómo vestirte y qué forma geométrica adoptar para esta conversación.',
  },
];

const PALETTE_STYLES: Record<
  AccentPalette,
  {
    labelLight: string;
    labelDark: string;
    btn: string;
    focusDark: string;
    focusLight: string;
    spinner: string;
  }
> = {
  gold: {
    labelLight: 'text-amber-800',
    labelDark: 'text-yellow-400',
    btn: 'bg-yellow-600 hover:bg-yellow-500 text-zinc-950',
    focusDark: 'focus-within:border-yellow-600/60',
    focusLight: 'focus-within:border-amber-600/70',
    spinner: 'text-amber-600 dark:text-yellow-400',
  },
  slate: {
    labelLight: 'text-slate-700',
    labelDark: 'text-slate-300',
    btn: 'bg-slate-700 hover:bg-slate-600 text-white',
    focusDark: 'focus-within:border-slate-500',
    focusLight: 'focus-within:border-slate-600',
    spinner: 'text-slate-500 dark:text-slate-300',
  },
  emerald: {
    labelLight: 'text-emerald-800',
    labelDark: 'text-emerald-400',
    btn: 'bg-emerald-600 hover:bg-emerald-500 text-white',
    focusDark: 'focus-within:border-emerald-500/60',
    focusLight: 'focus-within:border-emerald-600/70',
    spinner: 'text-emerald-600 dark:text-emerald-400',
  },
  sapphire: {
    labelLight: 'text-sky-800',
    labelDark: 'text-sky-400',
    btn: 'bg-sky-600 hover:bg-sky-500 text-white',
    focusDark: 'focus-within:border-sky-500/60',
    focusLight: 'focus-within:border-sky-600/70',
    spinner: 'text-sky-600 dark:text-sky-400',
  },
  pearl: {
    labelLight: 'text-stone-700',
    labelDark: 'text-stone-200',
    btn: 'bg-stone-200 hover:bg-white text-zinc-900',
    focusDark: 'focus-within:border-stone-400/60',
    focusLight: 'focus-within:border-stone-500',
    spinner: 'text-stone-500 dark:text-stone-200',
  },
};

const TYPOGRAPHY_CLASSES: Record<VoiceTypography, string> = {
  editorial: 'font-display text-[19px] leading-[1.68]',
  classical: 'font-title text-[14.5px] leading-[1.9] tracking-[0.03em]',
  modern: 'font-sans text-[15px] leading-[1.68]',
};

const QUICK_PROMPTS = [
  {
    title: 'Investigar actualidad',
    prompt: 'Investigue en vivo los avances más recientes en modelos locales de IA.',
    search: true,
  },
  {
    title: 'Estado del sistema',
    prompt: 'Indíqueme el estado real del servidor, la base de datos y las notas guardadas.',
    search: false,
  },
  {
    title: 'Archivar una idea',
    prompt: 'Guarde una nota titulada "resumen-inicial" resumiendo las capacidades reales de Aglaia.',
    search: false,
  },
  {
    title: 'Cálculo preciso',
    prompt: 'Calcule (14850 * 1.21) - 1850 y presente el resultado desglosado.',
    search: false,
  },
];

const VOICES = [
  { id: 'Kore', label: 'Kore' },
  { id: 'Charon', label: 'Charon' },
  { id: 'Puck', label: 'Puck' },
  { id: 'Fenrir', label: 'Fenrir' },
  { id: 'Zephyr', label: 'Zephyr' },
];

export default function InteractiveConsole({
  messages,
  setMessages,
  onSpeakText,
  onSendMessage,
  theme = 'dark',
  isThinking = false,
  isSpeaking = false,
  orbeMood = 'happy',
  orbeMaterial = 'gold_liquid',
  appearance = DEFAULT_APPEARANCE,
  scratchpads = [],
  activeAgentSteps = [],
  onSaveNote,
  onClearChat,
  onResetAppearance,
  onOpenWorkspace,
}: InteractiveConsoleProps) {
  const paletteStyle = PALETTE_STYLES[appearance.accentPalette] || PALETTE_STYLES.gold;
  const proseClass = TYPOGRAPHY_CLASSES[appearance.voiceTypography] || TYPOGRAPHY_CLASSES.editorial;
  const isCustomAppearance = appearance.updatedBy !== 'default';
  const [inputText, setInputText] = useState('');
  const [activeVoice, setActiveVoice] = useState('Kore');
  const [enableGoogleSearch, setEnableGoogleSearch] = useState(true);
  const [autoSpeak, setAutoSpeak] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [isGeneratingSpeech, setIsGeneratingSpeech] = useState<string | null>(null);
  const [playingAudioId, setPlayingAudioId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [savedNoteId, setSavedNoteId] = useState<string | null>(null);
  const [savingNoteId, setSavingNoteId] = useState<string | null>(null);
  const [stepsByMessageId, setStepsByMessageId] = useState<Record<string, DialogueAgentStep[]>>({});
  const [expandedStepsId, setExpandedStepsId] = useState<string | null>(null);
  const [showContextRail, setShowContextRail] = useState(true);
  const [confirmClear, setConfirmClear] = useState(false);
  const [slashIndex, setSlashIndex] = useState(0);
  const [speechError, setSpeechError] = useState<string | null>(null);

  const chatEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const isLight = theme === 'light';

  // Auto-scroll smoothly when messages change
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, isSending]);

  // Auto-resize composer textarea cleanly
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [inputText]);

  // Slash command filtering when input starts with "/"
  const filteredSlashCommands = useMemo(() => {
    if (!inputText.startsWith('/') || inputText.includes('\n')) return [];
    const token = inputText.trim().toLowerCase();
    if (token.includes(' ')) return [];
    return SLASH_COMMANDS.filter(
      (cmd) =>
        cmd.command.startsWith(token) ||
        cmd.label.toLowerCase().includes(token.slice(1))
    );
  }, [inputText]);

  useEffect(() => {
    setSlashIndex(0);
  }, [filteredSlashCommands.length]);

  const userTurnCount = useMemo(
    () => messages.filter((m) => m.sender === 'user').length,
    [messages]
  );

  const hasOnlyWelcome = userTurnCount === 0 && messages.length <= 1;

  const stopAudio = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    setPlayingAudioId(null);
  };

  const playVoiceClip = async (messageId: string, text: string) => {
    setSpeechError(null);
    if (playingAudioId === messageId && audioRef.current) {
      stopAudio();
      return;
    }

    try {
      stopAudio();
      setIsGeneratingSpeech(messageId);
      const cleanText = text.replace(/[*_#`⚜️🔱]/g, '').trim();
      const base64Audio = await onSpeakText(cleanText, activeVoice);

      const binaryString = window.atob(base64Audio);
      const bytes = new Uint8Array(binaryString.length);
      for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }
      const blob = new Blob([bytes], { type: 'audio/wav' });
      const audioUrl = URL.createObjectURL(blob);

      const audio = new Audio(audioUrl);
      audioRef.current = audio;
      setPlayingAudioId(messageId);
      setIsGeneratingSpeech(null);

      audio.onended = () => {
        URL.revokeObjectURL(audioUrl);
        setPlayingAudioId(null);
        audioRef.current = null;
      };
      await audio.play();
    } catch {
      setIsGeneratingSpeech(null);
      setPlayingAudioId(null);
      setSpeechError('La síntesis de voz no está disponible en este entorno.');
    }
  };

  const handleCopy = (messageId: string, text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedId(messageId);
    setTimeout(() => setCopiedId((prev) => (prev === messageId ? null : prev)), 1800);
  };

  const handleSaveResponseAsNote = async (messageId: string, text: string) => {
    if (!onSaveNote || savingNoteId) return;
    setSavingNoteId(messageId);
    try {
      const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
      const slug = `dialogo-${stamp}`;
      await onSaveNote(slug, text);
      setSavedNoteId(messageId);
      setTimeout(() => setSavedNoteId((prev) => (prev === messageId ? null : prev)), 2400);
    } finally {
      setSavingNoteId(null);
    }
  };

  const applySlashCommand = (cmd: SlashCommand) => {
    if (cmd.enableSearch) {
      setEnableGoogleSearch(true);
    }
    setInputText(cmd.template);
    textareaRef.current?.focus();
  };

  const sendMessageText = async (rawText: string, searchOverride?: boolean) => {
    const clean = rawText.trim();
    if (!clean || isSending) return;

    const useSearch = typeof searchOverride === 'boolean' ? searchOverride : enableGoogleSearch;
    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const userMsg: Message = {
      id: `u-${Date.now()}`,
      sender: 'user',
      text: clean,
      timestamp: nowTime,
    };

    const historySnapshot = messages;
    setMessages((prev) => [...prev, userMsg]);
    setInputText('');
    setIsSending(true);
    setSpeechError(null);

    try {
      const reply = await onSendMessage(clean, historySnapshot, useSearch);
      const assistantId = `a-${Date.now()}`;
      const assistantMsg: Message = {
        id: assistantId,
        sender: 'assistant',
        text: reply.text,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        ...(reply.sources && reply.sources.length > 0 ? { sources: reply.sources } : {}),
        ...(reply.searchQueries && reply.searchQueries.length > 0
          ? { searchQueries: reply.searchQueries }
          : {}),
      };

      setMessages((prev) => [...prev, assistantMsg]);

      if (reply.agentSteps && reply.agentSteps.length > 0) {
        setStepsByMessageId((prev) => ({
          ...prev,
          [assistantId]: reply.agentSteps!,
        }));
      }

      if (autoSpeak) {
        setTimeout(() => {
          void playVoiceClip(assistantId, assistantMsg.text);
        }, 250);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'No se pudo completar la respuesta.';
      const errorMsg: Message = {
        id: `e-${Date.now()}`,
        sender: 'assistant',
        text: `La solicitud no pudo completarse: ${message}`,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
      setMessages((prev) => [...prev, errorMsg]);
    } finally {
      setIsSending(false);
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendMessageText(inputText);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (filteredSlashCommands.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSlashIndex((prev) => (prev + 1) % filteredSlashCommands.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSlashIndex(
          (prev) => (prev - 1 + filteredSlashCommands.length) % filteredSlashCommands.length
        );
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        applySlashCommand(filteredSlashCommands[slashIndex]);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setInputText('');
        return;
      }
    }

    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendMessageText(inputText);
    }
  };

  const handleConfirmClear = async () => {
    if (!onClearChat) return;
    stopAudio();
    await onClearChat();
    setStepsByMessageId({});
    setExpandedStepsId(null);
    setConfirmClear(false);
  };

  const insertNoteContext = (note: ScratchpadPreview) => {
    const snippet = note.content.length > 260 ? `${note.content.slice(0, 260)}...` : note.content;
    setInputText((prev) =>
      prev.trim()
        ? `${prev}\n\n[Nota "${note.title}"]: ${snippet}`
        : `Sobre mi nota "${note.title}" (${snippet}): `
    );
    textareaRef.current?.focus();
  };

  const stateLabel = isThinking || isSending
    ? 'Procesando'
    : isSpeaking
    ? 'Reproduciendo voz'
    : 'En espera';

  const formatStepResult = (val: unknown): string => {
    if (val === undefined || val === null) return '';
    if (typeof val === 'string') return val.length > 220 ? `${val.slice(0, 220)}…` : val;
    try {
      const json = JSON.stringify(val, null, 2);
      return json.length > 360 ? `${json.slice(0, 360)}…` : json;
    } catch {
      return String(val);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 md:px-6 py-5 md:py-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch min-h-[calc(100vh-128px)]">
        {/* Main Editorial Dialogue Stage */}
        <section
          className={`${
            showContextRail ? 'lg:col-span-8' : 'lg:col-span-12'
          } flex flex-col rounded-2xl border overflow-hidden transition-colors ${
            isLight
              ? 'bg-white border-zinc-200 text-zinc-900'
              : 'bg-[#0c0c0e] border-zinc-800/90 text-zinc-100'
          }`}
        >
          {/* Minimal Stage Toolbar */}
          <div
            className={`px-5 py-3 flex items-center justify-between gap-4 border-b shrink-0 ${
              isLight ? 'border-zinc-200/80' : 'border-zinc-800/80'
            }`}
          >
            <div className="flex items-center gap-2 text-xs min-w-0">
              <span className={`font-medium truncate ${isLight ? 'text-zinc-900' : 'text-zinc-100'}`}>
                Diálogo
              </span>
              <span className="opacity-35" aria-hidden="true">·</span>
              <span className={`font-mono tabular-nums whitespace-nowrap ${isLight ? 'text-zinc-500' : 'text-zinc-400'}`}>
                {userTurnCount} {userTurnCount === 1 ? 'consulta' : 'consultas'}
              </span>
              <span className="opacity-35" aria-hidden="true">·</span>
              <span className={`whitespace-nowrap ${isLight ? 'text-zinc-500' : 'text-zinc-400'}`}>
                {stateLabel}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {onClearChat && userTurnCount > 0 && (
                confirmClear ? (
                  <div className="flex items-center gap-1.5 text-xs">
                    <button
                      type="button"
                      onClick={handleConfirmClear}
                      className="px-2.5 py-1 rounded-md bg-rose-600 hover:bg-rose-500 text-white font-medium cursor-pointer whitespace-nowrap"
                    >
                      Confirmar
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClear(false)}
                      className={`px-2 py-1 rounded-md cursor-pointer whitespace-nowrap ${
                        isLight ? 'text-zinc-600 hover:bg-zinc-100' : 'text-zinc-400 hover:bg-zinc-800'
                      }`}
                    >
                      Cancelar
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmClear(true)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer whitespace-nowrap ${
                      isLight
                        ? 'text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100'
                        : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800/80'
                    }`}
                    title="Limpiar historial de diálogo"
                  >
                    <Trash2 size={13} />
                    <span className="hidden sm:inline">Limpiar</span>
                  </button>
                )
              )}
              <button
                type="button"
                onClick={() => setShowContextRail((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer whitespace-nowrap ${
                  isLight
                    ? 'text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100'
                    : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800/80'
                }`}
                title={showContextRail ? 'Ocultar panel lateral' : 'Mostrar panel lateral'}
              >
                {showContextRail ? <PanelRightClose size={14} /> : <PanelRightOpen size={14} />}
                <span className="hidden sm:inline">Contexto</span>
              </button>
            </div>
          </div>

          {/* Reading Stream (Monograph / Folio Layout — zero speech bubbles) */}
          <div className="flex-1 overflow-y-auto px-5 sm:px-8 md:px-10 py-8 space-y-0">
            <div className="max-w-3xl mx-auto">
              {hasOnlyWelcome ? (
                <div className="py-6 sm:py-10 space-y-8">
                  <div className="space-y-3 max-w-2xl">
                    <h2
                      className={`font-display text-3xl sm:text-4xl leading-tight font-medium tracking-tight [text-wrap:balance] ${
                        isLight ? 'text-zinc-900' : 'text-zinc-100'
                      }`}
                    >
                      Una conversación pensada para leer, verificar y guardar.
                    </h2>
                    <p
                      className={`text-sm sm:text-[15px] leading-relaxed ${
                        isLight ? 'text-zinc-600' : 'text-zinc-400'
                      }`}
                    >
                      Aglaia combina respuesta editorial con herramientas reales: búsqueda en vivo,
                      notas en SQLite, cálculos exactos y trazabilidad de cada paso. Escribe{' '}
                      <code className={`font-mono text-xs px-1.5 py-0.5 rounded ${isLight ? 'bg-zinc-100 text-zinc-800' : 'bg-zinc-900 text-yellow-300'}`}>
                        /
                      </code>{' '}
                      en el editor para ver comandos rápidos.
                    </p>
                  </div>

                  {/* Single-level starter grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {QUICK_PROMPTS.map((item) => (
                      <button
                        key={item.title}
                        type="button"
                        onClick={() => void sendMessageText(item.prompt, item.search)}
                        className={`text-left p-4 rounded-xl border transition-colors cursor-pointer group ${
                          isLight
                            ? 'bg-zinc-50/70 hover:bg-zinc-100 border-zinc-200/90'
                            : 'bg-zinc-900/40 hover:bg-zinc-900/80 border-zinc-800'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span className={`text-sm font-medium ${isLight ? 'text-zinc-900' : 'text-zinc-100'}`}>
                            {item.title}
                          </span>
                          <ArrowUpRight
                            size={14}
                            className={`transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 ${
                              isLight ? 'text-zinc-400' : 'text-zinc-500'
                            }`}
                          />
                        </div>
                        <p className={`text-xs leading-relaxed line-clamp-2 ${isLight ? 'text-zinc-600' : 'text-zinc-400'}`}>
                          {item.prompt}
                        </p>
                      </button>
                    ))}
                  </div>

                  {/* Also display initial persisted/welcome message quietly below */}
                  {messages.length === 1 && (
                    <div
                      className={`pt-6 border-t ${
                        isLight ? 'border-zinc-200/80' : 'border-zinc-800/80'
                      }`}
                    >
                      <div className={`flex items-center gap-2 text-xs mb-2 ${isLight ? 'text-zinc-500' : 'text-zinc-500'}`}>
                        <span className={`font-medium ${isLight ? paletteStyle.labelLight : paletteStyle.labelDark}`}>Aglaia</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{messages[0].timestamp}</span>
                      </div>
                      <p
                        className={`${proseClass} max-w-[66ch] ${
                          isLight ? 'text-zinc-800' : 'text-zinc-200'
                        }`}
                      >
                        {messages[0].text}
                      </p>
                    </div>
                  )}
                </div>
              ) : (
                <div className="divide-y divide-zinc-200/80 dark:divide-zinc-800/80">
                  {messages.map((msg) => {
                    const isUser = msg.sender === 'user';
                    const msgSteps = stepsByMessageId[msg.id] || [];
                    const isStepsOpen = expandedStepsId === msg.id;

                    if (isUser) {
                      return (
                        <article key={msg.id} className="py-6 first:pt-2">
                          <div className={`flex items-center gap-2 text-xs mb-2 ${isLight ? 'text-zinc-500' : 'text-zinc-500'}`}>
                            <span className={`font-medium ${isLight ? 'text-zinc-900' : 'text-zinc-200'}`}>
                              Tú
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">{msg.timestamp}</span>
                          </div>
                          <p
                            className={`text-[15px] leading-relaxed font-medium whitespace-pre-wrap max-w-[68ch] ${
                              isLight ? 'text-zinc-900' : 'text-zinc-100'
                            }`}
                          >
                            {msg.text}
                          </p>
                        </article>
                      );
                    }

                    return (
                      <article key={msg.id} className="py-6 first:pt-2 space-y-4">
                        <div className="flex items-center justify-between gap-3">
                          <div className={`flex items-center gap-2 text-xs ${isLight ? 'text-zinc-500' : 'text-zinc-500'}`}>
                            <span className={`font-medium ${isLight ? paletteStyle.labelLight : paletteStyle.labelDark}`}>
                              Aglaia
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">{msg.timestamp}</span>
                            {msgSteps.length > 0 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono tabular-nums">
                                  {msgSteps.length} {msgSteps.length === 1 ? 'herramienta' : 'herramientas'}
                                </span>
                              </>
                            )}
                          </div>
                        </div>

                        <div
                          className={`${proseClass} whitespace-pre-wrap max-w-[66ch] ${
                            isLight ? 'text-zinc-800' : 'text-zinc-100/95 tracking-[0.005em]'
                          }`}
                        >
                          {msg.text}
                        </div>

                        {/* Expandable real tool execution trace */}
                        {msgSteps.length > 0 && (
                          <div className="pt-1">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedStepsId((prev) => (prev === msg.id ? null : msg.id))
                              }
                              className={`inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer transition-colors ${
                                isLight
                                  ? 'text-zinc-600 hover:text-zinc-900'
                                  : 'text-zinc-400 hover:text-zinc-100'
                              }`}
                            >
                              {isStepsOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                              <span>
                                {isStepsOpen ? 'Ocultar' : 'Ver'} pasos ejecutados ({msgSteps.length})
                              </span>
                            </button>

                            {isStepsOpen && (
                              <div
                                className={`mt-2.5 divide-y rounded-xl border px-4 ${
                                  isLight
                                    ? 'bg-zinc-50 border-zinc-200 divide-zinc-200'
                                    : 'bg-zinc-900/50 border-zinc-800 divide-zinc-800'
                                }`}
                              >
                                {msgSteps.map((step, idx) => (
                                  <div key={`${step.toolName}-${idx}`} className="py-3 space-y-1">
                                    <div className="flex items-center justify-between gap-2 text-xs">
                                      <span className={`font-mono font-medium ${isLight ? 'text-zinc-900' : 'text-zinc-200'}`}>
                                        {step.toolName}
                                      </span>
                                      <span className={`font-mono ${isLight ? 'text-zinc-500' : 'text-zinc-400'}`}>
                                        {step.status} · {step.timestamp}
                                      </span>
                                    </div>
                                    {step.result !== undefined && (
                                      <pre
                                        className={`text-[11px] font-mono leading-relaxed overflow-x-auto whitespace-pre-wrap break-words ${
                                          isLight ? 'text-zinc-600' : 'text-zinc-400'
                                        }`}
                                      >
                                        {formatStepResult(step.result)}
                                      </pre>
                                    )}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}

                        {/* Real Google Search Grounding Sources */}
                        {((msg.sources && msg.sources.length > 0) ||
                          (msg.searchQueries && msg.searchQueries.length > 0)) && (
                          <div className="pt-2 space-y-2">
                            <div className={`flex items-center gap-1.5 text-xs ${isLight ? 'text-zinc-500' : 'text-zinc-400'}`}>
                              <Globe size={12} />
                              <span>Fuentes consultadas</span>
                              {msg.searchQueries && msg.searchQueries.length > 0 && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="truncate">{msg.searchQueries.join(' / ')}</span>
                                </>
                              )}
                            </div>
                            {msg.sources && msg.sources.length > 0 && (
                              <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs">
                                {msg.sources.slice(0, 6).map((src, sIdx) => {
                                  const safeUri =
                                    typeof src.uri === 'string' && /^https?:\/\//i.test(src.uri)
                                      ? src.uri
                                      : null;
                                  return safeUri ? (
                                    <a
                                      key={`${src.uri}-${sIdx}`}
                                      href={safeUri}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className={`inline-flex items-center gap-1 underline decoration-dotted underline-offset-4 transition-colors max-w-[260px] ${
                                        isLight
                                          ? 'text-zinc-700 hover:text-amber-800'
                                          : 'text-zinc-300 hover:text-yellow-300'
                                      }`}
                                      title={src.uri}
                                    >
                                      <ExternalLink size={11} className="shrink-0" />
                                      <span className="truncate">{src.title}</span>
                                    </a>
                                  ) : (
                                    <span
                                      key={`${src.uri}-${sIdx}`}
                                      className="truncate max-w-[260px] opacity-60"
                                      title={src.uri}
                                    >
                                      {src.title}
                                    </span>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        )}

                        {/* Quiet Editorial Action Strip */}
                        <div className="flex items-center gap-4 pt-1 text-xs">
                          <button
                            type="button"
                            onClick={() => void playVoiceClip(msg.id, msg.text)}
                            disabled={isGeneratingSpeech !== null && isGeneratingSpeech !== msg.id}
                            className={`inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40 ${
                              isLight
                                ? 'text-zinc-500 hover:text-zinc-900'
                                : 'text-zinc-400 hover:text-yellow-300'
                            }`}
                          >
                            {isGeneratingSpeech === msg.id ? (
                              <Loader2 size={13} className="animate-spin" />
                            ) : playingAudioId === msg.id ? (
                              <Square size={11} className="fill-current" />
                            ) : (
                              <Volume2 size={13} />
                            )}
                            <span>
                              {isGeneratingSpeech === msg.id
                                ? 'Sintetizando...'
                                : playingAudioId === msg.id
                                ? 'Detener'
                                : 'Escuchar'}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleCopy(msg.id, msg.text)}
                            className={`inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                              isLight
                                ? 'text-zinc-500 hover:text-zinc-900'
                                : 'text-zinc-400 hover:text-zinc-100'
                            }`}
                          >
                            {copiedId === msg.id ? <Check size={13} /> : <Copy size={13} />}
                            <span>{copiedId === msg.id ? 'Copiado' : 'Copiar'}</span>
                          </button>

                          {onSaveNote && (
                            <button
                              type="button"
                              onClick={() => void handleSaveResponseAsNote(msg.id, msg.text)}
                              disabled={savingNoteId === msg.id}
                              className={`inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40 ${
                                savedNoteId === msg.id
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : isLight
                                  ? 'text-zinc-500 hover:text-zinc-900'
                                  : 'text-zinc-400 hover:text-zinc-100'
                              }`}
                            >
                              {savingNoteId === msg.id ? (
                                <Loader2 size={13} className="animate-spin" />
                              ) : savedNoteId === msg.id ? (
                                <Check size={13} />
                              ) : (
                                <BookmarkPlus size={13} />
                              )}
                              <span>{savedNoteId === msg.id ? 'Guardado en notas' : 'Guardar nota'}</span>
                            </button>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}

              {isSending && (
                <div
                  className={`py-6 flex items-center gap-2.5 text-sm border-t ${
                    isLight
                      ? 'border-zinc-200/80 text-zinc-600'
                      : 'border-zinc-800/80 text-zinc-400'
                  }`}
                >
                  <Loader2 size={15} className={`animate-spin ${paletteStyle.spinner}`} />
                  <span className="font-display text-lg">Aglaia está formulando la respuesta...</span>
                </div>
              )}

              {speechError && (
                <p className="mt-3 text-xs text-rose-500" role="alert">
                  {speechError}
                </p>
              )}

              <div ref={chatEndRef} />
            </div>
          </div>

          {/* Modern Command Composer */}
          <div
            className={`px-4 sm:px-8 pb-5 pt-3 border-t shrink-0 relative ${
              isLight ? 'border-zinc-200/80 bg-zinc-50/50' : 'border-zinc-800/80 bg-[#09090b]'
            }`}
          >
            <div className="max-w-3xl mx-auto relative">
              {/* Slash Command Palette */}
              {filteredSlashCommands.length > 0 && (
                <div
                  role="listbox"
                  aria-label="Comandos rápidos"
                  className={`mb-2 rounded-xl border overflow-hidden shadow-xl ${
                    isLight
                      ? 'bg-white border-zinc-200'
                      : 'bg-[#121215] border-zinc-800'
                  }`}
                >
                  {filteredSlashCommands.map((cmd, idx) => (
                    <button
                      key={cmd.command}
                      type="button"
                      role="option"
                      aria-selected={idx === slashIndex}
                      onClick={() => applySlashCommand(cmd)}
                      className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-4 text-xs transition-colors cursor-pointer ${
                        idx === slashIndex
                          ? isLight
                            ? 'bg-zinc-100 text-zinc-900'
                            : 'bg-zinc-800 text-zinc-100'
                          : isLight
                          ? 'text-zinc-700 hover:bg-zinc-50'
                          : 'text-zinc-300 hover:bg-zinc-900'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className={`font-mono font-semibold shrink-0 ${isLight ? paletteStyle.labelLight : paletteStyle.labelDark}`}>
                          {cmd.command}
                        </span>
                        <span className="truncate">{cmd.label}</span>
                      </div>
                      <span className={`hidden sm:inline truncate text-[11px] ${isLight ? 'text-zinc-500' : 'text-zinc-500'}`}>
                        {cmd.description}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              <form
                onSubmit={handleFormSubmit}
                className={`rounded-2xl border transition-colors ${
                  isLight
                    ? `bg-white border-zinc-300 ${paletteStyle.focusLight}`
                    : `bg-zinc-950 border-zinc-800 ${paletteStyle.focusDark}`
                }`}
              >
                <textarea
                  ref={textareaRef}
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder="Escribe tu consulta o / para comandos rápidos..."
                  rows={1}
                  disabled={isSending}
                  className={`w-full resize-none bg-transparent px-4 pt-3.5 pb-2 text-[15px] leading-relaxed outline-none disabled:opacity-60 ${
                    isLight
                      ? 'text-zinc-900 placeholder:text-zinc-400'
                      : 'text-zinc-100 placeholder:text-zinc-500'
                  }`}
                />

                <div className="px-3 pb-3 pt-1 flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => setEnableGoogleSearch((prev) => !prev)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        enableGoogleSearch
                          ? isLight
                            ? 'bg-emerald-50 text-emerald-800'
                            : 'bg-emerald-950/50 text-emerald-300'
                          : isLight
                          ? 'text-zinc-500 hover:bg-zinc-100'
                          : 'text-zinc-400 hover:bg-zinc-900'
                      }`}
                      title="Activar o desactivar búsqueda en vivo con Google Search"
                    >
                      <Globe size={13} />
                      <span>Búsqueda {enableGoogleSearch ? 'activa' : 'apagada'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setInputText('/');
                        textareaRef.current?.focus();
                      }}
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer whitespace-nowrap ${
                        isLight
                          ? 'text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100'
                          : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900'
                      }`}
                      title="Abrir comandos rápidos"
                    >
                      <Command size={12} />
                      <span>Comandos</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span className={`hidden sm:inline text-[11px] ${isLight ? 'text-zinc-400' : 'text-zinc-500'}`}>
                      Enter enviar · Shift+Enter línea
                    </span>
                    <button
                      type="submit"
                      disabled={!inputText.trim() || isSending}
                      className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed whitespace-nowrap ${paletteStyle.btn}`}
                    >
                      {isSending ? <Loader2 size={14} className="animate-spin" /> : <Send size={13} />}
                      <span>Enviar</span>
                    </button>
                  </div>
                </div>
              </form>
            </div>
          </div>
        </section>

        {/* Quiet Live Context Rail */}
        {showContextRail && (
          <aside className="lg:col-span-4 flex flex-col gap-5">
            {/* Compact Orb + Live Voice Controls */}
            <div
              className={`rounded-2xl border p-5 space-y-5 ${
                isLight
                  ? 'bg-white border-zinc-200 text-zinc-900'
                  : 'bg-[#0c0c0e] border-zinc-800/90 text-zinc-100'
              }`}
            >
              <div className="flex flex-col items-center text-center">
                <VisualOrbe
                  isThinking={isThinking || isSending}
                  isSpeaking={isSpeaking || playingAudioId !== null}
                  mood={orbeMood}
                  material={orbeMaterial}
                  shape={appearance.orbShape}
                />
                <h3 className="font-display text-xl font-medium mt-1">
                  {isThinking || isSending
                    ? 'Analizando consulta'
                    : isSpeaking || playingAudioId !== null
                    ? 'Reproduciendo voz'
                    : 'Lista para dialogar'}
                </h3>
                <p className={`text-xs mt-1 ${isLight ? 'text-zinc-500' : 'text-zinc-400'}`}>
                  {SHAPE_LABELS[appearance.orbShape]} · {MATERIAL_LABELS[appearance.orbMaterial]} ·{' '}
                  {PALETTE_LABELS[appearance.accentPalette]} · {TYPOGRAPHY_LABELS[appearance.voiceTypography]}
                </p>
                {appearance.rationale && (
                  <p
                    className={`text-[11.5px] italic mt-2 leading-relaxed max-w-[28ch] ${
                      isLight ? 'text-zinc-600' : 'text-zinc-400'
                    }`}
                  >
                    “{appearance.rationale}”
                  </p>
                )}
                <div className="flex items-center justify-center gap-3 mt-3 text-xs">
                  <button
                    type="button"
                    disabled={isSending}
                    onClick={() =>
                      void sendMessageText(
                        'Según el tono y el contenido actual de nuestra conversación, elige tú misma cómo vestirte y qué forma geométrica adoptar.'
                      )
                    }
                    className={`underline decoration-dotted underline-offset-4 transition-colors cursor-pointer disabled:opacity-40 ${
                      isLight ? paletteStyle.labelLight : paletteStyle.labelDark
                    } hover:opacity-80`}
                  >
                    Que elija su forma
                  </button>
                  {onResetAppearance && isCustomAppearance && (
                    <button
                      type="button"
                      onClick={() => void onResetAppearance()}
                      className={`transition-colors cursor-pointer ${
                        isLight ? 'text-zinc-500 hover:text-zinc-900' : 'text-zinc-500 hover:text-zinc-200'
                      }`}
                    >
                      Restaurar
                    </button>
                  )}
                </div>
              </div>

              <div
                className={`pt-4 border-t space-y-3 ${
                  isLight ? 'border-zinc-200' : 'border-zinc-800/80'
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <label
                    htmlFor="aglaia-voice-select"
                    className={`text-xs ${isLight ? 'text-zinc-600' : 'text-zinc-400'}`}
                  >
                    Voz de respuesta
                  </label>
                  <select
                    id="aglaia-voice-select"
                    value={activeVoice}
                    onChange={(e) => setActiveVoice(e.target.value)}
                    className={`text-xs font-medium px-2.5 py-1.5 rounded-lg border outline-none cursor-pointer ${
                      isLight
                        ? 'bg-zinc-50 border-zinc-200 text-zinc-900'
                        : 'bg-zinc-900 border-zinc-700 text-zinc-100'
                    }`}
                  >
                    {VOICES.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                </div>

                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <span className={`text-xs ${isLight ? 'text-zinc-600' : 'text-zinc-400'}`}>
                    Leer respuestas automáticamente
                  </span>
                  <input
                    type="checkbox"
                    checked={autoSpeak}
                    onChange={(e) => setAutoSpeak(e.target.checked)}
                    className="accent-yellow-600 h-4 w-4 cursor-pointer"
                  />
                </label>
              </div>
            </div>

            {/* Recent Scratchpads Context */}
            <div
              className={`rounded-2xl border p-5 flex-1 flex flex-col gap-3 ${
                isLight
                  ? 'bg-white border-zinc-200 text-zinc-900'
                  : 'bg-[#0c0c0e] border-zinc-800/90 text-zinc-100'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold">Notas recientes</h3>
                <span className={`text-xs font-mono tabular-nums ${isLight ? 'text-zinc-500' : 'text-zinc-400'}`}>
                  {scratchpads.length}
                </span>
              </div>

              {scratchpads.length === 0 ? (
                <p className={`text-xs leading-relaxed ${isLight ? 'text-zinc-500' : 'text-zinc-400'}`}>
                  Aún no hay notas guardadas. Usa <span className="font-medium">Guardar nota</span> en
                  cualquier respuesta o escribe <code className="font-mono">/nota</code> para crear una.
                </p>
              ) : (
                <div className="divide-y divide-zinc-200/80 dark:divide-zinc-800/80">
                  {scratchpads.slice(0, 5).map((note) => (
                    <button
                      key={note.title}
                      type="button"
                      onClick={() => insertNoteContext(note)}
                      className="w-full py-2.5 text-left group cursor-pointer"
                      title="Insertar esta nota como contexto en el editor"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-xs font-medium flex items-center gap-1.5 truncate ${
                            isLight
                              ? 'text-zinc-800 group-hover:text-amber-800'
                              : 'text-zinc-200 group-hover:text-yellow-300'
                          }`}
                        >
                          <FileText size={12} className="shrink-0 opacity-60" />
                          <span className="truncate">{note.title}</span>
                        </span>
                      </div>
                      <p className={`text-[11px] line-clamp-1 mt-0.5 pl-4.5 ${isLight ? 'text-zinc-500' : 'text-zinc-500'}`}>
                        {note.content}
                      </p>
                    </button>
                  ))}
                </div>
              )}

              {/* Latest real agent steps summary */}
              {activeAgentSteps.length > 0 && (
                <div
                  className={`pt-3 mt-1 border-t space-y-1.5 ${
                    isLight ? 'border-zinc-200' : 'border-zinc-800/80'
                  }`}
                >
                  <p className={`text-xs font-medium ${isLight ? 'text-zinc-700' : 'text-zinc-300'}`}>
                    Últimas herramientas usadas
                  </p>
                  <div className="space-y-1">
                    {activeAgentSteps.slice(0, 4).map((step, i) => (
                      <div
                        key={`${step.toolName}-${i}`}
                        className="flex items-center justify-between gap-2 text-[11px] font-mono"
                      >
                        <span className={`truncate ${isLight ? 'text-zinc-600' : 'text-zinc-400'}`}>
                          {step.toolName}
                        </span>
                        <span className={`shrink-0 ${isLight ? 'text-zinc-500' : 'text-zinc-500'}`}>
                          {step.status}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {onOpenWorkspace && (
                <button
                  type="button"
                  onClick={onOpenWorkspace}
                  className={`mt-auto pt-3 border-t w-full flex items-center justify-between text-xs font-medium transition-colors cursor-pointer ${
                    isLight
                      ? 'border-zinc-200 text-zinc-700 hover:text-zinc-950'
                      : 'border-zinc-800/80 text-zinc-300 hover:text-yellow-300'
                  }`}
                >
                  <span>Abrir consola, notas y SQLite</span>
                  <ArrowUpRight size={14} />
                </button>
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
