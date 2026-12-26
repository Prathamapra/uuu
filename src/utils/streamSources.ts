export interface VidriftBuildOpts {
  title?: string;
  poster?: string;
  dub?: boolean;
}

export interface MovieStreamSource {
  id: string;
  label: string;
  requiresTmdb?: boolean;
  getUrl: (ids: {
    imdbId: string;
    tmdbId?: string;
    title?: string;
    poster?: string;
    lang?: string;
  }) => string | null;
}

export interface TvStreamSource {
  id: string;
  label: string;
  requiresTmdb?: boolean;
  getUrl: (
    ids: { imdbId: string; tmdbId?: string; title?: string; poster?: string; lang?: string },
    season: number,
    episode: number
  ) => string | null;
}

export interface AnimeStreamSource {
  id: string;
  label: string;
  requiresMal?: boolean;
  getUrl: (
    ids: { anilistId: string; malId?: string },
    episode: number,
    opts?: VidriftBuildOpts
  ) => string | null;
}

export const VIDRIFT_ORIGIN = 'https://embed.vidrift.net';

const pickImdbOrTmdb = (imdbId: string, tmdbId?: string): string | null => {
  if (/^tt\d+$/i.test(imdbId)) return imdbId;
  return tmdbId || null;
};

const normalizeApiPlayerLang = (lang?: string): string => {
  const clean = (lang || '').trim().toLowerCase();
  if (!clean || clean === 'auto' || !/^[a-z]{2,5}$/.test(clean)) return 'en';
  return clean;
};

export const buildVidriftUrl = (path: string, opts: VidriftBuildOpts = {}): string => {
  const params = new URLSearchParams();
  if (
    opts.title &&
    opts.title.trim() &&
    !/^IMDb (?:Feature|Series) \(tt\d+\)$/i.test(opts.title.trim())
  ) {
    params.set('title', opts.title.trim());
  }
  params.set('brandColor', 'd71921');
  if (opts.poster && /^https:\/\//i.test(opts.poster)) {
    params.set('poster', opts.poster);
  }
  params.set('download', '1');
  params.set('fs', 'parent');
  params.set('mobileSheets', 'fullscreen');
  if (opts.dub) {
    params.set('dub', '1');
  }
  return `${VIDRIFT_ORIGIN}/embed/${path}?${params.toString()}`;
};

export const MOVIE_STREAM_SOURCES: MovieStreamSource[] = [
  {
    id: 'vidrift-movie',
    label: 'Server 1 · Vidrift',
    requiresTmdb: true,
    getUrl: ({ tmdbId, title, poster }) =>
      tmdbId ? buildVidriftUrl(`movie/${encodeURIComponent(tmdbId)}`, { title, poster }) : null,
  },
  {
    id: 'apiplayer-movie',
    label: 'Server 2 · ApiPlayer',
    requiresTmdb: true,
    getUrl: ({ tmdbId, lang }) =>
      tmdbId
        ? `https://apiplayer.ru/embed/movie/${encodeURIComponent(tmdbId)}?autoplay=1&lang=${encodeURIComponent(normalizeApiPlayerLang(lang))}`
        : null,
  },
  {
    id: '111movies',
    label: 'Server 3 · 111Movies',
    getUrl: ({ imdbId, tmdbId }) => {
      const id = pickImdbOrTmdb(imdbId, tmdbId);
      return id ? `https://111movies.net/movie/${encodeURIComponent(id)}` : null;
    },
  },
  {
    id: 'hdplay4u',
    label: 'Server 4 · HDPlay4u',
    getUrl: ({ imdbId }) =>
      /^tt\d+$/i.test(imdbId) ? `https://hdplay4u.tv/${encodeURIComponent(imdbId)}` : null,
  },
  {
    id: 'vidsrc-mov',
    label: 'Server 5 · VidSrc.mov',
    getUrl: ({ imdbId, tmdbId }) => {
      const id = pickImdbOrTmdb(imdbId, tmdbId);
      return id ? `https://vidsrc.mov/embed/movie/${encodeURIComponent(id)}` : null;
    },
  },
  {
    id: 'vidsrc-buzz',
    label: 'Server 6 · VidSrc.buzz',
    getUrl: ({ imdbId, tmdbId }) => {
      const id = pickImdbOrTmdb(imdbId, tmdbId);
      return id ? `https://vidsrc.buzz/embed/movie/${encodeURIComponent(id)}` : null;
    },
  },
  {
    id: '2embed',
    label: 'Server 7 · 2Embed',
    getUrl: ({ imdbId, tmdbId }) => {
      const id = pickImdbOrTmdb(imdbId, tmdbId);
      return id ? `https://vidcore.io/movie/${encodeURIComponent(id)}?autoplay=true` : null;
    },
  },
  {
    id: '2embed2',
    label: 'Server 8 · 2Embed2',
    getUrl: ({ imdbId, tmdbId }) => {
      const id = pickImdbOrTmdb(imdbId, tmdbId);
      return id ? `https://www.2embed.cc/embed/${encodeURIComponent(id)}` : null;
    },
  },
  {
    id: 'multiembed-movie',
    label: 'Server 9 · MultiEmbed',
    getUrl: ({ imdbId, tmdbId }) =>
      /^tt\d+$/i.test(imdbId)
        ? `https://multiembed.mov/?video_id=${encodeURIComponent(imdbId)}`
        : tmdbId
          ? `https://multiembed.mov/?video_id=${encodeURIComponent(tmdbId)}&tmdb=1`
          : null,
  },
];

