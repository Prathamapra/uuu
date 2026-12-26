package com.openmovies.app

import android.net.Uri

data class StreamServer(
    val id: String,
    val label: String,
    val requiresTmdb: Boolean = false
)

object StreamSources {

    const val VIDRIFT_ORIGIN = "https://embed.vidrift.net"
    var brandColorHex: String = "d71921"

    val MOVIE_SERVERS = listOf(
        StreamServer("vidrift-movie", "Server 1 · Vidrift", requiresTmdb = true),
        StreamServer("apiplayer-movie", "Server 2 · ApiPlayer", requiresTmdb = true),
        StreamServer("111movies", "Server 3 · 111Movies"),
        StreamServer("hdplay4u", "Server 4 · HDPlay4u"),
        StreamServer("vidsrc-mov", "Server 5 · VidSrc.mov"),
        StreamServer("vidsrc-buzz", "Server 6 · VidSrc.buzz"),
        StreamServer("2embed", "Server 7 · 2Embed"),
        StreamServer("2embed2", "Server 8 · 2Embed2"),
        StreamServer("multiembed-movie", "Server 9 · MultiEmbed")
    )

    val TV_SERVERS = listOf(
        StreamServer("vidrift-tv", "Server 1 · Vidrift", requiresTmdb = true),
        StreamServer("apiplayer-tv", "Server 2 · ApiPlayer", requiresTmdb = true),
        StreamServer("111movies-tv", "Server 3 · 111Movies"),
        StreamServer("hdplay4u-tv", "Server 4 · HDPlay4u"),
        StreamServer("vidsrc-mov-tv", "Server 5 · VidSrc.mov"),
        StreamServer("vidsrc-buzz-tv", "Server 6 · VidSrc.buzz"),
        StreamServer("2embed-tv", "Server 7 · 2Embed"),
        StreamServer("2embed2-tv", "Server 8 · 2Embed2"),
        StreamServer("multiembed-tv", "Server 9 · MultiEmbed")
    )

    val ANIME_SERVERS = listOf(
        StreamServer("vidrift-anime", "Server 1 · Vidrift"),
        StreamServer("zokoanime-anime", "Server 2 · ZokoAnime")
    )

    private val GENERIC_TITLE_REGEX = Regex("^IMDb (?:Feature|Series) \\(tt\\d+\\)$", RegexOption.IGNORE_CASE)
    private val IMDB_REGEX = Regex("^tt\\d+$", RegexOption.IGNORE_CASE)

    private fun pickImdbOrTmdb(imdbId: String, tmdbId: String?): String? {
        if (IMDB_REGEX.matches(imdbId)) return imdbId
        return tmdbId?.takeIf { it.isNotBlank() }
    }

    fun buildVidriftUrl(
        path: String,
        title: String? = null,
        poster: String? = null,
        dub: Boolean = false
    ): String {
        val builder = Uri.parse("$VIDRIFT_ORIGIN/embed/$path").buildUpon()
        val cleanTitle = title?.trim()
        if (!cleanTitle.isNullOrEmpty() && !GENERIC_TITLE_REGEX.matches(cleanTitle)) {
            builder.appendQueryParameter("title", cleanTitle)
        }
        builder.appendQueryParameter("brandColor", brandColorHex)
        if (!poster.isNullOrBlank() && poster.startsWith("https://", ignoreCase = true)) {
            builder.appendQueryParameter("poster", poster)
        }
        builder.appendQueryParameter("download", "1")
        builder.appendQueryParameter("fs", "parent")
        builder.appendQueryParameter("mobileSheets", "fullscreen")
        if (dub) {
            builder.appendQueryParameter("dub", "1")
        }
        return builder.build().toString()
    }

    private fun normalizeApiPlayerLang(lang: String?): String {
        val clean = (lang ?: "").trim().lowercase()
        return if (clean.isEmpty() || clean == "auto" || !clean.all { it in 'a'..'z' } || clean.length > 5) "en" else clean
    }

    fun getMovieEmbedUrl(serverId: String, item: MediaItem, lang: String = "auto"): String? {
        val tmdbId = item.tmdbId?.takeIf { it.isNotBlank() }
        val imdbId = item.imdbId
        val poster = item.backdropUrl ?: item.posterUrl
        return when (serverId) {
            "vidrift-movie" -> tmdbId?.let {
                buildVidriftUrl("movie/${Uri.encode(it)}", item.title, poster)
            }
            "multiembed-movie" -> when {
                IMDB_REGEX.matches(imdbId) -> "https://multiembed.mov/?video_id=${Uri.encode(imdbId)}"
                tmdbId != null -> "https://multiembed.mov/?video_id=${Uri.encode(tmdbId)}&tmdb=1"
                else -> null
            }
            "apiplayer-movie" -> tmdbId?.let {
                "https://apiplayer.ru/embed/movie/${Uri.encode(it)}?autoplay=1&lang=${Uri.encode(normalizeApiPlayerLang(lang))}"
            }
            "2embed" -> pickImdbOrTmdb(imdbId, tmdbId)?.let {
                "https://vidcore.io/movie/${Uri.encode(it)}?autoplay=true"
            }
            "2embed2" -> pickImdbOrTmdb(imdbId, tmdbId)?.let {
                "https://www.2embed.cc/embed/${Uri.encode(it)}"
            }
            "vidsrc-mov" -> pickImdbOrTmdb(imdbId, tmdbId)?.let {
                "https://vidsrc.mov/embed/movie/${Uri.encode(it)}"
            }
            "vidsrc-buzz" -> pickImdbOrTmdb(imdbId, tmdbId)?.let {
                "https://vidsrc.buzz/embed/movie/${Uri.encode(it)}"
            }
            "111movies" -> pickImdbOrTmdb(imdbId, tmdbId)?.let {
                "https://111movies.net/movie/${Uri.encode(it)}"
            }
            "hdplay4u" -> if (IMDB_REGEX.matches(imdbId)) {
                "https://hdplay4u.tv/${Uri.encode(imdbId)}"
            } else null
            else -> null
        }
    }

