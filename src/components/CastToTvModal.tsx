import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Cast,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  FastForward,
  Maximize2,
  Monitor,
  MousePointer2,
  Play,
  Power,
  Rewind,
  RotateCw,
  Smartphone,
  Target,
  Tv,
  Undo2,
  Volume1,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { Movie } from '../types/movie';
import {
  CastRemoteCommand,
  PREFERRED_LANGUAGES,
  formatTvCode,
  getLanguageLabel,
  sendTvCastCommand,
  toCastMediaPayload,
} from '../utils/castClient';

interface StreamSourceOption {
  id: string;
  label: string;
}

interface CastToTvModalProps {
  isOpen: boolean;
  onClose: () => void;
  movie: Movie;
  season: number;
  episode: number;
  isTv: boolean;
  isAnime: boolean;
  animeDub: boolean;
  preferredLanguage: string;
  onSelectLanguage: (lang: string) => void;
  activeServerId: string;
  sources: StreamSourceOption[];
  pairedCode: string | null;
  autoSync: boolean;
  onToggleAutoSync: (next: boolean) => void;
  onPaired: (code: string) => void;
  onDisconnected: () => void;
  onOpenTvReceiver: () => void;
  onSelectServer: (serverId: string) => void;
  onStepEpisode: (delta: number) => void;
  onToggleDub: () => void;
}

interface PresentationRequestCtor {
  new (urls: string[]): {
    start: () => Promise<unknown>;
  };
}

