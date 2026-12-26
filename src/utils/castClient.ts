import type { CastMediaPayload, CastRemoteCommand, CastSession } from '../../backend/cast';
import type { Movie } from '../types/movie';

const PAIRED_CODE_KEY = 'openmovies_cast_code_v1';
const AUTO_SYNC_KEY = 'openmovies_cast_autosync_v1';
const PREFERRED_LANG_KEY = 'openmovies_pref_lang_v1';

export type { CastMediaPayload, CastRemoteCommand, CastSession };

export interface LanguageOption {
  code: string;
  label: string;
}

export const PREFERRED_LANGUAGES: LanguageOption[] = [
  { code: 'auto', label: 'Auto' },
  { code: 'en', label: 'English' },
  { code: 'hi', label: 'Hindi' },
  { code: 'ta', label: 'Tamil' },
  { code: 'te', label: 'Telugu' },
  { code: 'ml', label: 'Malayalam' },
  { code: 'kn', label: 'Kannada' },
  { code: 'bn', label: 'Bengali' },
  { code: 'ja', label: 'Japanese' },
  { code: 'ko', label: 'Korean' },
  { code: 'es', label: 'Spanish' },
  { code: 'fr', label: 'French' },
];

export function getLanguageLabel(code?: string): string {
  const clean = (code || 'auto').toLowerCase();
  return PREFERRED_LANGUAGES.find((l) => l.code === clean)?.label || 'Auto';
}

export function readPreferredLanguage(): string {
  try {
    const val = (localStorage.getItem(PREFERRED_LANG_KEY) || 'auto').trim().toLowerCase();
    return PREFERRED_LANGUAGES.some((l) => l.code === val) ? val : 'auto';
  } catch {
    return 'auto';
  }
}

export function writePreferredLanguage(code: string): void {
  try {
    const clean = (code || 'auto').trim().toLowerCase();
    localStorage.setItem(
      PREFERRED_LANG_KEY,
      PREFERRED_LANGUAGES.some((l) => l.code === clean) ? clean : 'auto'
    );
  } catch {
    // Ignore storage errors
  }
}

export function readPairedTvCode(): string | null {
  try {
    const val = (localStorage.getItem(PAIRED_CODE_KEY) || '').replace(/\D+/g, '');
    return val.length === 6 ? val : null;
  } catch {
    return null;
  }
}

export function writePairedTvCode(code: string | null): void {
  try {
    if (code && /^\d{6}$/.test(code)) {
      localStorage.setItem(PAIRED_CODE_KEY, code);
    } else {
      localStorage.removeItem(PAIRED_CODE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function readCastAutoSync(): boolean {
  try {
    const val = localStorage.getItem(AUTO_SYNC_KEY);
    return val === 'false' ? false : true;
  } catch {
    return true;
  }
}

export function writeCastAutoSync(enabled: boolean): void {
  try {
    localStorage.setItem(AUTO_SYNC_KEY, String(enabled));
  } catch {
    // Ignore storage errors
  }
}

export function toCastMediaPayload(movie: Movie): CastMediaPayload {
  const mt: 'movie' | 'tv' | 'anime' =
    movie.mediaType === 'tv' || movie.mediaType === 'anime' ? movie.mediaType : 'movie';
  return {
    imdbId: movie.imdbId,
    tmdbId: movie.tmdbId,
    anilistId: movie.anilistId,
    malId: movie.malId,
    mediaType: mt,
    title: movie.title,
    year: movie.year,
    posterUrl: movie.posterUrl,
    backdropUrl: movie.backdropUrl,
  };
}

export function formatTvCode(code: string): string {
  const clean = code.replace(/\D+/g, '').slice(0, 6);
  if (clean.length <= 3) return clean;
  return `${clean.slice(0, 3)} ${clean.slice(3)}`;
}

export async function createTvCastSession(): Promise<{ code: string; session: CastSession }> {
  const res = await fetch('/api/cast/sessions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
  });
  if (!res.ok) {
    throw new Error('Could not start a TV session. Please retry.');
  }
  return (await res.json()) as { code: string; session: CastSession };
}

export async function fetchTvCastSession(
  code: string,
  sinceVersion?: number,
  signal?: AbortSignal
): Promise<{
  unchanged: boolean;
  version?: number;
  connected?: boolean;
  session?: CastSession;
} | null> {
  const qs =
    sinceVersion !== undefined && Number.isFinite(sinceVersion)
      ? `?since=${encodeURIComponent(String(sinceVersion))}`
      : '';
  const res = await fetch(`/api/cast/sessions/${encodeURIComponent(code)}${qs}`, {
    signal,
    cache: 'no-store',
  });
  if (res.status === 404 || res.status === 400) return null;
  if (!res.ok) {
    throw new Error('Connection lost');
  }
  return (await res.json()) as {
    unchanged: boolean;
    version?: number;
    connected?: boolean;
    session?: CastSession;
  };
}

export async function sendTvCastCommand(
  code: string,
  payload: {
    action: 'pair' | 'load' | 'update' | 'reload' | 'control' | 'disconnect';
    media?: CastMediaPayload;
    season?: number;
    episode?: number;
    serverId?: string;
    dub?: boolean;
    language?: string;
    remoteCommand?: CastRemoteCommand;
    remoteDelta?: number;
    controllerName?: string;
    nonce?: number;
  }
): Promise<CastSession> {
  const res = await fetch(`/api/cast/sessions/${encodeURIComponent(code)}/command`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...payload,
      controllerName: payload.controllerName || 'Web Player',
      nonce: payload.nonce ?? Date.now(),
    }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    session?: CastSession;
    error?: string;
  };
  if (!res.ok || !data.session) {
    throw new Error(data.error || 'Could not reach the TV screen.');
  }
  return data.session;
}

export async function deleteTvCastSession(code: string): Promise<void> {
  await fetch(`/api/cast/sessions/${encodeURIComponent(code)}`, {
    method: 'DELETE',
  }).catch(() => {});
}
