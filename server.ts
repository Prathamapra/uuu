import { Hono } from 'hono';
import { fetchAnimeById, fetchAnimeCatalog } from './backend/anime';
import { buildAndroidKotlinZip } from './backend/androidKotlin';
import { buildBlockerExtensionZip, buildBlockerUserscript } from './backend/blocker';
import { buildAdGuardDnsMobileConfig } from './backend/dnsProfile';
import {
  applyCastCommand,
  CastCommandBody,
  createCastSession,
  deleteCastSession,
  ensureCastTable,
  getCastSession,
  isValidCastCode,
} from './backend/cast';
import {
  fetchImdbSuggestions,
  fetchLiveCatalog,
  fetchMovieDetailsById,
  fetchRegionalCatalog,
} from './backend/imdb';

export interface WorkerEnv {
  DB?: D1Database;
  ASSETS?: Fetcher;
  OMDB_API_KEY?: string;
  GEMINI_API_KEY?: string;
  APP_URL?: string;
  ANDROID_APK_URL?: string;
}

const app = new Hono<{ Bindings: WorkerEnv }>();

let d1SchemaReady = false;

async function ensureD1Schema(db: D1Database): Promise<void> {
  if (d1SchemaReady) return;
  try {
    await db
      .prepare(
        `CREATE TABLE IF NOT EXISTS feed_cache (
          cache_key TEXT PRIMARY KEY,
          payload TEXT NOT NULL,
          updated_at INTEGER NOT NULL
        )`
      )
      .run();
    await ensureCastTable(db);
    d1SchemaReady = true;
  } catch (err) {
    console.error('D1 schema init error:', err);
  }
}

async function withD1Cache<T>(
  db: D1Database | undefined,
  cacheKey: string,
  ttlSeconds: number,
  fetcher: () => Promise<T>,
  isEmpty: (val: T) => boolean = (val) => Array.isArray(val) && val.length === 0
): Promise<{ data: T; cached: boolean; stale?: boolean }> {
  const now = Math.floor(Date.now() / 1000);
  let cachedRow: { payload: string; updated_at: number } | null = null;

  if (db) {
    await ensureD1Schema(db);
    try {
      cachedRow = await db
        .prepare('SELECT payload, updated_at FROM feed_cache WHERE cache_key = ?')
        .bind(cacheKey)
        .first<{ payload: string; updated_at: number }>();

      if (cachedRow && now - cachedRow.updated_at < ttlSeconds) {
        return { data: JSON.parse(cachedRow.payload) as T, cached: true };
      }
    } catch (err) {
      console.error('D1 read error:', err);
    }
  }

  try {
    const fresh = await fetcher();

    if (!isEmpty(fresh)) {
      if (db) {
        await db
          .prepare(
            `INSERT INTO feed_cache (cache_key, payload, updated_at)
             VALUES (?, ?, ?)
             ON CONFLICT(cache_key) DO UPDATE SET
               payload = excluded.payload,
               updated_at = excluded.updated_at`
          )
          .bind(cacheKey, JSON.stringify(fresh), now)
          .run()
          .catch((err) => console.error('D1 write error:', err));
      }
      return { data: fresh, cached: false };
    }
  } catch (err) {
    console.error(`Upstream fetch failed for ${cacheKey}:`, err);
  }

  if (cachedRow) {
    return { data: JSON.parse(cachedRow.payload) as T, cached: true, stale: true };
  }

  throw new Error(`No live or cached data available for ${cacheKey}`);
}

app.get('/api/health', async (c) => {
  const db = c.env?.DB;
  let d1Connected = false;
  if (db) {
    try {
      await db.prepare('SELECT 1').first();
      d1Connected = true;
    } catch {
      d1Connected = false;
    }
  }
  return c.json({ ok: true, d1Connected });
});

