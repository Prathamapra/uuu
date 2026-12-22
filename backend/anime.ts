import type { EpisodeInfo, WebMovieResult } from './imdb';

interface AniListMedia {
  id: number;
  idMal?: number | null;
  format?: string | null;
  status?: string | null;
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

const ANILIST_ENDPOINT = 'https://graphql.anilist.co';
const animeFeedCache = new Map<string, { expiresAt: number; items: WebMovieResult[] }>();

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

function mapAniListMedia(item: AniListMedia, includeEpisodes = false): WebMovieResult {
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
    kind: item.format || 'ANIME',
  };
}

async function queryAniList<T>(query: string, variables: Record<string, unknown>): Promise<T | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6500);
    try {
      const res = await fetch(ANILIST_ENDPOINT, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ query, variables }),
      });

      if (res.status === 429 || res.status >= 500) {
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 350));
          continue;
        }
        return null;
      }

      if (!res.ok) return null;
      const json = (await res.json()) as { data?: T };
      return json.data || null;
    } catch {
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 200));
        continue;
      }
      return null;
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}

export async function fetchAnimeCatalog(opts: {
  feed?: 'trending' | 'popular' | 'top_rated' | 'airing';
  genre?: string;
  query?: string;
  perPage?: number;
}): Promise<WebMovieResult[]> {
  const feed = opts.feed || 'trending';
  const genre = opts.genre && opts.genre !== 'All' ? opts.genre.trim() : undefined;
  const search = opts.query?.trim() || undefined;
  const perPage = Math.min(Math.max(opts.perPage || 30, 1), 40);

  const cacheKey = `${feed}::${genre || 'all'}::${search || ''}::${perPage}`;
  const cached = animeFeedCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.items;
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
          status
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

  const data = await queryAniList<{ Page?: { media?: AniListMedia[] } }>(gql, variables);

  const mediaList = Array.isArray(data?.Page?.media) ? data.Page.media : [];
  const items = mediaList.map((m) => mapAniListMedia(m, false));

  if (items.length > 0) {
    animeFeedCache.set(cacheKey, {
      expiresAt: Date.now() + 10 * 60 * 1000,
      items,
    });
  }

  return items;
}

export async function fetchAnimeById(anilistId: string): Promise<WebMovieResult | null> {
  const numericId = Number(anilistId.replace(/^al-/i, '').trim());
  if (!Number.isInteger(numericId) || numericId <= 0) return null;

  const gql = `
    query ($id: Int) {
      Media(id: $id, type: ANIME) {
        id
        idMal
        format
        status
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

  const data = await queryAniList<{ Media?: AniListMedia }>(gql, { id: numericId });
  if (!data?.Media) return null;

  return mapAniListMedia(data.Media, true);
}
