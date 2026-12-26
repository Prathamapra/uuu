export interface CastMediaPayload {
  imdbId: string;
  tmdbId?: string;
  anilistId?: string;
  malId?: string;
  mediaType: 'movie' | 'tv' | 'anime';
  title: string;
  year?: number | null;
  posterUrl?: string;
  backdropUrl?: string;
}

export type CastRemoteCommand =
  | 'play_pause'
  | 'play'
  | 'pause'
  | 'seek_back'
  | 'seek_forward'
  | 'mute'
  | 'vol_down'
  | 'vol_up'
  | 'fullscreen'
  | 'cursor_toggle'
  | 'scroll_mode_toggle'
  | 'scroll_up'
  | 'scroll_down'
  | 'scroll_left'
  | 'scroll_right'
  | 'dpad_up'
  | 'dpad_down'
  | 'dpad_left'
  | 'dpad_right'
  | 'dpad_ok'
  | 'tap_center'
  | 'back'
  | 'hud_toggle';

const ALLOWED_REMOTE_COMMANDS = new Set<string>([
  'play_pause',
  'play',
  'pause',
  'seek_back',
  'seek_forward',
  'mute',
  'vol_down',
  'vol_up',
  'fullscreen',
  'cursor_toggle',
  'scroll_mode_toggle',
  'scroll_up',
  'scroll_down',
  'scroll_left',
  'scroll_right',
  'dpad_up',
  'dpad_down',
  'dpad_left',
  'dpad_right',
  'dpad_ok',
  'tap_center',
  'back',
  'hud_toggle',
]);

export interface CastSession {
  code: string;
  version: number;
  connected: boolean;
  controllerName?: string;
  action: 'idle' | 'pair' | 'load' | 'update' | 'reload' | 'control' | 'disconnect';
  media: CastMediaPayload | null;
  season: number;
  episode: number;
  serverId?: string;
  dub: boolean;
  language?: string;
  remoteCommand?: CastRemoteCommand;
  remoteDelta?: number;
  nonce: number;
  updatedAt: number;
  expiresAt: number;
}

export interface CastCommandBody {
  action?: string;
  media?: Partial<CastMediaPayload> | null;
  season?: unknown;
  episode?: unknown;
  serverId?: unknown;
  dub?: unknown;
  language?: unknown;
  remoteCommand?: unknown;
  remoteDelta?: unknown;
  controllerName?: unknown;
  nonce?: unknown;
}

const SESSION_TTL_SECONDS = 6 * 60 * 60; // 6 hours
const memorySessions = new Map<string, CastSession>();
let castTableReady = false;

export function isValidCastCode(code: string): boolean {
  return /^\d{6}$/.test(code);
}

function generateCode(): string {
  const buf = new Uint32Array(1);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(buf);
    return String(100000 + (buf[0] % 900000));
  }
  return String(100000 + Math.floor(Math.random() * 900000));
}

function sanitizeHttpUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 600) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function sanitizeShortText(raw: unknown, maxLen: number): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const cleaned = raw.replace(/[\u0000-\u001F\u007F]/g, '').trim();
  if (!cleaned) return undefined;
  return cleaned.slice(0, maxLen);
}

function sanitizeMedia(raw: Partial<CastMediaPayload> | null | undefined): CastMediaPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const imdbId = sanitizeShortText(raw.imdbId, 32);
  const title = sanitizeShortText(raw.title, 180);
  if (!imdbId || !title) return null;

  const mt = raw.mediaType === 'tv' || raw.mediaType === 'anime' ? raw.mediaType : 'movie';
  const rawYear = typeof raw.year === 'number' && Number.isFinite(raw.year) ? Math.floor(raw.year) : null;

  return {
    imdbId,
    tmdbId: sanitizeShortText(raw.tmdbId, 20),
    anilistId: sanitizeShortText(raw.anilistId, 20),
    malId: sanitizeShortText(raw.malId, 20),
    mediaType: mt,
    title,
    year: rawYear && rawYear > 1880 && rawYear < 2100 ? rawYear : null,
    posterUrl: sanitizeHttpUrl(raw.posterUrl),
    backdropUrl: sanitizeHttpUrl(raw.backdropUrl),
  };
}