app.get('/api/trending', async (c) => {
  const db = c.env?.DB;
  const rawFeed = c.req.query('feed') || 'trending';
  const feed =
    rawFeed === 'top_rated' || rawFeed === 'new_releases' ? rawFeed : 'trending';
  const mediaType = c.req.query('type') === 'tv' ? 'tv' : 'movie';
  const cacheKey = `catalog:${feed}:${mediaType}`;

  try {
    const { data: movies, cached, stale } = await withD1Cache(
      db,
      cacheKey,
      21600,
      () => fetchLiveCatalog(feed, mediaType)
    );
    return c.json({ movies, feed, mediaType, cached, stale: Boolean(stale) });
  } catch {
    return c.json({ movies: [], feed, mediaType, degraded: true });
  }
});

app.get('/api/regional', async (c) => {
  const db = c.env?.DB;
  const language = c.req.query('language') || '';
  const region = c.req.query('region') || '';
  const mediaType = c.req.query('type') === 'tv' ? 'tv' : 'movie';
  const cacheKey = `regional:${language}:${region}:${mediaType}`;

  try {
    const { data: movies, cached, stale } = await withD1Cache(
      db,
      cacheKey,
      21600,
      () => fetchRegionalCatalog({ language, region, mediaType })
    );
    return c.json({ movies, cached, stale: Boolean(stale) });
  } catch {
    return c.json({ movies: [], degraded: true });
  }
});

app.get('/api/anime', async (c) => {
  const db = c.env?.DB;
  const rawFeed = c.req.query('feed') || 'trending';
  const feed =
    rawFeed === 'popular' || rawFeed === 'top_rated' || rawFeed === 'airing'
      ? rawFeed
      : 'trending';
  const genre = c.req.query('genre') || undefined;
  const query = c.req.query('q') || undefined;
  const cacheKey = `anime:${feed}:${genre || ''}:${query || ''}`;

  try {
    const { data: anime, cached, stale } = await withD1Cache(
      db,
      cacheKey,
      10800,
      () => fetchAnimeCatalog({ feed, genre, query })
    );
    c.header('Cache-Control', 'public, max-age=300, s-maxage=1800');
    return c.json({ anime, feed, cached, stale: Boolean(stale) });
  } catch {
    c.header('Cache-Control', 'no-store');
    return c.json({ anime: [], feed, degraded: true });
  }
});

app.get('/api/anime/:id', async (c) => {
  const db = c.env?.DB;
  const cleanId = (c.req.param('id') || '').trim().replace(/^al-/i, '');
  if (!/^\d{1,10}$/.test(cleanId)) {
    return c.json({ error: 'Invalid AniList ID format. Expected numeric ID.' }, 400);
  }

  try {
    const { data: anime } = await withD1Cache(
      db,
      `anime_detail:${cleanId}`,
      86400,
      () => fetchAnimeById(cleanId),
      (val) => !val
    );
    c.header('Cache-Control', 'public, max-age=600, s-maxage=3600');
    return c.json({ anime });
  } catch {
    c.header('Cache-Control', 'no-store');
    return c.json({ anime: null });
  }
});

app.get('/api/search', async (c) => {
  const db = c.env?.DB;
  const rawQuery = (c.req.query('q') || '').trim();
  if (!rawQuery || rawQuery.length < 2) {
    return c.json({ results: [] });
  }

  const cacheKey = `search:${rawQuery.toLowerCase()}`;

  try {
    const { data: results } = await withD1Cache(
      db,
      cacheKey,
      3600,
      async () => {
        const [imdbResults, animeResults] = await Promise.all([
          fetchImdbSuggestions(rawQuery),
          fetchAnimeCatalog({ query: rawQuery, perPage: 10 }).catch(() => []),
        ]);
        return [...imdbResults, ...animeResults];
      }
    );
    return c.json({ results });
  } catch {
    return c.json({ results: [], degraded: true });
  }
});

app.get('/api/imdb/:id', async (c) => {
  const db = c.env?.DB;
  const rawId = (c.req.param('id') || '').trim().toLowerCase();
  const typeParam = c.req.query('type');
  const typeHint = typeParam === 'tv' ? 'tv' : typeParam === 'movie' ? 'movie' : undefined;
  if (!/^tt\d{6,10}$/.test(rawId)) {
    return c.json({ error: 'Invalid IMDb ID format. Expected tt followed by digits.' }, 400);
  }

  try {
    const { data: movie } = await withD1Cache(
      db,
      `imdb_detail:${rawId}:${typeHint || 'any'}`,
      86400,
      () => fetchMovieDetailsById(rawId, typeHint),
      (val) => !val
    );
    return c.json({ movie });
  } catch {
    return c.json({ movie: null });
  }
});

