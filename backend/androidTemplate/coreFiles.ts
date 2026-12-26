import type { AndroidProjectFile } from '../androidKotlin';
import {
  AD_BLOCK_DOMAINS,
  buildPopupGuardScriptBody,
  EMBED_DOMAINS,
} from '../blocker';

function toBase64Utf8(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function buildModelsKt(): string {
  return `package com.openmovies.app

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
`;
}

function buildCuratedCatalogKt(): string {
  return `package com.openmovies.app

object CuratedCatalog {

    private fun poster(imdbId: String) =
        "https://images.metahub.space/poster/medium/\$imdbId/img"

    private fun backdrop(imdbId: String) =
        "https://images.metahub.space/background/medium/\$imdbId/img"

    val HERO_MOVIE = MediaItem(
        imdbId = "tt0816692",
        tmdbId = "157336",
        mediaType = "movie",
        title = "Interstellar",
        year = 2014,
        runtime = "2h 49m",
        genres = listOf("Sci-Fi", "Adventure", "Drama"),
        director = "Christopher Nolan",
        cast = "Matthew McConaughey, Anne Hathaway, Jessica Chastain",
        synopsis = "When Earth becomes uninhabitable in the future, a former NASA pilot is tasked to pilot a spacecraft to find a new planet for humans.",
        rating = 8.7,
        posterUrl = poster("tt0816692"),
        backdropUrl = backdrop("tt0816692"),
        languages = listOf("English"),
        regions = listOf("United States", "United Kingdom")
    )

    val SEED_MOVIES = listOf(
        MediaItem(
            imdbId = "tt1375666",
            tmdbId = "27205",
            mediaType = "movie",
            title = "Inception",
            year = 2010,
            runtime = "2h 28m",
            genres = listOf("Sci-Fi", "Action", "Thriller"),
            director = "Christopher Nolan",
            cast = "Leonardo DiCaprio, Joseph Gordon-Levitt, Elliot Page",
            synopsis = "A thief who steals corporate secrets through dream-sharing technology is given the inverse task of planting an idea into the mind of a CEO.",
            rating = 8.8,
            posterUrl = poster("tt1375666"),
            backdropUrl = backdrop("tt1375666"),
            languages = listOf("English"),
            regions = listOf("United States", "United Kingdom")
        ),
        MediaItem(
            imdbId = "tt15239678",
            tmdbId = "693134",
            mediaType = "movie",
            title = "Dune: Part Two",
            year = 2024,
            runtime = "2h 46m",
            genres = listOf("Sci-Fi", "Action", "Drama"),
            director = "Denis Villeneuve",
            cast = "Timothee Chalamet, Zendaya, Rebecca Ferguson",
            synopsis = "Paul Atreides unites with the Fremen while on a warpath of revenge against the conspirators who destroyed his family.",
            rating = 8.5,
            posterUrl = poster("tt15239678"),
            backdropUrl = backdrop("tt15239678"),
            languages = listOf("English"),
            regions = listOf("United States", "Canada")
        ),
        MediaItem(
            imdbId = "tt6751668",
            tmdbId = "496243",
            mediaType = "movie",
            title = "Parasite",
            year = 2019,
            runtime = "2h 12m",
            genres = listOf("Thriller", "Drama"),
            director = "Bong Joon Ho",
            cast = "Song Kang-ho, Lee Sun-kyun, Cho Yeo-jeong",
            synopsis = "Greed and class discrimination threaten the newly formed symbiotic relationship between the wealthy Park family and the destitute Kim clan.",
            rating = 8.5,
            posterUrl = poster("tt6751668"),
            backdropUrl = backdrop("tt6751668"),
            languages = listOf("Korean"),
            regions = listOf("South Korea")
        ),
        MediaItem(
            imdbId = "tt15398776",
            tmdbId = "872585",
            mediaType = "movie",
            title = "Oppenheimer",
            year = 2023,
            runtime = "3h 00m",
            genres = listOf("Drama", "Thriller"),
            director = "Christopher Nolan",
            cast = "Cillian Murphy, Emily Blunt, Matt Damon",
            synopsis = "The story of American scientist J. Robert Oppenheimer and his role in the development of the atomic bomb.",
            rating = 8.3,
            posterUrl = poster("tt15398776"),
            backdropUrl = backdrop("tt15398776"),
            languages = listOf("English"),
            regions = listOf("United States", "United Kingdom")
        ),
        MediaItem(
            imdbId = "tt0468569",
            tmdbId = "155",
            mediaType = "movie",
            title = "The Dark Knight",
            year = 2008,
            runtime = "2h 32m",
            genres = listOf("Action", "Crime", "Drama"),
            director = "Christopher Nolan",
            cast = "Christian Bale, Heath Ledger, Aaron Eckhart",
            synopsis = "When the menace known as the Joker wreaks havoc and chaos on the people of Gotham, Batman must accept one of the greatest psychological tests.",
            rating = 9.0,
            posterUrl = poster("tt0468569"),
            backdropUrl = backdrop("tt0468569"),
            languages = listOf("English"),
            regions = listOf("United States", "United Kingdom")
        ),
        MediaItem(
            imdbId = "tt9362722",
            tmdbId = "569094",
            mediaType = "movie",
            title = "Spider-Man: Across the Spider-Verse",
            year = 2023,
            runtime = "2h 20m",
            genres = listOf("Animation", "Action", "Adventure"),
            director = "Joaquim Dos Santos",
            cast = "Shameik Moore, Hailee Steinfeld, Oscar Isaac",
            synopsis = "Miles Morales catapults across the Multiverse, where he encounters a team of Spider-People charged with protecting its very existence.",
            rating = 8.6,
            posterUrl = poster("tt9362722"),
            backdropUrl = backdrop("tt9362722"),
            languages = listOf("English"),
            regions = listOf("United States")
        )
    )

    val SEED_TV_SHOWS = listOf(
        MediaItem(
            imdbId = "tt0903747",
            tmdbId = "1396",
            mediaType = "tv",
            title = "Breaking Bad",
            year = 2008,
            runtime = "49m",
            genres = listOf("Crime", "Drama", "Thriller"),
            director = "Vince Gilligan",
            cast = "Bryan Cranston, Aaron Paul, Anna Gunn",
            synopsis = "A chemistry teacher diagnosed with inoperable lung cancer turns to manufacturing and selling methamphetamine with a former student.",
            rating = 9.5,
            posterUrl = poster("tt0903747"),
            backdropUrl = backdrop("tt0903747"),
            languages = listOf("English"),
            regions = listOf("United States")
        ),
        MediaItem(
            imdbId = "tt11126994",
            tmdbId = "94605",
            mediaType = "tv",
            title = "Arcane",
            year = 2021,
            runtime = "41m",
            genres = listOf("Animation", "Action", "Sci-Fi"),
            director = "Christian Linke",
            cast = "Hailee Steinfeld, Ella Purnell, Kevin Alejandro",
            synopsis = "Set in utopian Piltover and the oppressed underground of Zaun, the story follows the origins of two iconic League champions.",
            rating = 9.0,
            posterUrl = poster("tt11126994"),
            backdropUrl = backdrop("tt11126994"),
            languages = listOf("English"),
            regions = listOf("United States", "France")
        ),
        MediaItem(
            imdbId = "tt11280740",
            tmdbId = "95396",
            mediaType = "tv",
            title = "Severance",
            year = 2022,
            runtime = "55m",
            genres = listOf("Drama", "Mystery", "Sci-Fi"),
            director = "Dan Erickson",
            cast = "Adam Scott, Zach Cherry, Britt Lower",
            synopsis = "Mark leads a team of office workers whose memories have been surgically divided between their work and personal lives.",
            rating = 8.7,
            posterUrl = poster("tt11280740"),
            backdropUrl = backdrop("tt11280740"),
            languages = listOf("English"),
            regions = listOf("United States")
        ),
        MediaItem(
            imdbId = "tt3581920",
            tmdbId = "100088",
            mediaType = "tv",
            title = "The Last of Us",
            year = 2023,
            runtime = "59m",
            genres = listOf("Action", "Adventure", "Drama"),
            director = "Craig Mazin",
            cast = "Pedro Pascal, Bella Ramsey, Gabriel Luna",
            synopsis = "After a global pandemic destroys civilization, a hardened survivor takes charge of a 14-year-old girl who may be humanity's last hope.",
            rating = 8.7,
            posterUrl = poster("tt3581920"),
            backdropUrl = backdrop("tt3581920"),
            languages = listOf("English"),
            regions = listOf("United States")
        ),
        MediaItem(
            imdbId = "tt5753856",
            tmdbId = "70523",
            mediaType = "tv",
            title = "Dark",
            year = 2017,
            runtime = "60m",
            genres = listOf("Crime", "Drama", "Mystery"),
            director = "Baran bo Odar",
            cast = "Louis Hofmann, Lisa Vicari, Maja Schone",
            synopsis = "A family saga with a supernatural twist, set in a German town where the disappearance of two young children exposes double lives.",
            rating = 8.7,
            posterUrl = poster("tt5753856"),
            backdropUrl = backdrop("tt5753856"),
            languages = listOf("German"),
            regions = listOf("Germany")
        ),
        MediaItem(
            imdbId = "tt0944947",
            tmdbId = "1399",
            mediaType = "tv",
            title = "Game of Thrones",
            year = 2011,
            runtime = "57m",
            genres = listOf("Action", "Adventure", "Drama"),
            director = "David Benioff",
            cast = "Emilia Clarke, Peter Dinklage, Kit Harington",
            synopsis = "Nine noble families fight for control over the lands of Westeros, while an ancient enemy returns after being dormant for millennia.",
            rating = 9.2,
            posterUrl = poster("tt0944947"),
            backdropUrl = backdrop("tt0944947"),
            languages = listOf("English"),
            regions = listOf("United States", "United Kingdom")
        )
    )

    val SEED_ANIME = listOf(
        MediaItem(
            imdbId = "al-16498",
            anilistId = "16498",
            malId = "16498",
            mediaType = "anime",
            title = "Attack on Titan",
            year = 2013,
            runtime = "24m / ep",
            genres = listOf("Action", "Drama", "Fantasy"),
            director = "Wit Studio",
            cast = "Shingeki no Kyojin",
            synopsis = "After his hometown is destroyed and his mother is killed, young Eren Jaeger vows to cleanse the earth of the giant humanoid Titans.",
            rating = 8.5,
            posterUrl = "https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx16498-73IhOXpJZiMF.jpg",
            backdropUrl = "https://s4.anilist.co/file/anilistcdn/media/anime/banner/16498-8jpFCOcDmneX.jpg",
            languages = listOf("Japanese"),
            regions = listOf("Japan"),
            totalEpisodes = 25
        ),
        MediaItem(
            imdbId = "al-21",
            anilistId = "21",
            malId = "21",
            mediaType = "anime",
            title = "ONE PIECE",
            year = 1999,
            runtime = "24m / ep",
            genres = listOf("Action", "Adventure", "Comedy", "Fantasy"),
            director = "Toei Animation",
            cast = "TV",
            synopsis = "Monkey D. Luffy sets off on an adventure with his pirate crew in hopes of finding the greatest treasure ever, known as the One Piece.",
            rating = 8.8,
            posterUrl = "https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx21-YCDoj1EkAxFn.jpg",
            backdropUrl = "https://s4.anilist.co/file/anilistcdn/media/anime/banner/21-wf37VakJmZqs.jpg",
            languages = listOf("Japanese"),
            regions = listOf("Japan"),
            totalEpisodes = 1100
        ),
        MediaItem(
            imdbId = "al-113415",
            anilistId = "113415",
            malId = "40748",
            mediaType = "anime",
            title = "JUJUTSU KAISEN",
            year = 2020,
            runtime = "24m / ep",
            genres = listOf("Action", "Drama", "Supernatural"),
            director = "MAPPA",
            cast = "TV",
            synopsis = "A boy swallows a cursed talisman - the finger of a demon - and becomes cursed himself.",
            rating = 8.5,
            posterUrl = "https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx113415-bbBWj4pEFseh.jpg",
            backdropUrl = "https://s4.anilist.co/file/anilistcdn/media/anime/banner/113415-jQecefCXFSyK.jpg",
            languages = listOf("Japanese"),
            regions = listOf("Japan"),
            totalEpisodes = 24
        ),
        MediaItem(
            imdbId = "al-101922",
            anilistId = "101922",
            malId = "38000",
            mediaType = "anime",
            title = "Demon Slayer: Kimetsu no Yaiba",
            year = 2019,
            runtime = "24m / ep",
            genres = listOf("Action", "Adventure", "Fantasy"),
            director = "ufotable",
            cast = "Kimetsu no Yaiba",
            synopsis = "A family is attacked by demons and only two members survive - Tanjiro and his sister Nezuko, who is turning into a demon slowly.",
            rating = 8.3,
            posterUrl = "https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx101922-WBsBl0ClmgYL.jpg",
            backdropUrl = "https://s4.anilist.co/file/anilistcdn/media/anime/banner/101922-YfZhKBUDDS6L.jpg",
            languages = listOf("Japanese"),
            regions = listOf("Japan"),
            totalEpisodes = 26
        ),
        MediaItem(
            imdbId = "al-154587",
            anilistId = "154587",
            malId = "52991",
            mediaType = "anime",
            title = "Frieren: Beyond Journey's End",
            year = 2023,
            runtime = "24m / ep",
            genres = listOf("Adventure", "Drama", "Fantasy"),
            director = "MADHOUSE",
            cast = "Sousou no Frieren",
            synopsis = "An elf and her companions defeat a demon king in a great quest and she embarks on a new journey to understand humanity.",
            rating = 9.1,
            posterUrl = "https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx154587-gHSraOSa0nBI.jpg",
            backdropUrl = "https://s4.anilist.co/file/anilistcdn/media/anime/banner/154587-ivL2h95246sO.jpg",
            languages = listOf("Japanese"),
            regions = listOf("Japan"),
            totalEpisodes = 28
        )
    )
}
`;
}

function buildCacheManagerKt(): string {
  return `package com.openmovies.app

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.os.Handler
import android.os.Looper
import android.util.LruCache
import android.widget.ImageView
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.concurrent.Executors

class ApiDiskCache(context: Context) {

    private val dir = File(context.applicationContext.cacheDir, "openmovies_api_cache").apply {
        mkdirs()
    }

    private fun keyFile(key: String): File {
        val digest = MessageDigest.getInstance("SHA-256").digest(key.toByteArray(Charsets.UTF_8))
        val hex = digest.joinToString("") { "%02x".format(it) }
        return File(dir, "\$hex.json")
    }

    @Synchronized
    fun get(key: String, allowStale: Boolean = false): String? {
        val file = keyFile(key)
        if (!file.exists()) return null
        return runCatching {
            val obj = JSONObject(file.readText(Charsets.UTF_8))
            val expiresAt = obj.optLong("expiresAt", 0L)
            val nowSec = System.currentTimeMillis() / 1000L
            if (!allowStale && expiresAt < nowSec) {
                return null
            }
            obj.optString("payload").takeIf { it.isNotEmpty() }
        }.getOrNull()
    }

    @Synchronized
    fun put(key: String, payload: String, ttlSeconds: Long) {
        runCatching {
            val nowSec = System.currentTimeMillis() / 1000L
            val wrapper = JSONObject().apply {
                put("expiresAt", nowSec + ttlSeconds)
                put("payload", payload)
            }
            keyFile(key).writeText(wrapper.toString(), Charsets.UTF_8)
        }
    }

    fun totalBytes(): Long {
        return dir.listFiles()?.sumOf { it.length() } ?: 0L
    }

    @Synchronized
    fun clearAll() {
        dir.listFiles()?.forEach { it.delete() }
    }
}

class PosterLoader(context: Context) {

    private val diskDir = File(context.applicationContext.cacheDir, "openmovies_poster_cache").apply {
        mkdirs()
    }
    private val mainHandler = Handler(Looper.getMainLooper())
    private val executor = Executors.newFixedThreadPool(4)

    private val memoryCache: LruCache<String, Bitmap> = object : LruCache<String, Bitmap>(
        ((Runtime.getRuntime().maxMemory() / 1024L) / 8L).toInt().coerceAtLeast(4096)
    ) {
        override fun sizeOf(key: String, bitmap: Bitmap): Int = (bitmap.byteCount / 1024).coerceAtLeast(1)
    }

    private fun hashKey(url: String): String {
        val digest = MessageDigest.getInstance("SHA-256").digest(url.toByteArray(Charsets.UTF_8))
        return digest.joinToString("") { "%02x".format(it) }
    }

    fun totalBytes(): Long {
        return diskDir.listFiles()?.sumOf { it.length() } ?: 0L
    }

    fun clearAll() {
        memoryCache.evictAll()
        diskDir.listFiles()?.forEach { it.delete() }
    }

    fun load(primaryUrl: String?, fallbackUrl: String?, imageView: ImageView) {
        val targetUrl = primaryUrl?.takeIf { it.startsWith("http") }
            ?: fallbackUrl?.takeIf { it.startsWith("http") }
        if (targetUrl == null) {
            imageView.tag = null
            imageView.setImageDrawable(null)
            return
        }

        imageView.tag = targetUrl
        memoryCache.get(targetUrl)?.let { cached ->
            imageView.setImageBitmap(cached)
            return
        }

        imageView.setImageDrawable(null)
        executor.execute {
            val bitmap = fetchOrReadDisk(targetUrl)
                ?: fallbackUrl?.takeIf { it != targetUrl && it.startsWith("http") }?.let {
                    fetchOrReadDisk(it)
                }

            if (bitmap != null) {
                memoryCache.put(targetUrl, bitmap)
                mainHandler.post {
                    if (imageView.tag == targetUrl) {
                        imageView.setImageBitmap(bitmap)
                    }
                }
            }
        }
    }

    private fun fetchOrReadDisk(url: String): Bitmap? {
        val file = File(diskDir, "\${hashKey(url)}.img")
        if (file.exists() && file.length() > 0L) {
            decodeSampledFile(file)?.let { return it }
        }
        return runCatching {
            val conn = (URL(url).openConnection() as HttpURLConnection).apply {
                connectTimeout = 6000
                readTimeout = 8000
                instanceFollowRedirects = true
                setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android 14) OpenMovies/2.0")
            }
            if (conn.responseCode in 200..299) {
                val bytes = conn.inputStream.use { it.readBytes() }
                conn.disconnect()
                if (bytes.isNotEmpty()) {
                    FileOutputStream(file).use { it.write(bytes) }
                    return@runCatching decodeSampledBytes(bytes)
                }
            } else {
                conn.disconnect()
            }
            null
        }.getOrNull()
    }

    private fun decodeSampledFile(file: File): Bitmap? {
        val opts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(file.absolutePath, opts)
        opts.inSampleSize = calculateInSampleSize(opts, 420, 620)
        opts.inJustDecodeBounds = false
        return runCatching { BitmapFactory.decodeFile(file.absolutePath, opts) }.getOrNull()
    }

    private fun decodeSampledBytes(bytes: ByteArray): Bitmap? {
        val opts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, opts)
        opts.inSampleSize = calculateInSampleSize(opts, 420, 620)
        opts.inJustDecodeBounds = false
        return runCatching { BitmapFactory.decodeByteArray(bytes, 0, bytes.size, opts) }.getOrNull()
    }

    private fun calculateInSampleSize(opts: BitmapFactory.Options, reqW: Int, reqH: Int): Int {
        val (h, w) = opts.outHeight to opts.outWidth
        var sample = 1
        if (h > reqH || w > reqW) {
            val halfH = h / 2
            val halfW = w / 2
            while ((halfH / sample) >= reqH && (halfW / sample) >= reqW) {
                sample *= 2
            }
        }
        return sample.coerceAtLeast(1)
    }
}

class UserStore(context: Context) {

    private val prefs = context.applicationContext.getSharedPreferences(
        "openmovies_native_store",
        Context.MODE_PRIVATE
    )

    companion object {
        private const val KEY_WATCHLIST = "watchlist_v2"
        private const val KEY_HISTORY = "history_v2"
        private const val KEY_POS_PREFIX = "pos_"
        private const val KEY_CAST_SERVER_URL = "cast_server_url_v1"
        private const val KEY_CAST_PAIRED_CODE = "cast_paired_code_v1"
        private const val KEY_CAST_AUTO_SYNC = "cast_auto_sync_v1"
        private const val KEY_PREFERRED_LANG = "preferred_lang_v1"
        const val DEFAULT_CAST_SERVER_URL = "https://openmovies.thamapra.workers.dev"
        val PREFERRED_LANGUAGES: List<Pair<String, String>> = listOf(
            "auto" to "Auto",
            "en" to "English",
            "hi" to "Hindi",
            "ta" to "Tamil",
            "te" to "Telugu",
            "ml" to "Malayalam",
            "kn" to "Kannada",
            "bn" to "Bengali",
            "ja" to "Japanese",
            "ko" to "Korean",
            "es" to "Spanish",
            "fr" to "French"
        )
    }

    fun getWatchlist(): List<MediaItem> =
        MediaItem.listFromJsonString(prefs.getString(KEY_WATCHLIST, "[]") ?: "[]")

    fun isSaved(imdbId: String): Boolean =
        getWatchlist().any { it.imdbId.equals(imdbId, ignoreCase = true) }

    fun toggleWatchlist(item: MediaItem): Boolean {
        val current = getWatchlist().toMutableList()
        val existingIdx = current.indexOfFirst { it.imdbId.equals(item.imdbId, ignoreCase = true) }
        val nowSaved = if (existingIdx >= 0) {
            current.removeAt(existingIdx)
            false
        } else {
            current.add(0, item)
            true
        }
        prefs.edit().putString(KEY_WATCHLIST, MediaItem.listToJsonString(current)).apply()
        return nowSaved
    }

    fun getHistory(): List<MediaItem> =
        MediaItem.listFromJsonString(prefs.getString(KEY_HISTORY, "[]") ?: "[]")

    fun recordHistory(item: MediaItem) {
        val filtered = getHistory()
            .filterNot { it.imdbId.equals(item.imdbId, ignoreCase = true) }
            .toMutableList()
        filtered.add(0, item)
        prefs.edit().putString(KEY_HISTORY, MediaItem.listToJsonString(filtered.take(20))).apply()
    }

    fun clearHistory() {
        prefs.edit().remove(KEY_HISTORY).apply()
    }

    fun savePlaybackPosition(key: String, seconds: Long) {
        if (seconds > 5L) {
            prefs.edit().putLong(KEY_POS_PREFIX + key, seconds).apply()
        }
    }

    fun getPlaybackPosition(key: String): Long =
        prefs.getLong(KEY_POS_PREFIX + key, 0L)

    fun clearPlaybackPosition(key: String) {
        prefs.edit().remove(KEY_POS_PREFIX + key).apply()
    }

    fun getCastServerUrl(): String {
        val saved = (prefs.getString(KEY_CAST_SERVER_URL, "") ?: "").trim().trimEnd('/')
        return saved.ifBlank { DEFAULT_CAST_SERVER_URL }
    }

    fun setCastServerUrl(url: String) {
        val cleaned = url.trim().trimEnd('/')
        prefs.edit().putString(KEY_CAST_SERVER_URL, cleaned.ifBlank { DEFAULT_CAST_SERVER_URL }).apply()
    }

    fun getPairedTvCode(): String? {
        val code = (prefs.getString(KEY_CAST_PAIRED_CODE, "") ?: "").filter { it.isDigit() }
        return if (code.length == 6) code else null
    }

    fun setPairedTvCode(code: String?) {
        val clean = code?.filter { it.isDigit() }.orEmpty()
        if (clean.length == 6) {
            prefs.edit().putString(KEY_CAST_PAIRED_CODE, clean).apply()
        } else {
            prefs.edit().remove(KEY_CAST_PAIRED_CODE).apply()
        }
    }

    fun isCastAutoSyncEnabled(): Boolean =
        prefs.getBoolean(KEY_CAST_AUTO_SYNC, true)

    fun setCastAutoSyncEnabled(enabled: Boolean) {
        prefs.edit().putBoolean(KEY_CAST_AUTO_SYNC, enabled).apply()
    }

    fun getPreferredLanguage(): String {
        val raw = (prefs.getString(KEY_PREFERRED_LANG, "auto") ?: "auto").trim().lowercase()
        return if (PREFERRED_LANGUAGES.any { it.first == raw }) raw else "auto"
    }

    fun setPreferredLanguage(code: String) {
        val clean = code.trim().lowercase()
        val safe = if (PREFERRED_LANGUAGES.any { it.first == clean }) clean else "auto"
        prefs.edit().putString(KEY_PREFERRED_LANG, safe).apply()
    }

    fun getLanguageLabel(code: String? = null): String {
        val target = (code ?: getPreferredLanguage()).trim().lowercase()
        return PREFERRED_LANGUAGES.firstOrNull { it.first == target }?.second ?: "Auto"
    }
}
`;
}

function buildStreamSourcesKt(): string {
  return `package com.openmovies.app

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

    private val GENERIC_TITLE_REGEX = Regex("^IMDb (?:Feature|Series) \\\\(tt\\\\d+\\\\)$", RegexOption.IGNORE_CASE)
    private val IMDB_REGEX = Regex("^tt\\\\d+$", RegexOption.IGNORE_CASE)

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
        val builder = Uri.parse("\$VIDRIFT_ORIGIN/embed/\$path").buildUpon()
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
                buildVidriftUrl("movie/\${Uri.encode(it)}", item.title, poster)
            }
            "multiembed-movie" -> when {
                IMDB_REGEX.matches(imdbId) -> "https://multiembed.mov/?video_id=\${Uri.encode(imdbId)}"
                tmdbId != null -> "https://multiembed.mov/?video_id=\${Uri.encode(tmdbId)}&tmdb=1"
                else -> null
            }
            "apiplayer-movie" -> tmdbId?.let {
                "https://apiplayer.ru/embed/movie/\${Uri.encode(it)}?autoplay=1&lang=\${Uri.encode(normalizeApiPlayerLang(lang))}"
            }
            "2embed" -> pickImdbOrTmdb(imdbId, tmdbId)?.let {
                "https://vidcore.io/movie/\${Uri.encode(it)}?autoplay=true"
            }
            "2embed2" -> pickImdbOrTmdb(imdbId, tmdbId)?.let {
                "https://www.2embed.cc/embed/\${Uri.encode(it)}"
            }
            "vidsrc-mov" -> pickImdbOrTmdb(imdbId, tmdbId)?.let {
                "https://vidsrc.mov/embed/movie/\${Uri.encode(it)}"
            }
            "vidsrc-buzz" -> pickImdbOrTmdb(imdbId, tmdbId)?.let {
                "https://vidsrc.buzz/embed/movie/\${Uri.encode(it)}"
            }
            "111movies" -> pickImdbOrTmdb(imdbId, tmdbId)?.let {
                "https://111movies.net/movie/\${Uri.encode(it)}"
            }
            "hdplay4u" -> if (IMDB_REGEX.matches(imdbId)) {
                "https://hdplay4u.tv/\${Uri.encode(imdbId)}"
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
                buildVidriftUrl("tv/\${Uri.encode(it)}/\$season/\$episode", item.title, poster)
            }
            "multiembed-tv" -> when {
                IMDB_REGEX.matches(imdbId) -> "https://multiembed.mov/?video_id=\${Uri.encode(imdbId)}&s=\$season&e=\$episode"
                tmdbId != null -> "https://multiembed.mov/?video_id=\${Uri.encode(tmdbId)}&tmdb=1&s=\$season&e=\$episode"
                else -> null
            }
            "apiplayer-tv" -> tmdbId?.let {
                "https://apiplayer.ru/embed/tv/\${Uri.encode(it)}/\$season/\$episode?autoplay=1&lang=\${Uri.encode(normalizeApiPlayerLang(lang))}"
            }
            "111movies-tv" -> pickImdbOrTmdb(imdbId, tmdbId)?.let {
                "https://111movies.net/tv/\${Uri.encode(it)}/\$season/\$episode"
            }
            "hdplay4u-tv" -> if (IMDB_REGEX.matches(imdbId)) {
                val sPad = season.toString().padStart(2, '0')
                val ePad = episode.toString().padStart(2, '0')
                "https://hdplay4u.tv/series/\${Uri.encode(imdbId)}/s-\$sPad/ep-\$ePad"
            } else null
            "vidsrc-mov-tv" -> pickImdbOrTmdb(imdbId, tmdbId)?.let {
                "https://vidsrc.mov/embed/tv/\${Uri.encode(it)}/\$season/\$episode"
            }
            "vidsrc-buzz-tv" -> pickImdbOrTmdb(imdbId, tmdbId)?.let {
                "https://vidsrc.buzz/embed/tv/\${Uri.encode(it)}/\$season/\$episode"
            }
            "2embed-tv" -> pickImdbOrTmdb(imdbId, tmdbId)?.let {
                "https://vidcore.io/tv/\${Uri.encode(it)}/\$season/\$episode?autoplay=true"
            }
            "2embed2-tv" -> pickImdbOrTmdb(imdbId, tmdbId)?.let {
                "https://www.2embed.cc/embedtv/\${Uri.encode(it)}&s=\$season&e=\$episode"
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
                    "https://zokoanime.video/stream/mal/\${Uri.encode(it)}/\$episode/\$audio?color=35d5bf"
                }
            }
            else -> {
                val alId = item.resolvedAnilistId()
                val poster = item.backdropUrl ?: item.posterUrl
                buildVidriftUrl("anilist/\${Uri.encode(alId)}/\$episode", item.title, poster, dub)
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
                    return "https://streamrip.fun/movie/\${Uri.encode(animeMapping.tmdbId)}"
                }
                val mapped = animeMapping.episodes[episode] ?: (1 to episode)
                return "https://streamrip.fun/tv/\${Uri.encode(animeMapping.tmdbId)}/\${mapped.first}/\${mapped.second}"
            }
            val tid = item.tmdbId?.takeIf { it.isNotBlank() }
            if (tid != null) {
                return "https://streamrip.fun/tv/\${Uri.encode(tid)}/1/\$episode"
            }
            val alId = item.resolvedAnilistId()
            return if (alId.all { it.isDigit() } && alId.isNotEmpty()) {
                "https://streamrip.fun/anime/\${Uri.encode(alId)}/\$episode"
            } else null
        }

        val tid = item.tmdbId?.takeIf { it.isNotBlank() } ?: return null
        return if (item.mediaType == "tv") {
            "https://streamrip.fun/tv/\${Uri.encode(tid)}/\$season/\$episode"
        } else {
            "https://streamrip.fun/movie/\${Uri.encode(tid)}"
        }
    }

    fun getHdhub4uSearchUrl(item: MediaItem): String? {
        val query = item.title.trim()
        if (query.isEmpty() || GENERIC_TITLE_REGEX.matches(query)) return null
        return "https://hdhub4v.cc/search.html?q=\${Uri.encode(query)}"
    }
}
`;
}

function buildAdBlockerKt(): string {
  const hostLiterals = AD_BLOCK_DOMAINS.map((d) => `        "${d}"`).join(',\n');
  const embedLiterals = EMBED_DOMAINS.map((d) => `        "${d}"`).join(',\n');
  const guardB64 = toBase64Utf8(buildPopupGuardScriptBody(false));

  return `package com.openmovies.app

import android.net.Uri
import android.util.Base64
import android.webkit.WebResourceResponse
import java.io.ByteArrayInputStream
import java.util.Locale
import java.util.concurrent.atomic.AtomicLong

object AdBlocker {

    private val AD_HOSTS = setOf(
${hostLiterals}
    )

    private val EMBED_HOSTS = setOf(
${embedLiterals}
    )

    private val DOWNLOAD_FILE_REGEX = Regex(
        "\\\\.(mp4|mkv|webm|mov|avi|zip|srt|vtt|mobileconfig)(\\\\?|$)",
        RegexOption.IGNORE_CASE
    )

    private val DIRECT_MEDIA_REGEX = Regex(
        "\\\\.(mp4|mkv|webm|mov|m3u8|mpd)(\\\\?|$)",
        RegexOption.IGNORE_CASE
    )

    val blockedCounter = AtomicLong(0L)

    val POPUP_GUARD_JS: String by lazy {
        val bytes = Base64.decode("${guardB64}", Base64.DEFAULT)
        String(bytes, Charsets.UTF_8)
    }

    private fun isHostBlocked(uri: Uri?): Boolean {
        if (uri == null) return false
        val host = uri.host?.lowercase(Locale.US) ?: return false
        if (AD_HOSTS.any { bad -> host == bad || host.endsWith(".\$bad") }) {
            return true
        }
        val path = uri.path?.lowercase(Locale.US) ?: ""
        return path.contains("disable-devtool")
    }

    fun shouldBlockRequest(uri: Uri?): Boolean {
        val blocked = isHostBlocked(uri)
        if (blocked) {
            blockedCounter.incrementAndGet()
        }
        return blocked
    }

    fun isAllowedNavigationHost(host: String?): Boolean {
        val clean = host?.lowercase(Locale.US) ?: return false
        return EMBED_HOSTS.any { allowed ->
            clean == allowed || clean.endsWith(".\$allowed")
        }
    }

    fun isDownloadableFileUrl(uri: Uri?): Boolean {
        if (uri == null) return false
        val path = uri.path ?: ""
        return DOWNLOAD_FILE_REGEX.containsMatchIn(path)
    }

    fun isDirectMediaStreamUrl(uri: Uri?): Boolean {
        if (uri == null) return false
        val scheme = uri.scheme?.lowercase(Locale.US) ?: ""
        if (scheme != "http" && scheme != "https") return false
        if (isHostBlocked(uri)) return false
        val path = uri.path ?: ""
        return DIRECT_MEDIA_REGEX.containsMatchIn(path)
    }

    fun emptyResponse(mimeType: String = "text/plain"): WebResourceResponse {
        return WebResourceResponse(
            mimeType,
            "utf-8",
            200,
            "OK",
            mapOf("Access-Control-Allow-Origin" to "*"),
            ByteArrayInputStream(ByteArray(0))
        )
    }
}
`;
}

export function buildCoreKotlinFiles(): AndroidProjectFile[] {
  return [
    { name: 'app/src/main/java/com/openmovies/app/Models.kt', content: buildModelsKt() },
    { name: 'app/src/main/java/com/openmovies/app/CuratedCatalog.kt', content: buildCuratedCatalogKt() },
    { name: 'app/src/main/java/com/openmovies/app/CacheManager.kt', content: buildCacheManagerKt() },
    { name: 'app/src/main/java/com/openmovies/app/StreamSources.kt', content: buildStreamSourcesKt() },
    { name: 'app/src/main/java/com/openmovies/app/AdBlocker.kt', content: buildAdBlockerKt() },
  ];
}