export const CastToTvModal: React.FC<CastToTvModalProps> = ({
  isOpen,
  onClose,
  movie,
  season,
  episode,
  isTv,
  isAnime,
  animeDub,
  preferredLanguage,
  onSelectLanguage,
  activeServerId,
  sources,
  pairedCode,
  autoSync,
  onToggleAutoSync,
  onPaired,
  onDisconnected,
  onOpenTvReceiver,
  onSelectServer,
  onStepEpisode,
  onToggleDub,
}) => {
  const [codeInput, setCodeInput] = useState<string>(pairedCode || '');
  const [busy, setBusy] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState<boolean>(false);

  useEffect(() => {
    if (isOpen) {
      setCodeInput(pairedCode || '');
      setError(null);
      setStatusMsg(null);
    }
  }, [isOpen, pairedCode]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const tvReceiverUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/tv` : '/tv';

  const supportsPresentation =
    typeof window !== 'undefined' &&
    Boolean((window as unknown as { PresentationRequest?: PresentationRequestCtor }).PresentationRequest);

  const handleCastWithCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = codeInput.replace(/\D+/g, '').slice(0, 6);
    if (clean.length !== 6) {
      setError('Enter the 6-digit code shown on your TV screen.');
      return;
    }
    setBusy(true);
    setError(null);
    setStatusMsg(null);
    try {
      await sendTvCastCommand(clean, {
        action: 'load',
        media: toCastMediaPayload(movie),
        season,
        episode,
        serverId: activeServerId,
        dub: animeDub,
        language: preferredLanguage,
        controllerName: 'Web Player',
      });
      onPaired(clean);
      setStatusMsg(`Now casting "${movie.title}" to TV ${formatTvCode(clean)}.`);
    } catch (err) {
      setError((err as Error).message || 'Could not connect to that TV code.');
    } finally {
      setBusy(false);
    }
  };

  const handleSendCurrent = async () => {
    if (!pairedCode) return;
    setBusy(true);
    setError(null);
    setStatusMsg(null);
    try {
      await sendTvCastCommand(pairedCode, {
        action: 'load',
        media: toCastMediaPayload(movie),
        season,
        episode,
        serverId: activeServerId,
        dub: animeDub,
        language: preferredLanguage,
        controllerName: 'Web Player',
      });
      setStatusMsg(`Sent "${movie.title}" to TV.`);
    } catch (err) {
      setError((err as Error).message || 'TV session expired.');
    } finally {
      setBusy(false);
    }
  };

  const handleReloadTv = async () => {
    if (!pairedCode) return;
    setBusy(true);
    setError(null);
    try {
      await sendTvCastCommand(pairedCode, {
        action: 'reload',
        controllerName: 'Web Player',
      });
      setStatusMsg('Reloaded stream on TV.');
    } catch (err) {
      setError((err as Error).message || 'TV session expired.');
    } finally {
      setBusy(false);
    }
  };

  const handleDisconnect = async () => {
    if (!pairedCode) return;
    setBusy(true);
    setError(null);
    try {
      await sendTvCastCommand(pairedCode, {
        action: 'disconnect',
        controllerName: 'Web Player',
      }).catch(() => {});
      onDisconnected();
      setStatusMsg('Disconnected from TV.');
    } finally {
      setBusy(false);
    }
  };

  const handleRemote = async (
    remoteCommand: CastRemoteCommand,
    label: string,
    remoteDelta?: number
  ) => {
    if (!pairedCode) return;
    setError(null);
    try {
      await sendTvCastCommand(pairedCode, {
        action: 'control',
        remoteCommand,
        remoteDelta,
        controllerName: 'Web Player',
      });
      setStatusMsg(`Sent ${label} to TV.`);
    } catch (err) {
      setError((err as Error).message || 'Could not send remote command.');
    }
  };

  const handleStartWirelessMirror = async () => {
    setError(null);
    setStatusMsg(null);
    const PresentationCtor = (
      window as unknown as { PresentationRequest?: PresentationRequestCtor }
    ).PresentationRequest;
    if (PresentationCtor) {
      try {
        const req = new PresentationCtor([tvReceiverUrl]);
        await req.start();
        setStatusMsg('Wireless presentation started on your display.');
        return;
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
        setError(
          'No Cast display was selected. Use Chrome/Edge Cast Tab (⋮ → Cast → Cast tab) or pair with a 6-digit TV code above.'
        );
        return;
      }
    }
    setStatusMsg(
      'Open your browser menu (⋮ → Cast → Cast tab) or your phone’s Smart View / AirPlay to mirror this screen.'
    );
  };

  const handleCopyTvUrl = async () => {
    try {
      await navigator.clipboard.writeText(tvReceiverUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const epSummary = isTv
    ? `S${season} · E${episode}`
    : isAnime
      ? `Ep ${episode} · ${animeDub ? 'DUB' : 'SUB'}`
      : 'Feature';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="cast-modal-title"
      className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg rounded-t-2xl sm:rounded-xl border border-[var(--om-border)] bg-[var(--om-surface)] shadow-2xl max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-dashed border-[var(--om-border)] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <Cast className="w-5 h-5 text-[var(--om-accent)]" />
            <div>
              <h2
                id="cast-modal-title"
                className="font-display text-base font-bold text-[var(--om-text)] leading-tight"
              >
                Watch on TV
              </h2>
              <p className="font-mono text-[11px] text-[var(--om-text-muted)] truncate max-w-[260px]">
                {movie.title} · {epSummary}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Watch on TV"
            className="rounded-lg border border-[var(--om-border)] bg-[var(--om-bg)] p-2 text-[var(--om-text-muted)] hover:text-[var(--om-text)] hover:border-[var(--om-border-strong)] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {error && (
            <div className="rounded-lg border border-[var(--om-accent)]/50 bg-[var(--om-accent)]/10 px-3.5 py-2.5 text-xs text-[var(--om-text)]">
              {error}
            </div>
          )}
          {statusMsg && (
            <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-300">
              {statusMsg}
            </div>
          )}

          {/* Section 1: JioHotstar-style TV Code Pairing / Live Remote */}
          <div className="rounded-xl border border-[var(--om-border)] bg-[var(--om-bg)] p-4 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--om-text)]">
                  <Tv className="w-4 h-4 text-[var(--om-accent)]" />
                  {pairedCode ? `Connected · TV ${formatTvCode(pairedCode)}` : 'Link with TV code'}
                </p>
                <p className="text-xs text-[var(--om-text-muted)] leading-relaxed">
                  {pairedCode
                    ? 'Your phone is controlling the TV. Server, episode, and Sub/Dub updates mirror live.'
                    : 'Open the TV Receiver on any Smart TV, Fire TV, or Android TV app and enter its 6-digit code.'}
                </p>
              </div>
              {pairedCode && (
                <button
                  type="button"
                  onClick={handleDisconnect}
                  disabled={busy}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--om-border)] bg-[var(--om-surface)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--om-text-secondary)] hover:border-[var(--om-accent)] hover:text-[var(--om-accent)] transition-colors shrink-0"
                >
                  <Power className="w-3.5 h-3.5" />
                  Disconnect
                </button>
              )}
            </div>

            {!pairedCode ? (
              <form onSubmit={handleCastWithCode} className="space-y-3">
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={7}
                    value={codeInput}
                    onChange={(e) =>
                      setCodeInput(e.target.value.replace(/\D+/g, '').slice(0, 6))
                    }
                    placeholder="Enter 6-digit TV code"
                    className="flex-1 rounded-lg border border-[var(--om-border)] bg-[var(--om-surface)] px-3.5 py-2.5 min-h-[44px] font-dot text-lg tracking-[0.2em] text-[var(--om-text)] placeholder:font-mono placeholder:text-xs placeholder:tracking-normal placeholder:text-[var(--om-text-dim)] focus:border-[var(--om-accent)] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--om-accent)] px-4 py-2.5 min-h-[44px] text-xs font-semibold text-white hover:bg-[var(--om-accent-hover)] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Cast className="w-3.5 h-3.5" />
                    {busy ? 'Linking...' : 'Cast to TV'}
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleCopyTvUrl}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[var(--om-border)] bg-[var(--om-surface)] px-3 py-1.5 text-[11px] font-mono text-[var(--om-text-secondary)] hover:border-[var(--om-border-strong)] hover:text-[var(--om-text)] transition-colors"
                  >
                    {copiedUrl ? (
                      <Check className="w-3 h-3 text-emerald-400" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    {copiedUrl ? 'Copied /tv link' : 'Copy TV URL'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenTvReceiver();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[var(--om-border)] bg-[var(--om-surface)] px-3 py-1.5 text-[11px] font-mono text-[var(--om-text-secondary)] hover:border-[var(--om-border-strong)] hover:text-[var(--om-text)] transition-colors"
                  >
                    <ExternalLink className="w-3 h-3" />
                    Open TV Receiver here
                  </button>
                </div>
              </form>
            ) : (
              <div className="space-y-3.5 border-t border-[var(--om-border)] pt-3">
                {/* Transport Row: -10s / Play-Pause / +10s */}
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => handleRemote('seek_back', '−10s', -10)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--om-border)] bg-[var(--om-surface)] py-3 text-xs font-semibold text-[var(--om-text)] hover:border-[var(--om-border-strong)] active:scale-95 transition-all"
                  >
                    <Rewind className="w-4 h-4" />
                    −10s
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemote('play_pause', 'Play / Pause')}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[var(--om-accent)] py-3 text-xs font-bold text-white hover:bg-[var(--om-accent-hover)] active:scale-95 transition-all"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    Play / Pause
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemote('seek_forward', '+10s', 10)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--om-border)] bg-[var(--om-surface)] py-3 text-xs font-semibold text-[var(--om-text)] hover:border-[var(--om-border-strong)] active:scale-95 transition-all"
                  >
                    +10s
                    <FastForward className="w-4 h-4" />
                  </button>
                </div>

                {/* Audio / Screen / Cursor Row */}
                <div className="grid grid-cols-5 gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleRemote('mute', 'Mute')}
                    title="Mute / Unmute TV"
                    className="flex flex-col items-center justify-center gap-1 rounded-lg border border-[var(--om-border)] bg-[var(--om-surface)] py-2 text-[10px] font-medium text-[var(--om-text-secondary)] hover:text-[var(--om-text)] active:scale-95 transition-all"
                  >
                    <VolumeX className="w-4 h-4" />
                    Mute
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemote('vol_down', 'Volume −')}
                    title="Volume Down"
                    className="flex flex-col items-center justify-center gap-1 rounded-lg border border-[var(--om-border)] bg-[var(--om-surface)] py-2 text-[10px] font-medium text-[var(--om-text-secondary)] hover:text-[var(--om-text)] active:scale-95 transition-all"
                  >
                    <Volume1 className="w-4 h-4" />
                    Vol −
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemote('vol_up', 'Volume +')}
                    title="Volume Up"
                    className="flex flex-col items-center justify-center gap-1 rounded-lg border border-[var(--om-border)] bg-[var(--om-surface)] py-2 text-[10px] font-medium text-[var(--om-text-secondary)] hover:text-[var(--om-text)] active:scale-95 transition-all"
                  >
                    <Volume2 className="w-4 h-4" />
                    Vol +
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemote('cursor_toggle', 'Cursor')}
                    title="Toggle TV air-mouse cursor"
                    className="flex flex-col items-center justify-center gap-1 rounded-lg border border-[var(--om-border)] bg-[var(--om-surface)] py-2 text-[10px] font-medium text-[var(--om-text-secondary)] hover:text-[var(--om-text)] active:scale-95 transition-all"
                  >
                    <MousePointer2 className="w-4 h-4" />
                    Cursor
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemote('fullscreen', 'Fullscreen')}
                    title="Toggle TV fullscreen"
                    className="flex flex-col items-center justify-center gap-1 rounded-lg border border-[var(--om-border)] bg-[var(--om-surface)] py-2 text-[10px] font-medium text-[var(--om-text-secondary)] hover:text-[var(--om-text)] active:scale-95 transition-all"
                  >
                    <Maximize2 className="w-4 h-4" />
                    Full
                  </button>
                </div>

                {/* Virtual D-Pad / Air-Mouse Remote */}
                <div className="rounded-lg border border-[var(--om-border)] bg-[var(--om-surface)]/60 p-3 flex items-center justify-between gap-3">
                  <div className="grid grid-cols-3 gap-1.5 w-[132px] shrink-0">
                    <div />
                    <button
                      type="button"
                      onClick={() => handleRemote('dpad_up', 'Up')}
                      aria-label="Move cursor up"
                      className="flex items-center justify-center rounded-lg border border-[var(--om-border)] bg-[var(--om-bg)] h-9 text-[var(--om-text)] hover:border-[var(--om-border-strong)] active:scale-95"
                    >
                      <ArrowUp className="w-4 h-4" />
                    </button>
                    <div />
                    <button
                      type="button"
                      onClick={() => handleRemote('dpad_left', 'Left')}
                      aria-label="Move cursor left"
                      className="flex items-center justify-center rounded-lg border border-[var(--om-border)] bg-[var(--om-bg)] h-9 text-[var(--om-text)] hover:border-[var(--om-border-strong)] active:scale-95"
                    >
                      <ArrowLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemote('dpad_ok', 'Click / OK')}
                      aria-label="Click OK on TV"
                      className="flex items-center justify-center rounded-lg bg-[var(--om-text)] h-9 text-[11px] font-bold text-[var(--om-bg)] active:scale-95"
                    >
                      OK
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemote('dpad_right', 'Right')}
                      aria-label="Move cursor right"
                      className="flex items-center justify-center rounded-lg border border-[var(--om-border)] bg-[var(--om-bg)] h-9 text-[var(--om-text)] hover:border-[var(--om-border-strong)] active:scale-95"
                    >
                      <ArrowRight className="w-4 h-4" />
                    </button>
                    <div />
                    <button
                      type="button"
                      onClick={() => handleRemote('dpad_down', 'Down')}
                      aria-label="Move cursor down"
                      className="flex items-center justify-center rounded-lg border border-[var(--om-border)] bg-[var(--om-bg)] h-9 text-[var(--om-text)] hover:border-[var(--om-border-strong)] active:scale-95"
                    >
                      <ArrowDown className="w-4 h-4" />
                    </button>
                    <div />
                  </div>
                  <div className="flex-1 flex flex-col gap-2">
                    <p className="text-[11px] text-[var(--om-text-muted)] leading-snug">
                      Move cursor over a language menu, scroll ▲/▼, then tap OK:
                    </p>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleRemote('scroll_up', 'Scroll Up')}
                        className="inline-flex items-center justify-center gap-1 rounded-md border border-[var(--om-border)] bg-[var(--om-bg)] px-2.5 py-2 text-[11px] font-semibold text-[var(--om-text)] hover:border-[var(--om-border-strong)] active:scale-95"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                        Scroll Up
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemote('scroll_down', 'Scroll Down')}
                        className="inline-flex items-center justify-center gap-1 rounded-md border border-[var(--om-border)] bg-[var(--om-bg)] px-2.5 py-2 text-[11px] font-semibold text-[var(--om-text)] hover:border-[var(--om-border-strong)] active:scale-95"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                        Scroll Down
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleRemote('scroll_mode_toggle', 'Scroll Mode')}
                        className="inline-flex items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-[11px] font-medium text-amber-300 hover:border-amber-400"
                      >
                        Scroll Mode
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemote('tap_center', 'Tap Center')}
                        className="inline-flex items-center gap-1 rounded-md border border-[var(--om-border)] bg-[var(--om-bg)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--om-text-secondary)] hover:text-[var(--om-text)]"
                      >
                        <Target className="w-3 h-3" />
                        Tap Ctr
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemote('back', 'Back')}
                        className="inline-flex items-center gap-1 rounded-md border border-[var(--om-border)] bg-[var(--om-bg)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--om-text-secondary)] hover:text-[var(--om-text)]"
                      >
                        <Undo2 className="w-3 h-3" />
                        Back
                      </button>
                    </div>
                  </div>
                </div>

                {/* Preferred Language (Mobile → TV sync) */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-mono text-[11px] text-[var(--om-text-muted)]">
                      Audio language (syncs to TV)
                    </p>
                    <span className="font-mono text-[11px] text-emerald-300">
                      {getLanguageLabel(preferredLanguage)}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
                    {PREFERRED_LANGUAGES.map((lang) => (
                      <button
                        key={lang.code}
                        type="button"
                        onClick={() => {
                          onSelectLanguage(lang.code);
                          setStatusMsg(`Preferred language set to ${lang.label} (synced to TV).`);
                        }}
                        className={`rounded-md px-2.5 py-1.5 text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                          lang.code === preferredLanguage
                            ? 'bg-emerald-600 text-white'
                            : 'border border-[var(--om-border)] bg-[var(--om-surface)] text-[var(--om-text-secondary)] hover:text-[var(--om-text)]'
                        }`}
                      >
                        {lang.label}
                      </button>
                    ))}
                  </div>
                  <p className="text-[10.5px] text-[var(--om-text-dim)] leading-snug">
                    Applies automatically on supported servers and tracks. For servers with an internal audio menu, use Cursor + Scroll Up/Down above.
                  </p>
                </div>

                {/* Live Sync & Actions */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => onToggleAutoSync(!autoSync)}
                    className={`rounded-md border px-3 py-1.5 text-xs font-mono transition-colors ${
                      autoSync
                        ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-300'
                        : 'border-[var(--om-border)] bg-[var(--om-surface)] text-[var(--om-text-muted)]'
                    }`}
                  >
                    Live Sync: {autoSync ? 'ON' : 'OFF'}
                  </button>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleReloadTv}
                      disabled={busy}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--om-border)] bg-[var(--om-surface)] px-3 py-1.5 text-xs font-medium text-[var(--om-text-secondary)] hover:text-[var(--om-text)] transition-colors"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                      Reload TV
                    </button>
                    <button
                      type="button"
                      onClick={handleSendCurrent}
                      disabled={busy}
                      className="inline-flex items-center gap-1 rounded-lg bg-[var(--om-accent)] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[var(--om-accent-hover)] transition-colors"
                    >
                      <Cast className="w-3.5 h-3.5" />
                      Send Now
                    </button>
                  </div>
                </div>

                {(isTv || isAnime) && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onStepEpisode(-1)}
                      disabled={(isAnime || season <= 1) && episode <= 1}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--om-border)] bg-[var(--om-surface)] px-3 py-2 text-xs font-medium text-[var(--om-text-secondary)] hover:text-[var(--om-text)] disabled:opacity-40 transition-colors"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      Prev Ep
                    </button>
                    <button
                      type="button"
                      onClick={() => onStepEpisode(1)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--om-border)] bg-[var(--om-surface)] px-3 py-2 text-xs font-medium text-[var(--om-text-secondary)] hover:text-[var(--om-text)] transition-colors"
                    >
                      Next Ep
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                    {isAnime && (
                      <button
                        type="button"
                        onClick={onToggleDub}
                        className="rounded-lg border border-[var(--om-border)] bg-[var(--om-surface)] px-3 py-2 text-xs font-mono font-semibold text-[var(--om-text)] hover:border-[var(--om-accent)] transition-colors"
                      >
                        Audio: {animeDub ? 'DUB' : 'SUB'}
                      </button>
                    )}
                  </div>
                )}

                <div className="space-y-1.5">
                  <p className="font-mono text-[11px] text-[var(--om-text-muted)]">
                    Switch server on TV
                  </p>
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
                    {sources.map((src) => (
                      <button
                        key={src.id}
                        type="button"
                        onClick={() => onSelectServer(src.id)}
                        className={`rounded-md px-2.5 py-1.5 text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                          src.id === activeServerId
                            ? 'bg-[var(--om-accent)] text-white'
                            : 'border border-[var(--om-border)] bg-[var(--om-surface)] text-[var(--om-text-secondary)] hover:text-[var(--om-text)]'
                        }`}
                      >
                        {src.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Section 2: Native Wireless Display / Browser Cast */}
          <div className="rounded-xl border border-[var(--om-border)] bg-[var(--om-bg)] p-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="space-y-0.5">
                <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--om-text)]">
                  <Monitor className="w-4 h-4 text-[var(--om-text-secondary)]" />
                  Wireless screen mirroring
                </p>
                <p className="text-xs text-[var(--om-text-muted)]">
                  Use Chromecast, AirPlay, or Smart View to mirror this browser tab directly.
                </p>
              </div>
              {supportsPresentation && (
                <button
                  type="button"
                  onClick={handleStartWirelessMirror}
                  className="rounded-lg border border-[var(--om-border-strong)] bg-[var(--om-surface)] px-3 py-2 text-xs font-semibold text-[var(--om-text)] hover:border-[var(--om-text)] transition-colors whitespace-nowrap shrink-0"
                >
                  Cast display
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1 text-[11px] text-[var(--om-text-muted)] leading-relaxed">
              <div className="rounded-lg border border-[var(--om-border)] bg-[var(--om-surface)] p-3 space-y-1">
                <p className="inline-flex items-center gap-1 font-semibold text-[var(--om-text-secondary)]">
                  <Monitor className="w-3.5 h-3.5" />
                  Chrome / Edge / Chromecast
                </p>
                <p>Click menu (⋮) → Cast → select your TV or Chromecast, then tap Fullscreen.</p>
              </div>
              <div className="rounded-lg border border-[var(--om-border)] bg-[var(--om-surface)] p-3 space-y-1">
                <p className="inline-flex items-center gap-1 font-semibold text-[var(--om-text-secondary)]">
                  <Smartphone className="w-3.5 h-3.5" />
                  Android / iPhone
                </p>
                <p>Swipe Quick Settings → Smart View / Cast (or Control Center → Screen Mirroring / AirPlay).</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
