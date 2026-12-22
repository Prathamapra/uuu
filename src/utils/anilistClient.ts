import type { EpisodeInfo, Movie } from '../types/movie';

const ANILIST_ENDPOINT = 'https://graphql.anilist.co';
const CACHE_PREFIX = 'openmovies_anilist_v1:';
const CACHE_TTL_MS = 10 * 60 * 1000;

interface AniListMedia {
  id: number;
  idMal?: number | null;
  format?: string | null;
  title?: {
    english?: string | null;
    romaji?: string | null;
    native?: string | null;
  } | null;
  seasonYear?: number | null;
  startDate?: { year?: number | null } | null;
  episodes?: number | null;
  duration?: number | null;
  genres?: string[] | null;
  averageScore?: number | null;
  description?: string | null;
  coverImage?: {
    extraLarge?: string | null;
    large?: string | null;
  } | null;
  bannerImage?: string | null;
  studios?: {
    nodes?: Array<{ name?: string | null }>;
  } | null;
  nextAiringEpisode?: {
    episode?: number | null;
  } | null;
}

function stripHtml(raw?: string | null): string | undefined {
  if (!raw) return undefined;
  const cleaned = raw
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || undefined;
}

function buildEpisodeList(totalCount?: number): EpisodeInfo[] | undefined {
  if (!totalCount || totalCount < 1) return undefined;
  const capped = Math.min(totalCount, 300);
  const list: EpisodeInfo[] = [];
  for (let i = 1; i <= capped; i++) {
    list.push({
      season: 1,
      episode: i,
      title: `Episode ${i}`,
    });
  }
  return list;
}

function mapAniListMedia(item: AniListMedia, includeEpisodes = false): Movie {
  const title =
    item.title?.english?.trim() ||
    item.title?.romaji?.trim() ||
    item.title?.native?.trim() ||
    `Anime #${item.id}`;

  const romajiSub =
    item.title?.romaji && item.title?.english && item.title.romaji !== item.title.english
      ? item.title.romaji
      : undefined;

  const releasedCount =
    item.nextAiringEpisode?.episode && item.nextAiringEpisode.episode > 1
      ? item.nextAiringEpisode.episode - 1
      : item.episodes || undefined;

  const studio = item.studios?.nodes?.find((s) => s?.name)?.name || undefined;
  const genres =
    Array.isArray(item.genres) && item.genres.length > 0 ? item.genres : ['Anime'];

  return {
    imdbId: `al-${item.id}`,
    anilistId: String(item.id),
    malId: item.idMal && item.idMal > 0 ? String(item.idMal) : undefined,
    mediaType: 'anime',
    title,
    year: item.seasonYear || item.startDate?.year || null,
    runtime: item.duration ? `${item.duration}m / ep` : undefined,
    genres,
    director: studio,
    cast: romajiSub || item.format || 'TV Anime',
    synopsis: stripHtml(item.description),
    rating:
      typeof item.averageScore === 'number' && item.averageScore > 0
        ? Number((item.averageScore / 10).toFixed(1))
        : undefined,
    posterUrl: item.coverImage?.extraLarge || item.coverImage?.large || undefined,
    backdropUrl: item.bannerImage || item.coverImage?.extraLarge || undefined,
    languages: ['Japanese'],
    regions: ['Japan'],
    totalEpisodes: releasedCount,
    episodes: includeEpisodes ? buildEpisodeList(releasedCount) : undefined,
    isLiveResult: true,
  };
}