function normalizePositiveInt(raw: unknown, fallback: number): number {
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(1, Math.min(2000, Math.floor(n)));
}

function pruneMemorySessions(now: number): void {
  if (memorySessions.size < 200) return;
  for (const [key, sess] of memorySessions.entries()) {
    if (sess.expiresAt <= now) {
      memorySessions.delete(key);
    }
  }
}

export async function ensureCastTable(db: D1Database | undefined): Promise<void> {
  if (!db || castTableReady) return;
  try {
    await db
      .prepare(
        `CREATE TABLE IF NOT EXISTS cast_sessions (
          code TEXT PRIMARY KEY,
          payload TEXT NOT NULL,
          version INTEGER NOT NULL,
          updated_at INTEGER NOT NULL,
          expires_at INTEGER NOT NULL
        )`
      )
      .run();
    castTableReady = true;
  } catch (err) {
    console.error('Cast D1 schema init error:', err);
  }
}

async function readSession(db: D1Database | undefined, code: string): Promise<CastSession | null> {
  const now = Math.floor(Date.now() / 1000);
  if (db) {
    await ensureCastTable(db);
    try {
      const row = await db
        .prepare('SELECT payload, expires_at FROM cast_sessions WHERE code = ?')
        .bind(code)
        .first<{ payload: string; expires_at: number }>();
      if (!row) return null;
      if (row.expires_at <= now) {
        await db.prepare('DELETE FROM cast_sessions WHERE code = ?').bind(code).run().catch(() => {});
        return null;
      }
      return JSON.parse(row.payload) as CastSession;
    } catch (err) {
      console.error('Cast D1 read error:', err);
    }
  }

  const mem = memorySessions.get(code);
  if (!mem) return null;
  if (mem.expiresAt <= now) {
    memorySessions.delete(code);
    return null;
  }
  return mem;
}

async function writeSession(db: D1Database | undefined, session: CastSession): Promise<void> {
  const now = Math.floor(Date.now() / 1000);
  pruneMemorySessions(now);
  memorySessions.set(session.code, session);

  if (db) {
    await ensureCastTable(db);
    try {
      await db
        .prepare(
          `INSERT INTO cast_sessions (code, payload, version, updated_at, expires_at)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(code) DO UPDATE SET
             payload = excluded.payload,
             version = excluded.version,
             updated_at = excluded.updated_at,
             expires_at = excluded.expires_at`
        )
        .bind(session.code, JSON.stringify(session), session.version, session.updatedAt, session.expiresAt)
        .run();
    } catch (err) {
      console.error('Cast D1 write error:', err);
    }
  }
}

export async function createCastSession(db: D1Database | undefined): Promise<CastSession> {
  const now = Math.floor(Date.now() / 1000);
  let code = generateCode();
  for (let attempt = 0; attempt < 6; attempt++) {
    const existing = await readSession(db, code);
    if (!existing) break;
    code = generateCode();
  }

  const session: CastSession = {
    code,
    version: 1,
    connected: false,
    action: 'idle',
    media: null,
    season: 1,
    episode: 1,
    dub: false,
    nonce: now,
    updatedAt: now,
    expiresAt: now + SESSION_TTL_SECONDS,
  };

  await writeSession(db, session);
  return session;
}

export async function getCastSession(
  db: D1Database | undefined,
  code: string
): Promise<CastSession | null> {
  if (!isValidCastCode(code)) return null;
  return readSession(db, code);
}

