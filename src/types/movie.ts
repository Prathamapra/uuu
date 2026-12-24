export interface MoviePalette {
  from: string;
  to: string;
  accent: string;
}

export interface EpisodeInfo {
  season: number;
  episode: number;
  title: string;
  overview?: string;
  released?: string;
  thumbnail?: string;
}

export interface Movie {
  imdbId: string;
  tmdbId?: string;
  anilistId?: string;
  malId?: string;
  mediaType?: 'movie' | 'tv' | 'anime';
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
  palette?: MoviePalette;
  collection?: 'Featured' | 'Sci-Fi & Horizons' | 'Acclaimed Thrillers' | 'Essential Cinema';
  isLiveResult?: boolean;
}

export type AppPage = 'home' | 'discover' | 'anime' | 'search' | 'watchlist' | 'watch' | 'tv';