    fun getTvEmbedUrl(serverId: String, item: MediaItem, season: Int, episode: Int, lang: String = "auto"): String? {
        val tmdbId = item.tmdbId?.takeIf { it.isNotBlank() }
        val imdbId = item.imdbId
        val poster = item.backdropUrl ?: item.posterUrl
        return when (serverId) {
            "vidrift-tv" -> tmdbId?.let {
                buildVidriftUrl("tv/${Uri.encode(it)}/$season/$episode", item.title, poster)
            }
            "multiembed-tv" -> when {
                IMDB_REGEX.matches(imdbId) -> "https://multiembed.mov/?video_id=${Uri.encode(imdbId)}&s=$season&e=$episode"
                tmdbId != null -> "https://multiembed.mov/?video_id=${Uri.encode(tmdbId)}&tmdb=1&s=$season&e=$episode"
                else -> null
            }
            "apiplayer-tv" -> tmdbId?.let {
                "https://apiplayer.ru/embed/tv/${Uri.encode(it)}/$season/$episode?autoplay=1&lang=${Uri.encode(normalizeApiPlayerLang(lang))}"
            }
            "111movies-tv" -> pickImdbOrTmdb(imdbId, tmdbId)?.let {
                "https://111movies.net/tv/${Uri.encode(it)}/$season/$episode"
            }
            "hdplay4u-tv" -> if (IMDB_REGEX.matches(imdbId)) {
                val sPad = season.toString().padStart(2, '0')
                val ePad = episode.toString().padStart(2, '0')
                "https://hdplay4u.tv/series/${Uri.encode(imdbId)}/s-$sPad/ep-$ePad"
            } else null
            "vidsrc-mov-tv" -> pickImdbOrTmdb(imdbId, tmdbId)?.let {
                "https://vidsrc.mov/embed/tv/${Uri.encode(it)}/$season/$episode"
            }
            "vidsrc-buzz-tv" -> pickImdbOrTmdb(imdbId, tmdbId)?.let {
                "https://vidsrc.buzz/embed/tv/${Uri.encode(it)}/$season/$episode"
            }
            "2embed-tv" -> pickImdbOrTmdb(imdbId, tmdbId)?.let {
                "https://vidcore.io/tv/${Uri.encode(it)}/$season/$episode?autoplay=true"
            }
            "2embed2-tv" -> pickImdbOrTmdb(imdbId, tmdbId)?.let {
                "https://www.2embed.cc/embedtv/${Uri.encode(it)}&s=$season&e=$episode"
            }
            else -> null
        }
    }

    fun getAnimeEmbedUrl(
        serverId: String,
        item: MediaItem,
        episode: Int,
        dub: Boolean,
        malIdOverride: String? = null
    ): String? {
        return when (serverId) {
            "zokoanime-anime" -> {
                val malId = item.malId?.takeIf { it.isNotBlank() } ?: malIdOverride?.takeIf { it.isNotBlank() }
                malId?.let {
                    val audio = if (dub) "dub" else "sub"
                    "https://zokoanime.video/stream/mal/${Uri.encode(it)}/$episode/$audio?color=35d5bf"
                }
            }
            else -> {
                val alId = item.resolvedAnilistId()
                val poster = item.backdropUrl ?: item.posterUrl
                buildVidriftUrl("anilist/${Uri.encode(alId)}/$episode", item.title, poster, dub)
            }
        }
    }

    fun getVidriftDownloadUrl(item: MediaItem, season: Int, episode: Int, dub: Boolean): String? {
        return when (item.mediaType) {
            "anime" -> getAnimeEmbedUrl("vidrift-anime", item, episode, dub)
            "tv" -> getTvEmbedUrl("vidrift-tv", item, season, episode)
            else -> getMovieEmbedUrl("vidrift-movie", item)
        }
    }

    fun getStreamripUrl(
        item: MediaItem,
        season: Int,
        episode: Int,
        animeMapping: AnimeTmdbMapping?
    ): String? {
        if (item.mediaType == "anime") {
            if (animeMapping != null && animeMapping.tmdbId.isNotBlank()) {
                if (animeMapping.mediaType == "movie") {
                    return "https://streamrip.fun/movie/${Uri.encode(animeMapping.tmdbId)}"
                }
                val mapped = animeMapping.episodes[episode] ?: (1 to episode)
                return "https://streamrip.fun/tv/${Uri.encode(animeMapping.tmdbId)}/${mapped.first}/${mapped.second}"
            }
            val tid = item.tmdbId?.takeIf { it.isNotBlank() }
            if (tid != null) {
                return "https://streamrip.fun/tv/${Uri.encode(tid)}/1/$episode"
            }
            val alId = item.resolvedAnilistId()
            return if (alId.all { it.isDigit() } && alId.isNotEmpty()) {
                "https://streamrip.fun/anime/${Uri.encode(alId)}/$episode"
            } else null
        }

        val tid = item.tmdbId?.takeIf { it.isNotBlank() } ?: return null
        return if (item.mediaType == "tv") {
            "https://streamrip.fun/tv/${Uri.encode(tid)}/$season/$episode"
        } else {
            "https://streamrip.fun/movie/${Uri.encode(tid)}"
        }
    }

    fun getHdhub4uSearchUrl(item: MediaItem): String? {
        val query = item.title.trim()
        if (query.isEmpty() || GENERIC_TITLE_REGEX.matches(query)) return null
        return "https://hdhub4v.cc/search.html?q=${Uri.encode(query)}"
    }
}