function readSessionCache<T>(key: string): T | null {
  try {
    const raw = sessionStorage.getItem(CACHE_PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { expiresAt?: number; data?: T };
    if (!parsed.expiresAt || parsed.expiresAt < Date.now() || parsed.data === undefined) {
      sessionStorage.removeItem(CACHE_PREFIX + key);
      return null;
    }
    return parsed.data;
  } catch {
    return null;
  }
}

function writeSessionCache<T>(key: string, data: T): void {
  try {
    sessionStorage.setItem(
      CACHE_PREFIX + key,
      JSON.stringify({ expiresAt: Date.now() + CACHE_TTL_MS, data })
    );
  } catch {
    // Ignore quota errors
  }
}

async function queryAniListBrowser<T>(
  query: string,
  variables: Record<string, unknown>,
  signal?: AbortSignal
): Promise<T | null> {
  try {
    const res = await fetch(ANILIST_ENDPOINT, {
      method: 'POST',
      signal,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ query, variables }),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { data?: T };
    return json.data || null;
  } catch {
    return null;
  }
}

export async function fetchAnimeCatalogClient(
  opts: {
    feed?: 'trending' | 'popular' | 'top_rated' | 'airing';
    genre?: string;
    query?: string;
    perPage?: number;
  },
  signal?: AbortSignal
): Promise<Movie[]> {
  const feed = opts.feed || 'trending';
  const genre = opts.genre && opts.genre !== 'All' ? opts.genre.trim() : undefined;
  const search = opts.query?.trim() || undefined;
  const perPage = Math.min(Math.max(opts.perPage || 30, 1), 40);

  const cacheKey = `catalog:${feed}:${genre || 'all'}:${search || ''}:${perPage}`;
  const cached = readSessionCache<Movie[]>(cacheKey);
  if (cached && cached.length > 0) {
    return cached;
  }

  const sortBy = search
    ? ['POPULARITY_DESC', 'SEARCH_MATCH']
    : feed === 'top_rated'
      ? ['SCORE_DESC']
      : feed === 'popular'
        ? ['POPULARITY_DESC']
        : ['TRENDING_DESC', 'POPULARITY_DESC'];

  const statusFilter = !search && feed === 'airing' ? 'RELEASING' : undefined;

  const gql = `
    query ($page: Int, $perPage: Int, $sort: [MediaSort], $genre: String, $search: String, $status: MediaStatus) {
      Page(page: $page, perPage: $perPage) {
        media(
          type: ANIME
          isAdult: false
          sort: $sort
          genre: $genre
          search: $search
          status: $status
        ) {
          id
          idMal
          format
          title {
            english
            romaji
            native
          }
          seasonYear
          startDate {
            year
          }
          episodes
          duration
          genres
          averageScore
          description(asHtml: false)
          coverImage {
            extraLarge
            large
          }
          bannerImage
          studios(isMain: true) {
            nodes {
              name
            }
          }
          nextAiringEpisode {
            episode
          }
        }
      }
    }
  `;

  const variables: Record<string, unknown> = {
    page: 1,
    perPage,
    sort: sortBy,
  };
  if (genre) variables.genre = genre;
  if (search) variables.search = search;
  if (statusFilter) variables.status = statusFilter;

  const data = await queryAniListBrowser<{ Page?: { media?: AniListMedia[] } }>(
    gql,
    variables,
    signal
  );

  const mediaList = Array.isArray(data?.Page?.media) ? data.Page.media : [];
  const items = mediaList.map((m) => mapAniListMedia(m, false));
  if (items.length > 0) {
    writeSessionCache(cacheKey, items);
  }
  return items;
}

export async function fetchAnimeByIdClient(
  anilistId: string,
  signal?: AbortSignal
): Promise<Movie | null> {
  const numericId = Number(anilistId.replace(/^al-/i, '').trim());
  if (!Number.isInteger(numericId) || numericId <= 0) return null;

  const cacheKey = `detail:${numericId}`;
  const cached = readSessionCache<Movie>(cacheKey);
  if (cached) return cached;

  const gql = `
    query ($id: Int) {
      Media(id: $id, type: ANIME) {
        id
        idMal
        format
        title {
          english
          romaji
          native
        }
        seasonYear
        startDate {
          year
        }
        episodes
        duration
        genres
        averageScore
        description(asHtml: false)
        coverImage {
          extraLarge
          large
        }
        bannerImage
        studios(isMain: true) {
          nodes {
            name
          }
        }
        nextAiringEpisode {
          episode
        }
      }
    }
  `;

  const data = await queryAniListBrowser<{ Media?: AniListMedia }>(
    gql,
    { id: numericId },
    signal
  );
  if (!data?.Media) return null;

  const mapped = mapAniListMedia(data.Media, true);
  writeSessionCache(cacheKey, mapped);
  return mapped;
}

export interface AnimeTmdbMapping {
  tmdbId: string;
  malId?: string;
  mediaType: 'movie' | 'tv';
  episodes: Record<number, { season: number; episode: number }>;
}

export async function fetchAnimeMappingClient(
  anilistId: string,
  signal?: AbortSignal
): Promise<AnimeTmdbMapping | null> {
  const numericId = Number(anilistId.replace(/^al-/i, '').trim());
  if (!Number.isInteger(numericId) || numericId <= 0) return null;

  const cacheKey = `mapping:${numericId}`;
  const cached = readSessionCache<AnimeTmdbMapping>(cacheKey);
  if (cached) return cached;

  try {
    const res = await fetch(
      `https://api.ani.zip/mappings?anilist_id=${encodeURIComponent(String(numericId))}`,
      { signal }
    );
    if (!res.ok) return null;
    const json = (await res.json()) as {
      mappings?: {
        themoviedb_id?: string | number | null;
        mal_id?: string | number | null;
        type?: string | null;
      } | null;
      episodes?: Record<
        string,
        {
          seasonNumber?: number | null;
          episodeNumber?: number | null;
        }
      > | null;
    };

    const rawTmdb = json?.mappings?.themoviedb_id;
    const tmdbId = rawTmdb ? String(rawTmdb).trim() : '';
    const validTmdbId = /^\d+$/.test(tmdbId) ? tmdbId : '';
    const rawMal = json?.mappings?.mal_id;
    const malIdStr = rawMal ? String(rawMal).trim() : '';
    const malId = /^\d+$/.test(malIdStr) ? malIdStr : undefined;
    if (!validTmdbId && !malId) return null;

    const isMovie = String(json?.mappings?.type || '').toUpperCase() === 'MOVIE';
    const episodes: Record<number, { season: number; episode: number }> = {};

    if (!isMovie && json?.episodes && typeof json.episodes === 'object') {
      for (const [epKey, epVal] of Object.entries(json.episodes)) {
        const epNum = Number(epKey);
        if (
          Number.isInteger(epNum) &&
          epNum > 0 &&
          epVal &&
          typeof epVal.seasonNumber === 'number' &&
          typeof epVal.episodeNumber === 'number' &&
          epVal.seasonNumber > 0 &&
          epVal.episodeNumber > 0
        ) {
          episodes[epNum] = {
            season: epVal.seasonNumber,
            episode: epVal.episodeNumber,
          };
        }
      }
    }

    const result: AnimeTmdbMapping = {
      tmdbId: validTmdbId,
      malId,
      mediaType: isMovie ? 'movie' : 'tv',
      episodes,
    };
    writeSessionCache(cacheKey, result);
    return result;
  } catch {
    return null;
  }
}