app.get('/api/dns-profile.mobileconfig', (c) => {
  return new Response(buildAdGuardDnsMobileConfig(), {
    status: 200,
    headers: {
      'Content-Type': 'application/x-apple-aspen-config; charset=utf-8',
      'Content-Disposition': 'attachment; filename="OpenMovies-AdGuard-DNS.mobileconfig"',
      'Cache-Control': 'public, max-age=86400',
    },
  });
});

app.get('/api/blocker-extension.zip', () => {
  const zipBytes = buildBlockerExtensionZip();
  return new Response(zipBytes.buffer as ArrayBuffer, {
    status: 200,
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': 'attachment; filename="OpenMovies-Popup-Blocker.zip"',
      'Cache-Control': 'public, max-age=3600',
    },
  });
});

app.get('/api/blocker.user.js', () => {
  return new Response(buildBlockerUserscript(), {
    status: 200,
    headers: {
      'Content-Type': 'text/javascript; charset=utf-8',
      'Content-Disposition': 'attachment; filename="openmovies-blocker.user.js"',
      'Cache-Control': 'public, max-age=3600',
    },
  });
});

app.get('/api/android-kotlin.zip', (c) => {
  const reqOrigin = new URL(c.req.url).origin;
  const appUrl = c.req.query('url') || reqOrigin;
  const zipBytes = buildAndroidKotlinZip(appUrl);
  return new Response(zipBytes.buffer as ArrayBuffer, {
    status: 200,
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': 'attachment; filename="OpenMovies-Android-Kotlin.zip"',
      'Cache-Control': 'no-store',
    },
  });
});

const GITHUB_RELEASES_PAGE = 'https://github.com/Prathamapra/openmovies/releases/';
const GITHUB_LATEST_RELEASE_API =
  'https://api.github.com/repos/Prathamapra/openmovies/releases/latest';
const GITHUB_LATEST_APK_URL =
  'https://github.com/Prathamapra/openmovies/releases/latest/download/OpenMovies.apk';

interface ApkManifest {
  apkUrl?: string;
  directPath?: string;
  version?: string;
  builtAt?: string;
}

interface GithubReleaseLookup {
  state: 'found' | 'no-release' | 'unavailable';
  apkUrl: string | null;
  releaseUrl: string;
  version: string | null;
  builtAt: string | null;
}

let cachedGithubRelease: { result: GithubReleaseLookup; expiresAt: number } | null = null;

function sanitizeSafeApkHref(raw?: string): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

