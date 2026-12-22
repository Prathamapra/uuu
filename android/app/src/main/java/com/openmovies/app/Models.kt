package com.openmovies.app

import org.json.JSONArray
import org.json.JSONObject

data class EpisodeInfo(
    val season: Int,
    val episode: Int,
    val title: String,
    val overview: String? = null,
    val released: String? = null,
    val thumbnail: String? = null
) {
    fun toJson(): JSONObject = JSONObject().apply {
        put("season", season)
        put("episode", episode)
        put("title", title)
        if (!overview.isNullOrBlank()) put("overview", overview)
        if (!released.isNullOrBlank()) put("released", released)
        if (!thumbnail.isNullOrBlank()) put("thumbnail", thumbnail)
    }

    companion object {
        fun fromJson(obj: JSONObject): EpisodeInfo = EpisodeInfo(
            season = obj.optInt("season", 1).coerceAtLeast(1),
            episode = obj.optInt("episode", 1).coerceAtLeast(1),
            title = obj.optString("title", "Episode"),
            overview = obj.optString("overview").takeIf { it.isNotBlank() },
            released = obj.optString("released").takeIf { it.isNotBlank() },
            thumbnail = obj.optString("thumbnail").takeIf { it.isNotBlank() }
        )
    }
}

data class MediaItem(
    val imdbId: String,
    val tmdbId: String? = null,
    val anilistId: String? = null,
    val malId: String? = null,
    val mediaType: String = "movie", // "movie" | "tv" | "anime"
    val title: String,
    val year: Int? = null,
    val runtime: String? = null,
    val genres: List<String> = emptyList(),
    val director: String? = null,
    val cast: String = "",
    val synopsis: String? = null,
    val rating: Double? = null,
    val posterUrl: String? = null,
    val backdropUrl: String? = null,
    val languages: List<String> = emptyList(),
    val regions: List<String> = emptyList(),
    val totalEpisodes: Int? = null,
    val episodes: List<EpisodeInfo> = emptyList()
) {
    fun resolvedAnilistId(): String =
        anilistId?.takeIf { it.isNotBlank() } ?: imdbId.removePrefix("al-")

    fun toJson(): JSONObject = JSONObject().apply {
        put("imdbId", imdbId)
        if (!tmdbId.isNullOrBlank()) put("tmdbId", tmdbId)
        if (!anilistId.isNullOrBlank()) put("anilistId", anilistId)
        if (!malId.isNullOrBlank()) put("malId", malId)
        put("mediaType", mediaType)
        put("title", title)
        if (year != null) put("year", year)
        if (!runtime.isNullOrBlank()) put("runtime", runtime)
        put("genres", JSONArray(genres))
        if (!director.isNullOrBlank()) put("director", director)
        put("cast", cast)
        if (!synopsis.isNullOrBlank()) put("synopsis", synopsis)
        if (rating != null) put("rating", rating)
        if (!posterUrl.isNullOrBlank()) put("posterUrl", posterUrl)
        if (!backdropUrl.isNullOrBlank()) put("backdropUrl", backdropUrl)
        put("languages", JSONArray(languages))
        put("regions", JSONArray(regions))
        if (totalEpisodes != null) put("totalEpisodes", totalEpisodes)
        if (episodes.isNotEmpty()) {
            val epsArr = JSONArray()
            episodes.forEach { epsArr.put(it.toJson()) }
            put("episodes", epsArr)
        }
    }

    companion object {
        private fun readStringList(arr: JSONArray?): List<String> {
            if (arr == null) return emptyList()
            val out = ArrayList<String>(arr.length())
            for (i in 0 until arr.length()) {
                val v = arr.optString(i).trim()
                if (v.isNotEmpty()) out.add(v)
            }
            return out
        }

        fun fromJson(obj: JSONObject): MediaItem {
            val epsArr = obj.optJSONArray("episodes")
            val eps = ArrayList<EpisodeInfo>()
            if (epsArr != null) {
                for (i in 0 until epsArr.length()) {
                    epsArr.optJSONObject(i)?.let { eps.add(EpisodeInfo.fromJson(it)) }
                }
            }
            val rawYear = if (obj.has("year") && !obj.isNull("year")) obj.optInt("year", 0) else 0
            val rawRating = if (obj.has("rating") && !obj.isNull("rating")) obj.optDouble("rating", -1.0) else -1.0
            val rawTotalEps = if (obj.has("totalEpisodes") && !obj.isNull("totalEpisodes")) obj.optInt("totalEpisodes", 0) else 0

            return MediaItem(
                imdbId = obj.optString("imdbId"),
                tmdbId = obj.optString("tmdbId").takeIf { it.isNotBlank() },
                anilistId = obj.optString("anilistId").takeIf { it.isNotBlank() },
                malId = obj.optString("malId").takeIf { it.isNotBlank() },
                mediaType = obj.optString("mediaType", "movie").ifBlank { "movie" },
                title = obj.optString("title", "Untitled"),
                year = rawYear.takeIf { it > 0 },
                runtime = obj.optString("runtime").takeIf { it.isNotBlank() },
                genres = readStringList(obj.optJSONArray("genres")),
                director = obj.optString("director").takeIf { it.isNotBlank() },
                cast = obj.optString("cast", ""),
                synopsis = obj.optString("synopsis").takeIf { it.isNotBlank() },
                rating = rawRating.takeIf { it > 0.0 },
                posterUrl = obj.optString("posterUrl").takeIf { it.isNotBlank() },
                backdropUrl = obj.optString("backdropUrl").takeIf { it.isNotBlank() },
                languages = readStringList(obj.optJSONArray("languages")),
                regions = readStringList(obj.optJSONArray("regions")),
                totalEpisodes = rawTotalEps.takeIf { it > 0 },
                episodes = eps
            )
        }

        fun listToJsonString(list: List<MediaItem>): String {
            val arr = JSONArray()
            list.forEach { arr.put(it.toJson()) }
            return arr.toString()
        }

        fun listFromJsonString(raw: String): List<MediaItem> {
            return runCatching {
                val arr = JSONArray(raw)
                val out = ArrayList<MediaItem>(arr.length())
                for (i in 0 until arr.length()) {
                    arr.optJSONObject(i)?.let { out.add(fromJson(it)) }
                }
                out
            }.getOrDefault(emptyList())
        }
    }
}

data class AnimeTmdbMapping(
    val tmdbId: String,
    val mediaType: String,
    val episodes: Map<Int, Pair<Int, Int>>,
    val malId: String? = null
)

data class DownloadRecord(
    val id: Long,
    val title: String,
    val statusText: String,
    val isSuccessful: Boolean,
    val isActive: Boolean = false,
    val isFailed: Boolean = false,
    val localUri: String?,
    val mimeType: String?
)
