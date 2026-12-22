export interface ImdbSuggestionItem {
  id: string;
  l?: string;
  y?: number;
  q?: string;
  qid?: string;
  s?: string;
  i?: {
    imageUrl?: string;
    width?: number;
    height?: number;
  };
}

export interface EpisodeInfo {
  season: number;
  episode: number;
  title: string;
  overview?: string;
  released?: string;
  thumbnail?: string;
}

export interface WebMovieResult {
  imdbId: string;
  tmdbId?: string;
  anilistId?: string;
  malId?: string;
  mediaType: 'movie' | 'tv' | 'anime';
  title: string;
  year: number | null;
  runtime?: string;
  genres: string[];
  director?: string;
  cast: string;
  synopsis?: string;
  rating?: number;
  posterUrl?: string;
  backdropUrl?: string;
  languages?: string[];
  regions?: string[];
  awards?: string;
  totalEpisodes?: number;
  episodes?: EpisodeInfo[];
  kind?: string;
}

interface CinemetaVideo {
  season?: number;
  episode?: number;
  number?: number;
  name?: string;
  title?: string;
  overview?: string;
  description?: string;
  released?: string;
  firstAired?: string;
  thumbnail?: string;
}

interface CinemetaMeta {
  imdb_id?: string;
  id?: string;
  moviedb_id?: number | string;
  name?: string;
  year?: string | number;
  releaseInfo?: string;
  runtime?: string;
  genre?: string[];
  genres?: string[];
  director?: string[];
  creator?: string[];
  cast?: string[];
  description?: string;
  imdbRating?: string | number;
  poster?: string;
  background?: string;
  country?: string;
  language?: string;
  awards?: string;
  type?: string;
  videos?: CinemetaVideo[];
}

interface OmdbMovieResponse {
  Response?: string;
  imdbID?: string;
  Title?: string;
  Year?: string;
  Runtime?: string;
  Genre?: string;
  Director?: string;
  Writer?: string;
  Actors?: string;
  Plot?: string;
  Language?: string;
  Country?: string;
  Awards?: string;
  Poster?: string;
  imdbRating?: string;
  Type?: string;
}

interface OmdbSearchResponse {
  Response?: string;
  Search?: Array<{
    Title?: string;
    Year?: string;
    imdbID?: string;
    Type?: string;
    Poster?: string;
  }>;
}

const COUNTRY_LANGUAGE_MAP: Record<string, string[]> = {
  'united states': ['English'],
  'united kingdom': ['English'],
  canada: ['English', 'French'],
  australia: ['English'],
  'new zealand': ['English'],
  ireland: ['English'],
  'south korea': ['Korean'],
  japan: ['Japanese'],
  india: ['Hindi'],
  france: ['French'],
  spain: ['Spanish'],
  mexico: ['Spanish'],
  argentina: ['Spanish'],
  colombia: ['Spanish'],
  germany: ['German'],
  austria: ['German'],
  italy: ['Italian'],
  brazil: ['Portuguese'],
  portugal: ['Portuguese'],
  china: ['Mandarin'],
  'hong kong': ['Cantonese'],
  taiwan: ['Mandarin'],
  denmark: ['Danish'],
  sweden: ['Swedish'],
  norway: ['Norwegian'],
  thailand: ['Thai'],
  indonesia: ['Indonesian'],
  iran: ['Persian'],
  turkey: ['Turkish'],
  poland: ['Polish'],
  russia: ['Russian'],
};

function getOmdbApiKey(): string | null {
  const globalKey = (globalThis as Record<string, unknown>).__OPENMOVIES_OMDB_KEY__;
  const processKey =
    typeof process !== 'undefined' && process.env ? process.env.OMDB_API_KEY : undefined;
  const key = (typeof globalKey === 'string' ? globalKey : processKey || '').trim();
  if (!key || key === 'MY_OMDB_API_KEY') return null;
  return key;
}

