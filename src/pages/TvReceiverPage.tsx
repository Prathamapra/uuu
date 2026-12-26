import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  ArrowLeft,
  Cast,
  Check,
  Copy,
  Maximize2,
  Minimize2,
  RefreshCw,
  RotateCw,
  ShieldCheck,
  ShieldOff,
  Tv,
  Wifi,
} from 'lucide-react';
import {
  CastSession,
  createTvCastSession,
  deleteTvCastSession,
  fetchTvCastSession,
  formatTvCode,
} from '../utils/castClient';
import {
  ANIME_STREAM_SOURCES,
  MOVIE_STREAM_SOURCES,
  TV_STREAM_SOURCES,
} from '../utils/streamSources';
import { fetchAnimeMappingClient } from '../utils/anilistClient';
import { LogoMark } from '../components/Logo';

interface TvReceiverPageProps {
  onExit: () => void;
}

export const TvReceiverPage: React.FC<TvReceiverPageProps> = ({ onExit }) => {
  const [session, setSession] = useState<CastSession | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [copiedLink, setCopiedLink] = useState<boolean>(false);
  const [adShield, setAdShield] = useState<boolean>(true);
  const [reloadTick, setReloadTick] = useState<number>(0);
  const [hudVisible, setHudVisible] = useState<boolean>(true);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [resolvedMalId, setResolvedMalId] = useState<string | undefined>(undefined);
  const [remoteToast, setRemoteToast] = useState<string | null>(null);

  const stageRef = useRef<HTMLDivElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const hudTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const versionRef = useRef<number>(0);
  const codeRef = useRef<string | null>(null);
  const lastNonceRef = useRef<number>(0);

  const startNewSession = useCallback(async (previousCode?: string | null) => {
    setLoading(true);
    setError(null);
    if (previousCode) {
      void deleteTvCastSession(previousCode);
    }
    try {
      const created = await createTvCastSession();
      versionRef.current = created.session.version;
      codeRef.current = created.code;
      lastNonceRef.current = created.session.nonce;
      setSession(created.session);
      setResolvedMalId(undefined);
    } catch (err) {
      setError((err as Error).message || 'Unable to start TV pairing session.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void startNewSession(null);
    return () => {
      if (hudTimerRef.current) {
        window.clearTimeout(hudTimerRef.current);
      }
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, [startNewSession]);

  const showRemoteToast = useCallback((text: string) => {
    setRemoteToast(text);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setRemoteToast(null), 1600);
  }, []);

  const handleRemoteCommand = useCallback(
    (cmd?: string, delta?: number) => {
      if (!cmd) return;
      const frame = iframeRef.current;
      const sendPostMessage = (msg: unknown) => {
        try {
          frame?.contentWindow?.postMessage(msg, '*');
        } catch {
          // Cross-origin frame may ignore postMessage
        }
      };
      const trySameOriginVideo = (fn: (v: HTMLVideoElement) => void): boolean => {
        try {
          const doc = frame?.contentDocument;
          if (!doc) return false;
          const vids = doc.querySelectorAll('video');
          if (!vids.length) return false;
          vids.forEach((v) => fn(v));
          return true;
        } catch {
          return false;
        }
      };

      switch (cmd) {
        case 'fullscreen':
          if (document.fullscreenElement) {
            document.exitFullscreen?.().catch(() => {});
          } else {
            stageRef.current?.requestFullscreen?.().catch(() => {});
          }
          showRemoteToast('Fullscreen');
          break;
        case 'back':
          if (document.fullscreenElement) {
            document.exitFullscreen?.().catch(() => {});
          } else {
            setHudVisible(true);
          }
          showRemoteToast('Back');
          break;
        case 'hud_toggle':
          setHudVisible((v) => !v);
          break;
        case 'play_pause':
        case 'play':
        case 'pause':
        case 'tap_center': {
          const ok = trySameOriginVideo((v) => {
            if (cmd === 'play') void v.play().catch(() => {});
            else if (cmd === 'pause') v.pause();
            else if (v.paused) void v.play().catch(() => {});
            else v.pause();
          });
          if (!ok) {
            sendPostMessage({ type: cmd, action: cmd, command: cmd === 'play_pause' ? 'toggle' : cmd });
            sendPostMessage(JSON.stringify({ event: 'command', func: cmd === 'pause' ? 'pauseVideo' : 'playVideo' }));
            frame?.focus();
          }
          showRemoteToast(ok ? 'Play / Pause' : 'Sent to player · Use Android TV app for full remote');
          break;
        }
        case 'seek_back':
        case 'seek_forward': {
          const sec = delta ?? (cmd === 'seek_back' ? -10 : 10);
          const ok = trySameOriginVideo((v) => {
            v.currentTime = Math.max(0, Math.min(v.duration || 1e9, (v.currentTime || 0) + sec));
          });
          if (!ok) sendPostMessage({ type: 'seek', delta: sec });
          showRemoteToast(sec < 0 ? `${sec}s` : `+${sec}s`);
          break;
        }
        case 'mute': {
          const ok = trySameOriginVideo((v) => {
            v.muted = !v.muted;
          });
          if (!ok) sendPostMessage({ type: 'mute' });
          showRemoteToast('Mute');
          break;
        }
        case 'scroll_up':
        case 'scroll_down': {
          const dir = cmd === 'scroll_up' ? -240 : 240;
          try {
            window.scrollBy({ top: dir, behavior: 'smooth' });
            frame?.contentWindow?.scrollBy({ top: dir, behavior: 'smooth' });
          } catch {
            // Cross-origin frame blocks direct scrolling in browsers
          }
          showRemoteToast(cmd === 'scroll_up' ? 'Scroll Up · Use Android TV app for iframe menus' : 'Scroll Down · Use Android TV app for iframe menus');
          break;
        }
        default:
          showRemoteToast('Use Android TV app for cursor & volume');
          break;
      }
    },
    [showRemoteToast]
  );

  const pairUrl = useMemo(() => {
    if (!session?.code || typeof window === 'undefined') return '';
    return `${window.location.origin}/?tvpair=${session.code}`;
  }, [session?.code]);

  useEffect(() => {
    if (!pairUrl) {
      setQrDataUrl('');
      return;
    }
    let cancelled = false;
    QRCode.toDataURL(pairUrl, {
      width: 240,
      margin: 2,
      color: {
        dark: '#09090b',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [pairUrl]);

  useEffect(() => {
    if (!session?.code) return;
    let cancelled = false;
    let timerId: number | null = null;

    const poll = async () => {
      const activeCode = codeRef.current;
      if (!activeCode || cancelled) return;
      try {
        const res = await fetchTvCastSession(activeCode, versionRef.current);
        if (cancelled) return;
        if (!res) {
          await startNewSession(null);
          return;
        }
        if (!res.unchanged && res.session) {
          const incoming = res.session;
          versionRef.current = incoming.version;
          if (incoming.nonce !== lastNonceRef.current) {
            lastNonceRef.current = incoming.nonce;
            if (incoming.action === 'reload') {
              setReloadTick((t) => t + 1);
            } else if (incoming.action === 'control') {
              handleRemoteCommand(incoming.remoteCommand, incoming.remoteDelta);
            }
          }
          setSession(incoming);
        }
      } catch {
        // Keep trying silently on brief Wi-Fi blips
      } finally {
        if (!cancelled) {
          timerId = window.setTimeout(poll, 1000);
        }
      }
    };

    timerId = window.setTimeout(poll, 1000);
    return () => {
      cancelled = true;
      if (timerId) window.clearTimeout(timerId);
    };
  }, [session?.code, startNewSession, handleRemoteCommand]);

  // Resolve MAL ID on TV if an anime was cast to ZokoAnime without malId
  useEffect(() => {
    const media = session?.media;
    if (!media || media.mediaType !== 'anime') {
      setResolvedMalId(undefined);
      return;
    }
    if (media.malId) {
      setResolvedMalId(media.malId);
      return;
    }
    const alId = media.anilistId || media.imdbId.replace(/^al-/i, '');
    if (!/^\d+$/.test(alId)) return;
    const controller = new AbortController();
    fetchAnimeMappingClient(alId, controller.signal).then((mapping) => {
      if (mapping?.malId && !controller.signal.aborted) {
        setResolvedMalId(mapping.malId);
      }
    });
    return () => controller.abort();
  }, [session?.media]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const bumpHud = useCallback(() => {
    setHudVisible(true);
    if (hudTimerRef.current) window.clearTimeout(hudTimerRef.current);
    hudTimerRef.current = window.setTimeout(() => {
      setHudVisible(false);
    }, 4000);
  }, []);

  const activeMedia = session?.media || null;
  const activeStream = useMemo(() => {
    if (!activeMedia) return null;
    const s = session?.season || 1;
    const e = session?.episode || 1;
    const dub = Boolean(session?.dub);
    const poster = activeMedia.backdropUrl || activeMedia.posterUrl;

    if (activeMedia.mediaType === 'anime') {
      const alId = activeMedia.anilistId || activeMedia.imdbId.replace(/^al-/i, '');
      const malId = activeMedia.malId || resolvedMalId;
      const src =
        ANIME_STREAM_SOURCES.find((x) => x.id === session?.serverId) || ANIME_STREAM_SOURCES[0];
      const url = src.getUrl({ anilistId: alId, malId }, e, {
        title: activeMedia.title,
        poster,
        dub,
      });
      return {
        label: src.label,
        serverId: src.id,
        url:
          url ||
          ANIME_STREAM_SOURCES[0].getUrl({ anilistId: alId, malId }, e, {
            title: activeMedia.title,
            poster,
            dub,
          }),
      };
    }

    if (activeMedia.mediaType === 'tv') {
      const src =
        TV_STREAM_SOURCES.find((x) => x.id === session?.serverId) ||
        (activeMedia.tmdbId ? TV_STREAM_SOURCES[0] : TV_STREAM_SOURCES[2]);
      const url =
        src.getUrl(
          {
            imdbId: activeMedia.imdbId,
            tmdbId: activeMedia.tmdbId,
            title: activeMedia.title,
            poster,
            lang: session?.language,
          },
          s,
          e
        ) ||
        TV_STREAM_SOURCES[2].getUrl(
          {
            imdbId: activeMedia.imdbId,
            tmdbId: activeMedia.tmdbId,
            title: activeMedia.title,
            poster,
            lang: session?.language,
          },
          s,
          e
        );
      return { label: src.label, serverId: src.id, url };
    }

    const src =
      MOVIE_STREAM_SOURCES.find((x) => x.id === session?.serverId) ||
      (activeMedia.tmdbId ? MOVIE_STREAM_SOURCES[0] : MOVIE_STREAM_SOURCES[2]);
    const url =
      src.getUrl({
        imdbId: activeMedia.imdbId,
        tmdbId: activeMedia.tmdbId,
        title: activeMedia.title,
        poster,
        lang: session?.language,
      }) ||
      MOVIE_STREAM_SOURCES[2].getUrl({
        imdbId: activeMedia.imdbId,
        tmdbId: activeMedia.tmdbId,
        title: activeMedia.title,
        poster,
        lang: session?.language,
      });
    return { label: src.label, serverId: src.id, url };
  }, [activeMedia, session?.season, session?.episode, session?.serverId, session?.dub, session?.language, resolvedMalId]);

  const handleToggleFullscreen = () => {
    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    } else {
      stageRef.current?.requestFullscreen?.().catch(() => {});
    }
  };

  const handleCopyPairLink = async () => {
    if (!pairUrl) return;
    try {
      await navigator.clipboard.writeText(pairUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  if (activeMedia && activeStream?.url) {
    const isHdPlay4u = activeStream.serverId.startsWith('hdplay4u');
    const epBadge =
      activeMedia.mediaType === 'tv'
        ? `S${session?.season || 1} · E${session?.episode || 1}`
        : activeMedia.mediaType === 'anime'
          ? `Ep ${session?.episode || 1} · ${session?.dub ? 'DUB' : 'SUB'}`
          : null;

    return (
      <div
        ref={stageRef}
        onMouseMove={bumpHud}
        onTouchStart={bumpHud}
        onKeyDown={bumpHud}
        className="fixed inset-0 z-[80] bg-black overflow-hidden"
      >
        <iframe
          ref={iframeRef}
          key={`${activeMedia.imdbId}-${session?.season || 1}-${session?.episode || 1}-${activeStream.serverId}-${session?.dub ? 'dub' : 'sub'}-${adShield ? 'sb' : 'raw'}-${reloadTick}`}
          src={activeStream.url}
          width="100%"
          height="100%"
          frameBorder="0"
          allowFullScreen
          allow={
            isHdPlay4u
              ? 'autoplay; encrypted-media; fullscreen; picture-in-picture; clipboard-write'
              : 'autoplay; fullscreen; picture-in-picture; encrypted-media'
          }
          referrerPolicy={isHdPlay4u ? 'origin-when-cross-origin' : 'no-referrer'}
          sandbox={
            adShield
              ? 'allow-scripts allow-same-origin allow-forms allow-presentation allow-fullscreen'
              : undefined
          }
          title={`TV Receiver — ${activeMedia.title}`}
          className="h-full w-full border-0"
        />

        {remoteToast && (
          <div className="pointer-events-none fixed bottom-8 left-1/2 -translate-x-1/2 z-20 rounded-lg border border-white/20 bg-black/85 px-4 py-2 font-mono text-xs text-white shadow-xl">
            {remoteToast}
          </div>
        )}

        {/* Auto-hiding TV Control Bar */}
        <div
          className={`fixed top-0 inset-x-0 z-10 flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3 bg-gradient-to-b from-black/90 via-black/60 to-transparent transition-opacity duration-300 ${
            hudVisible ? 'opacity-100' : 'opacity-0 pointer-events-none focus-within:opacity-100 focus-within:pointer-events-auto'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => void startNewSession(session?.code)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-black/70 px-3 py-2 text-xs font-medium text-white hover:border-[var(--om-accent)] transition-colors shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              TV Code
            </button>
            <div className="min-w-0">
              <p className="font-display text-sm sm:text-base font-semibold text-white truncate">
                {activeMedia.title}
                {epBadge ? <span className="text-white/70 font-mono text-xs ml-2">{epBadge}</span> : null}
              </p>
              <p className="font-mono text-[11px] text-white/60 truncate">
                TV {formatTvCode(session?.code || '')} · {activeStream.label}
                {session?.controllerName ? ` · Controlled by ${session.controllerName}` : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setReloadTick((t) => t + 1)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-black/70 px-3 py-2 text-xs font-medium text-white hover:border-white/50 transition-colors"
            >
              <RotateCw className="w-3.5 h-3.5" />
              Reload
            </button>
            <button
              type="button"
              onClick={() => setAdShield((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-black/70 px-3 py-2 text-xs font-medium text-white hover:border-white/50 transition-colors"
            >
              {adShield ? <ShieldCheck className="w-3.5 h-3.5" /> : <ShieldOff className="w-3.5 h-3.5" />}
              {adShield ? 'Shield On' : 'Shield Off'}
            </button>
            <button
              type="button"
              onClick={handleToggleFullscreen}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--om-accent)] px-3 py-2 text-xs font-semibold text-white hover:bg-[var(--om-accent-hover)] transition-colors"
            >
              {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
              {isFullscreen ? 'Exit Full' : 'Fullscreen'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={stageRef}
      className="min-h-[calc(100vh-65px)] bg-[var(--om-bg)] px-4 sm:px-8 py-8 sm:py-14 flex items-center justify-center"
    >
      <div className="w-full max-w-4xl rounded-xl border border-[var(--om-border)] bg-[var(--om-surface)] overflow-hidden shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-dashed border-[var(--om-border)] px-6 py-4">
          <div className="inline-flex items-center gap-2.5">
            <LogoMark className="w-6 h-6" />
            <span className="font-dot text-lg font-bold tracking-wider text-[var(--om-text)]">
              Open Movies · TV Receiver
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleToggleFullscreen}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--om-border)] bg-[var(--om-bg)] px-3 py-2 text-xs font-medium text-[var(--om-text-secondary)] hover:border-[var(--om-border-strong)] hover:text-[var(--om-text)] transition-colors"
            >
              {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
              {isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
            </button>
            <button
              type="button"
              onClick={onExit}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--om-border)] bg-[var(--om-bg)] px-3 py-2 text-xs font-medium text-[var(--om-text-secondary)] hover:border-[var(--om-border-strong)] hover:text-[var(--om-text)] transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to catalog
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-8 p-6 sm:p-10 items-center">
          <div className="md:col-span-7 space-y-6">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-2 font-mono text-xs uppercase tracking-widest text-[var(--om-accent)]">
                <Cast className="w-3.5 h-3.5" />
                Link with your phone
              </div>
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-[var(--om-text)] tracking-tight">
                Mirror any stream to this TV
              </h1>
              <p className="text-sm text-[var(--om-text-muted)] leading-relaxed">
                Open Open Movies on your phone, tap <strong className="text-[var(--om-text)]">Cast to TV</strong> inside any movie, show, or anime, and enter the code below — or scan the QR code with your phone camera.
              </p>
            </div>

            <div className="rounded-xl border border-[var(--om-border-strong)] bg-[var(--om-bg)] px-6 py-5">
              <p className="font-mono text-[11px] uppercase tracking-widest text-[var(--om-text-muted)] mb-2">
                Your 6-digit TV code
              </p>
              {loading ? (
                <p className="font-dot text-3xl sm:text-5xl tracking-[0.2em] text-[var(--om-text-muted)]">
                  --- ---
                </p>
              ) : error ? (
                <div className="space-y-3">
                  <p className="text-sm text-[var(--om-accent)]">{error}</p>
                  <button
                    type="button"
                    onClick={() => void startNewSession(null)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--om-accent)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--om-accent-hover)] transition-colors"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Retry
                  </button>
                </div>
              ) : (
                <p
                  aria-live="polite"
                  className="font-dot text-4xl sm:text-6xl font-bold tracking-[0.18em] text-[var(--om-text)] tabular-nums"
                >
                  {formatTvCode(session?.code || '')}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="inline-flex items-center gap-2 font-mono text-xs text-[var(--om-text-secondary)]">
                <Wifi
                  className={`w-4 h-4 ${
                    session?.connected ? 'text-emerald-400' : 'text-[var(--om-text-muted)]'
                  }`}
                />
                {session?.connected
                  ? `Paired with ${session.controllerName || 'your phone'} — waiting for a title...`
                  : 'Waiting for your phone to connect...'}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => void startNewSession(session?.code)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--om-border)] bg-[var(--om-bg)] px-4 py-2.5 text-xs font-medium text-[var(--om-text-secondary)] hover:border-[var(--om-border-strong)] hover:text-[var(--om-text)] transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                New code
              </button>
              {pairUrl && (
                <button
                  type="button"
                  onClick={handleCopyPairLink}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--om-border)] bg-[var(--om-bg)] px-4 py-2.5 text-xs font-medium text-[var(--om-text-secondary)] hover:border-[var(--om-border-strong)] hover:text-[var(--om-text)] transition-colors"
                >
                  {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedLink ? 'Link copied' : 'Copy pairing link'}
                </button>
              )}
            </div>
          </div>

          <div className="md:col-span-5 flex flex-col items-center justify-center gap-4 border-t md:border-t-0 md:border-l border-dashed border-[var(--om-border)] pt-6 md:pt-0 md:pl-8">
            <div className="rounded-xl bg-white p-3 shadow-lg border border-black/10">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={`QR code to pair TV ${session?.code || ''}`}
                  className="w-48 h-48 sm:w-52 sm:h-52 block"
                />
              ) : (
                <div className="w-48 h-48 sm:w-52 sm:h-52 flex items-center justify-center bg-neutral-100 rounded-lg text-neutral-500">
                  <Tv className="w-10 h-10" />
                </div>
              )}
            </div>
            <p className="text-center font-mono text-[11px] text-[var(--om-text-muted)] max-w-[230px] leading-relaxed">
              Scan with your phone camera to link automatically and use your phone as a remote.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