export async function applyCastCommand(
  db: D1Database | undefined,
  code: string,
  body: CastCommandBody
): Promise<{ ok: boolean; session?: CastSession; status?: 400 | 404; error?: string }> {
  if (!isValidCastCode(code)) {
    return { ok: false, status: 400, error: 'Enter a valid 6-digit TV code.' };
  }

  const existing = await readSession(db, code);
  if (!existing) {
    return { ok: false, status: 404, error: 'TV code not found or expired. Check the code on your TV screen.' };
  }

  const now = Math.floor(Date.now() / 1000);
  const rawAction = typeof body.action === 'string' ? body.action.trim().toLowerCase() : 'update';
  const controllerName =
    sanitizeShortText(body.controllerName, 40) || existing.controllerName || 'Remote Device';

  if (rawAction === 'disconnect') {
    const next: CastSession = {
      ...existing,
      version: existing.version + 1,
      connected: false,
      controllerName: undefined,
      action: 'disconnect',
      media: null,
      nonce: Date.now(),
      updatedAt: now,
      expiresAt: now + SESSION_TTL_SECONDS,
    };
    await writeSession(db, next);
    return { ok: true, session: next };
  }

  if (rawAction === 'pair') {
    const next: CastSession = {
      ...existing,
      version: existing.version + 1,
      connected: true,
      controllerName,
      action: existing.media ? 'pair' : 'pair',
      nonce: Date.now(),
      updatedAt: now,
      expiresAt: now + SESSION_TTL_SECONDS,
    };
    await writeSession(db, next);
    return { ok: true, session: next };
  }

  if (rawAction === 'reload') {
    const next: CastSession = {
      ...existing,
      version: existing.version + 1,
      connected: true,
      controllerName,
      action: 'reload',
      remoteCommand: undefined,
      remoteDelta: undefined,
      nonce: typeof body.nonce === 'number' ? body.nonce : Date.now(),
      updatedAt: now,
      expiresAt: now + SESSION_TTL_SECONDS,
    };
    await writeSession(db, next);
    return { ok: true, session: next };
  }

  if (rawAction === 'control') {
    const rawCmd = typeof body.remoteCommand === 'string' ? body.remoteCommand.trim().toLowerCase() : '';
    if (!ALLOWED_REMOTE_COMMANDS.has(rawCmd)) {
      return { ok: false, status: 400, error: 'Unsupported TV remote command.' };
    }
    const rawDelta =
      typeof body.remoteDelta === 'number' && Number.isFinite(body.remoteDelta)
        ? Math.max(-600, Math.min(600, Math.floor(body.remoteDelta)))
        : undefined;
    const next: CastSession = {
      ...existing,
      version: existing.version + 1,
      connected: true,
      controllerName,
      action: 'control',
      remoteCommand: rawCmd as CastRemoteCommand,
      remoteDelta: rawDelta,
      nonce: typeof body.nonce === 'number' ? body.nonce : Date.now(),
      updatedAt: now,
      expiresAt: now + SESSION_TTL_SECONDS,
    };
    await writeSession(db, next);
    return { ok: true, session: next };
  }

  const nextMedia = body.media !== undefined ? sanitizeMedia(body.media) : existing.media;
  if (rawAction === 'load' && !nextMedia) {
    return { ok: false, status: 400, error: 'Missing title details for casting.' };
  }

  const serverId =
    body.serverId !== undefined ? sanitizeShortText(body.serverId, 40) : existing.serverId;
  const language =
    body.language !== undefined
      ? sanitizeShortText(body.language, 16)?.toLowerCase()
      : existing.language;

  const next: CastSession = {
    ...existing,
    version: existing.version + 1,
    connected: true,
    controllerName,
    action: rawAction === 'load' ? 'load' : 'update',
    media: nextMedia,
    season: body.season !== undefined ? normalizePositiveInt(body.season, existing.season) : existing.season,
    episode: body.episode !== undefined ? normalizePositiveInt(body.episode, existing.episode) : existing.episode,
    serverId,
    dub: typeof body.dub === 'boolean' ? body.dub : existing.dub,
    language,
    nonce: typeof body.nonce === 'number' ? body.nonce : Date.now(),
    updatedAt: now,
    expiresAt: now + SESSION_TTL_SECONDS,
  };

  await writeSession(db, next);
  return { ok: true, session: next };
}

export async function deleteCastSession(db: D1Database | undefined, code: string): Promise<void> {
  if (!isValidCastCode(code)) return;
  memorySessions.delete(code);
  if (db) {
    await ensureCastTable(db);
    try {
      await db.prepare('DELETE FROM cast_sessions WHERE code = ?').bind(code).run();
    } catch (err) {
      console.error('Cast D1 delete error:', err);
    }
  }
}