export const TV_STREAM_SOURCES: TvStreamSource[] = [
  {
    id: 'vidrift-tv',
    label: 'Server 1 · Vidrift',
    requiresTmdb: true,
    getUrl: ({ tmdbId, title, poster }, s, e) =>
      tmdbId
        ? buildVidriftUrl(`tv/${encodeURIComponent(tmdbId)}/${s}/${e}`, { title, poster })
        : null,
  },
  {
    id: 'apiplayer-tv',
    label: 'Server 2 · ApiPlayer',
    requiresTmdb: true,
    getUrl: ({ tmdbId, lang }, s, e) =>
      tmdbId
        ? `https://apiplayer.ru/embed/tv/${encodeURIComponent(tmdbId)}/${s}/${e}?autoplay=1&lang=${encodeURIComponent(normalizeApiPlayerLang(lang))}`
        : null,
  },
  {
    id: '111movies-tv',
    label: 'Server 3 · 111Movies',
    getUrl: ({ imdbId, tmdbId }, s, e) => {
      const id = pickImdbOrTmdb(imdbId, tmdbId);
      return id ? `https://111movies.net/tv/${encodeURIComponent(id)}/${s}/${e}` : null;
    },
  },
  {
    id: 'hdplay4u-tv',
    label: 'Server 4 · HDPlay4u',
    getUrl: ({ imdbId }, s, e) =>
      /^tt\d+$/i.test(imdbId)
        ? `https://hdplay4u.tv/series/${encodeURIComponent(imdbId)}/s-${String(s).padStart(2, '0')}/ep-${String(e).padStart(2, '0')}`
        : null,
  },
  {
    id: 'vidsrc-mov-tv',
    label: 'Server 5 · VidSrc.mov',
    getUrl: ({ imdbId, tmdbId }, s, e) => {
      const id = pickImdbOrTmdb(imdbId, tmdbId);
      return id ? `https://vidsrc.mov/embed/tv/${encodeURIComponent(id)}/${s}/${e}` : null;
    },
  },
  {
    id: 'vidsrc-buzz-tv',
    label: 'Server 6 · VidSrc.buzz',
    getUrl: ({ imdbId, tmdbId }, s, e) => {
      const id = pickImdbOrTmdb(imdbId, tmdbId);
      return id ? `https://vidsrc.buzz/embed/tv/${encodeURIComponent(id)}/${s}/${e}` : null;
    },
  },
  {
    id: '2embed-tv',
    label: 'Server 7 · 2Embed',
    getUrl: ({ imdbId, tmdbId }, s, e) => {
      const id = pickImdbOrTmdb(imdbId, tmdbId);
      return id ? `https://vidcore.io/tv/${encodeURIComponent(id)}/${s}/${e}?autoplay=true` : null;
    },
  },
  {
    id: '2embed2-tv',
    label: 'Server 8 · 2Embed2',
    getUrl: ({ imdbId, tmdbId }, s, e) => {
      const id = pickImdbOrTmdb(imdbId, tmdbId);
      return id ? `https://www.2embed.cc/embedtv/${encodeURIComponent(id)}&s=${s}&e=${e}` : null;
    },
  },
  {
    id: 'multiembed-tv',
    label: 'Server 9 · MultiEmbed',
    getUrl: ({ imdbId, tmdbId }, s, e) =>
      /^tt\d+$/i.test(imdbId)
        ? `https://multiembed.mov/?video_id=${encodeURIComponent(imdbId)}&s=${s}&e=${e}`
        : tmdbId
          ? `https://multiembed.mov/?video_id=${encodeURIComponent(tmdbId)}&tmdb=1&s=${s}&e=${e}`
          : null,
  },
];

export const ANIME_STREAM_SOURCES: AnimeStreamSource[] = [
  {
    id: 'vidrift-anime',
    label: 'Server 1 · Vidrift',
    getUrl: ({ anilistId }, episode, opts) =>
      buildVidriftUrl(`anilist/${encodeURIComponent(anilistId)}/${episode}`, opts),
  },
  {
    id: 'zokoanime-anime',
    label: 'Server 2 · ZokoAnime',
    requiresMal: true,
    getUrl: ({ malId }, episode, opts) =>
      malId
        ? `https://zokoanime.video/stream/mal/${encodeURIComponent(malId)}/${episode}/${opts?.dub ? 'dub' : 'sub'}?color=35d5bf`
        : null,
  },
];