function splitCsv(val?: string): string[] {
  if (!val || val === 'N/A') return [];
  return val
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export function inferLanguagesFromRegions(regions: string[]): string[] {
  const langs = new Set<string>();
  for (const r of regions) {
    const mapped = COUNTRY_LANGUAGE_MAP[r.toLowerCase()];
    if (mapped) {
      for (const l of mapped) langs.add(l);
    }
  }
  return Array.from(langs);
}

export function metahubPoster(imdbId: string): string {
  return `https://images.metahub.space/poster/medium/${encodeURIComponent(imdbId)}/img`;
}

export function metahubBackdrop(imdbId: string): string {
  return `https://images.metahub.space/background/medium/${encodeURIComponent(imdbId)}/img`;
}

function upgradeMetahubPoster(url: string | undefined, imdbId: string): string {
  if (url && url.includes('images.metahub.space/poster/small/')) {
    return url.replace('/poster/small/', '/poster/medium/');
  }
  return url || metahubPoster(imdbId);
}

function parseYear(val?: string | number | null): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const match = val.match(/\d{4}/);
    if (match) return Number(match[0]);
  }
  return null;
}

function formatRuntime(val?: string): string | undefined {
  if (!val || val === 'N/A') return undefined;
  const minsMatch = val.match(/^(\d+)\s*min/i);
  if (minsMatch) {
    const total = Number(minsMatch[1]);
    if (Number.isFinite(total) && total > 0) {
      const h = Math.floor(total / 60);
      const m = total % 60;
      return h > 0 ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m`;
    }
  }
  return val;
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 5500): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; OpenMovies/1.0)',
        Accept: 'application/json',
      },
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchOmdbMovieById(imdbId: string): Promise<WebMovieResult | null> {
  const apiKey = getOmdbApiKey();
  if (!apiKey) return null;

  const data = await fetchJsonWithTimeout<OmdbMovieResponse>(
    `https://www.omdbapi.com/?i=${encodeURIComponent(imdbId)}&plot=short&apikey=${encodeURIComponent(apiKey)}`
  );
  if (!data || data.Response !== 'True' || !data.imdbID) return null;

  const regions = splitCsv(data.Country);
  const languages = splitCsv(data.Language);
  const ratingNum = data.imdbRating && data.imdbRating !== 'N/A' ? Number(data.imdbRating) : undefined;
  const isTv = (data.Type || '').toLowerCase() === 'series';

  return {
    imdbId: data.imdbID,
    mediaType: isTv ? 'tv' : 'movie',
    title: data.Title || 'Untitled',
    year: parseYear(data.Year),
    runtime: formatRuntime(data.Runtime),
    genres: splitCsv(data.Genre),
    director:
      data.Director && data.Director !== 'N/A'
        ? data.Director
        : data.Writer && data.Writer !== 'N/A'
          ? data.Writer
          : undefined,
    cast: data.Actors && data.Actors !== 'N/A' ? data.Actors : '',
    synopsis: data.Plot && data.Plot !== 'N/A' ? data.Plot : undefined,
    rating: ratingNum && Number.isFinite(ratingNum) ? ratingNum : undefined,
    posterUrl: data.Poster && data.Poster !== 'N/A' ? data.Poster : metahubPoster(data.imdbID),
    backdropUrl: metahubBackdrop(data.imdbID),
    languages: languages.length > 0 ? languages : inferLanguagesFromRegions(regions),
    regions,
    awards: data.Awards && data.Awards !== 'N/A' ? data.Awards : undefined,
    kind: data.Type || 'movie',
  };
}

async function searchOmdbTitles(query: string): Promise<WebMovieResult[]> {
  const apiKey = getOmdbApiKey();
  if (!apiKey) return [];

  const data = await fetchJsonWithTimeout<OmdbSearchResponse>(
    `https://www.omdbapi.com/?s=${encodeURIComponent(query)}&apikey=${encodeURIComponent(apiKey)}`
  );
  if (!data || data.Response !== 'True' || !Array.isArray(data.Search)) return [];

  return data.Search.filter(
    (item) =>
      item.imdbID &&
      item.imdbID.startsWith('tt') &&
      (item.Type === 'movie' || item.Type === 'series')
  ).map((item) => ({
    imdbId: item.imdbID!,
    mediaType: item.Type === 'series' ? 'tv' : 'movie',
    title: item.Title || 'Untitled',
    year: parseYear(item.Year),
    genres: [item.Type === 'series' ? 'TV Series' : 'Movie'],
    cast: '',
    posterUrl:
      item.Poster && item.Poster !== 'N/A' ? item.Poster : metahubPoster(item.imdbID!),
    backdropUrl: metahubBackdrop(item.imdbID!),
    kind: item.Type || 'movie',
  }));
}

function mapCinemetaMeta(meta: CinemetaMeta, fallbackType: 'movie' | 'tv' = 'movie'): WebMovieResult | null {
  const imdbId = meta.imdb_id || meta.id;
  if (!imdbId || !imdbId.startsWith('tt') || !meta.name) return null;

  const isTv = (meta.type || '').toLowerCase() === 'series' || fallbackType === 'tv';
  const regions = splitCsv(meta.country);
  const explicitLangs = splitCsv(meta.language);
  const languages = explicitLangs.length > 0 ? explicitLangs : inferLanguagesFromRegions(regions);
  const genres =
    Array.isArray(meta.genre) && meta.genre.length > 0
      ? meta.genre
      : Array.isArray(meta.genres)
        ? meta.genres
        : [];
  const ratingNum =
    meta.imdbRating !== undefined && meta.imdbRating !== ''
      ? Number(meta.imdbRating)
      : undefined;

  const episodes: EpisodeInfo[] | undefined = Array.isArray(meta.videos)
    ? meta.videos
        .filter((v) => typeof v.season === 'number' && v.season > 0 && typeof (v.episode ?? v.number) === 'number')
        .map((v) => ({
          season: v.season!,
          episode: (v.episode ?? v.number)!,
          title: v.name || v.title || `Episode ${v.episode ?? v.number}`,
          overview: v.overview || v.description || undefined,
          released: v.released || v.firstAired || undefined,
          thumbnail: v.thumbnail || undefined,
        }))
        .sort((a, b) => a.season - b.season || a.episode - b.episode)
    : undefined;

  const tmdbId =
    meta.moviedb_id !== undefined && meta.moviedb_id !== null && String(meta.moviedb_id).trim() !== ''
      ? String(meta.moviedb_id).trim()
      : undefined;

  return {
    imdbId,
    tmdbId,
    mediaType: isTv ? 'tv' : 'movie',
    title: meta.name,
    year: parseYear(meta.year ?? meta.releaseInfo),
    runtime: formatRuntime(meta.runtime),
    genres: genres.length > 0 ? genres : [isTv ? 'TV Series' : 'Movie'],
    director: Array.isArray(meta.director) && meta.director.length > 0
      ? meta.director.join(', ')
      : Array.isArray(meta.creator) && meta.creator.length > 0
        ? meta.creator.join(', ')
        : undefined,
    cast: Array.isArray(meta.cast) ? meta.cast.slice(0, 4).join(', ') : '',
    synopsis: meta.description || undefined,
    rating: ratingNum && Number.isFinite(ratingNum) ? ratingNum : undefined,
    posterUrl: upgradeMetahubPoster(meta.poster, imdbId),
    backdropUrl: meta.background || metahubBackdrop(imdbId),
    languages,
    regions,
    awards: meta.awards || undefined,
    episodes: episodes && episodes.length > 0 ? episodes : undefined,
    kind: meta.type || (isTv ? 'series' : 'movie'),
  };
}

export async function fetchLiveCatalog(
  feed: 'trending' | 'top_rated' | 'new_releases',
  mediaType: 'movie' | 'tv' = 'movie'
): Promise<WebMovieResult[]> {
  const catalogSegment = mediaType === 'tv' ? 'series' : 'movie';
  const endpointMap: Record<typeof feed, string> = {
    trending: `https://v3-cinemeta.strem.io/catalog/${catalogSegment}/top.json`,
    top_rated: `https://v3-cinemeta.strem.io/catalog/${catalogSegment}/imdbRating.json`,
    new_releases: `https://v3-cinemeta.strem.io/catalog/${catalogSegment}/year.json`,
  };

  const data = await fetchJsonWithTimeout<{ metas?: CinemetaMeta[] }>(endpointMap[feed], 6500);
  const metas = Array.isArray(data?.metas) ? data.metas : [];

  const results: WebMovieResult[] = [];
  const seen = new Set<string>();
  for (const meta of metas) {
    const mapped = mapCinemetaMeta(meta, mediaType);
    if (mapped && !seen.has(mapped.imdbId)) {
      seen.add(mapped.imdbId);
      results.push(mapped);
    }
  }
  return results;
}

export async function fetchImdbSuggestions(query: string): Promise<WebMovieResult[]> {
  const normalized = query.trim().toLowerCase().replace(/[^a-z0-9\s\-:']/g, '').trim();
  if (!normalized) return [];

  const firstChar = normalized[0] && /[a-z0-9]/.test(normalized[0]) ? normalized[0] : 'x';
  const slug = encodeURIComponent(normalized.replace(/\s+/g, '_'));
  const imdbUrl = `https://v3.sg.media-imdb.com/suggestion/${firstChar}/${slug}.json`;
  const cinemetaMovieUrl = `https://v3-cinemeta.strem.io/catalog/movie/top/search=${encodeURIComponent(
    query.trim()
  )}.json`;
  const cinemetaSeriesUrl = `https://v3-cinemeta.strem.io/catalog/series/top/search=${encodeURIComponent(
    query.trim()
  )}.json`;

  const [imdbData, cinemetaMovies, cinemetaSeries, omdbResults] = await Promise.all([
    fetchJsonWithTimeout<{ d?: ImdbSuggestionItem[] }>(imdbUrl, 5000),
    fetchJsonWithTimeout<{ metas?: CinemetaMeta[] }>(cinemetaMovieUrl, 5000),
    fetchJsonWithTimeout<{ metas?: CinemetaMeta[] }>(cinemetaSeriesUrl, 5000),
    searchOmdbTitles(query.trim()),
  ]);

  const byId = new Map<string, WebMovieResult>();

  for (const item of omdbResults) {
    byId.set(item.imdbId.toLowerCase(), item);
  }

  for (const meta of Array.isArray(cinemetaMovies?.metas) ? cinemetaMovies.metas : []) {
    const mapped = mapCinemetaMeta(meta, 'movie');
    if (mapped) {
      const key = mapped.imdbId.toLowerCase();
      const existing = byId.get(key);
      byId.set(
        key,
        existing
          ? {
              ...mapped,
              ...existing,
              genres: mapped.genres,
              regions: mapped.regions,
              languages: mapped.languages,
              synopsis: mapped.synopsis || existing.synopsis,
            }
          : mapped
      );
    }
  }

  for (const meta of Array.isArray(cinemetaSeries?.metas) ? cinemetaSeries.metas : []) {
    const mapped = mapCinemetaMeta(meta, 'tv');
    if (mapped) {
      const key = mapped.imdbId.toLowerCase();
      const existing = byId.get(key);
      byId.set(
        key,
        existing
          ? {
              ...mapped,
              ...existing,
              mediaType: 'tv',
              genres: mapped.genres,
              regions: mapped.regions,
              languages: mapped.languages,
              synopsis: mapped.synopsis || existing.synopsis,
            }
          : mapped
      );
    }
  }

  const imdbItems = Array.isArray(imdbData?.d) ? imdbData.d : [];
  for (const item of imdbItems) {
    if (!item.id || !item.id.startsWith('tt') || !item.l) continue;
    const kind = (item.qid || item.q || '').toLowerCase();
    const isTv =
      kind === 'tvseries' ||
      kind === 'tv series' ||
      kind === 'tvminiseries' ||
      kind === 'tv mini series' ||
      kind === 'tvspecial';
    const isMovie =
      kind === 'movie' ||
      kind === 'feature' ||
      kind === 'tvmovie' ||
      kind === 'tv movie' ||
      kind === 'short' ||
      kind === 'video' ||
      kind === '';

    if (!isTv && !isMovie) continue;

    const key = item.id.toLowerCase();
    if (!byId.has(key)) {
      byId.set(key, {
        imdbId: item.id,
        mediaType: isTv ? 'tv' : 'movie',
        title: item.l,
        year: typeof item.y === 'number' ? item.y : null,
        genres: [isTv ? 'TV Series' : item.q && item.q !== 'feature' ? item.q : 'Movie'],
        cast: item.s || '',
        posterUrl: item.i?.imageUrl || metahubPoster(item.id),
        backdropUrl: metahubBackdrop(item.id),
        kind: item.q || (isTv ? 'TV Series' : 'Movie'),
      });
    }
  }

  return Array.from(byId.values());
}

async function fetchTmdbIdFromWikidata(
  imdbId: string,
  preferTv: boolean
): Promise<string | undefined> {
  const sparql = `SELECT ?tmdbMovie ?tmdbTv WHERE { ?item wdt:P345 "${imdbId}". OPTIONAL { ?item wdt:P4947 ?tmdbMovie. } OPTIONAL { ?item wdt:P4983 ?tmdbTv. } } LIMIT 1`;
  const url = `https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(sparql)}`;
  const data = await fetchJsonWithTimeout<{
    results?: { bindings?: Array<{ tmdbMovie?: { value: string }; tmdbTv?: { value: string } }> };
  }>(url, 3800);
  const row = data?.results?.bindings?.[0];
  if (!row) return undefined;
  return preferTv
    ? row.tmdbTv?.value || row.tmdbMovie?.value
    : row.tmdbMovie?.value || row.tmdbTv?.value;
}

export async function fetchMovieDetailsById(
  imdbId: string,
  mediaTypeHint?: 'movie' | 'tv'
): Promise<WebMovieResult | null> {
  const cleanId = imdbId.trim().toLowerCase();

  const [omdbMovie, cinemetaMovieResp, cinemetaSeriesResp, imdbResp] = await Promise.all([
    fetchOmdbMovieById(cleanId),
    mediaTypeHint === 'tv'
      ? Promise.resolve(null)
      : fetchJsonWithTimeout<{ meta?: CinemetaMeta }>(
          `https://v3-cinemeta.strem.io/meta/movie/${encodeURIComponent(cleanId)}.json`,
          5500
        ),
    fetchJsonWithTimeout<{ meta?: CinemetaMeta }>(
      `https://v3-cinemeta.strem.io/meta/series/${encodeURIComponent(cleanId)}.json`,
      5500
    ),
    fetchJsonWithTimeout<{ d?: ImdbSuggestionItem[] }>(
      `https://v3.sg.media-imdb.com/suggestion/t/${encodeURIComponent(cleanId)}.json`,
      4500
    ),
  ]);

  const cinemetaMovie = cinemetaMovieResp?.meta ? mapCinemetaMeta(cinemetaMovieResp.meta, 'movie') : null;
  const cinemetaSeries = cinemetaSeriesResp?.meta ? mapCinemetaMeta(cinemetaSeriesResp.meta, 'tv') : null;
  const imdbItem = imdbResp?.d?.find((r) => r.id.toLowerCase() === cleanId);

  const imdbKind = (imdbItem?.qid || imdbItem?.q || '').toLowerCase();
  const isTv =
    mediaTypeHint === 'tv' ||
    omdbMovie?.mediaType === 'tv' ||
    (Boolean(cinemetaSeries) && !cinemetaMovie) ||
    imdbKind.includes('series');

  const cinemetaBest = isTv ? cinemetaSeries || cinemetaMovie : cinemetaMovie || cinemetaSeries;

  let resolvedTmdbId =
    cinemetaBest?.tmdbId || cinemetaMovie?.tmdbId || cinemetaSeries?.tmdbId;

  if (!resolvedTmdbId) {
    resolvedTmdbId = await fetchTmdbIdFromWikidata(cleanId, isTv);
  }

  if (!omdbMovie && !cinemetaBest && !imdbItem && !resolvedTmdbId) {
    return null;
  }

  const regions =
    (omdbMovie?.regions && omdbMovie.regions.length > 0 ? omdbMovie.regions : cinemetaBest?.regions) ||
    [];
  const languages =
    (omdbMovie?.languages && omdbMovie.languages.length > 0
      ? omdbMovie.languages
      : cinemetaBest?.languages) || inferLanguagesFromRegions(regions);

  return {
    imdbId: omdbMovie?.imdbId || cinemetaBest?.imdbId || imdbItem?.id || cleanId,
    tmdbId: resolvedTmdbId,
    mediaType: isTv ? 'tv' : 'movie',
    title: omdbMovie?.title || cinemetaBest?.title || imdbItem?.l || `IMDb Feature (${cleanId})`,
    year: omdbMovie?.year ?? cinemetaBest?.year ?? (typeof imdbItem?.y === 'number' ? imdbItem.y : null),
    runtime: omdbMovie?.runtime || cinemetaBest?.runtime,
    genres:
      (omdbMovie?.genres && omdbMovie.genres.length > 0 ? omdbMovie.genres : cinemetaBest?.genres) ||
      [isTv ? 'TV Series' : 'Movie'],
    director: omdbMovie?.director || cinemetaBest?.director,
    cast: omdbMovie?.cast || cinemetaBest?.cast || imdbItem?.s || '',
    synopsis: omdbMovie?.synopsis || cinemetaBest?.synopsis,
    rating: omdbMovie?.rating ?? cinemetaBest?.rating,
    posterUrl:
      omdbMovie?.posterUrl ||
      cinemetaBest?.posterUrl ||
      imdbItem?.i?.imageUrl ||
      metahubPoster(cleanId),
    backdropUrl: cinemetaBest?.backdropUrl || omdbMovie?.backdropUrl || metahubBackdrop(cleanId),
    languages,
    regions,
    awards: omdbMovie?.awards || cinemetaBest?.awards,
    episodes: cinemetaSeries?.episodes,
    kind: omdbMovie?.kind || cinemetaBest?.kind || (isTv ? 'series' : 'movie'),
  };
}

const LANGUAGE_QID_MAP: Record<string, string> = {
  english: 'Q1860',
  hindi: 'Q1568',
  tamil: 'Q5885',
  telugu: 'Q8097',
  malayalam: 'Q36236',
  kannada: 'Q33673',
  korean: 'Q9176',
  japanese: 'Q5287',
  spanish: 'Q1321',
  french: 'Q150',
  german: 'Q188',
  italian: 'Q652',
  portuguese: 'Q5146',
  mandarin: 'Q9192',
  cantonese: 'Q9186',
};

const QID_NAME_MAP: Record<string, string> = {
  Q30: 'United States',
  Q16: 'Canada',
  Q96: 'Mexico',
  Q145: 'United Kingdom',
  Q142: 'France',
  Q29: 'Spain',
  Q183: 'Germany',
  Q38: 'Italy',
  Q668: 'India',
  Q884: 'South Korea',
  Q17: 'Japan',
  Q148: 'China',
  Q8646: 'Hong Kong',
  Q865: 'Taiwan',
  Q155: 'Brazil',
  Q414: 'Argentina',
  Q408: 'Australia',
  Q664: 'New Zealand',
  Q1860: 'English',
  Q1568: 'Hindi',
  Q5885: 'Tamil',
  Q8097: 'Telugu',
  Q36236: 'Malayalam',
  Q33673: 'Kannada',
  Q9176: 'Korean',
  Q5287: 'Japanese',
  Q1321: 'Spanish',
  Q150: 'French',
  Q188: 'German',
  Q652: 'Italian',
  Q5146: 'Portuguese',
  Q9192: 'Mandarin',
  Q9186: 'Cantonese',
};

const REGION_CONFIG: Record<
  string,
  {
    countryQids?: string[];
    languageQids?: string[];
    defaultCountryName: string;
    excludeEnglish: boolean;
  }
> = {
  'south-asia': {
    countryQids: ['Q668'],
    defaultCountryName: 'India',
    excludeEnglish: true,
  },
  'east-asia': {
    languageQids: ['Q9176', 'Q5287', 'Q9192', 'Q9186'],
    defaultCountryName: 'East Asia',
    excludeEnglish: true,
  },
  europe: {
    languageQids: ['Q150', 'Q1321', 'Q188', 'Q652'],
    defaultCountryName: 'Europe',
    excludeEnglish: true,
  },
  'north-america': {
    countryQids: ['Q30', 'Q16', 'Q96'],
    defaultCountryName: 'North America',
    excludeEnglish: false,
  },
  'latin-america': {
    countryQids: ['Q155', 'Q414', 'Q96'],
    defaultCountryName: 'Latin America',
    excludeEnglish: true,
  },
  oceania: {
    countryQids: ['Q408', 'Q664'],
    defaultCountryName: 'Oceania',
    excludeEnglish: false,
  },
};

const regionalCache = new Map<string, { expiresAt: number; movies: WebMovieResult[] }>();

interface WikidataBinding {
  imdb?: { value: string };
  title?: { value: string };
  year?: { value: string };
  langId?: { value: string };
  countryId?: { value: string };
}

function extractQid(uri?: string): string | undefined {
  if (!uri) return undefined;
  const parts = uri.split('/');
  return parts[parts.length - 1];
}

export async function fetchRegionalCatalog(opts: {
  language?: string;
  region?: string;
  mediaType?: 'movie' | 'tv';
}): Promise<WebMovieResult[]> {
  const langKey = (opts.language || '').trim().toLowerCase();
  const regionKey = (opts.region || '').trim().toLowerCase();
  const targetType = opts.mediaType === 'tv' ? 'tv' : 'movie';

  const langQid = langKey && langKey !== 'all languages' ? LANGUAGE_QID_MAP[langKey] : undefined;
  const regionCfg = regionKey && regionKey !== 'all' ? REGION_CONFIG[regionKey] : undefined;

  if (!langQid && !regionCfg) {
    return [];
  }

  const cacheKey = `${targetType}::${langKey || 'all'}::${regionKey || 'all'}`;
  const cached = regionalCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.movies;
  }

  const excludeEnglish =
    (langQid && langQid !== 'Q1860') || Boolean(regionCfg?.excludeEnglish);

  const entityTypeQid = targetType === 'tv' ? 'Q5398426' : 'Q11424';
  const dateProp = targetType === 'tv' ? 'P580' : 'P577';

  const clauses: string[] = [
    `?f wdt:P31 wd:${entityTypeQid}; wdt:P345 ?imdb; wdt:${dateProp} ?d; wikibase:sitelinks ?sitelinks; rdfs:label ?title.`,
  ];

  if (langQid) {
    clauses.push(`?f wdt:P364 wd:${langQid}.`);
  } else if (regionCfg?.languageQids?.length) {
    const vals = regionCfg.languageQids.map((q) => `wd:${q}`).join(' ');
    clauses.push(`VALUES ?langId { ${vals} } ?f wdt:P364 ?langId.`);
  }

  if (regionCfg?.countryQids?.length) {
    const vals = regionCfg.countryQids.map((q) => `wd:${q}`).join(' ');
    clauses.push(`VALUES ?countryId { ${vals} } ?f wdt:P495 ?countryId.`);
  }

  const minLinks =
    targetType === 'tv'
      ? 5
      : langQid && ['Q5885', 'Q8097', 'Q36236', 'Q33673', 'Q9186'].includes(langQid)
        ? 3
        : regionKey === 'europe'
          ? 22
          : regionKey === 'latin-america' || regionKey === 'oceania'
            ? 5
            : 12;

  const selectExtras: string[] = [];
  if (regionCfg?.countryQids?.length) selectExtras.push('(SAMPLE(?countryId) AS ?countryId)');
  if (!langQid && regionCfg?.languageQids?.length) selectExtras.push('(SAMPLE(?langId) AS ?langId)');

  const sparql = `
SELECT ?imdb ?title (MIN(?yr) AS ?year) ${selectExtras.join(' ')} ?sitelinks
WHERE {
  ${clauses.join('\n  ')}
  FILTER(LANG(?title)="en")
  ${excludeEnglish ? 'FILTER NOT EXISTS { ?f wdt:P364 wd:Q1860 }' : ''}
  FILTER(?sitelinks > ${minLinks})
  BIND(YEAR(?d) AS ?yr)
  FILTER(?yr >= 1975 && ?yr <= 2027)
}
GROUP BY ?imdb ?title ?sitelinks
ORDER BY DESC(?sitelinks)
LIMIT 40
`.trim();

  const url = `https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(sparql)}`;
  const data = await fetchJsonWithTimeout<{ results?: { bindings?: WikidataBinding[] } }>(
    url,
    9000
  );

  const bindings = Array.isArray(data?.results?.bindings) ? data.results.bindings : [];
  const seen = new Set<string>();
  const movies: WebMovieResult[] = [];

  for (const row of bindings) {
    const imdbId = row.imdb?.value?.trim();
    const title = row.title?.value?.trim();
    if (!imdbId || !imdbId.startsWith('tt') || !title || seen.has(imdbId)) continue;
    seen.add(imdbId);

    const countryQid = extractQid(row.countryId?.value);
    const rowLangQid = extractQid(row.langId?.value);
    const countryName = countryQid ? QID_NAME_MAP[countryQid] : undefined;
    const regions = countryName
      ? [countryName]
      : regionCfg
        ? [regionCfg.defaultCountryName]
        : [];
    const explicitLang = langQid
      ? [opts.language!.trim()]
      : rowLangQid && QID_NAME_MAP[rowLangQid]
        ? [QID_NAME_MAP[rowLangQid]]
        : inferLanguagesFromRegions(regions);

    movies.push({
      imdbId,
      mediaType: targetType,
      title,
      year: parseYear(row.year?.value),
      genres: [targetType === 'tv' ? 'TV Series' : 'Regional Cinema'],
      cast: '',
      posterUrl: metahubPoster(imdbId),
      backdropUrl: metahubBackdrop(imdbId),
      languages: explicitLang,
      regions,
      kind: targetType === 'tv' ? 'series' : 'movie',
    });
  }

  if (movies.length > 0) {
    regionalCache.set(cacheKey, {
      expiresAt: Date.now() + 15 * 60 * 1000,
      movies,
    });
  }

  return movies;
}