async function fetchLatestGithubReleaseApk(): Promise<GithubReleaseLookup> {
  const now = Date.now();
  if (cachedGithubRelease && now < cachedGithubRelease.expiresAt) {
    return cachedGithubRelease.result;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4500);
  try {
    const res = await fetch(GITHUB_LATEST_RELEASE_API, {
      signal: controller.signal,
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'OpenMovies-App',
      },
    });

    if (res.status === 404) {
      const result: GithubReleaseLookup = {
        state: 'no-release',
        apkUrl: null,
        releaseUrl: GITHUB_RELEASES_PAGE,
        version: null,
        builtAt: null,
      };
      cachedGithubRelease = { result, expiresAt: now + 60_000 };
      return result;
    }

    if (!res.ok) {
      const result: GithubReleaseLookup = {
        state: 'unavailable',
        apkUrl: null,
        releaseUrl: GITHUB_RELEASES_PAGE,
        version: null,
        builtAt: null,
      };
      cachedGithubRelease = { result, expiresAt: now + 30_000 };
      return result;
    }

    const data = (await res.json()) as {
      tag_name?: string;
      name?: string;
      published_at?: string;
      html_url?: string;
      assets?: Array<{ name?: string; browser_download_url?: string }>;
    };

    const assets = Array.isArray(data.assets) ? data.assets : [];
    const apkAsset =
      assets.find((a) => (a.name || '').toLowerCase() === 'openmovies.apk') ||
      assets.find((a) => (a.name || '').toLowerCase().endsWith('.apk'));

    const safeApkUrl = sanitizeSafeApkHref(apkAsset?.browser_download_url);
    const safeReleaseUrl = sanitizeSafeApkHref(data.html_url) || GITHUB_RELEASES_PAGE;

    const result: GithubReleaseLookup = safeApkUrl
      ? {
          state: 'found',
          apkUrl: safeApkUrl,
          releaseUrl: safeReleaseUrl,
          version: (data.tag_name || data.name || '').trim() || null,
          builtAt: data.published_at || null,
        }
      : {
          state: 'no-release',
          apkUrl: null,
          releaseUrl: safeReleaseUrl,
          version: (data.tag_name || data.name || '').trim() || null,
          builtAt: data.published_at || null,
        };

    cachedGithubRelease = { result, expiresAt: now + 5 * 60_000 };
    return result;
  } catch {
    return {
      state: 'unavailable',
      apkUrl: null,
      releaseUrl: GITHUB_RELEASES_PAGE,
      version: null,
      builtAt: null,
    };
  } finally {
    clearTimeout(timeout);
  }
}

async function readApkManifestFromAssets(
  assets: Fetcher | undefined,
  requestUrl: string
): Promise<ApkManifest | null> {
  if (!assets) return null;
  try {
    const manifestUrl = new URL('/apk-manifest.json', requestUrl);
    const res = await assets.fetch(new Request(manifestUrl.toString()));
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (!res.ok || !ct.includes('application/json')) return null;
    const data = (await res.json()) as ApkManifest;
    return data && typeof data === 'object' ? data : null;
  } catch {
    return null;
  }
}

async function fetchStaticApkFromAssets(
  assets: Fetcher | undefined,
  requestUrl: string,
  method: 'GET' | 'HEAD' = 'GET'
): Promise<Response | null> {
  if (!assets) return null;
  try {
    const apkAssetUrl = new URL('/OpenMovies.apk', requestUrl);
    const res = await assets.fetch(new Request(apkAssetUrl.toString(), { method }));
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    // Guard against SPA not_found_handling returning index.html with HTTP 200
    if (!res.ok || ct.includes('text/html')) {
      return null;
    }
    return res;
  } catch {
    return null;
  }
}

app.get('/api/apk-status', async (c) => {
  const envApkUrl = sanitizeSafeApkHref(c.env?.ANDROID_APK_URL);
  if (envApkUrl) {
    return c.json({
      available: true,
      downloadUrl: '/api/android.apk',
      releaseUrl: GITHUB_RELEASES_PAGE,
      version: null,
      builtAt: null,
      source: 'env',
    });
  }

  const ghRelease = await fetchLatestGithubReleaseApk();
  if (ghRelease.state === 'found' && ghRelease.apkUrl) {
    return c.json({
      available: true,
      downloadUrl: '/api/android.apk',
      releaseUrl: ghRelease.releaseUrl,
      version: ghRelease.version,
      builtAt: ghRelease.builtAt,
      source: 'github-release',
    });
  }

  if (ghRelease.state === 'unavailable') {
    return c.json({
      available: true,
      downloadUrl: '/api/android.apk',
      releaseUrl: GITHUB_RELEASES_PAGE,
      version: null,
      builtAt: null,
      source: 'github-release',
    });
  }

  const manifest = await readApkManifestFromAssets(c.env?.ASSETS, c.req.url);
  const staticHead = await fetchStaticApkFromAssets(c.env?.ASSETS, c.req.url, 'HEAD');
  if (staticHead) {
    return c.json({
      available: true,
      downloadUrl: '/api/android.apk',
      releaseUrl: GITHUB_RELEASES_PAGE,
      version: manifest?.version || null,
      builtAt: manifest?.builtAt || null,
      source: 'cloudflare-asset',
    });
  }

  const manifestApkUrl = sanitizeSafeApkHref(manifest?.apkUrl);
  if (manifestApkUrl) {
    return c.json({
      available: true,
      downloadUrl: '/api/android.apk',
      releaseUrl: GITHUB_RELEASES_PAGE,
      version: manifest?.version || null,
      builtAt: manifest?.builtAt || null,
      source: 'manifest',
    });
  }

  return c.json({
    available: false,
    downloadUrl: null,
    releaseUrl: ghRelease.releaseUrl,
    version: ghRelease.version,
    builtAt: ghRelease.builtAt,
    source: 'none',
  });
});

