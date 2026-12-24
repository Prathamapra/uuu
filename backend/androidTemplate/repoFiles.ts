import type { AndroidProjectFile } from '../androidKotlin';

function buildCatalogRepositoryKt(): string {
  return `package com.openmovies.app

import android.content.Context
import android.net.Uri
import android.os.Handler
import android.os.Looper
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.Locale
import java.util.concurrent.Callable
import java.util.concurrent.Executors

class CatalogRepository(context: Context) {

    val diskCache = ApiDiskCache(context)
    private val executor = Executors.newCachedThreadPool()
    private val mainHandler = Handler(Looper.getMainLooper())

    companion object {
        private val COUNTRY_LANG_MAP = mapOf(
            "united states" to listOf("English"),
            "united kingdom" to listOf("English"),
            "canada" to listOf("English", "French"),
            "australia" to listOf("English"),
            "south korea" to listOf("Korean"),
            "japan" to listOf("Japanese"),
            "india" to listOf("Hindi"),
            "france" to listOf("French"),
            "spain" to listOf("Spanish"),
            "mexico" to listOf("Spanish"),
            "germany" to listOf("German"),
            "italy" to listOf("Italian"),
            "brazil" to listOf("Portuguese"),
            "china" to listOf("Mandarin"),
            "hong kong" to listOf("Cantonese"),
            "taiwan" to listOf("Mandarin")
        )

        private val LANGUAGE_QIDS = mapOf(
            "english" to "Q1860",
            "hindi" to "Q1568",
            "tamil" to "Q5885",
            "telugu" to "Q8097",
            "malayalam" to "Q36236",
            "kannada" to "Q33673",
            "korean" to "Q9176",
            "japanese" to "Q5287",
            "spanish" to "Q1321",
            "french" to "Q150",
            "german" to "Q188",
            "italian" to "Q652",
            "portuguese" to "Q5146",
            "mandarin" to "Q9192",
            "cantonese" to "Q9186"
        )

        private val QID_NAMES = mapOf(
            "Q30" to "United States",
            "Q16" to "Canada",
            "Q96" to "Mexico",
            "Q145" to "United Kingdom",
            "Q142" to "France",
            "Q29" to "Spain",
            "Q183" to "Germany",
            "Q38" to "Italy",
            "Q668" to "India",
            "Q884" to "South Korea",
            "Q17" to "Japan",
            "Q148" to "China",
            "Q8646" to "Hong Kong",
            "Q865" to "Taiwan",
            "Q155" to "Brazil",
            "Q414" to "Argentina",
            "Q408" to "Australia",
            "Q664" to "New Zealand",
            "Q1860" to "English",
            "Q1568" to "Hindi",
            "Q5885" to "Tamil",
            "Q8097" to "Telugu",
            "Q36236" to "Malayalam",
            "Q33673" to "Kannada",
            "Q9176" to "Korean",
            "Q5287" to "Japanese",
            "Q1321" to "Spanish",
            "Q150" to "French",
            "Q188" to "German",
            "Q652" to "Italian",
            "Q5146" to "Portuguese",
            "Q9192" to "Mandarin",
            "Q9186" to "Cantonese"
        )
    }

    fun <T> runAsync(block: () -> T, onResult: (T) -> Unit) {
        executor.execute {
            val result = block()
            mainHandler.post { onResult(result) }
        }
    }

    private fun metahubPoster(imdbId: String) =
        "https://images.metahub.space/poster/medium/\${Uri.encode(imdbId)}/img"

    private fun metahubBackdrop(imdbId: String) =
        "https://images.metahub.space/background/medium/\${Uri.encode(imdbId)}/img"

    private fun upgradeMetahubPoster(raw: String?, imdbId: String): String {
        if (!raw.isNullOrBlank() && raw.contains("images.metahub.space/poster/small/")) {
            return raw.replace("/poster/small/", "/poster/medium/")
        }
        return raw?.takeIf { it.isNotBlank() } ?: metahubPoster(imdbId)
    }

    private fun parseYear(raw: Any?): Int? {
        if (raw is Int && raw in 1900..2100) return raw
        val s = raw?.toString()?.trim() ?: return null
        val match = Regex("\\\\d{4}").find(s) ?: return null
        return match.value.toIntOrNull()
    }

    private fun formatRuntime(raw: String?): String? {
        if (raw.isNullOrBlank() || raw == "N/A") return null
        val match = Regex("^(\\\\d+)\\\\s*min", RegexOption.IGNORE_CASE).find(raw.trim())
        if (match != null) {
            val total = match.groupValues[1].toIntOrNull() ?: return raw
            if (total > 0) {
                val h = total / 60
                val m = total % 60
                return if (h > 0) "\${h}h \${m.toString().padStart(2, '0')}m" else "\${m}m"
            }
        }
        return raw
    }

    private fun splitCsv(raw: String?): List<String> {
        if (raw.isNullOrBlank() || raw == "N/A") return emptyList()
        return raw.split(",").map { it.trim() }.filter { it.isNotEmpty() }
    }

    private fun inferLanguages(regions: List<String>): List<String> {
        val out = LinkedHashSet<String>()
        for (r in regions) {
            COUNTRY_LANG_MAP[r.lowercase(Locale.US)]?.let { out.addAll(it) }
        }
        return out.toList()
    }

    private fun httpGet(url: String, timeoutMs: Int = 6500): String? {
        return runCatching {
            val conn = (URL(url).openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = timeoutMs
                readTimeout = timeoutMs
                instanceFollowRedirects = true
                setRequestProperty("User-Agent", "Mozilla/5.0 (compatible; OpenMoviesAndroid/2.0)")
                setRequestProperty("Accept", "application/json")
            }
            val code = conn.responseCode
            val body = if (code in 200..299) {
                conn.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
            } else {
                null
            }
            conn.disconnect()
            body
        }.getOrNull()
    }

    private fun httpPostJson(url: String, jsonBody: String, timeoutMs: Int = 6500): String? {
        for (attempt in 0..1) {
            val res = runCatching {
                val conn = (URL(url).openConnection() as HttpURLConnection).apply {
                    requestMethod = "POST"
                    doOutput = true
                    connectTimeout = timeoutMs
                    readTimeout = timeoutMs
                    setRequestProperty("Content-Type", "application/json")
                    setRequestProperty("Accept", "application/json")
                    setRequestProperty("User-Agent", "Mozilla/5.0 (compatible; OpenMoviesAndroid/2.0)")
                }
                conn.outputStream.use { it.write(jsonBody.toByteArray(Charsets.UTF_8)) }
                val code = conn.responseCode
                val body = if (code in 200..299) {
                    conn.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
                } else {
                    null
                }
                conn.disconnect()
                code to body
            }.getOrNull()

            if (res != null && res.second != null) return res.second
            if (attempt == 0 && (res == null || res.first == 429 || res.first >= 500)) {
                Thread.sleep(280L)
            }
        }
        return null
    }

    private fun mapCinemetaMeta(meta: JSONObject, fallbackType: String = "movie"): MediaItem? {
        val imdbId = (meta.optString("imdb_id").ifBlank { meta.optString("id") }).trim()
        val name = meta.optString("name").trim()
        if (!imdbId.startsWith("tt") || name.isEmpty()) return null

        val isTv = meta.optString("type").equals("series", ignoreCase = true) || fallbackType == "tv"
        val regions = splitCsv(meta.optString("country"))
        val explicitLangs = splitCsv(meta.optString("language"))
        val langs = if (explicitLangs.isNotEmpty()) explicitLangs else inferLanguages(regions)

        val genreArr = meta.optJSONArray("genre") ?: meta.optJSONArray("genres")
        val genres = ArrayList<String>()
        if (genreArr != null) {
            for (i in 0 until genreArr.length()) {
                val g = genreArr.optString(i).trim()
                if (g.isNotEmpty()) genres.add(g)
            }
        }
        if (genres.isEmpty()) genres.add(if (isTv) "TV Series" else "Movie")

        val dirArr = meta.optJSONArray("director") ?: meta.optJSONArray("creator")
        val directorList = ArrayList<String>()
        if (dirArr != null) {
            for (i in 0 until dirArr.length()) {
                val d = dirArr.optString(i).trim()
                if (d.isNotEmpty()) directorList.add(d)
            }
        }

        val castArr = meta.optJSONArray("cast")
        val castList = ArrayList<String>()
        if (castArr != null) {
            for (i in 0 until minOf(4, castArr.length())) {
                val c = castArr.optString(i).trim()
                if (c.isNotEmpty()) castList.add(c)
            }
        }

        val epsArr = meta.optJSONArray("videos")
        val episodes = ArrayList<EpisodeInfo>()
        if (epsArr != null) {
            for (i in 0 until epsArr.length()) {
                val v = epsArr.optJSONObject(i) ?: continue
                val s = v.optInt("season", 0)
                val e = if (v.has("episode")) v.optInt("episode", 0) else v.optInt("number", 0)
                if (s > 0 && e > 0) {
                    val epTitle = v.optString("name").ifBlank { v.optString("title") }.ifBlank { "Episode \$e" }
                    episodes.add(
                        EpisodeInfo(
                            season = s,
                            episode = e,
                            title = epTitle,
                            overview = v.optString("overview").ifBlank { v.optString("description") }.takeIf { it.isNotBlank() },
                            released = v.optString("released").ifBlank { v.optString("firstAired") }.takeIf { it.isNotBlank() },
                            thumbnail = v.optString("thumbnail").takeIf { it.isNotBlank() }
                        )
                    )
                }
            }
            episodes.sortWith(compareBy({ it.season }, { it.episode }))
        }

        val rawTmdb = meta.opt("moviedb_id")?.toString()?.trim()?.takeIf {
            it.isNotEmpty() && it != "null" && it.all { ch -> ch.isDigit() }
        }
        val ratingVal = meta.optString("imdbRating").toDoubleOrNull()
        val yearVal = parseYear(meta.opt("year") ?: meta.opt("releaseInfo"))

        return MediaItem(
            imdbId = imdbId,
            tmdbId = rawTmdb,
            mediaType = if (isTv) "tv" else "movie",
            title = name,
            year = yearVal,
            runtime = formatRuntime(meta.optString("runtime")),
            genres = genres,
            director = directorList.joinToString(", ").takeIf { it.isNotBlank() },
            cast = castList.joinToString(", "),
            synopsis = meta.optString("description").takeIf { it.isNotBlank() },
            rating = ratingVal?.takeIf { it > 0.0 },
            posterUrl = upgradeMetahubPoster(meta.optString("poster"), imdbId),
            backdropUrl = meta.optString("background").takeIf { it.isNotBlank() } ?: metahubBackdrop(imdbId),
            languages = langs,
            regions = regions,
            episodes = episodes
        )
    }

    fun fetchLiveCatalog(
        feed: String = "trending",
        mediaType: String = "movie",
        forceRefresh: Boolean = false
    ): List<MediaItem> {
        val type = if (mediaType == "tv") "tv" else "movie"
        val cleanFeed = if (feed == "top_rated" || feed == "new_releases") feed else "trending"
        val cacheKey = "catalog:\$cleanFeed:\$type"

        if (!forceRefresh) {
            diskCache.get(cacheKey)?.let { raw ->
                val parsed = MediaItem.listFromJsonString(raw)
                if (parsed.isNotEmpty()) return parsed
            }
        }

        val segment = if (type == "tv") "series" else "movie"
        val endpoint = when (cleanFeed) {
            "top_rated" -> "https://v3-cinemeta.strem.io/catalog/\$segment/imdbRating.json"
            "new_releases" -> "https://v3-cinemeta.strem.io/catalog/\$segment/year.json"
            else -> "https://v3-cinemeta.strem.io/catalog/\$segment/top.json"
        }

        val body = httpGet(endpoint, 7000)
        if (body != null) {
            val metas = runCatching { JSONObject(body).optJSONArray("metas") }.getOrNull()
            if (metas != null) {
                val seen = HashSet<String>()
                val list = ArrayList<MediaItem>()
                for (i in 0 until metas.length()) {
                    val obj = metas.optJSONObject(i) ?: continue
                    val mapped = mapCinemetaMeta(obj, type) ?: continue
                    if (seen.add(mapped.imdbId)) {
                        list.add(mapped)
                    }
                }
                if (list.isNotEmpty()) {
                    diskCache.put(cacheKey, MediaItem.listToJsonString(list), 21600L)
                    return list
                }
            }
        }

        diskCache.get(cacheKey, allowStale = true)?.let { stale ->
            val parsed = MediaItem.listFromJsonString(stale)
            if (parsed.isNotEmpty()) return parsed
        }
        return if (type == "tv") CuratedCatalog.SEED_TV_SHOWS else CuratedCatalog.SEED_MOVIES
    }

    private fun stripHtml(raw: String?): String? {
        if (raw.isNullOrBlank()) return null
        return raw
            .replace(Regex("<br\\\\s*/?>", RegexOption.IGNORE_CASE), " ")
            .replace(Regex("<[^>]+>"), "")
            .replace("&quot;", "\\\"")
            .replace("&#039;", "'")
            .replace("&amp;", "&")
            .replace(Regex("\\\\s+"), " ")
            .trim()
            .takeIf { it.isNotEmpty() }
    }

    private fun mapAniListMedia(obj: JSONObject, includeEpisodes: Boolean): MediaItem {
        val id = obj.optInt("id", 0)
        val titleObj = obj.optJSONObject("title")
        val eng = titleObj?.optString("english")?.takeIf { it.isNotBlank() && it != "null" }
        val rom = titleObj?.optString("romaji")?.takeIf { it.isNotBlank() && it != "null" }
        val nat = titleObj?.optString("native")?.takeIf { it.isNotBlank() && it != "null" }
        val title = eng ?: rom ?: nat ?: "Anime #\$id"
        val sub = if (eng != null && rom != null && eng != rom) rom else null

        val nextEp = obj.optJSONObject("nextAiringEpisode")?.optInt("episode", 0) ?: 0
        val rawEps = obj.optInt("episodes", 0)
        val releasedCount = when {
            nextEp > 1 -> nextEp - 1
            rawEps > 0 -> rawEps
            else -> null
        }

        val studioNodes = obj.optJSONObject("studios")?.optJSONArray("nodes")
        val studio = studioNodes?.optJSONObject(0)?.optString("name")?.takeIf { it.isNotBlank() }

        val genreArr = obj.optJSONArray("genres")
        val genres = ArrayList<String>()
        if (genreArr != null) {
            for (i in 0 until genreArr.length()) {
                val g = genreArr.optString(i).trim()
                if (g.isNotEmpty()) genres.add(g)
            }
        }
        if (genres.isEmpty()) genres.add("Anime")

        val coverObj = obj.optJSONObject("coverImage")
        val poster = coverObj?.optString("extraLarge")?.takeIf { it.isNotBlank() && it != "null" }
            ?: coverObj?.optString("large")?.takeIf { it.isNotBlank() && it != "null" }
        val banner = obj.optString("bannerImage").takeIf { it.isNotBlank() && it != "null" } ?: poster
        val dur = obj.optInt("duration", 0)
        val score = obj.optInt("averageScore", 0)
        val year = obj.optInt("seasonYear", 0).takeIf { it > 0 }
            ?: obj.optJSONObject("startDate")?.optInt("year", 0)?.takeIf { it > 0 }

        val epList = if (includeEpisodes && releasedCount != null && releasedCount > 0) {
            (1..minOf(releasedCount, 300)).map {
                EpisodeInfo(season = 1, episode = it, title = "Episode \$it")
            }
        } else {
            emptyList()
        }

        return MediaItem(
            imdbId = "al-\$id",
            anilistId = id.toString(),
            malId = obj.optInt("idMal", 0).takeIf { it > 0 }?.toString(),
            mediaType = "anime",
            title = title,
            year = year,
            runtime = if (dur > 0) "\${dur}m / ep" else null,
            genres = genres,
            director = studio,
            cast = sub ?: obj.optString("format", "TV Anime"),
            synopsis = stripHtml(obj.optString("description")),
            rating = if (score > 0) (score / 10.0) else null,
            posterUrl = poster,
            backdropUrl = banner,
            languages = listOf("Japanese"),
            regions = listOf("Japan"),
            totalEpisodes = releasedCount,
            episodes = epList
        )
    }

    fun fetchAnimeCatalog(
        feed: String = "trending",
        genre: String? = null,
        query: String? = null,
        perPage: Int = 30,
        forceRefresh: Boolean = false
    ): List<MediaItem> {
        val cleanGenre = genre?.trim()?.takeIf { it.isNotEmpty() && !it.equals("All", true) }
        val cleanSearch = query?.trim()?.takeIf { it.isNotEmpty() }
        val cleanFeed = if (feed in listOf("popular", "top_rated", "airing")) feed else "trending"
        val cacheKey = "anime:\$cleanFeed:\${cleanGenre ?: "all"}:\${cleanSearch ?: ""}:\$perPage"

        if (!forceRefresh) {
            diskCache.get(cacheKey)?.let { raw ->
                val parsed = MediaItem.listFromJsonString(raw)
                if (parsed.isNotEmpty()) return parsed
            }
        }

        val sortArr = JSONArray().apply {
            when {
                cleanSearch != null -> {
                    put("POPULARITY_DESC")
                    put("SEARCH_MATCH")
                }
                cleanFeed == "top_rated" -> put("SCORE_DESC")
                cleanFeed == "popular" -> put("POPULARITY_DESC")
                else -> {
                    put("TRENDING_DESC")
                    put("POPULARITY_DESC")
                }
            }
        }

        val gql = "query (\\$page: Int, \\$perPage: Int, \\$sort: [MediaSort], \\$genre: String, \\$search: String, \\$status: MediaStatus) { " +
            "Page(page: \\$page, perPage: \\$perPage) { " +
            "media(type: ANIME, isAdult: false, sort: \\$sort, genre: \\$genre, search: \\$search, status: \\$status) { " +
            "id idMal format title { english romaji native } seasonYear startDate { year } episodes duration genres averageScore " +
            "description(asHtml: false) coverImage { extraLarge large } bannerImage studios(isMain: true) { nodes { name } } " +
            "nextAiringEpisode { episode } } } }"

        val vars = JSONObject().apply {
            put("page", 1)
            put("perPage", perPage.coerceIn(1, 40))
            put("sort", sortArr)
            if (cleanGenre != null) put("genre", cleanGenre)
            if (cleanSearch != null) put("search", cleanSearch)
            if (cleanSearch == null && cleanFeed == "airing") put("status", "RELEASING")
        }

        val reqBody = JSONObject().apply {
            put("query", gql)
            put("variables", vars)
        }.toString()

        val resp = httpPostJson("https://graphql.anilist.co", reqBody, 7000)
        if (resp != null) {
            val mediaArr = runCatching {
                JSONObject(resp).optJSONObject("data")?.optJSONObject("Page")?.optJSONArray("media")
            }.getOrNull()
            if (mediaArr != null) {
                val list = ArrayList<MediaItem>(mediaArr.length())
                for (i in 0 until mediaArr.length()) {
                    mediaArr.optJSONObject(i)?.let { list.add(mapAniListMedia(it, false)) }
                }
                if (list.isNotEmpty()) {
                    diskCache.put(cacheKey, MediaItem.listToJsonString(list), 10800L)
                    return list
                }
            }
        }

        diskCache.get(cacheKey, allowStale = true)?.let { stale ->
            val parsed = MediaItem.listFromJsonString(stale)
            if (parsed.isNotEmpty()) return parsed
        }
        return if (cleanSearch == null) CuratedCatalog.SEED_ANIME else emptyList()
    }

    fun fetchAnimeById(anilistId: String): MediaItem? {
        val numericId = anilistId.removePrefix("al-").trim().toIntOrNull() ?: return null
        val cacheKey = "anime_detail:\$numericId"
        diskCache.get(cacheKey)?.let { raw ->
            runCatching { MediaItem.fromJson(JSONObject(raw)) }.getOrNull()?.let { return it }
        }

        val gql = "query (\\$id: Int) { Media(id: \\$id, type: ANIME) { " +
            "id idMal format title { english romaji native } seasonYear startDate { year } episodes duration genres averageScore " +
            "description(asHtml: false) coverImage { extraLarge large } bannerImage studios(isMain: true) { nodes { name } } " +
            "nextAiringEpisode { episode } } }"

        val reqBody = JSONObject().apply {
            put("query", gql)
            put("variables", JSONObject().put("id", numericId))
        }.toString()

        val resp = httpPostJson("https://graphql.anilist.co", reqBody, 6500)
        val mediaObj = resp?.let {
            runCatching { JSONObject(it).optJSONObject("data")?.optJSONObject("Media") }.getOrNull()
        }
        if (mediaObj != null) {
            val mapped = mapAniListMedia(mediaObj, true)
            diskCache.put(cacheKey, mapped.toJson().toString(), 86400L)
            return mapped
        }
        return diskCache.get(cacheKey, allowStale = true)?.let {
            runCatching { MediaItem.fromJson(JSONObject(it)) }.getOrNull()
        }
    }

    fun fetchAnimeMapping(anilistId: String): AnimeTmdbMapping? {
        val numericId = anilistId.removePrefix("al-").trim()
        if (numericId.isEmpty() || !numericId.all { it.isDigit() }) return null

        val cacheKey = "anime_map:\$numericId"
        val rawJson = diskCache.get(cacheKey)
            ?: httpGet("https://api.ani.zip/mappings?anilist_id=\${Uri.encode(numericId)}", 5500)?.also {
                diskCache.put(cacheKey, it, 86400L)
            }
            ?: diskCache.get(cacheKey, allowStale = true)
            ?: return null

        return runCatching {
            val obj = JSONObject(rawJson)
            val mappings = obj.optJSONObject("mappings") ?: return null
            val rawTmdb = mappings.opt("themoviedb_id")?.toString()?.trim().orEmpty()
            val validTmdb = if (rawTmdb.isNotEmpty() && rawTmdb.all { it.isDigit() }) rawTmdb else ""
            val rawMal = mappings.opt("mal_id")?.toString()?.trim().orEmpty()
            val validMal = if (rawMal.isNotEmpty() && rawMal.all { it.isDigit() }) rawMal else null
            if (validTmdb.isEmpty() && validMal == null) return null
            val isMovie = mappings.optString("type").equals("MOVIE", ignoreCase = true)
            val epsMap = HashMap<Int, Pair<Int, Int>>()
            val epsObj = obj.optJSONObject("episodes")
            if (!isMovie && epsObj != null) {
                val keys = epsObj.keys()
                while (keys.hasNext()) {
                    val k = keys.next()
                    val epNum = k.toIntOrNull() ?: continue
                    val v = epsObj.optJSONObject(k) ?: continue
                    val sNum = v.optInt("seasonNumber", 0)
                    val eNum = v.optInt("episodeNumber", 0)
                    if (sNum > 0 && eNum > 0) {
                        epsMap[epNum] = sNum to eNum
                    }
                }
            }
            AnimeTmdbMapping(
                tmdbId = validTmdb,
                mediaType = if (isMovie) "movie" else "tv",
                episodes = epsMap,
                malId = validMal
            )
        }.getOrNull()
    }

    private fun fetchTmdbIdFromWikidata(imdbId: String, preferTv: Boolean): String? {
        val sparql = "SELECT ?tmdbMovie ?tmdbTv WHERE { ?item wdt:P345 \\"\$imdbId\\". OPTIONAL { ?item wdt:P4947 ?tmdbMovie. } OPTIONAL { ?item wdt:P4983 ?tmdbTv. } } LIMIT 1"
        val url = "https://query.wikidata.org/sparql?format=json&query=\${Uri.encode(sparql)}"
        val resp = httpGet(url, 4500) ?: return null
        return runCatching {
            val bindings = JSONObject(resp).optJSONObject("results")?.optJSONArray("bindings") ?: return null
            val row = bindings.optJSONObject(0) ?: return null
            val mov = row.optJSONObject("tmdbMovie")?.optString("value")?.takeIf { it.isNotBlank() }
            val tv = row.optJSONObject("tmdbTv")?.optString("value")?.takeIf { it.isNotBlank() }
            if (preferTv) (tv ?: mov) else (mov ?: tv)
        }.getOrNull()
    }

    fun fetchDetails(imdbId: String, mediaTypeHint: String? = null): MediaItem? {
        val cleanId = imdbId.trim().lowercase(Locale.US)
        if (!cleanId.startsWith("tt")) return null
        val cacheKey = "detail:\$cleanId:\${mediaTypeHint ?: "any"}"

        diskCache.get(cacheKey)?.let { raw ->
            runCatching { MediaItem.fromJson(JSONObject(raw)) }.getOrNull()?.let { return it }
        }

        val movieFuture = executor.submit(Callable {
            if (mediaTypeHint == "tv") null
            else httpGet("https://v3-cinemeta.strem.io/meta/movie/\${Uri.encode(cleanId)}.json", 5500)
        })
        val seriesFuture = executor.submit(Callable {
            httpGet("https://v3-cinemeta.strem.io/meta/series/\${Uri.encode(cleanId)}.json", 5500)
        })
        val imdbFuture = executor.submit(Callable {
            httpGet("https://v3.sg.media-imdb.com/suggestion/t/\${Uri.encode(cleanId)}.json", 4500)
        })

        val movieResp = runCatching { movieFuture.get() }.getOrNull()
        val seriesResp = runCatching { seriesFuture.get() }.getOrNull()
        val imdbResp = runCatching { imdbFuture.get() }.getOrNull()

        val cMovie = movieResp?.let {
            runCatching { JSONObject(it).optJSONObject("meta")?.let { m -> mapCinemetaMeta(m, "movie") } }.getOrNull()
        }
        val cSeries = seriesResp?.let {
            runCatching { JSONObject(it).optJSONObject("meta")?.let { m -> mapCinemetaMeta(m, "tv") } }.getOrNull()
        }

        var imdbItem: JSONObject? = null
        if (imdbResp != null) {
            val dArr = runCatching { JSONObject(imdbResp).optJSONArray("d") }.getOrNull()
            if (dArr != null) {
                for (i in 0 until dArr.length()) {
                    val obj = dArr.optJSONObject(i) ?: continue
                    if (obj.optString("id").equals(cleanId, ignoreCase = true)) {
                        imdbItem = obj
                        break
                    }
                }
            }
        }

        val imdbKind = (imdbItem?.optString("qid")?.ifBlank { imdbItem.optString("q") } ?: "").lowercase(Locale.US)
        val isTv = mediaTypeHint == "tv" || (cSeries != null && cMovie == null) || imdbKind.contains("series")
        val best = if (isTv) (cSeries ?: cMovie) else (cMovie ?: cSeries)
        var tmdbId = best?.tmdbId ?: cMovie?.tmdbId ?: cSeries?.tmdbId
        if (tmdbId.isNullOrBlank()) {
            tmdbId = fetchTmdbIdFromWikidata(cleanId, isTv)
        }

        if (best == null && imdbItem == null && tmdbId == null) {
            return diskCache.get(cacheKey, allowStale = true)?.let {
                runCatching { MediaItem.fromJson(JSONObject(it)) }.getOrNull()
            }
        }

        val result = MediaItem(
            imdbId = best?.imdbId ?: imdbItem?.optString("id")?.takeIf { it.isNotBlank() } ?: cleanId,
            tmdbId = tmdbId,
            mediaType = if (isTv) "tv" else "movie",
            title = best?.title ?: imdbItem?.optString("l")?.takeIf { it.isNotBlank() } ?: "IMDb Feature (\$cleanId)",
            year = best?.year ?: imdbItem?.optInt("y", 0)?.takeIf { it > 0 },
            runtime = best?.runtime,
            genres = best?.genres?.takeIf { it.isNotEmpty() } ?: listOf(if (isTv) "TV Series" else "Movie"),
            director = best?.director,
            cast = best?.cast?.takeIf { it.isNotBlank() } ?: imdbItem?.optString("s") ?: "",
            synopsis = best?.synopsis,
            rating = best?.rating,
            posterUrl = best?.posterUrl
                ?: imdbItem?.optJSONObject("i")?.optString("imageUrl")?.takeIf { it.isNotBlank() }
                ?: metahubPoster(cleanId),
            backdropUrl = best?.backdropUrl ?: metahubBackdrop(cleanId),
            languages = best?.languages ?: emptyList(),
            regions = best?.regions ?: emptyList(),
            episodes = cSeries?.episodes ?: emptyList()
        )
        diskCache.put(cacheKey, result.toJson().toString(), 86400L)
        return result
    }

    fun searchAll(query: String): List<MediaItem> {
        val raw = query.trim()
        if (raw.length < 2) return emptyList()
        val cacheKey = "search:\${raw.lowercase(Locale.US)}"
        diskCache.get(cacheKey)?.let { cached ->
            val parsed = MediaItem.listFromJsonString(cached)
            if (parsed.isNotEmpty()) return parsed
        }

        val normalized = raw.lowercase(Locale.US).replace(Regex("[^a-z0-9\\\\s\\\\-:']"), "").trim()
        val firstChar = normalized.firstOrNull()?.takeIf { it in 'a'..'z' || it in '0'..'9' } ?: 'x'
        val slug = Uri.encode(normalized.replace(Regex("\\\\s+"), "_"))

        val fImdb = executor.submit(Callable {
            httpGet("https://v3.sg.media-imdb.com/suggestion/\$firstChar/\$slug.json", 5000)
        })
        val fCMovie = executor.submit(Callable {
            httpGet("https://v3-cinemeta.strem.io/catalog/movie/top/search=\${Uri.encode(raw)}.json", 5000)
        })
        val fCTv = executor.submit(Callable {
            httpGet("https://v3-cinemeta.strem.io/catalog/series/top/search=\${Uri.encode(raw)}.json", 5000)
        })
        val fAnime = executor.submit(Callable {
            fetchAnimeCatalog(query = raw, perPage = 10)
        })

        val byId = LinkedHashMap<String, MediaItem>()

        runCatching { fCMovie.get() }.getOrNull()?.let { body ->
            val metas = runCatching { JSONObject(body).optJSONArray("metas") }.getOrNull()
            if (metas != null) {
                for (i in 0 until metas.length()) {
                    metas.optJSONObject(i)?.let { m ->
                        mapCinemetaMeta(m, "movie")?.let { byId[it.imdbId.lowercase(Locale.US)] = it }
                    }
                }
            }
        }

        runCatching { fCTv.get() }.getOrNull()?.let { body ->
            val metas = runCatching { JSONObject(body).optJSONArray("metas") }.getOrNull()
            if (metas != null) {
                for (i in 0 until metas.length()) {
                    metas.optJSONObject(i)?.let { m ->
                        mapCinemetaMeta(m, "tv")?.let { byId[it.imdbId.lowercase(Locale.US)] = it }
                    }
                }
            }
        }

        runCatching { fImdb.get() }.getOrNull()?.let { body ->
            val items = runCatching { JSONObject(body).optJSONArray("d") }.getOrNull()
            if (items != null) {
                for (i in 0 until items.length()) {
                    val obj = items.optJSONObject(i) ?: continue
                    val id = obj.optString("id").trim()
                    val title = obj.optString("l").trim()
                    if (!id.startsWith("tt") || title.isEmpty()) continue
                    val kind = (obj.optString("qid").ifBlank { obj.optString("q") }).lowercase(Locale.US)
                    val isTv = kind in listOf("tvseries", "tv series", "tvminiseries", "tv mini series", "tvspecial")
                    val isMovie = kind in listOf("movie", "feature", "tvmovie", "tv movie", "short", "video", "")
                    if (!isTv && !isMovie) continue
                    val key = id.lowercase(Locale.US)
                    if (!byId.containsKey(key)) {
                        byId[key] = MediaItem(
                            imdbId = id,
                            mediaType = if (isTv) "tv" else "movie",
                            title = title,
                            year = obj.optInt("y", 0).takeIf { it > 0 },
                            genres = listOf(if (isTv) "TV Series" else "Movie"),
                            cast = obj.optString("s"),
                            posterUrl = obj.optJSONObject("i")?.optString("imageUrl")?.takeIf { it.isNotBlank() }
                                ?: metahubPoster(id),
                            backdropUrl = metahubBackdrop(id)
                        )
                    }
                }
            }
        }

        val combined = ArrayList<MediaItem>(byId.values)
        runCatching { fAnime.get() }.getOrNull()?.let { combined.addAll(it) }

        if (combined.isNotEmpty()) {
            diskCache.put(cacheKey, MediaItem.listToJsonString(combined), 3600L)
            return combined
        }

        return diskCache.get(cacheKey, allowStale = true)?.let { MediaItem.listFromJsonString(it) }
            ?: emptyList()
    }

    fun fetchRegionalCatalog(
        language: String? = null,
        region: String? = null,
        mediaType: String = "movie",
        forceRefresh: Boolean = false
    ): List<MediaItem> {
        val langKey = language?.trim()?.lowercase(Locale.US).orEmpty()
        val regionKey = region?.trim()?.lowercase(Locale.US).orEmpty()
        val type = if (mediaType == "tv") "tv" else "movie"
        val langQid = if (langKey.isNotEmpty() && langKey != "all languages") LANGUAGE_QIDS[langKey] else null

        val countryQids: List<String>?
        val regLangQids: List<String>?
        val defaultCountryName: String
        val excludeEnglishRegion: Boolean

        when (regionKey) {
            "south-asia" -> {
                countryQids = listOf("Q668"); regLangQids = null; defaultCountryName = "India"; excludeEnglishRegion = true
            }
            "east-asia" -> {
                countryQids = null; regLangQids = listOf("Q9176", "Q5287", "Q9192", "Q9186"); defaultCountryName = "East Asia"; excludeEnglishRegion = true
            }
            "europe" -> {
                countryQids = null; regLangQids = listOf("Q150", "Q1321", "Q188", "Q652"); defaultCountryName = "Europe"; excludeEnglishRegion = true
            }
            "latin-america" -> {
                countryQids = listOf("Q155", "Q414", "Q96"); regLangQids = null; defaultCountryName = "Latin America"; excludeEnglishRegion = true
            }
            else -> {
                countryQids = null; regLangQids = null; defaultCountryName = ""; excludeEnglishRegion = false
            }
        }

        if (langQid == null && countryQids == null && regLangQids == null) {
            return fetchLiveCatalog("trending", type, forceRefresh)
        }

        val cacheKey = "regional:\$type:\$langKey:\$regionKey"
        if (!forceRefresh) {
            diskCache.get(cacheKey)?.let { raw ->
                val parsed = MediaItem.listFromJsonString(raw)
                if (parsed.isNotEmpty()) return parsed
            }
        }

        val entityQid = if (type == "tv") "Q5398426" else "Q11424"
        val dateProp = if (type == "tv") "P580" else "P577"
        val clauses = ArrayList<String>()
        clauses.add("?f wdt:P31 wd:\$entityQid; wdt:P345 ?imdb; wdt:\$dateProp ?d; wikibase:sitelinks ?sitelinks; rdfs:label ?title.")
        if (langQid != null) {
            clauses.add("?f wdt:P364 wd:\$langQid.")
        } else if (regLangQids != null) {
            val vals = regLangQids.joinToString(" ") { "wd:\$it" }
            clauses.add("VALUES ?langId { \$vals } ?f wdt:P364 ?langId.")
        }
        if (countryQids != null) {
            val vals = countryQids.joinToString(" ") { "wd:\$it" }
            clauses.add("VALUES ?countryId { \$vals } ?f wdt:P495 ?countryId.")
        }

        val excludeEnglish = (langQid != null && langQid != "Q1860") || excludeEnglishRegion
        val minLinks = when {
            type == "tv" -> 5
            langQid in listOf("Q5885", "Q8097", "Q36236", "Q33673", "Q9186") -> 3
            regionKey == "europe" -> 22
            regionKey == "latin-america" -> 5
            else -> 12
        }

        val selectExtras = ArrayList<String>()
        if (countryQids != null) selectExtras.add("(SAMPLE(?countryId) AS ?countryId)")
        if (langQid == null && regLangQids != null) selectExtras.add("(SAMPLE(?langId) AS ?langId)")

        val sparql = "SELECT ?imdb ?title (MIN(?yr) AS ?year) \${selectExtras.joinToString(" ")} ?sitelinks WHERE { " +
            clauses.joinToString(" ") +
            " FILTER(LANG(?title)=\\"en\\") " +
            (if (excludeEnglish) "FILTER NOT EXISTS { ?f wdt:P364 wd:Q1860 } " else "") +
            "FILTER(?sitelinks > \$minLinks) BIND(YEAR(?d) AS ?yr) FILTER(?yr >= 1975 && ?yr <= 2027) " +
            "} GROUP BY ?imdb ?title ?sitelinks ORDER BY DESC(?sitelinks) LIMIT 40"

        val body = httpGet("https://query.wikidata.org/sparql?format=json&query=\${Uri.encode(sparql)}", 9000)
        if (body != null) {
            val bindings = runCatching {
                JSONObject(body).optJSONObject("results")?.optJSONArray("bindings")
            }.getOrNull()
            if (bindings != null) {
                val seen = HashSet<String>()
                val list = ArrayList<MediaItem>()
                for (i in 0 until bindings.length()) {
                    val row = bindings.optJSONObject(i) ?: continue
                    val id = row.optJSONObject("imdb")?.optString("value")?.trim().orEmpty()
                    val title = row.optJSONObject("title")?.optString("value")?.trim().orEmpty()
                    if (!id.startsWith("tt") || title.isEmpty() || !seen.add(id)) continue

                    val cQid = row.optJSONObject("countryId")?.optString("value")?.substringAfterLast("/")
                    val lQid = row.optJSONObject("langId")?.optString("value")?.substringAfterLast("/")
                    val cName = cQid?.let { QID_NAMES[it] }
                    val regList = when {
                        cName != null -> listOf(cName)
                        defaultCountryName.isNotEmpty() -> listOf(defaultCountryName)
                        else -> emptyList()
                    }
                    val langList = when {
                        langQid != null && !language.isNullOrBlank() -> listOf(language.trim())
                        lQid != null && QID_NAMES[lQid] != null -> listOf(QID_NAMES[lQid]!!)
                        else -> inferLanguages(regList)
                    }
                    list.add(
                        MediaItem(
                            imdbId = id,
                            mediaType = type,
                            title = title,
                            year = parseYear(row.optJSONObject("year")?.optString("value")),
                            genres = listOf(if (type == "tv") "TV Series" else "Regional Cinema"),
                            posterUrl = metahubPoster(id),
                            backdropUrl = metahubBackdrop(id),
                            languages = langList,
                            regions = regList
                        )
                    )
                }
                if (list.isNotEmpty()) {
                    diskCache.put(cacheKey, MediaItem.listToJsonString(list), 21600L)
                    return list
                }
            }
        }

        return diskCache.get(cacheKey, allowStale = true)?.let { MediaItem.listFromJsonString(it) }
            ?: emptyList()
    }

    fun normalizeCastBaseUrl(raw: String): String? {
        val trimmed = raw.trim().trimEnd('/')
        if (trimmed.isEmpty()) return null
        val withScheme = if (trimmed.startsWith("http://", true) || trimmed.startsWith("https://", true)) {
            trimmed
        } else {
            "https://\$trimmed"
        }
        return runCatching {
            val u = URL(withScheme)
            if (u.protocol == "https" || u.protocol == "http") {
                "\${u.protocol}://\${u.authority}"
            } else null
        }.getOrNull()
    }

    fun createCastSession(baseUrl: String): JSONObject? {
        val base = normalizeCastBaseUrl(baseUrl) ?: return null
        val resp = httpPostJson("\$base/api/cast/sessions", "{}", 7000) ?: return null
        return runCatching { JSONObject(resp) }.getOrNull()
    }

    fun fetchCastSession(baseUrl: String, code: String, sinceVersion: Int? = null): JSONObject? {
        val base = normalizeCastBaseUrl(baseUrl) ?: return null
        val clean = code.filter { it.isDigit() }.take(6)
        if (clean.length != 6) return null
        val qs = if (sinceVersion != null) "?since=\$sinceVersion" else ""
        val resp = httpGet("\$base/api/cast/sessions/\$clean\$qs", 6000) ?: return null
        return runCatching { JSONObject(resp) }.getOrNull()
    }

    fun sendCastCommand(baseUrl: String, code: String, payload: JSONObject): Pair<Boolean, String?> {
        val base = normalizeCastBaseUrl(baseUrl) ?: return false to "Enter your Open Movies web URL first."
        val clean = code.filter { it.isDigit() }.take(6)
        if (clean.length != 6) return false to "Enter a valid 6-digit TV code."
        val res = runCatching {
            val conn = (URL("\$base/api/cast/sessions/\$clean/command").openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                doOutput = true
                connectTimeout = 7000
                readTimeout = 7000
                setRequestProperty("Content-Type", "application/json")
                setRequestProperty("Accept", "application/json")
                setRequestProperty("User-Agent", "Mozilla/5.0 (compatible; OpenMoviesAndroid/2.0)")
            }
            conn.outputStream.use { it.write(payload.toString().toByteArray(Charsets.UTF_8)) }
            val status = conn.responseCode
            val stream = if (status in 200..299) conn.inputStream else conn.errorStream
            val body = stream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() }.orEmpty()
            conn.disconnect()
            if (status in 200..299) {
                true to null
            } else {
                val err = runCatching { JSONObject(body).optString("error") }.getOrNull()
                    ?.takeIf { it.isNotBlank() } ?: "TV code not found or expired."
                false to err
            }
        }.getOrElse { false to "Could not reach \$base" }
        return res
    }

    fun deleteCastSession(baseUrl: String, code: String) {
        val base = normalizeCastBaseUrl(baseUrl) ?: return
        val clean = code.filter { it.isDigit() }.take(6)
        if (clean.length != 6) return
        runCatching {
            val conn = (URL("\$base/api/cast/sessions/\$clean").openConnection() as HttpURLConnection).apply {
                requestMethod = "DELETE"
                connectTimeout = 4000
                readTimeout = 4000
            }
            conn.responseCode
            conn.disconnect()
        }
    }
}
`;
}

export function buildRepositoryKotlinFiles(): AndroidProjectFile[] {
  return [
    {
      name: 'app/src/main/java/com/openmovies/app/CatalogRepository.kt',
      content: buildCatalogRepositoryKt(),
    },
  ];
}