app.get('/api/android.apk', async (c) => {
  const envApkUrl = sanitizeSafeApkHref(c.env?.ANDROID_APK_URL);
  if (envApkUrl) {
    return c.redirect(envApkUrl, 302);
  }

  const ghRelease = await fetchLatestGithubReleaseApk();
  if (ghRelease.state === 'found' && ghRelease.apkUrl) {
    return c.redirect(ghRelease.apkUrl, 302);
  }
  if (ghRelease.state === 'unavailable') {
    return c.redirect(GITHUB_LATEST_APK_URL, 302);
  }

  const staticRes = await fetchStaticApkFromAssets(c.env?.ASSETS, c.req.url, 'GET');
  if (staticRes) {
    const headers = new Headers(staticRes.headers);
    headers.set('Content-Type', 'application/vnd.android.package-archive');
    headers.set('Content-Disposition', 'attachment; filename="OpenMovies.apk"');
    headers.set('Cache-Control', 'public, max-age=300');
    return new Response(staticRes.body, {
      status: 200,
      headers,
    });
  }

  const manifest = await readApkManifestFromAssets(c.env?.ASSETS, c.req.url);
  const manifestApkUrl = sanitizeSafeApkHref(manifest?.apkUrl);
  if (manifestApkUrl) {
    return c.redirect(manifestApkUrl, 302);
  }

  return c.redirect(ghRelease.releaseUrl || GITHUB_RELEASES_PAGE, 302);
});

app.post('/api/cast/sessions', async (c) => {
  const session = await createCastSession(c.env?.DB);
  c.header('Cache-Control', 'no-store');
  return c.json({ code: session.code, session }, 201);
});

app.get('/api/cast/sessions/:code', async (c) => {
  const code = (c.req.param('code') || '').replace(/\D+/g, '').slice(0, 6);
  c.header('Cache-Control', 'no-store');
  if (!isValidCastCode(code)) {
    return c.json({ error: 'Invalid 6-digit TV code.' }, 400);
  }
  const session = await getCastSession(c.env?.DB, code);
  if (!session) {
    return c.json({ error: 'TV code not found or expired.' }, 404);
  }
  const sinceRaw = c.req.query('since');
  const since = sinceRaw !== undefined ? Number(sinceRaw) : NaN;
  if (Number.isFinite(since) && since === session.version) {
    return c.json({
      unchanged: true,
      version: session.version,
      connected: session.connected,
      expiresAt: session.expiresAt,
    });
  }
  return c.json({ unchanged: false, session });
});

app.post('/api/cast/sessions/:code/command', async (c) => {
  const code = (c.req.param('code') || '').replace(/\D+/g, '').slice(0, 6);
  c.header('Cache-Control', 'no-store');
  let body: CastCommandBody = {};
  try {
    body = (await c.req.json()) as CastCommandBody;
  } catch {
    return c.json({ error: 'Invalid JSON request body.' }, 400);
  }
  const result = await applyCastCommand(c.env?.DB, code, body);
  if (!result.ok || !result.session) {
    return c.json({ error: result.error || 'Could not update TV session.' }, result.status || 400);
  }
  return c.json({ session: result.session });
});

app.delete('/api/cast/sessions/:code', async (c) => {
  const code = (c.req.param('code') || '').replace(/\D+/g, '').slice(0, 6);
  c.header('Cache-Control', 'no-store');
  await deleteCastSession(c.env?.DB, code);
  return c.json({ ok: true });
});

export default app;
