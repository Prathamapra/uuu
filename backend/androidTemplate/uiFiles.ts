import type { AndroidProjectFile } from '../androidKotlin';

function buildUiHelpersKt(): string {
  return `package com.openmovies.app

import android.app.DownloadManager
import android.app.UiModeManager
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.BitmapShader
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.DashPathEffect
import android.graphics.Paint
import android.graphics.Path
import android.graphics.Shader
import android.graphics.Typeface
import android.graphics.drawable.ColorDrawable
import android.graphics.drawable.Drawable
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.StateListDrawable
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.text.TextUtils
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.URLUtil
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import androidx.recyclerview.widget.RecyclerView
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.util.Locale
import java.util.concurrent.Executors

object UiHelpers {

    private const val PREFS_NAME = "openmovies_prefs"
    private const val KEY_THEME = "app_theme"
    private const val KEY_MODE = "app_mode"

    var IS_NOTHING_THEME: Boolean = true
    var IS_DARK_MODE: Boolean = true
    var COLOR_BG: String = "#000000"
    var COLOR_SURFACE: String = "#0A0A0A"
    var COLOR_SURFACE_ALT: String = "#141414"
    var COLOR_BORDER: String = "#262626"
    var COLOR_BORDER_STRONG: String = "#3F3F3F"
    var COLOR_ACCENT: String = "#D71921"
    var COLOR_ACCENT_TINT: String = "#28D71921"
    var COLOR_TEXT: String = "#FFFFFF"
    var COLOR_TEXT_SECONDARY: String = "#D0D0D0"
    var COLOR_TEXT_MUTED: String = "#999999"
    var COLOR_HINT: String = "#737373"
    var COLOR_DOT: String = "#1FFFFFFF"
    var DOT_TYPEFACE: Typeface? = null
    const val TAG_DOT_HEADING: String = "om_dot_heading"
    private const val DOTO_FONT_URL =
        "https://raw.githubusercontent.com/google/fonts/main/ofl/doto/Doto%5BROND%2Cwght%5D.ttf"
    @Volatile
    private var dotFontFetching: Boolean = false
    private val fontExecutor = Executors.newSingleThreadExecutor()
    private val mainHandler = Handler(Looper.getMainLooper())

    fun initFonts(context: Context, onLoaded: (() -> Unit)? = null) {
        if (DOT_TYPEFACE != null) {
            onLoaded?.invoke()
            return
        }
        val appCtx = context.applicationContext
        // 1. Try bundled asset font (compiled into APK by Gradle / GitHub Actions)
        val fromAssets = runCatching {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                Typeface.Builder(appCtx.assets, "fonts/doto.ttf")
                    .setFontVariationSettings("'ROND' 100, 'wght' 700")
                    .build()
            } else {
                Typeface.createFromAsset(appCtx.assets, "fonts/doto.ttf")
            }
        }.getOrNull()
        if (fromAssets != null) {
            DOT_TYPEFACE = fromAssets
            onLoaded?.invoke()
            return
        }
        // 2. Try cached font downloaded previously on device
        val cachedFile = File(appCtx.filesDir, "fonts/doto.ttf")
        if (cachedFile.exists() && cachedFile.length() > 10_000L) {
            val fromFile = loadTypefaceFromFile(cachedFile)
            if (fromFile != null) {
                DOT_TYPEFACE = fromFile
                onLoaded?.invoke()
                return
            }
        }
        // 3. Download once in background if missing
        if (dotFontFetching) return
        dotFontFetching = true
        fontExecutor.execute {
            try {
                cachedFile.parentFile?.mkdirs()
                val conn = (URL(DOTO_FONT_URL).openConnection() as HttpURLConnection).apply {
                    connectTimeout = 8000
                    readTimeout = 15000
                    instanceFollowRedirects = true
                }
                if (conn.responseCode in 200..299) {
                    val bytes = conn.inputStream.use { it.readBytes() }
                    if (bytes.size > 10_000) {
                        cachedFile.writeBytes(bytes)
                        val loaded = loadTypefaceFromFile(cachedFile)
                        if (loaded != null) {
                            DOT_TYPEFACE = loaded
                            mainHandler.post { onLoaded?.invoke() }
                        }
                    }
                }
                conn.disconnect()
            } catch (_: Exception) {
                // Gracefully fall back to monospace
            } finally {
                dotFontFetching = false
            }
        }
    }

    private fun loadTypefaceFromFile(file: File): Typeface? = runCatching {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Typeface.Builder(file)
                .setFontVariationSettings("'ROND' 100, 'wght' 700")
                .build()
        } else {
            Typeface.createFromFile(file)
        }
    }.getOrNull()

    fun applySavedTheme(context: Context) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val isNothing = prefs.getString(KEY_THEME, "nothing") != "classic"
        val isDark = prefs.getString(KEY_MODE, "dark") != "light"
        applyThemeValues(isNothing, isDark)
    }

    fun toggleTheme(context: Context): Boolean {
        val next = !IS_NOTHING_THEME
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_THEME, if (next) "nothing" else "classic")
            .apply()
        applyThemeValues(next, IS_DARK_MODE)
        return next
    }

    fun toggleMode(context: Context): Boolean {
        val next = !IS_DARK_MODE
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_MODE, if (next) "dark" else "light")
            .apply()
        applyThemeValues(IS_NOTHING_THEME, next)
        return next
    }

    private fun applyThemeValues(isNothing: Boolean, isDark: Boolean) {
        IS_NOTHING_THEME = isNothing
        IS_DARK_MODE = isDark
        when {
            isNothing && isDark -> {
                COLOR_BG = "#000000"
                COLOR_SURFACE = "#0A0A0A"
                COLOR_SURFACE_ALT = "#161616"
                COLOR_BORDER = "#262626"
                COLOR_BORDER_STRONG = "#404040"
                COLOR_ACCENT = "#D71921"
                COLOR_ACCENT_TINT = "#2ED71921"
                COLOR_TEXT = "#FFFFFF"
                COLOR_TEXT_SECONDARY = "#D4D4D4"
                COLOR_TEXT_MUTED = "#999999"
                COLOR_HINT = "#737373"
                COLOR_DOT = "#21FFFFFF"
                StreamSources.brandColorHex = "d71921"
            }
            isNothing && !isDark -> {
                COLOR_BG = "#F4F4F4"
                COLOR_SURFACE = "#FFFFFF"
                COLOR_SURFACE_ALT = "#EAEAEA"
                COLOR_BORDER = "#D4D4D4"
                COLOR_BORDER_STRONG = "#A3A3A3"
                COLOR_ACCENT = "#D71921"
                COLOR_ACCENT_TINT = "#22D71921"
                COLOR_TEXT = "#0A0A0A"
                COLOR_TEXT_SECONDARY = "#2E2E2E"
                COLOR_TEXT_MUTED = "#595959"
                COLOR_HINT = "#737373"
                COLOR_DOT = "#1E000000"
                StreamSources.brandColorHex = "d71921"
            }
            !isNothing && isDark -> {
                COLOR_BG = "#070709"
                COLOR_SURFACE = "#111114"
                COLOR_SURFACE_ALT = "#1A1A20"
                COLOR_BORDER = "#27272A"
                COLOR_BORDER_STRONG = "#3F3F46"
                COLOR_ACCENT = "#E11D48"
                COLOR_ACCENT_TINT = "#29E11D48"
                COLOR_TEXT = "#F4F4F5"
                COLOR_TEXT_SECONDARY = "#D4D4D8"
                COLOR_TEXT_MUTED = "#A1A1AA"
                COLOR_HINT = "#71717A"
                COLOR_DOT = "#00000000"
                StreamSources.brandColorHex = "e11d48"
            }
            else -> {
                COLOR_BG = "#F8F8FA"
                COLOR_SURFACE = "#FFFFFF"
                COLOR_SURFACE_ALT = "#F1F1F4"
                COLOR_BORDER = "#E4E4E7"
                COLOR_BORDER_STRONG = "#D4D4D8"
                COLOR_ACCENT = "#E11D48"
                COLOR_ACCENT_TINT = "#1FE11D48"
                COLOR_TEXT = "#09090B"
                COLOR_TEXT_SECONDARY = "#27272A"
                COLOR_TEXT_MUTED = "#52525B"
                COLOR_HINT = "#71717A"
                COLOR_DOT = "#00000000"
                StreamSources.brandColorHex = "e11d48"
            }
        }
    }

    fun headingTypeface(): Typeface =
        if (IS_NOTHING_THEME) (DOT_TYPEFACE ?: Typeface.MONOSPACE) else Typeface.SANS_SERIF

    fun monoTypeface(): Typeface =
        if (IS_NOTHING_THEME) Typeface.MONOSPACE else Typeface.SANS_SERIF

    fun markDotHeading(tv: TextView, bold: Boolean = true) {
        tv.tag = TAG_DOT_HEADING
        tv.setTypeface(headingTypeface(), if (bold) Typeface.BOLD else Typeface.NORMAL)
    }

    fun refreshDotHeadings(root: View?) {
        if (root == null) return
        if (root is TextView && root.tag == TAG_DOT_HEADING) {
            val style = root.typeface?.style ?: Typeface.BOLD
            root.setTypeface(headingTypeface(), style)
        }
        if (root is ViewGroup) {
            for (i in 0 until root.childCount) {
                refreshDotHeadings(root.getChildAt(i))
            }
        }
    }

    fun cardRadiusDp(): Int = if (IS_NOTHING_THEME) 4 else 12
    fun heroRadiusDp(): Int = if (IS_NOTHING_THEME) 6 else 16
    fun btnRadiusDp(): Int = if (IS_NOTHING_THEME) 4 else 10
    fun chipRadiusDp(): Int = if (IS_NOTHING_THEME) 4 else 18

    fun formatHeading(title: String): String =
        if (IS_NOTHING_THEME) title.uppercase(Locale.US) else title

    fun dotGridBackground(context: Context): Drawable {
        if (!IS_NOTHING_THEME) {
            return ColorDrawable(Color.parseColor(COLOR_BG))
        }
        val spacing = dp(context, 18).coerceAtLeast(18)
        val dotRadius = (context.resources.displayMetrics.density * 1.15f).coerceAtLeast(1.2f)
        val tile = Bitmap.createBitmap(spacing, spacing, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(tile)
        canvas.drawColor(Color.parseColor(COLOR_BG))
        val dotPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.parseColor(COLOR_DOT)
            style = Paint.Style.FILL
        }
        val half = spacing / 2f
        canvas.drawCircle(half, half, dotRadius, dotPaint)
        val shader = BitmapShader(tile, Shader.TileMode.REPEAT, Shader.TileMode.REPEAT)
        val paint = Paint().apply { this.shader = shader }
        return object : Drawable() {
            override fun draw(c: Canvas) {
                c.drawRect(bounds, paint)
            }
            override fun setAlpha(alpha: Int) { paint.alpha = alpha }
            override fun setColorFilter(cf: android.graphics.ColorFilter?) { paint.colorFilter = cf }
            @Deprecated("Deprecated in Java")
            override fun getOpacity(): Int = android.graphics.PixelFormat.OPAQUE
        }
    }

    fun dottedDivider(context: Context): View = object : View(context) {
        private val linePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.parseColor(if (IS_NOTHING_THEME) COLOR_BORDER_STRONG else COLOR_BORDER)
            style = Paint.Style.STROKE
            strokeWidth = dp(context, 1).toFloat().coerceAtLeast(1f)
            if (IS_NOTHING_THEME) {
                pathEffect = DashPathEffect(floatArrayOf(dp(context, 3).toFloat(), dp(context, 4).toFloat()), 0f)
            }
        }
        private val path = Path()
        override fun onDraw(canvas: Canvas) {
            super.onDraw(canvas)
            path.reset()
            val y = height / 2f
            path.moveTo(0f, y)
            path.lineTo(width.toFloat(), y)
            canvas.drawPath(path, linePaint)
        }
    }.apply {
        layoutParams = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            dp(context, 1).coerceAtLeast(1)
        )
    }

    fun brandLogoMark(context: Context, sizeDp: Int): View {
        val sizePx = dp(context, sizeDp)
        val ringPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.parseColor(COLOR_TEXT)
            style = Paint.Style.STROKE
            strokeWidth = context.resources.displayMetrics.density * (if (IS_NOTHING_THEME) 1.8f else 2f)
            strokeCap = Paint.Cap.ROUND
            if (IS_NOTHING_THEME) {
                pathEffect = DashPathEffect(
                    floatArrayOf(context.resources.displayMetrics.density * 1.6f, context.resources.displayMetrics.density * 2.8f),
                    0f
                )
            }
        }
        val playPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.parseColor(COLOR_ACCENT)
            style = Paint.Style.FILL
        }
        val triPath = Path()
        return object : View(context) {
            override fun onDraw(canvas: Canvas) {
                super.onDraw(canvas)
                val cx = width / 2f
                val cy = height / 2f
                val r = (minOf(width, height) / 2f) - ringPaint.strokeWidth
                canvas.drawCircle(cx, cy, r, ringPaint)
                triPath.reset()
                val s = r * 0.44f
                triPath.moveTo(cx - s * 0.62f, cy - s)
                triPath.lineTo(cx + s * 1.05f, cy)
                triPath.lineTo(cx - s * 0.62f, cy + s)
                triPath.close()
                canvas.drawPath(triPath, playPaint)
            }
        }.apply {
            layoutParams = LinearLayout.LayoutParams(sizePx, sizePx).apply {
                setMargins(0, 0, dp(context, 8), 0)
            }
        }
    }

    fun dp(context: Context, value: Int): Int =
        TypedValue.applyDimension(
            TypedValue.COMPLEX_UNIT_DIP,
            value.toFloat(),
            context.resources.displayMetrics
        ).toInt()

    fun roundedBg(
        fillHex: String,
        radiusDp: Int,
        context: Context,
        strokeHex: String? = null,
        strokeWidthDp: Int = 1
    ): GradientDrawable = GradientDrawable().apply {
        setColor(Color.parseColor(fillHex))
        cornerRadius = dp(context, radiusDp).toFloat()
        if (strokeHex != null) {
            setStroke(dp(context, strokeWidthDp), Color.parseColor(strokeHex))
        }
    }

    fun isTvDevice(context: Context): Boolean {
        val uiMode = context.getSystemService(Context.UI_MODE_SERVICE) as? UiModeManager
        return uiMode?.currentModeType == Configuration.UI_MODE_TYPE_TELEVISION
    }

    fun focusableBg(
        fillHex: String,
        radiusDp: Int,
        context: Context,
        strokeHex: String? = null,
        strokeWidthDp: Int = 1,
        focusStrokeHex: String = COLOR_ACCENT,
        focusStrokeWidthDp: Int = 2
    ): Drawable = StateListDrawable().apply {
        addState(
            intArrayOf(android.R.attr.state_focused),
            roundedBg(fillHex, radiusDp, context, focusStrokeHex, focusStrokeWidthDp)
        )
        addState(
            intArrayOf(android.R.attr.state_pressed),
            roundedBg(fillHex, radiusDp, context, focusStrokeHex, focusStrokeWidthDp)
        )
        addState(
            intArrayOf(),
            roundedBg(fillHex, radiusDp, context, strokeHex, strokeWidthDp)
        )
    }

    fun focusRingForeground(
        context: Context,
        radiusDp: Int,
        strokeHex: String = COLOR_ACCENT,
        strokeWidthDp: Int = 3
    ): Drawable = StateListDrawable().apply {
        addState(
            intArrayOf(android.R.attr.state_focused),
            GradientDrawable().apply {
                setColor(Color.TRANSPARENT)
                cornerRadius = dp(context, radiusDp).toFloat()
                setStroke(dp(context, strokeWidthDp), Color.parseColor(strokeHex))
            }
        )
        addState(intArrayOf(), ColorDrawable(Color.TRANSPARENT))
    }

    fun makeChipButton(
        context: Context,
        label: String,
        selected: Boolean,
        onClick: () -> Unit
    ): TextView = TextView(context).apply {
        text = if (IS_NOTHING_THEME) label.uppercase(Locale.US) else label
        setTextSize(TypedValue.COMPLEX_UNIT_SP, if (IS_NOTHING_THEME) 11f else 12f)
        setTypeface(monoTypeface(), if (selected) Typeface.BOLD else Typeface.NORMAL)
        letterSpacing = if (IS_NOTHING_THEME) 0.04f else 0f
        setTextColor(if (selected) Color.WHITE else Color.parseColor(COLOR_TEXT_SECONDARY))
        background = focusableBg(
            fillHex = if (selected) COLOR_ACCENT else COLOR_SURFACE,
            radiusDp = chipRadiusDp(),
            context = context,
            strokeHex = if (selected) COLOR_ACCENT else if (IS_NOTHING_THEME) COLOR_BORDER_STRONG else COLOR_BORDER,
            focusStrokeHex = if (selected) "#FFFFFF" else COLOR_ACCENT,
            focusStrokeWidthDp = 2
        )
        isFocusable = true
        isClickable = true
        setPadding(dp(context, 12), dp(context, 7), dp(context, 12), dp(context, 7))
        gravity = Gravity.CENTER
        isSingleLine = true
        layoutParams = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        ).apply {
            setMargins(0, 0, dp(context, 8), 0)
        }
        setOnClickListener { onClick() }
    }

    fun copyToClipboard(context: Context, label: String, text: String) {
        val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
        cm.setPrimaryClip(ClipData.newPlainText(label, text))
        Toast.makeText(context, "Copied to clipboard", Toast.LENGTH_SHORT).show()
    }

    fun enqueueDeviceDownload(
        context: Context,
        url: String,
        titleHint: String? = null,
        userAgent: String? = null,
        referer: String? = null,
        mimeType: String? = null,
        contentDisposition: String? = null
    ): Boolean {
        val cleanUrl = url.trim()
        if (!cleanUrl.startsWith("http://", true) && !cleanUrl.startsWith("https://", true)) {
            return false
        }
        return try {
            val guessed = URLUtil.guessFileName(cleanUrl, contentDisposition, mimeType)
            val safeName = if (!titleHint.isNullOrBlank() && guessed.startsWith("downloadfile", true)) {
                val base = titleHint.replace(Regex("[^a-zA-Z0-9._-]+"), "_").take(48)
                val ext = cleanUrl.substringBefore('?').substringAfterLast('.', "mp4").take(6)
                "\$base.\$ext"
            } else {
                guessed
            }

            val req = DownloadManager.Request(Uri.parse(cleanUrl)).apply {
                setTitle(safeName)
                setDescription("Open Movies device download")
                if (!mimeType.isNullOrBlank() && mimeType != "application/octet-stream") {
                    setMimeType(mimeType)
                }
                val cookies = runCatching { CookieManager.getInstance().getCookie(cleanUrl) }.getOrNull()
                if (!cookies.isNullOrBlank()) {
                    addRequestHeader("Cookie", cookies)
                }
                addRequestHeader(
                    "User-Agent",
                    userAgent?.takeIf { it.isNotBlank() }
                        ?: "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36"
                )
                addRequestHeader("DNT", "1")
                addRequestHeader("Sec-GPC", "1")
                if (!referer.isNullOrBlank()) {
                    val originOnly = runCatching {
                        val u = Uri.parse(referer)
                        if (u.scheme != null && u.host != null) "\${u.scheme}://\${u.host}/" else null
                    }.getOrNull()
                    if (originOnly != null) {
                        addRequestHeader("Referer", originOnly)
                    }
                }
                setNotificationVisibility(
                    DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED
                )
                setAllowedOverMetered(true)
                setAllowedOverRoaming(true)
                runCatching {
                    setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, safeName)
                }.onFailure {
                    setDestinationInExternalFilesDir(context, Environment.DIRECTORY_DOWNLOADS, safeName)
                }
            }

            val dm = context.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
            dm.enqueue(req)
            Toast.makeText(context, "Downloading \$safeName directly to phone", Toast.LENGTH_SHORT).show()
            true
        } catch (_: Exception) {
            runCatching {
                context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(cleanUrl)))
                true
            }.getOrDefault(false)
        }
    }

    fun queryDeviceDownloads(context: Context): List<DownloadRecord> {
        val dm = context.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
        val list = ArrayList<DownloadRecord>()
        val cursor = runCatching { dm.query(DownloadManager.Query()) }.getOrNull() ?: return list
        cursor.use { c ->
            val idIdx = c.getColumnIndex(DownloadManager.COLUMN_ID)
            val titleIdx = c.getColumnIndex(DownloadManager.COLUMN_TITLE)
            val statusIdx = c.getColumnIndex(DownloadManager.COLUMN_STATUS)
            val uriIdx = c.getColumnIndex(DownloadManager.COLUMN_LOCAL_URI)
            val mimeIdx = c.getColumnIndex(DownloadManager.COLUMN_MEDIA_TYPE)
            val curBytesIdx = c.getColumnIndex(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR)
            val totBytesIdx = c.getColumnIndex(DownloadManager.COLUMN_TOTAL_SIZE_BYTES)

            while (c.moveToNext() && list.size < 30) {
                val id = if (idIdx >= 0) c.getLong(idIdx) else continue
                val title = if (titleIdx >= 0) c.getString(titleIdx) ?: "Download #\$id" else "Download #\$id"
                val status = if (statusIdx >= 0) c.getInt(statusIdx) else DownloadManager.STATUS_PENDING
                val localUri = if (uriIdx >= 0) c.getString(uriIdx) else null
                val mime = if (mimeIdx >= 0) c.getString(mimeIdx) else null
                val dl = if (curBytesIdx >= 0) c.getLong(curBytesIdx) else 0L
                val tot = if (totBytesIdx >= 0) c.getLong(totBytesIdx) else 0L

                val statusText = when (status) {
                    DownloadManager.STATUS_SUCCESSFUL -> {
                        val mb = if (tot > 0) String.format(Locale.US, "%.1f MB", tot / (1024.0 * 1024.0)) else "Ready"
                        "Completed · \$mb"
                    }
                    DownloadManager.STATUS_RUNNING -> {
                        val pct = if (tot > 0) ((dl * 100L) / tot).toInt() else 0
                        if (pct > 0) "Downloading \$pct%" else "Downloading..."
                    }
                    DownloadManager.STATUS_PAUSED -> "Paused"
                    DownloadManager.STATUS_FAILED -> "Failed"
                    else -> "Queued"
                }

                val isActive = status == DownloadManager.STATUS_PENDING ||
                    status == DownloadManager.STATUS_RUNNING ||
                    status == DownloadManager.STATUS_PAUSED
                val isFailed = status == DownloadManager.STATUS_FAILED

                list.add(
                    DownloadRecord(
                        id = id,
                        title = title,
                        statusText = statusText,
                        isSuccessful = status == DownloadManager.STATUS_SUCCESSFUL,
                        isActive = isActive,
                        isFailed = isFailed,
                        localUri = localUri,
                        mimeType = mime
                    )
                )
            }
        }
        return list
    }

    fun cancelOrRemoveDownload(context: Context, downloadId: Long): Int {
        val dm = context.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
        return runCatching { dm.remove(downloadId) }.getOrDefault(0)
    }

    fun openDownloadedFile(context: Context, record: DownloadRecord) {
        val dm = context.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
        val contentUri = runCatching { dm.getUriForDownloadedFile(record.id) }.getOrNull()
            ?: record.localUri?.let { Uri.parse(it) }
        if (contentUri != null) {
            val intent = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(contentUri, record.mimeType ?: "video/*")
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            runCatching {
                context.startActivity(intent)
                return
            }
        }
        runCatching {
            context.startActivity(Intent(DownloadManager.ACTION_VIEW_DOWNLOADS))
        }.onFailure {
            Toast.makeText(context, "Open your Android Files → Downloads app", Toast.LENGTH_SHORT).show()
        }
    }
}

class MediaAdapter(
    private val posterLoader: PosterLoader,
    private val isHorizontal: Boolean,
    private val onClick: (MediaItem) -> Unit
) : RecyclerView.Adapter<MediaAdapter.Holder>() {

    private var items: List<MediaItem> = emptyList()

    fun submitList(newItems: List<MediaItem>) {
        items = newItems
        notifyDataSetChanged()
    }

    class Holder(
        val root: LinearLayout,
        val posterView: ImageView,
        val badgeView: TextView,
        val titleView: TextView,
        val metaView: TextView
    ) : RecyclerView.ViewHolder(root)

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): Holder {
        val ctx = parent.context
        val cardWidth = if (isHorizontal) {
            UiHelpers.dp(ctx, 126)
        } else {
            ((ctx.resources.displayMetrics.widthPixels - UiHelpers.dp(ctx, 48)) / 3).coerceAtLeast(
                UiHelpers.dp(ctx, 96)
            )
        }
        val posterHeight = (cardWidth * 1.42f).toInt()

        val root = LinearLayout(ctx).apply {
            orientation = LinearLayout.VERTICAL
            isFocusable = true
            isClickable = true
            layoutParams = RecyclerView.LayoutParams(
                if (isHorizontal) cardWidth else ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply {
                if (isHorizontal) {
                    setMargins(0, 0, UiHelpers.dp(ctx, 12), 0)
                } else {
                    setMargins(UiHelpers.dp(ctx, 5), UiHelpers.dp(ctx, 6), UiHelpers.dp(ctx, 5), UiHelpers.dp(ctx, 10))
                }
            }
        }

        val frame = FrameLayout(ctx).apply {
            background = UiHelpers.roundedBg(UiHelpers.COLOR_SURFACE, UiHelpers.cardRadiusDp(), ctx, UiHelpers.COLOR_BORDER)
            foreground = UiHelpers.focusRingForeground(ctx, UiHelpers.cardRadiusDp())
            isDuplicateParentStateEnabled = true
            clipToOutline = true
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                posterHeight
            )
        }
        root.setOnFocusChangeListener { v, hasFocus ->
            val scale = if (hasFocus) 1.04f else 1f
            v.animate().scaleX(scale).scaleY(scale).setDuration(110).start()
            v.elevation = if (hasFocus) UiHelpers.dp(ctx, 8).toFloat() else 0f
        }

        val posterView = ImageView(ctx).apply {
            scaleType = ImageView.ScaleType.CENTER_CROP
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        }

        val badgeView = TextView(ctx).apply {
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 10f)
            setTypeface(UiHelpers.monoTypeface(), Typeface.BOLD)
            setTextColor(Color.WHITE)
            background = UiHelpers.roundedBg(
                if (UiHelpers.IS_NOTHING_THEME) "#D9000000" else "#CC070709",
                UiHelpers.btnRadiusDp(),
                ctx,
                if (UiHelpers.IS_NOTHING_THEME) "#40FFFFFF" else "#33FFFFFF"
            )
            setPadding(UiHelpers.dp(ctx, 6), UiHelpers.dp(ctx, 2), UiHelpers.dp(ctx, 6), UiHelpers.dp(ctx, 2))
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.WRAP_CONTENT,
                FrameLayout.LayoutParams.WRAP_CONTENT,
                Gravity.TOP or Gravity.END
            ).apply {
                setMargins(0, UiHelpers.dp(ctx, 6), UiHelpers.dp(ctx, 6), 0)
            }
        }

        frame.addView(posterView)
        frame.addView(badgeView)

        val titleView = TextView(ctx).apply {
            setTextColor(Color.parseColor(UiHelpers.COLOR_TEXT))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.5f)
            setTypeface(UiHelpers.monoTypeface(), Typeface.BOLD)
            maxLines = 2
            ellipsize = TextUtils.TruncateAt.END
            setPadding(0, UiHelpers.dp(ctx, 6), 0, 0)
        }

        val metaView = TextView(ctx).apply {
            setTextColor(Color.parseColor(UiHelpers.COLOR_TEXT_MUTED))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 10.5f)
            setTypeface(if (UiHelpers.IS_NOTHING_THEME) Typeface.MONOSPACE else Typeface.SANS_SERIF, Typeface.NORMAL)
            isSingleLine = true
            ellipsize = TextUtils.TruncateAt.END
            setPadding(0, UiHelpers.dp(ctx, 2), 0, 0)
        }

        root.addView(frame)
        root.addView(titleView)
        root.addView(metaView)

        return Holder(root, posterView, badgeView, titleView, metaView)
    }

    override fun onBindViewHolder(holder: Holder, position: Int) {
        val item = items[position]
        holder.titleView.text = item.title

        val typeLabel = when (item.mediaType) {
            "anime" -> "Anime"
            "tv" -> "TV"
            else -> "Movie"
        }
        val yearStr = item.year?.toString() ?: ""
        holder.metaView.text = listOf(yearStr, typeLabel).filter { it.isNotEmpty() }.joinToString(" · ")

        if (item.rating != null && item.rating > 0) {
            holder.badgeView.visibility = View.VISIBLE
            holder.badgeView.text = String.format(Locale.US, "★ %.1f", item.rating)
        } else {
            holder.badgeView.visibility = View.GONE
        }

        val metahubFallback = if (item.imdbId.startsWith("tt")) {
            "https://images.metahub.space/poster/medium/\${item.imdbId}/img"
        } else null
        posterLoader.load(item.posterUrl, metahubFallback, holder.posterView)

        holder.root.setOnClickListener { onClick(item) }
    }

    override fun getItemCount(): Int = items.size
}
`;
}

function buildMainActivityKt(): string {
  return `package com.openmovies.app

import android.app.DownloadManager
import android.content.Intent
import android.content.res.ColorStateList
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.graphics.Typeface
import android.app.Dialog
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import androidx.core.graphics.PathParser
import android.text.InputType
import android.text.TextUtils
import android.util.TypedValue
import android.view.Gravity
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.view.ViewConfiguration
import android.view.ViewGroup
import android.view.inputmethod.EditorInfo
import kotlin.math.abs
import android.widget.Button
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.HorizontalScrollView
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.recyclerview.widget.GridLayoutManager
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout
import com.google.android.material.bottomnavigation.BottomNavigationView
import com.google.android.material.navigation.NavigationBarView
import java.util.Locale

class MainActivity : AppCompatActivity() {

    private lateinit var repo: CatalogRepository
    private lateinit var posterLoader: PosterLoader
    private lateinit var userStore: UserStore

    private lateinit var contentHost: FrameLayout
    private lateinit var bottomNav: BottomNavigationView

    // Tab root views
    private lateinit var homeSwipe: SwipeRefreshLayout
    private lateinit var discoverRoot: LinearLayout
    private lateinit var animeRoot: LinearLayout
    private lateinit var searchRoot: LinearLayout
    private lateinit var libraryScroll: ScrollView

    // Home widgets
    private var heroSlides: List<MediaItem> = emptyList()
    private var heroIndex: Int = 0
    private var heroItem: MediaItem? = null
    private lateinit var heroContentLayer: LinearLayout
    private lateinit var heroSkeletonLayer: LinearLayout
    private lateinit var heroBackdrop: ImageView
    private lateinit var heroLabel: TextView
    private lateinit var heroTitle: TextView
    private lateinit var heroMeta: TextView
    private lateinit var heroSynopsis: TextView
    private lateinit var heroSaveBtn: Button
    private lateinit var heroPrevBtn: TextView
    private lateinit var heroNextBtn: TextView
    private lateinit var heroDotsRow: LinearLayout
    private val uiHandler = Handler(Looper.getMainLooper())
    private val heroAutoRunnable = object : Runnable {
        override fun run() {
            if (heroSlides.size > 1 && currentTabId == TAB_HOME) {
                heroIndex = (heroIndex + 1) % heroSlides.size
                bindHeroSlide(heroIndex)
            }
            uiHandler.postDelayed(this, 6000L)
        }
    }
    private val downloadPollRunnable = object : Runnable {
        override fun run() {
            if (currentTabId == TAB_LIBRARY) {
                val active = UiHelpers.queryDeviceDownloads(this@MainActivity).any { it.isActive }
                refreshLibraryDownloadsOnly()
                if (active) {
                    uiHandler.postDelayed(this, 2000L)
                }
            }
        }
    }
    private lateinit var continueSection: LinearLayout
    private lateinit var continueAdapter: MediaAdapter
    private lateinit var trendingMoviesAdapter: MediaAdapter
    private lateinit var trendingTvAdapter: MediaAdapter
    private lateinit var trendingAnimeAdapter: MediaAdapter
    private lateinit var topRatedAdapter: MediaAdapter

    // Discover widgets
    private var discoverType = "all"
    private var discoverFeed = "all"
    private var discoverGenre = "All"
    private var discoverLang = "All Languages"
    private var discoverRegion = "all"
    private var discoverEra = "all"
    private var discoverSort = "popular"
    private val discoverMovieFeeds = mutableMapOf<String, List<MediaItem>>()
    private val discoverTvFeeds = mutableMapOf<String, List<MediaItem>>()
    private var discoverRegionalItems: List<MediaItem> = emptyList()
    private lateinit var discoverFiltersContainer: LinearLayout
    private lateinit var discoverAdapter: MediaAdapter
    private lateinit var discoverProgress: ProgressBar
    private lateinit var discoverStatusText: TextView
    private lateinit var discoverResetBtn: TextView
    private lateinit var discoverEmptyView: LinearLayout

    // Anime widgets
    private var animeFeed = "trending"
    private var animeGenre = "All"
    private lateinit var animeFiltersContainer: LinearLayout
    private lateinit var animeAdapter: MediaAdapter
    private lateinit var animeProgress: ProgressBar
    private lateinit var animeStatusText: TextView

    // Search widgets
    private lateinit var searchInput: EditText
    private lateinit var directIdInput: EditText
    private lateinit var searchAdapter: MediaAdapter
    private lateinit var searchProgress: ProgressBar
    private lateinit var searchStatusText: TextView

    // Library widgets
    private lateinit var libraryDownloadsList: LinearLayout
    private lateinit var libraryWatchlistSection: LinearLayout
    private lateinit var libraryWatchlistAdapter: MediaAdapter
    private lateinit var libraryHistorySection: LinearLayout
    private lateinit var libraryHistoryAdapter: MediaAdapter
    private lateinit var libraryStatsText: TextView

    companion object {
        private const val TAB_HOME = 1
        private const val TAB_DISCOVER = 2
        private const val TAB_ANIME = 3
        private const val TAB_SEARCH = 4
        private const val TAB_LIBRARY = 5
        private const val STATE_ACTIVE_TAB = "active_tab"
    }

    private var currentTabId: Int = TAB_HOME

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        outState.putInt(STATE_ACTIVE_TAB, currentTabId)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        UiHelpers.applySavedTheme(this)
        UiHelpers.initFonts(this) {
            UiHelpers.refreshDotHeadings(window.decorView)
        }
        setTheme(if (UiHelpers.IS_DARK_MODE) R.style.Theme_OpenMovies_Dark else R.style.Theme_OpenMovies_Light)
        super.onCreate(savedInstanceState)

        currentTabId = savedInstanceState?.getInt(STATE_ACTIVE_TAB, TAB_HOME) ?: TAB_HOME

        WindowCompat.setDecorFitsSystemWindows(window, false)
        window.statusBarColor = Color.parseColor(UiHelpers.COLOR_BG)
        window.navigationBarColor = Color.parseColor(UiHelpers.COLOR_BG)
        WindowInsetsControllerCompat(window, window.decorView).apply {
            isAppearanceLightStatusBars = !UiHelpers.IS_DARK_MODE
            isAppearanceLightNavigationBars = !UiHelpers.IS_DARK_MODE
        }

        repo = CatalogRepository(this)
        posterLoader = PosterLoader(this)
        userStore = UserStore(this)

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = UiHelpers.dotGridBackground(this@MainActivity)
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        }

        // Top App Header
        val header = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setBackgroundColor(Color.parseColor(UiHelpers.COLOR_BG))
            setPadding(UiHelpers.dp(this@MainActivity, 14), UiHelpers.dp(this@MainActivity, 10), UiHelpers.dp(this@MainActivity, 14), UiHelpers.dp(this@MainActivity, 10))
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            )
        }
        val brandText = TextView(this).apply {
            text = if (UiHelpers.IS_NOTHING_THEME) "OPEN MOVIES" else "Open Movies"
            setTextColor(Color.parseColor(UiHelpers.COLOR_TEXT))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, if (UiHelpers.IS_NOTHING_THEME) 17.5f else 16f)
            UiHelpers.markDotHeading(this, bold = true)
            letterSpacing = if (UiHelpers.IS_NOTHING_THEME) 0.06f else 0.0f
            isSingleLine = true
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
        }
        val themeSwitch = TextView(this).apply {
            val nothingOn = UiHelpers.IS_NOTHING_THEME
            text = if (nothingOn) "● NOTHING" else "○ CLASSIC"
            setTextColor(Color.parseColor(if (nothingOn) UiHelpers.COLOR_TEXT else UiHelpers.COLOR_TEXT_SECONDARY))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 10f)
            setTypeface(UiHelpers.monoTypeface(), Typeface.BOLD)
            letterSpacing = if (nothingOn) 0.06f else 0.01f
            isSingleLine = true
            background = UiHelpers.roundedBg(
                fillHex = UiHelpers.COLOR_SURFACE,
                radiusDp = UiHelpers.btnRadiusDp(),
                context = this@MainActivity,
                strokeHex = if (nothingOn) UiHelpers.COLOR_ACCENT else UiHelpers.COLOR_BORDER_STRONG
            )
            setPadding(UiHelpers.dp(this@MainActivity, 9), UiHelpers.dp(this@MainActivity, 6), UiHelpers.dp(this@MainActivity, 9), UiHelpers.dp(this@MainActivity, 6))
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            ).apply { setMargins(0, 0, UiHelpers.dp(this@MainActivity, 6), 0) }
            setOnClickListener {
                UiHelpers.toggleTheme(this@MainActivity)
                recreate()
            }
        }
        val modeSwitch = TextView(this).apply {
            val darkOn = UiHelpers.IS_DARK_MODE
            text = if (darkOn) "☀" else "☾"
            contentDescription = if (darkOn) "Switch to Light mode" else "Switch to Dark mode"
            setTextColor(Color.parseColor(UiHelpers.COLOR_TEXT))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
            gravity = Gravity.CENTER
            background = UiHelpers.roundedBg(
                fillHex = UiHelpers.COLOR_SURFACE,
                radiusDp = UiHelpers.btnRadiusDp(),
                context = this@MainActivity,
                strokeHex = if (UiHelpers.IS_NOTHING_THEME) UiHelpers.COLOR_BORDER_STRONG else UiHelpers.COLOR_BORDER
            )
            val sizePx = UiHelpers.dp(this@MainActivity, 30)
            layoutParams = LinearLayout.LayoutParams(sizePx, sizePx)
            setOnClickListener {
                UiHelpers.toggleMode(this@MainActivity)
                recreate()
            }
        }
        val tvReceiverBtn = TextView(this).apply {
            text = "TV"
            contentDescription = "TV Receiver Mode"
            isFocusable = true
            isClickable = true
            setTextColor(Color.parseColor(UiHelpers.COLOR_TEXT))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 10f)
            setTypeface(UiHelpers.monoTypeface(), Typeface.BOLD)
            background = UiHelpers.focusableBg(
                fillHex = UiHelpers.COLOR_SURFACE,
                radiusDp = UiHelpers.btnRadiusDp(),
                context = this@MainActivity,
                strokeHex = UiHelpers.COLOR_BORDER_STRONG
            )
            setPadding(UiHelpers.dp(this@MainActivity, 9), UiHelpers.dp(this@MainActivity, 6), UiHelpers.dp(this@MainActivity, 9), UiHelpers.dp(this@MainActivity, 6))
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            ).apply { setMargins(0, 0, UiHelpers.dp(this@MainActivity, 6), 0) }
            setOnClickListener { showTvReceiverDialog() }
        }
        header.addView(UiHelpers.brandLogoMark(this, 24))
        header.addView(brandText)
        header.addView(tvReceiverBtn)
        header.addView(themeSwitch)
        header.addView(modeSwitch)

        contentHost = FrameLayout(this).apply {
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                0,
                1f
            )
        }

        homeSwipe = buildHomeTab()
        discoverRoot = buildDiscoverTab()
        animeRoot = buildAnimeTab()
        searchRoot = buildSearchTab()
        libraryScroll = buildLibraryTab()

        contentHost.addView(homeSwipe)
        contentHost.addView(discoverRoot)
        contentHost.addView(animeRoot)
        contentHost.addView(searchRoot)
        contentHost.addView(libraryScroll)

        bottomNav = BottomNavigationView(this).apply {
            elevation = 0f
            setBackgroundColor(Color.parseColor(UiHelpers.COLOR_BG))
            val navTint = ColorStateList(
                arrayOf(intArrayOf(android.R.attr.state_checked), intArrayOf()),
                intArrayOf(Color.parseColor(UiHelpers.COLOR_ACCENT), Color.parseColor(UiHelpers.COLOR_TEXT_MUTED))
            )
            itemIconTintList = navTint
            itemTextColor = navTint
            itemActiveIndicatorColor = ColorStateList.valueOf(Color.parseColor(UiHelpers.COLOR_ACCENT_TINT))
            labelVisibilityMode = NavigationBarView.LABEL_VISIBILITY_LABELED
            menu.add(0, TAB_HOME, 0, "Home").setIcon(R.drawable.ic_nav_home)
            menu.add(0, TAB_DISCOVER, 1, "Discover").setIcon(R.drawable.ic_nav_discover)
            menu.add(0, TAB_ANIME, 2, "Anime").setIcon(R.drawable.ic_nav_anime)
            menu.add(0, TAB_SEARCH, 3, "Search").setIcon(R.drawable.ic_nav_search)
            menu.add(0, TAB_LIBRARY, 4, "Library").setIcon(R.drawable.ic_nav_library)
            setOnItemSelectedListener { item ->
                showTab(item.itemId)
                true
            }
            selectedItemId = currentTabId
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            )
        }

        val bottomDivider = UiHelpers.dottedDivider(this)
        root.addView(header)
        root.addView(UiHelpers.dottedDivider(this))
        root.addView(contentHost)
        root.addView(bottomDivider)
        root.addView(bottomNav)

        // Apply system bar insets ONCE (prevents BottomNavigationView double-padding gap on phones)
        ViewCompat.setOnApplyWindowInsetsListener(root) { v, insets ->
            val bars = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
            )
            val ime = insets.getInsets(WindowInsetsCompat.Type.ime())
            val imeVisible = ime.bottom > bars.bottom
            v.setPadding(bars.left, bars.top, bars.right, 0)
            if (imeVisible) {
                bottomNav.visibility = View.GONE
                bottomDivider.visibility = View.GONE
                contentHost.setPadding(0, 0, 0, ime.bottom)
            } else {
                bottomNav.visibility = View.VISIBLE
                bottomDivider.visibility = View.VISIBLE
                contentHost.setPadding(0, 0, 0, 0)
                bottomNav.setPadding(0, 0, 0, bars.bottom)
            }
            WindowInsetsCompat.CONSUMED
        }

        setContentView(root)
        ViewCompat.requestApplyInsets(root)

        showTab(currentTabId)
        loadHomeData(forceRefresh = false)
        loadDiscoverData(forceRefresh = false)
        loadAnimeData(forceRefresh = false)
    }

    override fun onResume() {
        super.onResume()
        refreshLibraryAndContinue()
        startHeroAutoAdvance()
        scheduleDownloadPollingIfNeeded()
    }

    override fun onPause() {
        uiHandler.removeCallbacks(heroAutoRunnable)
        uiHandler.removeCallbacks(downloadPollRunnable)
        super.onPause()
    }

    override fun onDestroy() {
        uiHandler.removeCallbacksAndMessages(null)
        super.onDestroy()
    }

    private fun startHeroAutoAdvance() {
        uiHandler.removeCallbacks(heroAutoRunnable)
        if (heroSlides.size > 1 && currentTabId == TAB_HOME) {
            uiHandler.postDelayed(heroAutoRunnable, 6000L)
        }
    }

    private fun scheduleDownloadPollingIfNeeded() {
        uiHandler.removeCallbacks(downloadPollRunnable)
        if (currentTabId == TAB_LIBRARY) {
            val hasActive = UiHelpers.queryDeviceDownloads(this).any { it.isActive }
            if (hasActive) {
                uiHandler.postDelayed(downloadPollRunnable, 2000L)
            }
        }
    }

    private fun showTab(tabId: Int) {
        currentTabId = tabId
        homeSwipe.visibility = if (tabId == TAB_HOME) View.VISIBLE else View.GONE
        discoverRoot.visibility = if (tabId == TAB_DISCOVER) View.VISIBLE else View.GONE
        animeRoot.visibility = if (tabId == TAB_ANIME) View.VISIBLE else View.GONE
        searchRoot.visibility = if (tabId == TAB_SEARCH) View.VISIBLE else View.GONE
        libraryScroll.visibility = if (tabId == TAB_LIBRARY) View.VISIBLE else View.GONE
        if (tabId == TAB_LIBRARY || tabId == TAB_HOME) {
            refreshLibraryAndContinue()
        }
        if (tabId == TAB_HOME) startHeroAutoAdvance() else uiHandler.removeCallbacks(heroAutoRunnable)
        scheduleDownloadPollingIfNeeded()
    }

    private fun openPlayer(item: MediaItem) {
        userStore.recordHistory(item)
        val intent = Intent(this, PlayerActivity::class.java).apply {
            putExtra("media_json", item.toJson().toString())
        }
        startActivity(intent)
    }

    // ==================== HOME TAB ====================

    private fun buildHomeTab(): SwipeRefreshLayout {
        val swipe = SwipeRefreshLayout(this).apply {
            setColorSchemeColors(Color.parseColor(UiHelpers.COLOR_ACCENT))
            setProgressBackgroundColorSchemeColor(Color.parseColor(UiHelpers.COLOR_SURFACE))
            setOnRefreshListener { loadHomeData(forceRefresh = true) }
        }

        val scroll = ScrollView(this)
        val body = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(0, 0, 0, UiHelpers.dp(this@MainActivity, 24))
        }

        // Hero Spotlight 4-Poster Carousel Card (skeleton until live/cached data loads — no Interstellar flash)
        val heroFrame = FrameLayout(this).apply {
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                UiHelpers.dp(this@MainActivity, 320)
            ).apply {
                setMargins(UiHelpers.dp(this@MainActivity, 14), UiHelpers.dp(this@MainActivity, 8), UiHelpers.dp(this@MainActivity, 14), UiHelpers.dp(this@MainActivity, 10))
            }
            background = UiHelpers.roundedBg(
                UiHelpers.COLOR_SURFACE,
                UiHelpers.heroRadiusDp(),
                this@MainActivity,
                if (UiHelpers.IS_NOTHING_THEME) UiHelpers.COLOR_BORDER_STRONG else UiHelpers.COLOR_BORDER
            )
            clipToOutline = true
        }

        heroBackdrop = ImageView(this).apply {
            scaleType = ImageView.ScaleType.CENTER_CROP
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        }

        val heroScrim = View(this).apply {
            background = android.graphics.drawable.GradientDrawable(
                android.graphics.drawable.GradientDrawable.Orientation.TOP_BOTTOM,
                intArrayOf(Color.parseColor("#33070709"), Color.parseColor("#F0070709"))
            )
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        }

        // Loading Skeleton Layer (shown until live/cached hero slides arrive)
        heroSkeletonLayer = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.BOTTOM
            setPadding(UiHelpers.dp(this@MainActivity, 16), UiHelpers.dp(this@MainActivity, 16), UiHelpers.dp(this@MainActivity, 16), UiHelpers.dp(this@MainActivity, 18))
            setBackgroundColor(Color.parseColor(UiHelpers.COLOR_SURFACE_ALT))
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
            fun skelBar(widthDp: Int, heightDp: Int, bottomMarginDp: Int, colorHex: String = UiHelpers.COLOR_BORDER): View =
                View(this@MainActivity).apply {
                    background = UiHelpers.roundedBg(colorHex, 4, this@MainActivity)
                    layoutParams = LinearLayout.LayoutParams(
                        if (widthDp <= 0) LinearLayout.LayoutParams.MATCH_PARENT else UiHelpers.dp(this@MainActivity, widthDp),
                        UiHelpers.dp(this@MainActivity, heightDp)
                    ).apply { setMargins(0, 0, 0, UiHelpers.dp(this@MainActivity, bottomMarginDp)) }
                }
            addView(skelBar(110, 12, 10))
            addView(skelBar(220, 26, 10))
            addView(skelBar(0, 12, 6))
            addView(skelBar(180, 12, 16))
            val btnRow = LinearLayout(this@MainActivity).apply { orientation = LinearLayout.HORIZONTAL }
            btnRow.addView(View(this@MainActivity).apply {
                background = UiHelpers.roundedBg(UiHelpers.COLOR_ACCENT_TINT, UiHelpers.btnRadiusDp(), this@MainActivity)
                layoutParams = LinearLayout.LayoutParams(UiHelpers.dp(this@MainActivity, 122), UiHelpers.dp(this@MainActivity, 38)).apply {
                    setMargins(0, 0, UiHelpers.dp(this@MainActivity, 10), 0)
                }
            })
            btnRow.addView(View(this@MainActivity).apply {
                background = UiHelpers.roundedBg(UiHelpers.COLOR_BORDER, UiHelpers.btnRadiusDp(), this@MainActivity)
                layoutParams = LinearLayout.LayoutParams(UiHelpers.dp(this@MainActivity, 114), UiHelpers.dp(this@MainActivity, 38))
            })
            addView(btnRow)
        }

        heroContentLayer = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            visibility = View.GONE
            setPadding(UiHelpers.dp(this@MainActivity, 16), UiHelpers.dp(this@MainActivity, 16), UiHelpers.dp(this@MainActivity, 16), UiHelpers.dp(this@MainActivity, 16))
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.WRAP_CONTENT,
                Gravity.BOTTOM
            )
        }

        heroLabel = TextView(this).apply {
            setTextColor(Color.parseColor(UiHelpers.COLOR_ACCENT))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 10.5f)
            setTypeface(UiHelpers.monoTypeface(), Typeface.BOLD)
            letterSpacing = 0.08f
            setPadding(0, 0, 0, UiHelpers.dp(this@MainActivity, 2))
        }
        heroMeta = TextView(this).apply {
            setTextColor(Color.parseColor("#E4E4E7"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 11.5f)
            setTypeface(UiHelpers.monoTypeface(), Typeface.NORMAL)
        }
        heroTitle = TextView(this).apply {
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, if (UiHelpers.IS_NOTHING_THEME) 23f else 22f)
            UiHelpers.markDotHeading(this, bold = true)
            letterSpacing = if (UiHelpers.IS_NOTHING_THEME) 0.04f else 0f
            maxLines = 2
            ellipsize = TextUtils.TruncateAt.END
            setPadding(0, UiHelpers.dp(this@MainActivity, 4), 0, UiHelpers.dp(this@MainActivity, 4))
        }
        heroSynopsis = TextView(this).apply {
            setTextColor(Color.parseColor("#D4D4D8"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
            maxLines = 2
            ellipsize = TextUtils.TruncateAt.END
        }

        val heroBtns = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            setPadding(0, UiHelpers.dp(this@MainActivity, 12), 0, 0)
        }
        val watchBtn = Button(this).apply {
            text = if (UiHelpers.IS_NOTHING_THEME) "▶ WATCH NOW" else "▶ Watch Now"
            isAllCaps = false
            setTextColor(Color.WHITE)
            setTypeface(UiHelpers.monoTypeface(), Typeface.BOLD)
            textSize = if (UiHelpers.IS_NOTHING_THEME) 11.5f else 13f
            background = UiHelpers.roundedBg(UiHelpers.COLOR_ACCENT, UiHelpers.btnRadiusDp(), this@MainActivity)
            setPadding(UiHelpers.dp(this@MainActivity, 16), 0, UiHelpers.dp(this@MainActivity, 16), 0)
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, UiHelpers.dp(this@MainActivity, 40)).apply {
                setMargins(0, 0, UiHelpers.dp(this@MainActivity, 10), 0)
            }
            setOnClickListener { heroItem?.let(::openPlayer) }
        }
        heroSaveBtn = Button(this).apply {
            text = if (UiHelpers.IS_NOTHING_THEME) "+ WATCHLIST" else "+ Watchlist"
            isAllCaps = false
            setTextColor(Color.WHITE)
            setTypeface(UiHelpers.monoTypeface(), Typeface.BOLD)
            textSize = if (UiHelpers.IS_NOTHING_THEME) 11.5f else 13f
            background = UiHelpers.roundedBg("#CC0A0A0A", UiHelpers.btnRadiusDp(), this@MainActivity, "#66FFFFFF")
            setPadding(UiHelpers.dp(this@MainActivity, 14), 0, UiHelpers.dp(this@MainActivity, 14), 0)
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, UiHelpers.dp(this@MainActivity, 40))
            setOnClickListener {
                val item = heroItem ?: return@setOnClickListener
                userStore.toggleWatchlist(item)
                bindHeroSlide(heroIndex)
                refreshLibraryAndContinue()
            }
        }
        heroBtns.addView(watchBtn)
        heroBtns.addView(heroSaveBtn)

        heroContentLayer.addView(heroLabel)
        heroContentLayer.addView(heroMeta)
        heroContentLayer.addView(heroTitle)
        heroContentLayer.addView(heroSynopsis)
        heroContentLayer.addView(heroBtns)

        // Prev / Next arrow controls overlaid cleanly on top corners of hero
        fun makeArrowBtn(label: String, gravityFlag: Int, delta: Int): TextView = TextView(this).apply {
            text = label
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 16f)
            gravity = Gravity.CENTER
            visibility = View.GONE
            background = UiHelpers.roundedBg("#99000000", UiHelpers.btnRadiusDp(), this@MainActivity, "#4DFFFFFF")
            val sz = UiHelpers.dp(this@MainActivity, 32)
            layoutParams = FrameLayout.LayoutParams(sz, sz, gravityFlag).apply {
                setMargins(UiHelpers.dp(this@MainActivity, 10), UiHelpers.dp(this@MainActivity, 10), UiHelpers.dp(this@MainActivity, 10), 0)
            }
            setOnClickListener {
                if (heroSlides.size > 1) {
                    heroIndex = (heroIndex + delta + heroSlides.size) % heroSlides.size
                    bindHeroSlide(heroIndex)
                    startHeroAutoAdvance()
                }
            }
        }
        heroPrevBtn = makeArrowBtn("‹", Gravity.TOP or Gravity.END, -1).apply {
            (layoutParams as FrameLayout.LayoutParams).setMargins(0, UiHelpers.dp(this@MainActivity, 10), UiHelpers.dp(this@MainActivity, 48), 0)
        }
        heroNextBtn = makeArrowBtn("›", Gravity.TOP or Gravity.END, 1)

        // Horizontal swipe gesture on hero card (does not interfere with vertical scrolling)
        val touchSlop = ViewConfiguration.get(this).scaledTouchSlop
        var startX = 0f
        var startY = 0f
        heroFrame.setOnTouchListener { v, ev ->
            when (ev.actionMasked) {
                MotionEvent.ACTION_DOWN -> {
                    startX = ev.x
                    startY = ev.y
                    uiHandler.removeCallbacks(heroAutoRunnable)
                    true
                }
                MotionEvent.ACTION_MOVE -> {
                    val dx = ev.x - startX
                    val dy = ev.y - startY
                    if (abs(dx) > touchSlop && abs(dx) > abs(dy) * 1.2f) {
                        v.parent?.requestDisallowInterceptTouchEvent(true)
                    }
                    true
                }
                MotionEvent.ACTION_UP -> {
                    v.parent?.requestDisallowInterceptTouchEvent(false)
                    val dx = ev.x - startX
                    val dy = ev.y - startY
                    if (heroSlides.size > 1 && abs(dx) > touchSlop * 2 && abs(dx) > abs(dy) * 1.4f) {
                        heroIndex = if (dx < 0) (heroIndex + 1) % heroSlides.size else (heroIndex - 1 + heroSlides.size) % heroSlides.size
                        bindHeroSlide(heroIndex)
                    } else if (abs(dx) < touchSlop && abs(dy) < touchSlop) {
                        v.performClick()
                    }
                    startHeroAutoAdvance()
                    true
                }
                MotionEvent.ACTION_CANCEL -> {
                    v.parent?.requestDisallowInterceptTouchEvent(false)
                    startHeroAutoAdvance()
                    false
                }
                else -> false
            }
        }

        heroFrame.addView(heroBackdrop)
        heroFrame.addView(heroScrim)
        heroFrame.addView(heroContentLayer)
        heroFrame.addView(heroSkeletonLayer)
        heroFrame.addView(heroPrevBtn)
        heroFrame.addView(heroNextBtn)
        body.addView(heroFrame)

        // Slide indicator bar row below hero
        heroDotsRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_HORIZONTAL
            setPadding(0, 0, 0, UiHelpers.dp(this@MainActivity, 14))
        }
        body.addView(heroDotsRow)

        // Carousels
        continueAdapter = MediaAdapter(posterLoader, isHorizontal = true, onClick = ::openPlayer)
        continueSection = createCarouselSection("Continue Watching", continueAdapter)
        body.addView(continueSection)

        trendingMoviesAdapter = MediaAdapter(posterLoader, isHorizontal = true, onClick = ::openPlayer)
        body.addView(createCarouselSection("Trending Movies", trendingMoviesAdapter))

        trendingTvAdapter = MediaAdapter(posterLoader, isHorizontal = true, onClick = ::openPlayer)
        body.addView(createCarouselSection("Trending TV Shows", trendingTvAdapter))

        trendingAnimeAdapter = MediaAdapter(posterLoader, isHorizontal = true, onClick = ::openPlayer)
        body.addView(createCarouselSection("Trending Anime", trendingAnimeAdapter))

        topRatedAdapter = MediaAdapter(posterLoader, isHorizontal = true, onClick = ::openPlayer)
        body.addView(createCarouselSection("Top Rated Worldwide", topRatedAdapter))

        body.addView(
            createSocialLinksCard().apply {
                layoutParams = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT
                ).apply {
                    setMargins(
                        UiHelpers.dp(this@MainActivity, 14),
                        UiHelpers.dp(this@MainActivity, 4),
                        UiHelpers.dp(this@MainActivity, 14),
                        UiHelpers.dp(this@MainActivity, 20)
                    )
                }
            }
        )

        // No Interstellar flash on startup — show hero skeleton until live/cached slides load
        scroll.addView(body)
        swipe.addView(scroll)
        return swipe
    }

    private fun openExternalUrl(url: String) {
        runCatching {
            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
        }.onFailure {
            Toast.makeText(this, "Could not open link", Toast.LENGTH_SHORT).show()
        }
    }

    private fun createSocialLinksCard(): LinearLayout {
        val row = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
            setPadding(0, UiHelpers.dp(this@MainActivity, 6), 0, UiHelpers.dp(this@MainActivity, 6))
        }

        fun iconButton(contentDesc: String, url: String, marginRightDp: Int, drawIcon: (Canvas, Float, Float, Int) -> Unit): FrameLayout {
            val sizePx = UiHelpers.dp(this@MainActivity, 44)
            val tint = Color.parseColor(UiHelpers.COLOR_TEXT)
            val iconView = object : View(this@MainActivity) {
                override fun onDraw(canvas: Canvas) {
                    super.onDraw(canvas)
                    drawIcon(canvas, width.toFloat(), height.toFloat(), tint)
                }
            }.apply {
                val inner = UiHelpers.dp(this@MainActivity, 20)
                layoutParams = FrameLayout.LayoutParams(inner, inner, Gravity.CENTER)
            }
            return FrameLayout(this).apply {
                contentDescription = contentDesc
                isClickable = true
                isFocusable = true
                background = UiHelpers.roundedBg(
                    fillHex = UiHelpers.COLOR_SURFACE,
                    radiusDp = if (UiHelpers.IS_NOTHING_THEME) 4 else 10,
                    context = this@MainActivity,
                    strokeHex = UiHelpers.COLOR_BORDER
                )
                layoutParams = LinearLayout.LayoutParams(sizePx, sizePx).apply {
                    setMargins(0, 0, UiHelpers.dp(this@MainActivity, marginRightDp), 0)
                }
                addView(iconView)
                setOnClickListener { openExternalUrl(url) }
            }
        }

        val instagramBtn = iconButton("Instagram", "https://instagram.com/thamapra", 12) { canvas, w, h, tint ->
            val stroke = w * 0.085f
            val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                color = tint
                style = Paint.Style.STROKE
                strokeWidth = stroke
                strokeCap = Paint.Cap.ROUND
                strokeJoin = Paint.Join.ROUND
            }
            val inset = stroke * 0.9f
            canvas.drawRoundRect(RectF(inset, inset, w - inset, h - inset), w * 0.24f, h * 0.24f, paint)
            canvas.drawCircle(w * 0.5f, h * 0.5f, w * 0.19f, paint)
            paint.style = Paint.Style.FILL
            canvas.drawCircle(w * 0.74f, h * 0.26f, w * 0.06f, paint)
        }

        val githubPath: Path? = runCatching {
            PathParser.createPathFromPathData(
                "M 12 0 C 5.37 0 0 5.37 0 12 c 0 5.31 3.435 9.795 8.205 11.385 c 0.6 0.105 0.825 -0.255 0.825 -0.57 c 0 -0.285 -0.015 -1.23 -0.015 -2.235 c -3.015 0.555 -3.795 -0.735 -4.035 -1.41 c -0.135 -0.345 -0.72 -1.41 -1.23 -1.695 c -0.42 -0.225 -1.02 -0.78 -0.015 -0.795 c 0.945 -0.015 1.62 0.87 1.845 1.23 c 1.08 1.815 2.805 1.305 3.495 0.99 c 0.105 -0.78 0.42 -1.305 0.765 -1.605 c -2.67 -0.3 -5.46 -1.335 -5.46 -5.925 c 0 -1.305 0.465 -2.385 1.23 -3.225 c -0.12 -0.3 -0.54 -1.53 0.12 -3.18 c 0 0 1.005 -0.315 3.3 1.23 c 0.96 -0.27 1.98 -0.405 3 -0.405 s 2.04 0.135 3 0.405 c 2.295 -1.56 3.3 -1.23 3.3 -1.23 c 0.66 1.65 0.24 2.88 0.12 3.18 c 0.765 0.84 1.23 1.905 1.23 3.225 c 0 4.605 -2.805 5.625 -5.475 5.925 c 0.435 0.375 0.81 1.095 0.81 2.22 c 0 1.605 -0.015 2.895 -0.015 3.3 c 0 0.315 0.225 0.69 0.825 0.57 A 12.02 12.02 0 0 0 24 12 c 0 -6.63 -5.37 -12 -12 -12 z"
            )
        }.getOrNull()

        val githubBtn = iconButton("GitHub", "https://github.com/Prathamapra", 0) { canvas, w, h, tint ->
            val src = githubPath ?: return@iconButton
            val scaled = Path(src)
            val matrix = Matrix()
            matrix.setScale(w / 24f, h / 24f)
            scaled.transform(matrix)
            val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                color = tint
                style = Paint.Style.FILL
            }
            canvas.drawPath(scaled, paint)
        }

        row.addView(instagramBtn)
        row.addView(githubBtn)
        return row
    }

    private fun createCarouselSection(title: String, adapter: MediaAdapter): LinearLayout {
        val section = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(UiHelpers.dp(this@MainActivity, 14), 0, 0, UiHelpers.dp(this@MainActivity, 18))
        }
        val heading = TextView(this).apply {
            if (UiHelpers.IS_NOTHING_THEME) {
                val label = "●  \${title.uppercase(Locale.US)}"
                text = android.text.SpannableString(label).apply {
                    setSpan(
                        android.text.style.ForegroundColorSpan(Color.parseColor(UiHelpers.COLOR_ACCENT)),
                        0,
                        1,
                        android.text.Spanned.SPAN_EXCLUSIVE_EXCLUSIVE
                    )
                }
            } else {
                text = title
            }
            setTextColor(Color.parseColor(UiHelpers.COLOR_TEXT))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, if (UiHelpers.IS_NOTHING_THEME) 14f else 16.5f)
            UiHelpers.markDotHeading(this, bold = true)
            letterSpacing = if (UiHelpers.IS_NOTHING_THEME) 0.08f else 0f
            setPadding(0, 0, UiHelpers.dp(this@MainActivity, 14), UiHelpers.dp(this@MainActivity, 10))
        }
        val rv = RecyclerView(this).apply {
            layoutManager = LinearLayoutManager(this@MainActivity, LinearLayoutManager.HORIZONTAL, false)
            this.adapter = adapter
            clipToPadding = false
            setPadding(0, 0, UiHelpers.dp(this@MainActivity, 14), 0)
            isNestedScrollingEnabled = false
        }
        section.addView(heading)
        section.addView(rv)
        return section
    }

    private fun bindHeroSlide(index: Int) {
        if (heroSlides.isEmpty()) {
            heroSkeletonLayer.visibility = View.VISIBLE
            heroContentLayer.visibility = View.GONE
            heroPrevBtn.visibility = View.GONE
            heroNextBtn.visibility = View.GONE
            heroDotsRow.removeAllViews()
            return
        }
        val safeIdx = ((index % heroSlides.size) + heroSlides.size) % heroSlides.size
        heroIndex = safeIdx
        val item = heroSlides[safeIdx]
        heroItem = item
        heroSkeletonLayer.visibility = View.GONE
        heroContentLayer.visibility = View.VISIBLE
        val showNav = heroSlides.size > 1
        heroPrevBtn.visibility = if (showNav) View.VISIBLE else View.GONE
        heroNextBtn.visibility = if (showNav) View.VISIBLE else View.GONE

        heroLabel.text = UiHelpers.formatHeading("Trending #\${safeIdx + 1} Worldwide")
        heroTitle.text = item.title
        val parts = listOfNotNull(
            item.year?.toString(),
            item.genres.take(2).joinToString(", ").takeIf { it.isNotEmpty() },
            item.rating?.let { String.format(Locale.US, "★ %.1f", it) }
        )
        heroMeta.text = parts.joinToString(" · ")
        heroSynopsis.text = item.synopsis ?: "Stream ad-free across 7 servers or download directly to your phone."
        val saved = userStore.isSaved(item.imdbId)
        heroSaveBtn.text = if (UiHelpers.IS_NOTHING_THEME) {
            if (saved) "✓ SAVED" else "+ WATCHLIST"
        } else {
            if (saved) "✓ Saved" else "+ Watchlist"
        }
        val fallback = "https://images.metahub.space/background/medium/\${item.imdbId}/img"
        posterLoader.load(item.backdropUrl ?: item.posterUrl, fallback, heroBackdrop)

        heroDotsRow.removeAllViews()
        if (showNav) {
            heroSlides.forEachIndexed { idx, _ ->
                val active = idx == safeIdx
                val dot = View(this).apply {
                    background = UiHelpers.roundedBg(
                        fillHex = if (active) UiHelpers.COLOR_ACCENT else UiHelpers.COLOR_BORDER_STRONG,
                        radiusDp = 2,
                        context = this@MainActivity
                    )
                    layoutParams = LinearLayout.LayoutParams(
                        UiHelpers.dp(this@MainActivity, if (active) 26 else 10),
                        UiHelpers.dp(this@MainActivity, 4)
                    ).apply {
                        setMargins(UiHelpers.dp(this@MainActivity, 3), 0, UiHelpers.dp(this@MainActivity, 3), 0)
                    }
                    setOnClickListener {
                        heroIndex = idx
                        bindHeroSlide(idx)
                        startHeroAutoAdvance()
                    }
                }
                heroDotsRow.addView(dot)
            }
        }
    }

    private fun loadHomeData(forceRefresh: Boolean) {
        repo.runAsync({
            val movies = repo.fetchLiveCatalog("trending", "movie", forceRefresh)
            val tv = repo.fetchLiveCatalog("trending", "tv", forceRefresh)
            val anime = repo.fetchAnimeCatalog("trending", null, null, 20, forceRefresh)
            val top = repo.fetchLiveCatalog("top_rated", "movie", forceRefresh)
            listOf(movies, tv, anime, top)
        }) { bundles ->
            val movies = bundles[0]
            val tv = bundles[1]
            val anime = bundles[2]
            val top = bundles[3]
            val featuredPool = if (movies.isNotEmpty()) movies else CuratedCatalog.SEED_MOVIES
            heroSlides = featuredPool
                .filter { !it.backdropUrl.isNullOrBlank() || !it.posterUrl.isNullOrBlank() }
                .distinctBy { it.imdbId.lowercase(Locale.US) }
                .take(4)
            heroIndex = 0
            bindHeroSlide(0)
            startHeroAutoAdvance()

            trendingMoviesAdapter.submitList((if (movies.isNotEmpty()) movies else CuratedCatalog.SEED_MOVIES).take(15))
            trendingTvAdapter.submitList((if (tv.isNotEmpty()) tv else CuratedCatalog.SEED_TV_SHOWS).take(15))
            trendingAnimeAdapter.submitList((if (anime.isNotEmpty()) anime else CuratedCatalog.SEED_ANIME).take(15))
            topRatedAdapter.submitList((if (top.isNotEmpty()) top else CuratedCatalog.SEED_MOVIES).take(15))
            homeSwipe.isRefreshing = false
        }
    }

    // ==================== DISCOVER TAB (Full Website Parity) ====================

    private fun buildDiscoverTab(): LinearLayout {
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(UiHelpers.dp(this@MainActivity, 14), UiHelpers.dp(this@MainActivity, 8), UiHelpers.dp(this@MainActivity, 14), 0)
        }
        val titleRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(0, 0, 0, UiHelpers.dp(this@MainActivity, 8))
        }
        val discoverTitle = TextView(this).apply {
            text = UiHelpers.formatHeading("Discover Movies & TV")
            setTextColor(Color.parseColor(UiHelpers.COLOR_TEXT))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, if (UiHelpers.IS_NOTHING_THEME) 16f else 17f)
            UiHelpers.markDotHeading(this, bold = true)
            letterSpacing = if (UiHelpers.IS_NOTHING_THEME) 0.05f else 0f
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
        }
        discoverResetBtn = TextView(this).apply {
            text = UiHelpers.formatHeading("Reset")
            setTextColor(Color.parseColor(UiHelpers.COLOR_ACCENT))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 11.5f)
            setTypeface(UiHelpers.monoTypeface(), Typeface.BOLD)
            setPadding(UiHelpers.dp(this@MainActivity, 8), UiHelpers.dp(this@MainActivity, 4), UiHelpers.dp(this@MainActivity, 4), UiHelpers.dp(this@MainActivity, 4))
            visibility = View.GONE
            setOnClickListener { resetDiscoverFilters() }
        }
        titleRow.addView(discoverTitle)
        titleRow.addView(discoverResetBtn)

        discoverFiltersContainer = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
        }
        discoverStatusText = TextView(this).apply {
            setTextColor(Color.parseColor(UiHelpers.COLOR_TEXT_MUTED))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 11.5f)
            setTypeface(UiHelpers.monoTypeface(), Typeface.NORMAL)
            setPadding(0, UiHelpers.dp(this@MainActivity, 4), 0, UiHelpers.dp(this@MainActivity, 6))
        }
        discoverProgress = ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply {
            isIndeterminate = true
            visibility = View.GONE
            progressTintList = ColorStateList.valueOf(Color.parseColor(UiHelpers.COLOR_ACCENT))
        }
        discoverAdapter = MediaAdapter(posterLoader, isHorizontal = false, onClick = ::openPlayer)
        val rv = RecyclerView(this).apply {
            layoutManager = GridLayoutManager(this@MainActivity, 3)
            adapter = discoverAdapter
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f)
        }

        discoverEmptyView = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            visibility = View.GONE
            background = UiHelpers.roundedBg(UiHelpers.COLOR_SURFACE, UiHelpers.cardRadiusDp(), this@MainActivity, UiHelpers.COLOR_BORDER)
            setPadding(UiHelpers.dp(this@MainActivity, 20), UiHelpers.dp(this@MainActivity, 24), UiHelpers.dp(this@MainActivity, 20), UiHelpers.dp(this@MainActivity, 24))
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply {
                setMargins(0, UiHelpers.dp(this@MainActivity, 14), 0, 0)
            }
            addView(TextView(this@MainActivity).apply {
                text = UiHelpers.formatHeading("No titles match these filters")
                setTextColor(Color.parseColor(UiHelpers.COLOR_TEXT))
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
                UiHelpers.markDotHeading(this, bold = true)
                gravity = Gravity.CENTER
            })
            addView(TextView(this@MainActivity).apply {
                text = "Try switching media type or clearing genre, language, region, or era filters."
                setTextColor(Color.parseColor(UiHelpers.COLOR_TEXT_MUTED))
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
                gravity = Gravity.CENTER
                setPadding(0, UiHelpers.dp(this@MainActivity, 6), 0, UiHelpers.dp(this@MainActivity, 14))
            })
            addView(Button(this@MainActivity).apply {
                text = UiHelpers.formatHeading("Reset Filters")
                isAllCaps = false
                setTextColor(Color.WHITE)
                setTypeface(UiHelpers.monoTypeface(), Typeface.BOLD)
                textSize = 12f
                background = UiHelpers.roundedBg(UiHelpers.COLOR_ACCENT, UiHelpers.btnRadiusDp(), this@MainActivity)
                setPadding(UiHelpers.dp(this@MainActivity, 16), 0, UiHelpers.dp(this@MainActivity, 16), 0)
                setOnClickListener { resetDiscoverFilters() }
            })
        }

        root.addView(titleRow)
        root.addView(discoverFiltersContainer)
        root.addView(discoverProgress)
        root.addView(discoverStatusText)
        root.addView(discoverEmptyView)
        root.addView(rv)
        renderDiscoverChips()
        return root
    }

    private fun resetDiscoverFilters() {
        discoverType = "all"
        discoverFeed = "all"
        discoverGenre = "All"
        discoverLang = "All Languages"
        discoverRegion = "all"
        discoverEra = "all"
        discoverSort = "popular"
        discoverRegionalItems = emptyList()
        renderDiscoverChips()
        loadDiscoverData(false)
    }

    private fun renderDiscoverChips() {
        discoverFiltersContainer.removeAllViews()
        val hasActive = discoverType != "all" || discoverFeed != "all" || discoverGenre != "All" ||
            discoverLang != "All Languages" || discoverRegion != "all" || discoverEra != "all" || discoverSort != "popular"
        discoverResetBtn.visibility = if (hasActive) View.VISIBLE else View.GONE

        // Row 1: Media Type + Feed
        val row1 = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        listOf("all" to "All", "movie" to "Movies", "tv" to "TV Shows").forEach { (id, label) ->
            row1.addView(UiHelpers.makeChipButton(this, label, discoverType == id) {
                discoverType = id
                renderDiscoverChips()
                loadDiscoverData(false)
            })
        }
        listOf(
            "all" to "All & Curated",
            "trending" to "Trending",
            "new_releases" to "New Releases",
            "top_rated" to "Top Rated"
        ).forEach { (id, label) ->
            row1.addView(UiHelpers.makeChipButton(this, label, discoverFeed == id) {
                discoverFeed = id
                renderDiscoverChips()
                loadDiscoverData(false)
            })
        }
        discoverFiltersContainer.addView(HorizontalScrollView(this).apply {
            isHorizontalScrollBarEnabled = false
            setPadding(0, 0, 0, UiHelpers.dp(this@MainActivity, 7))
            addView(row1)
        })

        // Row 2: Genres
        val row2 = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        listOf("All", "Sci-Fi", "Thriller", "Drama", "Action", "Mystery", "Crime", "Adventure", "Animation", "Horror", "Classic").forEach { genre ->
            row2.addView(UiHelpers.makeChipButton(this, genre, discoverGenre == genre) {
                discoverGenre = genre
                renderDiscoverChips()
                applyDiscoverFiltersAndSort()
            })
        }
        discoverFiltersContainer.addView(HorizontalScrollView(this).apply {
            isHorizontalScrollBarEnabled = false
            setPadding(0, 0, 0, UiHelpers.dp(this@MainActivity, 7))
            addView(row2)
        })

        // Row 3: Languages
        val row3 = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        listOf("All Languages", "English", "Hindi", "Tamil", "Telugu", "Malayalam", "Kannada", "Korean", "Japanese", "Spanish", "French", "German", "Italian", "Portuguese", "Mandarin", "Cantonese").forEach { lang ->
            row3.addView(UiHelpers.makeChipButton(this, lang, discoverLang == lang) {
                discoverLang = lang
                renderDiscoverChips()
                loadDiscoverData(false)
            })
        }
        discoverFiltersContainer.addView(HorizontalScrollView(this).apply {
            isHorizontalScrollBarEnabled = false
            setPadding(0, 0, 0, UiHelpers.dp(this@MainActivity, 7))
            addView(row3)
        })

        // Row 4: Regions
        val row4 = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        listOf(
            "all" to "All Regions",
            "south-asia" to "South Asia (India)",
            "east-asia" to "East Asia",
            "europe" to "Europe",
            "north-america" to "North America",
            "latin-america" to "Latin America",
            "oceania" to "Oceania"
        ).forEach { (id, label) ->
            row4.addView(UiHelpers.makeChipButton(this, label, discoverRegion == id) {
                discoverRegion = id
                renderDiscoverChips()
                loadDiscoverData(false)
            })
        }
        discoverFiltersContainer.addView(HorizontalScrollView(this).apply {
            isHorizontalScrollBarEnabled = false
            setPadding(0, 0, 0, UiHelpers.dp(this@MainActivity, 7))
            addView(row4)
        })

        // Row 5: Era + Sort
        val row5 = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        listOf(
            "all" to "All Eras",
            "2020s" to "2020s",
            "2010s" to "2010s",
            "2000s" to "2000s",
            "1990s" to "1990s",
            "classic" to "Pre-1990"
        ).forEach { (id, label) ->
            row5.addView(UiHelpers.makeChipButton(this, label, discoverEra == id) {
                discoverEra = id
                renderDiscoverChips()
                applyDiscoverFiltersAndSort()
            })
        }
        discoverFiltersContainer.addView(HorizontalScrollView(this).apply {
            isHorizontalScrollBarEnabled = false
            setPadding(0, 0, 0, UiHelpers.dp(this@MainActivity, 7))
            addView(row5)
        })

        val row6 = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        listOf(
            "popular" to "Sort: Trending",
            "rating" to "Sort: Top Rated",
            "newest" to "Sort: Newest",
            "title" to "Sort: A–Z"
        ).forEach { (id, label) ->
            row6.addView(UiHelpers.makeChipButton(this, label, discoverSort == id) {
                discoverSort = id
                renderDiscoverChips()
                applyDiscoverFiltersAndSort()
            })
        }
        discoverFiltersContainer.addView(HorizontalScrollView(this).apply {
            isHorizontalScrollBarEnabled = false
            setPadding(0, 0, 0, UiHelpers.dp(this@MainActivity, 4))
            addView(row6)
        })
    }

    private fun interleaveUnique(primary: List<MediaItem>, secondary: List<MediaItem>): List<MediaItem> {
        val result = ArrayList<MediaItem>()
        val seen = HashSet<String>()
        val max = maxOf(primary.size, secondary.size)
        for (i in 0 until max) {
            primary.getOrNull(i)?.let {
                if (seen.add(it.imdbId.lowercase(Locale.US))) result.add(it)
            }
            secondary.getOrNull(i)?.let {
                if (seen.add(it.imdbId.lowercase(Locale.US))) result.add(it)
            }
        }
        return result
    }

    private fun matchesRegionGroup(item: MediaItem, regionId: String): Boolean {
        if (regionId.isBlank() || regionId == "all") return true
        val countries = when (regionId) {
            "south-asia" -> setOf("india", "pakistan", "bangladesh", "sri lanka", "south asia")
            "east-asia" -> setOf("south korea", "japan", "china", "hong kong", "taiwan", "east asia")
            "europe" -> setOf("united kingdom", "france", "spain", "germany", "italy", "ireland", "denmark", "sweden", "norway", "poland", "austria", "portugal", "iceland", "europe")
            "north-america" -> setOf("united states", "canada", "mexico", "north america")
            "latin-america" -> setOf("brazil", "argentina", "colombia", "chile", "mexico", "latin america")
            "oceania" -> setOf("australia", "new zealand", "oceania")
            else -> emptySet()
        }
        if (countries.isEmpty()) return true
        return item.regions.any { it.lowercase(Locale.US) in countries }
    }

    private fun applyDiscoverFiltersAndSort() {
        val hasRegional = discoverLang != "All Languages" || discoverRegion != "all"
        val sourcePool: List<MediaItem> = if (discoverFeed != "all" && !hasRegional) {
            val moviesList = discoverMovieFeeds[discoverFeed].orEmpty()
            val showsList = discoverTvFeeds[discoverFeed].orEmpty()
            when (discoverType) {
                "movie" -> if (moviesList.isNotEmpty()) moviesList else CuratedCatalog.SEED_MOVIES
                "tv" -> if (showsList.isNotEmpty()) showsList else CuratedCatalog.SEED_TV_SHOWS
                else -> interleaveUnique(
                    if (moviesList.isNotEmpty()) moviesList else CuratedCatalog.SEED_MOVIES,
                    if (showsList.isNotEmpty()) showsList else CuratedCatalog.SEED_TV_SHOWS
                )
            }
        } else {
            val byId = LinkedHashMap<String, MediaItem>()
            val curatedSeed = when (discoverType) {
                "movie" -> CuratedCatalog.SEED_MOVIES
                "tv" -> CuratedCatalog.SEED_TV_SHOWS
                else -> interleaveUnique(CuratedCatalog.SEED_MOVIES, CuratedCatalog.SEED_TV_SHOWS)
            }
            curatedSeed.forEach { byId.putIfAbsent(it.imdbId.lowercase(Locale.US), it) }
            discoverRegionalItems.forEach { byId.putIfAbsent(it.imdbId.lowercase(Locale.US), it) }
            if (discoverType != "tv") {
                listOf("trending", "new_releases", "top_rated").forEach { f ->
                    discoverMovieFeeds[f].orEmpty().forEach { byId.putIfAbsent(it.imdbId.lowercase(Locale.US), it) }
                }
            }
            if (discoverType != "movie") {
                listOf("trending", "new_releases", "top_rated").forEach { f ->
                    discoverTvFeeds[f].orEmpty().forEach { byId.putIfAbsent(it.imdbId.lowercase(Locale.US), it) }
                }
            }
            byId.values.toList()
        }

        val filtered = sourcePool.filter { item ->
            val itemType = if (item.mediaType == "tv") "tv" else "movie"
            if (discoverType != "all" && itemType != discoverType) return@filter false
            if (discoverGenre != "All" && item.genres.none { it.equals(discoverGenre, ignoreCase = true) }) {
                return@filter false
            }
            if (discoverLang != "All Languages" && item.languages.none { it.equals(discoverLang, ignoreCase = true) }) {
                return@filter false
            }
            if (!matchesRegionGroup(item, discoverRegion)) return@filter false
            val year = item.year ?: 0
            when (discoverEra) {
                "2020s" -> if (year !in 2020..2029) return@filter false
                "2010s" -> if (year !in 2010..2019) return@filter false
                "2000s" -> if (year !in 2000..2009) return@filter false
                "1990s" -> if (year !in 1990..1999) return@filter false
                "classic" -> if (year == 0 || year >= 1990) return@filter false
            }
            true
        }

        val sorted = when (discoverSort) {
            "rating" -> filtered.sortedByDescending { it.rating ?: 0.0 }
            "newest" -> filtered.sortedByDescending { it.year ?: 0 }
            "title" -> filtered.sortedBy { it.title.lowercase(Locale.US) }
            else -> filtered
        }

        discoverAdapter.submitList(sorted)
        discoverEmptyView.visibility = if (sorted.isEmpty()) View.VISIBLE else View.GONE
        discoverStatusText.text = if (sorted.isEmpty()) {
            "0 titles matched"
        } else {
            "\${sorted.size} \${if (sorted.size == 1) "title" else "titles"}"
        }
    }

    private fun loadDiscoverData(forceRefresh: Boolean) {
        discoverProgress.visibility = View.VISIBLE
        discoverStatusText.text = "Updating catalog..."
        val targetFeeds = if (discoverFeed == "all") listOf("trending", "new_releases", "top_rated") else listOf(discoverFeed)
        val wantMovie = discoverType != "tv"
        val wantTv = discoverType != "movie"
        val wantRegional = discoverLang != "All Languages" || discoverRegion != "all"
        val reqLang = if (discoverLang == "All Languages") null else discoverLang
        val reqRegion = if (discoverRegion == "all") null else discoverRegion
        val reqType = discoverType

        repo.runAsync({
            val mOut = HashMap<String, List<MediaItem>>()
            val tOut = HashMap<String, List<MediaItem>>()
            if (wantMovie) {
                targetFeeds.forEach { f ->
                    if (forceRefresh || discoverMovieFeeds[f].isNullOrEmpty()) {
                        mOut[f] = repo.fetchLiveCatalog(f, "movie", forceRefresh)
                    }
                }
            }
            if (wantTv) {
                targetFeeds.forEach { f ->
                    if (forceRefresh || discoverTvFeeds[f].isNullOrEmpty()) {
                        tOut[f] = repo.fetchLiveCatalog(f, "tv", forceRefresh)
                    }
                }
            }
            val regional = if (wantRegional) {
                repo.fetchRegionalCatalog(reqLang, reqRegion, reqType, forceRefresh)
            } else {
                emptyList()
            }
            Triple(mOut, tOut, regional)
        }) { (mOut, tOut, regional) ->
            discoverProgress.visibility = View.GONE
            mOut.forEach { (k, v) -> if (v.isNotEmpty()) discoverMovieFeeds[k] = v }
            tOut.forEach { (k, v) -> if (v.isNotEmpty()) discoverTvFeeds[k] = v }
            discoverRegionalItems = regional
            applyDiscoverFiltersAndSort()
        }
    }

    // ==================== ANIME TAB ====================

    private fun buildAnimeTab(): LinearLayout {
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(UiHelpers.dp(this@MainActivity, 14), UiHelpers.dp(this@MainActivity, 8), UiHelpers.dp(this@MainActivity, 14), 0)
        }
        animeFiltersContainer = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        animeStatusText = TextView(this).apply {
            setTextColor(Color.parseColor(UiHelpers.COLOR_TEXT_MUTED))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
            setPadding(0, UiHelpers.dp(this@MainActivity, 6), 0, UiHelpers.dp(this@MainActivity, 6))
        }
        animeProgress = ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply {
            isIndeterminate = true
            visibility = View.GONE
            progressTintList = ColorStateList.valueOf(Color.parseColor(UiHelpers.COLOR_ACCENT))
        }
        animeAdapter = MediaAdapter(posterLoader, isHorizontal = false, onClick = ::openPlayer)
        val rv = RecyclerView(this).apply {
            layoutManager = GridLayoutManager(this@MainActivity, 3)
            adapter = animeAdapter
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f)
        }
        root.addView(animeFiltersContainer)
        root.addView(animeProgress)
        root.addView(animeStatusText)
        root.addView(rv)
        renderAnimeChips()
        animeAdapter.submitList(CuratedCatalog.SEED_ANIME)
        return root
    }

    private fun renderAnimeChips() {
        animeFiltersContainer.removeAllViews()
        val row1 = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        listOf("trending" to "Trending", "popular" to "Popular", "top_rated" to "Top Rated", "airing" to "Airing Now").forEach { (id, label) ->
            row1.addView(UiHelpers.makeChipButton(this, label, animeFeed == id) {
                animeFeed = id
                renderAnimeChips()
                loadAnimeData(false)
            })
        }
        animeFiltersContainer.addView(HorizontalScrollView(this).apply {
            isHorizontalScrollBarEnabled = false
            setPadding(0, 0, 0, UiHelpers.dp(this@MainActivity, 8))
            addView(row1)
        })

        val row2 = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        listOf("All", "Action", "Adventure", "Comedy", "Drama", "Fantasy", "Horror", "Mystery", "Romance", "Sci-Fi").forEach { g ->
            row2.addView(UiHelpers.makeChipButton(this, g, animeGenre == g) {
                animeGenre = g
                renderAnimeChips()
                loadAnimeData(false)
            })
        }
        animeFiltersContainer.addView(HorizontalScrollView(this).apply {
            isHorizontalScrollBarEnabled = false
            addView(row2)
        })
    }

    private fun loadAnimeData(forceRefresh: Boolean) {
        animeProgress.visibility = View.VISIBLE
        animeStatusText.text = "Fetching AniList directly..."
        repo.runAsync({
            repo.fetchAnimeCatalog(animeFeed, animeGenre, null, 30, forceRefresh)
        }) { items ->
            animeProgress.visibility = View.GONE
            if (items.isNotEmpty()) {
                animeAdapter.submitList(items)
                animeStatusText.text = "\${items.size} anime cached locally"
            } else {
                animeStatusText.text = "Showing curated anime"
            }
        }
    }

    // ==================== SEARCH TAB ====================

    private fun buildSearchTab(): LinearLayout {
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(UiHelpers.dp(this@MainActivity, 14), UiHelpers.dp(this@MainActivity, 8), UiHelpers.dp(this@MainActivity, 14), 0)
        }

        val searchRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        searchInput = EditText(this).apply {
            hint = "Search movies, TV shows, or anime..."
            setHintTextColor(Color.parseColor(UiHelpers.COLOR_HINT))
            setTextColor(Color.parseColor(UiHelpers.COLOR_TEXT))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
            isSingleLine = true
            imeOptions = EditorInfo.IME_ACTION_SEARCH
            inputType = InputType.TYPE_CLASS_TEXT
            background = UiHelpers.roundedBg(UiHelpers.COLOR_SURFACE, UiHelpers.btnRadiusDp(), this@MainActivity, UiHelpers.COLOR_BORDER)
            setPadding(UiHelpers.dp(this@MainActivity, 12), UiHelpers.dp(this@MainActivity, 10), UiHelpers.dp(this@MainActivity, 12), UiHelpers.dp(this@MainActivity, 10))
            layoutParams = LinearLayout.LayoutParams(0, UiHelpers.dp(this@MainActivity, 44), 1f).apply {
                setMargins(0, 0, UiHelpers.dp(this@MainActivity, 8), 0)
            }
            setOnEditorActionListener { _, actionId, event ->
                if (actionId == EditorInfo.IME_ACTION_SEARCH || (event != null && event.keyCode == KeyEvent.KEYCODE_ENTER)) {
                    performSearch()
                    true
                } else false
            }
        }
        val searchBtn = Button(this).apply {
            text = UiHelpers.formatHeading("Search")
            isAllCaps = false
            setTextColor(Color.WHITE)
            setTypeface(UiHelpers.headingTypeface(), Typeface.BOLD)
            textSize = if (UiHelpers.IS_NOTHING_THEME) 12f else 13f
            background = UiHelpers.roundedBg(UiHelpers.COLOR_ACCENT, UiHelpers.btnRadiusDp(), this@MainActivity)
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, UiHelpers.dp(this@MainActivity, 44))
            setOnClickListener { performSearch() }
        }
        searchRow.addView(searchInput)
        searchRow.addView(searchBtn)

        // Direct ID Launch Row
        val idRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(0, UiHelpers.dp(this@MainActivity, 8), 0, 0)
        }
        directIdInput = EditText(this).apply {
            hint = "Direct ID: tt1375666, al-21, or tmdb:27205"
            setHintTextColor(Color.parseColor(UiHelpers.COLOR_HINT))
            setTextColor(Color.parseColor(UiHelpers.COLOR_TEXT))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.5f)
            isSingleLine = true
            background = UiHelpers.roundedBg(UiHelpers.COLOR_SURFACE, UiHelpers.btnRadiusDp(), this@MainActivity, UiHelpers.COLOR_BORDER)
            setPadding(UiHelpers.dp(this@MainActivity, 10), UiHelpers.dp(this@MainActivity, 8), UiHelpers.dp(this@MainActivity, 10), UiHelpers.dp(this@MainActivity, 8))
            layoutParams = LinearLayout.LayoutParams(0, UiHelpers.dp(this@MainActivity, 38), 1f).apply {
                setMargins(0, 0, UiHelpers.dp(this@MainActivity, 8), 0)
            }
        }
        val openIdBtn = Button(this).apply {
            text = UiHelpers.formatHeading("Stream ID")
            isAllCaps = false
            setTextColor(Color.parseColor(UiHelpers.COLOR_TEXT))
            setTypeface(UiHelpers.headingTypeface(), Typeface.BOLD)
            textSize = if (UiHelpers.IS_NOTHING_THEME) 11f else 12f
            background = UiHelpers.roundedBg(UiHelpers.COLOR_SURFACE, UiHelpers.btnRadiusDp(), this@MainActivity, UiHelpers.COLOR_BORDER)
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, UiHelpers.dp(this@MainActivity, 38))
            setOnClickListener { launchDirectId() }
        }
        idRow.addView(directIdInput)
        idRow.addView(openIdBtn)

        searchProgress = ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply {
            isIndeterminate = true
            visibility = View.GONE
            progressTintList = ColorStateList.valueOf(Color.parseColor(UiHelpers.COLOR_ACCENT))
        }
        searchStatusText = TextView(this).apply {
            text = "Searches IMDb, Cinemeta, and AniList straight from your device"
            setTextColor(Color.parseColor(UiHelpers.COLOR_TEXT_MUTED))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
            setPadding(0, UiHelpers.dp(this@MainActivity, 8), 0, UiHelpers.dp(this@MainActivity, 8))
        }

        searchAdapter = MediaAdapter(posterLoader, isHorizontal = false, onClick = ::openPlayer)
        val rv = RecyclerView(this).apply {
            layoutManager = GridLayoutManager(this@MainActivity, 3)
            adapter = searchAdapter
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f)
        }

        root.addView(searchRow)
        root.addView(idRow)
        root.addView(searchProgress)
        root.addView(searchStatusText)
        root.addView(rv)
        return root
    }

    private fun performSearch() {
        val q = searchInput.text?.toString()?.trim().orEmpty()
        if (q.length < 2) {
            Toast.makeText(this, "Enter at least 2 characters", Toast.LENGTH_SHORT).show()
            return
        }
        searchProgress.visibility = View.VISIBLE
        searchStatusText.text = "Searching directly from device..."
        repo.runAsync({ repo.searchAll(q) }) { results ->
            searchProgress.visibility = View.GONE
            searchAdapter.submitList(results)
            searchStatusText.text = if (results.isEmpty()) "No matches found for \\\"\$q\\\"" else "\${results.size} results"
        }
    }

    private fun launchDirectId() {
        val raw = directIdInput.text?.toString()?.trim().orEmpty()
        if (raw.isEmpty()) return
        val lower = raw.lowercase(Locale.US)
        when {
            lower.startsWith("al-") || lower.all { it.isDigit() } -> {
                val alId = lower.removePrefix("al-")
                openPlayer(
                    MediaItem(
                        imdbId = "al-\$alId",
                        anilistId = alId,
                        mediaType = "anime",
                        title = "Anime #\$alId"
                    )
                )
            }
            lower.startsWith("tmdb:") -> {
                val tid = lower.removePrefix("tmdb:").filter { it.isDigit() }
                if (tid.isNotEmpty()) {
                    openPlayer(MediaItem(imdbId = "tmdb-\$tid", tmdbId = tid, mediaType = "movie", title = "TMDB #\$tid"))
                }
            }
            lower.startsWith("tt") -> {
                openPlayer(MediaItem(imdbId = lower, mediaType = "movie", title = "IMDb Feature (\$lower)"))
            }
            else -> Toast.makeText(this, "Use tt..., al-..., or tmdb:...", Toast.LENGTH_SHORT).show()
        }
    }

    // ==================== LIBRARY / DOWNLOADS / CACHE TAB ====================

    private fun buildLibraryTab(): ScrollView {
        val scroll = ScrollView(this)
        val body = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(UiHelpers.dp(this@MainActivity, 14), UiHelpers.dp(this@MainActivity, 10), UiHelpers.dp(this@MainActivity, 14), UiHelpers.dp(this@MainActivity, 24))
        }

        // Device Downloads Card
        val dlCard = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = UiHelpers.roundedBg(UiHelpers.COLOR_SURFACE, UiHelpers.cardRadiusDp(), this@MainActivity, UiHelpers.COLOR_BORDER)
            setPadding(UiHelpers.dp(this@MainActivity, 14), UiHelpers.dp(this@MainActivity, 14), UiHelpers.dp(this@MainActivity, 14), UiHelpers.dp(this@MainActivity, 14))
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply {
                setMargins(0, 0, 0, UiHelpers.dp(this@MainActivity, 16))
            }
        }
        val dlHeader = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        val dlTitle = TextView(this).apply {
            text = UiHelpers.formatHeading("Device Downloads")
            setTextColor(Color.parseColor(UiHelpers.COLOR_TEXT))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, if (UiHelpers.IS_NOTHING_THEME) 14f else 15.5f)
            UiHelpers.markDotHeading(this, bold = true)
            letterSpacing = if (UiHelpers.IS_NOTHING_THEME) 0.06f else 0f
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
        }
        val openSysDl = TextView(this).apply {
            text = "Open Files App →"
            setTextColor(Color.parseColor(UiHelpers.COLOR_ACCENT))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 11.5f)
            setTypeface(UiHelpers.monoTypeface(), Typeface.BOLD)
            setOnClickListener {
                runCatching { startActivity(Intent(DownloadManager.ACTION_VIEW_DOWNLOADS)) }
            }
        }
        dlHeader.addView(dlTitle)
        dlHeader.addView(openSysDl)

        libraryDownloadsList = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(0, UiHelpers.dp(this@MainActivity, 8), 0, 0)
        }
        dlCard.addView(dlHeader)
        dlCard.addView(libraryDownloadsList)
        body.addView(dlCard)

        // Watchlist Carousel
        libraryWatchlistAdapter = MediaAdapter(posterLoader, isHorizontal = true, onClick = ::openPlayer)
        libraryWatchlistSection = createCarouselSection("My Watchlist", libraryWatchlistAdapter)
        libraryWatchlistSection.setPadding(0, 0, 0, UiHelpers.dp(this@MainActivity, 16))
        body.addView(libraryWatchlistSection)

        // History Carousel
        libraryHistoryAdapter = MediaAdapter(posterLoader, isHorizontal = true, onClick = ::openPlayer)
        libraryHistorySection = createCarouselSection("Recently Watched", libraryHistoryAdapter)
        libraryHistorySection.setPadding(0, 0, 0, UiHelpers.dp(this@MainActivity, 16))
        body.addView(libraryHistorySection)

        // Cache & Ad-Blocker Stats Card
        val statsCard = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = UiHelpers.roundedBg(UiHelpers.COLOR_SURFACE, UiHelpers.cardRadiusDp(), this@MainActivity, UiHelpers.COLOR_BORDER)
            setPadding(UiHelpers.dp(this@MainActivity, 14), UiHelpers.dp(this@MainActivity, 14), UiHelpers.dp(this@MainActivity, 14), UiHelpers.dp(this@MainActivity, 14))
        }
        val statsTitle = TextView(this).apply {
            text = UiHelpers.formatHeading("On-Device Cache & Ad Blocker")
            setTextColor(Color.parseColor(UiHelpers.COLOR_TEXT))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, if (UiHelpers.IS_NOTHING_THEME) 13.5f else 15f)
            UiHelpers.markDotHeading(this, bold = true)
            letterSpacing = if (UiHelpers.IS_NOTHING_THEME) 0.06f else 0f
        }
        libraryStatsText = TextView(this).apply {
            setTextColor(Color.parseColor(UiHelpers.COLOR_TEXT_MUTED))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.5f)
            setPadding(0, UiHelpers.dp(this@MainActivity, 6), 0, UiHelpers.dp(this@MainActivity, 12))
        }
        val clearRow = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        val clearCacheBtn = Button(this).apply {
            text = "Clear Disk Cache"
            isAllCaps = false
            setTextColor(Color.parseColor(UiHelpers.COLOR_TEXT))
            textSize = 12f
            background = UiHelpers.roundedBg(UiHelpers.COLOR_BG, UiHelpers.btnRadiusDp(), this@MainActivity, UiHelpers.COLOR_BORDER)
            setPadding(UiHelpers.dp(this@MainActivity, 12), 0, UiHelpers.dp(this@MainActivity, 12), 0)
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, UiHelpers.dp(this@MainActivity, 38)).apply {
                setMargins(0, 0, UiHelpers.dp(this@MainActivity, 8), 0)
            }
            setOnClickListener {
                repo.diskCache.clearAll()
                posterLoader.clearAll()
                refreshLibraryAndContinue()
                Toast.makeText(this@MainActivity, "On-device cache cleared", Toast.LENGTH_SHORT).show()
            }
        }
        val clearHistBtn = Button(this).apply {
            text = "Clear Watch History"
            isAllCaps = false
            setTextColor(Color.parseColor(UiHelpers.COLOR_TEXT))
            textSize = 12f
            background = UiHelpers.roundedBg(UiHelpers.COLOR_BG, 4, this@MainActivity, UiHelpers.COLOR_BORDER)
            setPadding(UiHelpers.dp(this@MainActivity, 12), 0, UiHelpers.dp(this@MainActivity, 12), 0)
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, UiHelpers.dp(this@MainActivity, 38))
            setOnClickListener {
                userStore.clearHistory()
                refreshLibraryAndContinue()
            }
        }
        clearRow.addView(clearCacheBtn)
        clearRow.addView(clearHistBtn)

        statsCard.addView(statsTitle)
        statsCard.addView(libraryStatsText)
        statsCard.addView(clearRow)
        body.addView(statsCard)

        body.addView(
            createSocialLinksCard().apply {
                layoutParams = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT
                ).apply {
                    setMargins(0, UiHelpers.dp(this@MainActivity, 16), 0, 0)
                }
            }
        )

        scroll.addView(body)
        return scroll
    }

    private fun refreshLibraryAndContinue() {
        val history = userStore.getHistory()
        if (history.isNotEmpty()) {
            continueSection.visibility = View.VISIBLE
            continueAdapter.submitList(history)
            libraryHistorySection.visibility = View.VISIBLE
            libraryHistoryAdapter.submitList(history)
        } else {
            continueSection.visibility = View.GONE
            libraryHistorySection.visibility = View.GONE
        }

        val watchlist = userStore.getWatchlist()
        if (watchlist.isNotEmpty()) {
            libraryWatchlistSection.visibility = View.VISIBLE
            libraryWatchlistAdapter.submitList(watchlist)
        } else {
            libraryWatchlistSection.visibility = View.GONE
        }

        refreshLibraryDownloadsOnly()

        val totalMb = (repo.diskCache.totalBytes() + posterLoader.totalBytes()) / (1024.0 * 1024.0)
        libraryStatsText.text = String.format(
            Locale.US,
            "Cached catalog & posters on phone: %.2f MB · Ad/tracker requests blocked this session: %d",
            totalMb,
            AdBlocker.blockedCounter.get()
        )
    }

    private fun refreshLibraryDownloadsOnly() {
        libraryDownloadsList.removeAllViews()
        val downloads = UiHelpers.queryDeviceDownloads(this)
        if (downloads.isEmpty()) {
            libraryDownloadsList.addView(TextView(this).apply {
                text = "No downloads yet. Tap Download inside any movie or episode to save straight to your phone."
                setTextColor(Color.parseColor(UiHelpers.COLOR_TEXT_MUTED))
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
            })
            return
        }
        downloads.take(12).forEach { rec ->
            val row = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER_VERTICAL
                background = UiHelpers.roundedBg(UiHelpers.COLOR_BG, UiHelpers.btnRadiusDp(), this@MainActivity, UiHelpers.COLOR_BORDER)
                setPadding(UiHelpers.dp(this@MainActivity, 10), UiHelpers.dp(this@MainActivity, 8), UiHelpers.dp(this@MainActivity, 10), UiHelpers.dp(this@MainActivity, 8))
                layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply {
                    setMargins(0, UiHelpers.dp(this@MainActivity, 6), 0, 0)
                }
                if (rec.isSuccessful) {
                    setOnClickListener { UiHelpers.openDownloadedFile(this@MainActivity, rec) }
                }
            }
            val infoCol = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply {
                    setMargins(0, 0, UiHelpers.dp(this@MainActivity, 8), 0)
                }
            }
            infoCol.addView(TextView(this).apply {
                text = rec.title
                setTextColor(Color.parseColor(UiHelpers.COLOR_TEXT))
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.5f)
                isSingleLine = true
                ellipsize = TextUtils.TruncateAt.END
            })
            infoCol.addView(TextView(this).apply {
                text = rec.statusText
                setTextColor(Color.parseColor(when {
                    rec.isSuccessful -> UiHelpers.COLOR_TEXT
                    rec.isFailed -> UiHelpers.COLOR_ACCENT
                    else -> UiHelpers.COLOR_TEXT_MUTED
                }))
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 11f)
            })
            row.addView(infoCol)

            if (rec.isSuccessful) {
                row.addView(TextView(this).apply {
                    text = UiHelpers.formatHeading("Open")
                    setTextColor(Color.parseColor(UiHelpers.COLOR_TEXT))
                    setTextSize(TypedValue.COMPLEX_UNIT_SP, 11f)
                    setTypeface(UiHelpers.monoTypeface(), Typeface.BOLD)
                    background = UiHelpers.roundedBg(UiHelpers.COLOR_SURFACE, UiHelpers.btnRadiusDp(), this@MainActivity, UiHelpers.COLOR_BORDER)
                    setPadding(UiHelpers.dp(this@MainActivity, 10), UiHelpers.dp(this@MainActivity, 6), UiHelpers.dp(this@MainActivity, 10), UiHelpers.dp(this@MainActivity, 6))
                    layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply {
                        setMargins(0, 0, UiHelpers.dp(this@MainActivity, 6), 0)
                    }
                    setOnClickListener { UiHelpers.openDownloadedFile(this@MainActivity, rec) }
                })
            }

            val actionLabel = if (rec.isActive) "Stop" else "Remove"
            row.addView(TextView(this).apply {
                text = UiHelpers.formatHeading(actionLabel)
                setTextColor(Color.parseColor(UiHelpers.COLOR_ACCENT))
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 11f)
                setTypeface(UiHelpers.monoTypeface(), Typeface.BOLD)
                background = UiHelpers.roundedBg(
                    if (rec.isActive) UiHelpers.COLOR_ACCENT_TINT else UiHelpers.COLOR_SURFACE,
                    UiHelpers.btnRadiusDp(),
                    this@MainActivity,
                    UiHelpers.COLOR_ACCENT
                )
                setPadding(UiHelpers.dp(this@MainActivity, 10), UiHelpers.dp(this@MainActivity, 6), UiHelpers.dp(this@MainActivity, 10), UiHelpers.dp(this@MainActivity, 6))
                setOnClickListener {
                    UiHelpers.cancelOrRemoveDownload(this@MainActivity, rec.id)
                    Toast.makeText(
                        this@MainActivity,
                        if (rec.isActive) "Download stopped" else "Removed from downloads",
                        Toast.LENGTH_SHORT
                    ).show()
                    refreshLibraryDownloadsOnly()
                }
            })

            libraryDownloadsList.addView(row)
        }
    }

    private fun showTvReceiverDialog() {
        val dialog = Dialog(this)
        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = UiHelpers.roundedBg(UiHelpers.COLOR_SURFACE, 12, this@MainActivity, UiHelpers.COLOR_BORDER_STRONG)
            setPadding(UiHelpers.dp(this@MainActivity, 20), UiHelpers.dp(this@MainActivity, 20), UiHelpers.dp(this@MainActivity, 20), UiHelpers.dp(this@MainActivity, 20))
            layoutParams = ViewGroup.LayoutParams(UiHelpers.dp(this@MainActivity, 340), ViewGroup.LayoutParams.WRAP_CONTENT)
        }

        val titleView = TextView(this).apply {
            text = UiHelpers.formatHeading("Watch on TV Receiver")
            setTextColor(Color.parseColor(UiHelpers.COLOR_TEXT))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 17f)
            UiHelpers.markDotHeading(this, bold = true)
        }
        val subtitleView = TextView(this).apply {
            text = "Pair this screen with your phone using the 6-digit TV code below (change the server URL only if you self-host)."
            setTextColor(Color.parseColor(UiHelpers.COLOR_TEXT_MUTED))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
            setPadding(0, UiHelpers.dp(this@MainActivity, 6), 0, UiHelpers.dp(this@MainActivity, 12))
        }
        val urlInput = EditText(this).apply {
            hint = "https://openmovies.thamapra.workers.dev"
            setText(userStore.getCastServerUrl())
            setHintTextColor(Color.parseColor(UiHelpers.COLOR_HINT))
            setTextColor(Color.parseColor(UiHelpers.COLOR_TEXT))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.5f)
            isSingleLine = true
            background = UiHelpers.roundedBg(UiHelpers.COLOR_BG, UiHelpers.btnRadiusDp(), this@MainActivity, UiHelpers.COLOR_BORDER)
            setPadding(UiHelpers.dp(this@MainActivity, 12), UiHelpers.dp(this@MainActivity, 10), UiHelpers.dp(this@MainActivity, 12), UiHelpers.dp(this@MainActivity, 10))
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, UiHelpers.dp(this@MainActivity, 42)).apply {
                setMargins(0, 0, 0, UiHelpers.dp(this@MainActivity, 10))
            }
        }
        val codeDisplay = TextView(this).apply {
            text = "--- ---"
            gravity = Gravity.CENTER
            setTextColor(Color.parseColor(UiHelpers.COLOR_TEXT))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 32f)
            UiHelpers.markDotHeading(this, bold = true)
            letterSpacing = 0.16f
            background = UiHelpers.roundedBg(UiHelpers.COLOR_BG, 8, this@MainActivity, UiHelpers.COLOR_BORDER_STRONG)
            setPadding(UiHelpers.dp(this@MainActivity, 14), UiHelpers.dp(this@MainActivity, 14), UiHelpers.dp(this@MainActivity, 14), UiHelpers.dp(this@MainActivity, 14))
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply {
                setMargins(0, UiHelpers.dp(this@MainActivity, 6), 0, UiHelpers.dp(this@MainActivity, 8))
            }
        }
        val statusText = TextView(this).apply {
            text = "Tap Start TV Code to wait for your phone."
            setTextColor(Color.parseColor(UiHelpers.COLOR_TEXT_SECONDARY))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 11.5f)
            gravity = Gravity.CENTER
            setPadding(0, 0, 0, UiHelpers.dp(this@MainActivity, 12))
        }

        var activeCode: String? = null
        var activeBaseUrl: String? = null
        var activeVersion: Int = 0
        var stopped = false

        val pollHandler = Handler(Looper.getMainLooper())
        val pollRunnable = object : Runnable {
            override fun run() {
                val c = activeCode ?: return
                val b = activeBaseUrl ?: return
                if (stopped) return
                repo.runAsync({
                    repo.fetchCastSession(b, c, activeVersion)
                }) { resp ->
                    if (stopped) return@runAsync
                    val session = resp?.optJSONObject("session")
                    if (session != null) {
                        activeVersion = session.optInt("version", activeVersion)
                        val connected = session.optBoolean("connected", false)
                        val mediaObj = session.optJSONObject("media")
                        if (mediaObj != null && mediaObj.optString("imdbId").isNotBlank()) {
                            stopped = true
                            dialog.dismiss()
                            val media = MediaItem.fromJson(mediaObj)
                            startActivity(Intent(this@MainActivity, PlayerActivity::class.java).apply {
                                putExtra("media_json", media.toJson().toString())
                                putExtra("cast_receive_url", b)
                                putExtra("cast_receive_code", c)
                                putExtra("cast_receive_version", activeVersion)
                                putExtra("cast_receive_season", session.optInt("season", 1))
                                putExtra("cast_receive_episode", session.optInt("episode", 1))
                                putExtra("cast_receive_server", session.optString("serverId"))
                                putExtra("cast_receive_dub", session.optBoolean("dub", false))
                                putExtra("cast_receive_language", session.optString("language", "auto"))
                            })
                            return@runAsync
                        } else if (connected) {
                            statusText.text = "Phone connected — pick any title on your phone to play here."
                        }
                    }
                    if (!stopped) pollHandler.postDelayed(this, 1800L)
                }
            }
        }

        val startBtn = Button(this).apply {
            text = "Start TV Code"
            isAllCaps = false
            isFocusable = true
            setTextColor(Color.WHITE)
            setTypeface(UiHelpers.headingTypeface(), Typeface.BOLD)
            textSize = 13f
            background = UiHelpers.focusableBg(UiHelpers.COLOR_ACCENT, UiHelpers.btnRadiusDp(), this@MainActivity, UiHelpers.COLOR_ACCENT, 1, "#FFFFFF", 2)
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, UiHelpers.dp(this@MainActivity, 44)).apply {
                setMargins(0, 0, 0, UiHelpers.dp(this@MainActivity, 8))
            }
            setOnClickListener {
                val base = repo.normalizeCastBaseUrl(urlInput.text?.toString().orEmpty())
                if (base == null) {
                    statusText.text = "Enter a valid web URL (e.g. https://your-site.workers.dev)"
                    return@setOnClickListener
                }
                userStore.setCastServerUrl(base)
                statusText.text = "Creating TV code..."
                repo.runAsync({
                    repo.createCastSession(base)
                }) { created ->
                    val code = created?.optString("code").orEmpty()
                    val sess = created?.optJSONObject("session")
                    if (code.length == 6 && sess != null) {
                        activeCode = code
                        activeBaseUrl = base
                        activeVersion = sess.optInt("version", 1)
                        codeDisplay.text = "\${code.substring(0, 3)} \${code.substring(3)}"
                        statusText.text = "On your phone, tap Cast to TV and enter this code."
                        pollHandler.removeCallbacks(pollRunnable)
                        pollHandler.postDelayed(pollRunnable, 1800L)
                    } else {
                        statusText.text = "Could not reach \$base/api/cast/sessions"
                    }
                }
            }
        }

        val wirelessBtn = Button(this).apply {
            text = "Open System Screen Mirroring"
            isAllCaps = false
            isFocusable = true
            setTextColor(Color.parseColor(UiHelpers.COLOR_TEXT))
            textSize = 12.5f
            background = UiHelpers.focusableBg(UiHelpers.COLOR_BG, UiHelpers.btnRadiusDp(), this@MainActivity, UiHelpers.COLOR_BORDER)
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, UiHelpers.dp(this@MainActivity, 42))
            setOnClickListener {
                val opened = runCatching {
                    startActivity(Intent(Settings.ACTION_CAST_SETTINGS))
                    true
                }.getOrDefault(false)
                if (!opened) {
                    runCatching { startActivity(Intent(Settings.ACTION_DISPLAY_SETTINGS)) }
                        .onFailure {
                            Toast.makeText(this@MainActivity, "Open Cast / Smart View from Android Quick Settings.", Toast.LENGTH_SHORT).show()
                        }
                }
            }
        }

        dialog.setOnDismissListener {
            stopped = true
            pollHandler.removeCallbacksAndMessages(null)
        }

        box.addView(titleView)
        box.addView(subtitleView)
        box.addView(urlInput)
        box.addView(codeDisplay)
        box.addView(statusText)
        box.addView(startBtn)
        box.addView(wirelessBtn)
        dialog.setContentView(box)
        dialog.window?.setBackgroundDrawableResource(android.R.color.transparent)
        dialog.show()
    }
}
`;
}

function buildPlayerActivityKt(): string {
  return `package com.openmovies.app

import android.annotation.SuppressLint
import android.app.Dialog
import android.content.Context
import android.content.Intent
import android.content.pm.ActivityInfo
import android.content.res.ColorStateList
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.media.AudioManager
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.Message
import android.os.SystemClock
import android.provider.Settings
import android.text.InputType
import android.text.TextUtils
import android.util.TypedValue
import android.view.Gravity
import android.view.InputDevice
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.CookieManager
import android.webkit.PermissionRequest
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.HorizontalScrollView
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import com.google.android.material.bottomsheet.BottomSheetDialog
import org.json.JSONObject
import java.util.Collections
import java.util.Locale

class PlayerActivity : AppCompatActivity() {

    private lateinit var repo: CatalogRepository
    private lateinit var userStore: UserStore

    private lateinit var item: MediaItem
    private var animeMapping: AnimeTmdbMapping? = null
    private var activeServerId: String = ""
    private var activeSeason: Int = 1
    private var activeEpisode: Int = 1
    private var animeDub: Boolean = false
    private var currentEmbedUrl: String? = null
    private var webViewCrashed: Boolean = false
    private val popupHandler = Handler(Looper.getMainLooper())

    private val detectedMediaStreams: MutableSet<String> =
        Collections.synchronizedSet(LinkedHashSet<String>())

    private lateinit var rootContainer: FrameLayout
    private lateinit var topBar: LinearLayout
    private lateinit var topDivider: View
    private lateinit var playerBox: FrameLayout
    private lateinit var belowScroll: ScrollView
    private lateinit var webView: WebView
    private lateinit var playerPlaceholder: LinearLayout
    private lateinit var playerProgress: ProgressBar
    private lateinit var topTitleView: TextView
    private lateinit var fullscreenBtn: Button
    private lateinit var cursorBtn: Button
    private lateinit var serverQuickBtn: Button
    private lateinit var castBtn: Button
    private lateinit var saveBtn: Button
    private lateinit var downloadBtn: Button
    private lateinit var serverStrip: LinearLayout
    private lateinit var episodeControlsContainer: LinearLayout
    private lateinit var detailsView: TextView
    private lateinit var shieldStatusView: TextView
    private lateinit var tvHudOverlay: LinearLayout
    private lateinit var tvHudPlayBtn: Button
    private lateinit var tvHudCursorBtn: Button
    private lateinit var tvHudScrollBtn: Button
    private lateinit var tvHudEpBtn: Button
    private lateinit var tvToastView: TextView
    private lateinit var tvCursorView: View

    private var preferredLanguage: String = "auto"
    private var cursorModeEnabled: Boolean = false
    private var scrollModeEnabled: Boolean = false
    private var cursorX: Float = 0f
    private var cursorY: Float = 0f
    private var lastCursorMoveAt: Long = 0L
    private var cursorAccelStep: Int = 0
    private var tvHudVisible: Boolean = false
    private val hudHandler = Handler(Looper.getMainLooper())
    private val hideHudRunnable = Runnable { hideTvHud() }
    private val hideToastRunnable = Runnable {
        if (::tvToastView.isInitialized) tvToastView.visibility = View.GONE
    }

    private var pairedCastCode: String? = null
    private var receiveCastCode: String? = null
    private var receiveCastBaseUrl: String? = null
    private var receiveCastVersion: Int = 0
    private var receiveCastNonce: Long = 0L
    private var lastSyncedCastKey: String = ""
    private val castPollHandler = Handler(Looper.getMainLooper())
    private val castReceiveRunnable = object : Runnable {
        override fun run() {
            val code = receiveCastCode ?: return
            val base = receiveCastBaseUrl ?: return
            repo.runAsync({
                repo.fetchCastSession(base, code, receiveCastVersion)
            }) { resp ->
                val session = resp?.optJSONObject("session")
                if (session != null) {
                    receiveCastVersion = session.optInt("version", receiveCastVersion)
                    val action = session.optString("action")
                    val nonce = session.optLong("nonce", 0L)
                    if (action == "disconnect") {
                        Toast.makeText(this@PlayerActivity, "Phone disconnected from TV", Toast.LENGTH_SHORT).show()
                        finish()
                        return@runAsync
                    }
                    if (action == "reload" && nonce != receiveCastNonce) {
                        receiveCastNonce = nonce
                        showTvToast("Reloading stream...")
                        loadCurrentStream()
                    } else if (action == "control" && nonce != receiveCastNonce) {
                        receiveCastNonce = nonce
                        val cmd = session.optString("remoteCommand")
                        val delta = session.optInt("remoteDelta", 0)
                        executeRemoteControl(cmd, delta)
                    } else {
                        receiveCastNonce = nonce
                        val nextMediaObj = session.optJSONObject("media")
                        val nextSeason = session.optInt("season", activeSeason).coerceAtLeast(1)
                        val nextEpisode = session.optInt("episode", activeEpisode).coerceAtLeast(1)
                        val nextServer = session.optString("serverId").takeIf { it.isNotBlank() }
                        val nextDub = session.optBoolean("dub", animeDub)
                        val nextLang = session.optString("language").takeIf { it.isNotBlank() }?.lowercase()
                        var changed = false
                        if (nextMediaObj != null && nextMediaObj.optString("imdbId").isNotBlank()) {
                            val nextItem = MediaItem.fromJson(nextMediaObj)
                            if (nextItem.imdbId != item.imdbId || nextItem.mediaType != item.mediaType) {
                                item = nextItem
                                topTitleView.text = item.title
                                changed = true
                            }
                        }
                        if (nextSeason != activeSeason) { activeSeason = nextSeason; changed = true }
                        if (nextEpisode != activeEpisode) { activeEpisode = nextEpisode; changed = true }
                        if (nextServer != null && nextServer != activeServerId) { activeServerId = nextServer; changed = true }
                        if (nextDub != animeDub) { animeDub = nextDub; changed = true }
                        if (nextLang != null && nextLang != preferredLanguage) {
                            preferredLanguage = nextLang
                            userStore.setPreferredLanguage(nextLang)
                            showTvToast("Language: \${userStore.getLanguageLabel(nextLang)}")
                            changed = true
                        }
                        if (changed) {
                            renderServerChips()
                            renderEpisodeControls()
                            renderDetails()
                            updateTvHudEpVisibility()
                            loadCurrentStream()
                        }
                    }
                }
                if (receiveCastCode != null) {
                    castPollHandler.postDelayed(this, 900L)
                }
            }
        }
    }

    private var playerHeightNormal: Int = 0
    private var isInlineFullscreen: Boolean = false
    private var fullscreenContainer: FrameLayout? = null
    private var customViewCallback: WebChromeClient.CustomViewCallback? = null

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        UiHelpers.applySavedTheme(this)
        UiHelpers.initFonts(this) {
            UiHelpers.refreshDotHeadings(window.decorView)
        }
        setTheme(if (UiHelpers.IS_DARK_MODE) R.style.Theme_OpenMovies_Dark else R.style.Theme_OpenMovies_Light)
        super.onCreate(savedInstanceState)

        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        window.statusBarColor = Color.parseColor(UiHelpers.COLOR_BG)
        window.navigationBarColor = Color.parseColor(UiHelpers.COLOR_BG)
        WindowInsetsControllerCompat(window, window.decorView).apply {
            isAppearanceLightStatusBars = !UiHelpers.IS_DARK_MODE
            isAppearanceLightNavigationBars = !UiHelpers.IS_DARK_MODE
        }

        repo = CatalogRepository(this)
        userStore = UserStore(this)

        val rawJson = intent.getStringExtra("media_json")
        item = runCatching {
            if (!rawJson.isNullOrBlank()) MediaItem.fromJson(JSONObject(rawJson)) else CuratedCatalog.SEED_MOVIES.first()
        }.getOrDefault(CuratedCatalog.SEED_MOVIES.first())

        activeServerId = when (item.mediaType) {
            "anime" -> StreamSources.ANIME_SERVERS.first().id
            "tv" -> StreamSources.TV_SERVERS.first().id
            else -> StreamSources.MOVIE_SERVERS.first().id
        }

        preferredLanguage = userStore.getPreferredLanguage()
        pairedCastCode = userStore.getPairedTvCode()
        receiveCastCode = intent.getStringExtra("cast_receive_code")?.takeIf { it.length == 6 }
        receiveCastBaseUrl = intent.getStringExtra("cast_receive_url")?.takeIf { it.isNotBlank() }
        receiveCastVersion = intent.getIntExtra("cast_receive_version", 0)
        if (receiveCastCode != null) {
            activeSeason = intent.getIntExtra("cast_receive_season", 1).coerceAtLeast(1)
            activeEpisode = intent.getIntExtra("cast_receive_episode", 1).coerceAtLeast(1)
            intent.getStringExtra("cast_receive_server")?.takeIf { it.isNotBlank() }?.let {
                activeServerId = it
            }
            animeDub = intent.getBooleanExtra("cast_receive_dub", false)
            intent.getStringExtra("cast_receive_language")?.takeIf { it.isNotBlank() }?.let {
                preferredLanguage = it.lowercase()
                userStore.setPreferredLanguage(preferredLanguage)
            }
        }

        rootContainer = FrameLayout(this).apply {
            background = UiHelpers.dotGridBackground(this@PlayerActivity)
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        }
        ViewCompat.setOnApplyWindowInsetsListener(rootContainer) { v, insets ->
            val bars = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
            )
            v.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            WindowInsetsCompat.CONSUMED
        }

        val mainCol = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        }

        // Top Bar
        topBar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(UiHelpers.dp(this@PlayerActivity, 10), UiHelpers.dp(this@PlayerActivity, 8), UiHelpers.dp(this@PlayerActivity, 10), UiHelpers.dp(this@PlayerActivity, 8))
        }
        val backBtn = Button(this).apply {
            text = "← Back"
            isAllCaps = false
            isFocusable = true
            setTextColor(Color.parseColor(UiHelpers.COLOR_TEXT))
            textSize = 12f
            background = UiHelpers.focusableBg(UiHelpers.COLOR_SURFACE, 4, this@PlayerActivity, UiHelpers.COLOR_BORDER)
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, UiHelpers.dp(this@PlayerActivity, 36)).apply {
                setMargins(0, 0, UiHelpers.dp(this@PlayerActivity, 8), 0)
            }
            setOnClickListener { finish() }
        }
        topTitleView = TextView(this).apply {
            text = item.title
            setTextColor(Color.parseColor(UiHelpers.COLOR_TEXT))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, if (UiHelpers.IS_NOTHING_THEME) 16f else 15f)
            UiHelpers.markDotHeading(this, bold = true)
            letterSpacing = if (UiHelpers.IS_NOTHING_THEME) 0.04f else 0f
            isSingleLine = true
            ellipsize = TextUtils.TruncateAt.END
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
        }
        fullscreenBtn = Button(this).apply {
            text = "Fullscreen"
            isAllCaps = false
            isFocusable = true
            setTextColor(Color.parseColor(UiHelpers.COLOR_TEXT))
            setTypeface(UiHelpers.headingTypeface(), Typeface.BOLD)
            textSize = 11.5f
            background = UiHelpers.focusableBg(UiHelpers.COLOR_SURFACE, UiHelpers.btnRadiusDp(), this@PlayerActivity, UiHelpers.COLOR_BORDER)
            setPadding(UiHelpers.dp(this@PlayerActivity, 10), 0, UiHelpers.dp(this@PlayerActivity, 10), 0)
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, UiHelpers.dp(this@PlayerActivity, 36)).apply {
                setMargins(UiHelpers.dp(this@PlayerActivity, 6), 0, 0, 0)
            }
            setOnClickListener { toggleInlineFullscreen() }
        }
        serverQuickBtn = Button(this).apply {
            text = "Server"
            isAllCaps = false
            isFocusable = true
            visibility = if (UiHelpers.isTvDevice(this@PlayerActivity)) View.VISIBLE else View.GONE
            setTextColor(Color.parseColor(UiHelpers.COLOR_TEXT))
            setTypeface(UiHelpers.headingTypeface(), Typeface.BOLD)
            textSize = 11.5f
            background = UiHelpers.focusableBg(UiHelpers.COLOR_SURFACE, UiHelpers.btnRadiusDp(), this@PlayerActivity, UiHelpers.COLOR_BORDER)
            setPadding(UiHelpers.dp(this@PlayerActivity, 10), 0, UiHelpers.dp(this@PlayerActivity, 10), 0)
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, UiHelpers.dp(this@PlayerActivity, 36)).apply {
                setMargins(UiHelpers.dp(this@PlayerActivity, 6), 0, 0, 0)
            }
            setOnClickListener { showServerPickerDialog() }
        }
        cursorBtn = Button(this).apply {
            text = "Cursor"
            isAllCaps = false
            isFocusable = true
            visibility = if (UiHelpers.isTvDevice(this@PlayerActivity)) View.VISIBLE else View.GONE
            setTextColor(Color.parseColor(UiHelpers.COLOR_TEXT))
            setTypeface(UiHelpers.headingTypeface(), Typeface.BOLD)
            textSize = 11.5f
            background = UiHelpers.focusableBg(UiHelpers.COLOR_SURFACE, UiHelpers.btnRadiusDp(), this@PlayerActivity, UiHelpers.COLOR_BORDER)
            setPadding(UiHelpers.dp(this@PlayerActivity, 10), 0, UiHelpers.dp(this@PlayerActivity, 10), 0)
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, UiHelpers.dp(this@PlayerActivity, 36)).apply {
                setMargins(UiHelpers.dp(this@PlayerActivity, 6), 0, 0, 0)
            }
            setOnClickListener { toggleCursorMode() }
        }
        saveBtn = Button(this).apply {
            isAllCaps = false
            isFocusable = true
            setTextColor(Color.parseColor(UiHelpers.COLOR_TEXT))
            setTypeface(UiHelpers.headingTypeface(), Typeface.BOLD)
            textSize = 11.5f
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, UiHelpers.dp(this@PlayerActivity, 36)).apply {
                setMargins(UiHelpers.dp(this@PlayerActivity, 6), 0, 0, 0)
            }
            setOnClickListener {
                userStore.toggleWatchlist(item)
                updateSaveButton()
            }
        }
        castBtn = Button(this).apply {
            text = "Cast"
            isAllCaps = false
            isFocusable = true
            setTextColor(Color.parseColor(UiHelpers.COLOR_TEXT))
            setTypeface(UiHelpers.headingTypeface(), Typeface.BOLD)
            textSize = 11.5f
            background = UiHelpers.focusableBg(UiHelpers.COLOR_SURFACE, UiHelpers.btnRadiusDp(), this@PlayerActivity, UiHelpers.COLOR_BORDER)
            setPadding(UiHelpers.dp(this@PlayerActivity, 10), 0, UiHelpers.dp(this@PlayerActivity, 10), 0)
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, UiHelpers.dp(this@PlayerActivity, 36)).apply {
                setMargins(UiHelpers.dp(this@PlayerActivity, 6), 0, 0, 0)
            }
            setOnClickListener { showCastToTvSheet() }
        }
        downloadBtn = Button(this).apply {
            text = "Download"
            isAllCaps = false
            isFocusable = true
            setTextColor(Color.WHITE)
            setTypeface(UiHelpers.headingTypeface(), Typeface.BOLD)
            textSize = 11.5f
            background = UiHelpers.focusableBg(UiHelpers.COLOR_ACCENT, UiHelpers.btnRadiusDp(), this@PlayerActivity, UiHelpers.COLOR_ACCENT, 1, "#FFFFFF", 2)
            setPadding(UiHelpers.dp(this@PlayerActivity, 10), 0, UiHelpers.dp(this@PlayerActivity, 10), 0)
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, UiHelpers.dp(this@PlayerActivity, 36)).apply {
                setMargins(UiHelpers.dp(this@PlayerActivity, 6), 0, 0, 0)
            }
            setOnClickListener { showDownloadSheet() }
        }
        topBar.addView(backBtn)
        topBar.addView(topTitleView)
        topBar.addView(serverQuickBtn)
        topBar.addView(cursorBtn)
        topBar.addView(fullscreenBtn)
        topBar.addView(castBtn)
        topBar.addView(saveBtn)
        topBar.addView(downloadBtn)
        mainCol.addView(topBar)
        topDivider = UiHelpers.dottedDivider(this)
        mainCol.addView(topDivider)

        // Player Frame: cap height on landscape / Android TV so controls & server strip are never clipped
        val dm = resources.displayMetrics
        val isLandscapeOrTv = UiHelpers.isTvDevice(this) || dm.widthPixels > dm.heightPixels
        playerHeightNormal = if (isLandscapeOrTv) {
            (dm.heightPixels * 0.62f).toInt().coerceAtLeast(UiHelpers.dp(this, 240))
        } else {
            (dm.widthPixels * 9f / 16f).toInt().coerceAtLeast(UiHelpers.dp(this, 210))
        }
        playerBox = FrameLayout(this).apply {
            setBackgroundColor(Color.BLACK)
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, playerHeightNormal)
        }

        webView = WebView(this).apply {
            setBackgroundColor(Color.BLACK)
            setLayerType(View.LAYER_TYPE_HARDWARE, null)
            isFocusable = true
            isFocusableInTouchMode = true
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        }
        configurePlayerWebView(webView)

        playerPlaceholder = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setBackgroundColor(Color.parseColor("#0B0B0E"))
            setPadding(UiHelpers.dp(this@PlayerActivity, 20), UiHelpers.dp(this@PlayerActivity, 20), UiHelpers.dp(this@PlayerActivity, 20), UiHelpers.dp(this@PlayerActivity, 20))
            visibility = View.GONE
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        }

        playerProgress = ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply {
            max = 100
            progressTintList = ColorStateList.valueOf(Color.parseColor(UiHelpers.COLOR_ACCENT))
            progressBackgroundTintList = ColorStateList.valueOf(Color.parseColor("#121212"))
            visibility = View.GONE
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                UiHelpers.dp(this@PlayerActivity, 3),
                Gravity.TOP
            )
        }

        playerBox.addView(webView)
        playerBox.addView(playerPlaceholder)
        playerBox.addView(playerProgress)
        mainCol.addView(playerBox)

        // Scrollable controls & details below player
        belowScroll = ScrollView(this).apply {
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f)
        }
        val belowCol = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(UiHelpers.dp(this@PlayerActivity, 14), UiHelpers.dp(this@PlayerActivity, 12), UiHelpers.dp(this@PlayerActivity, 14), UiHelpers.dp(this@PlayerActivity, 24))
        }

        val serverHeader = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(0, 0, 0, UiHelpers.dp(this@PlayerActivity, 8))
        }
        serverHeader.addView(TextView(this).apply {
            text = UiHelpers.formatHeading("Stream Servers (Popup-Blocked)")
            setTextColor(Color.parseColor(UiHelpers.COLOR_TEXT))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, if (UiHelpers.IS_NOTHING_THEME) 12f else 13.5f)
            setTypeface(UiHelpers.headingTypeface(), Typeface.BOLD)
            letterSpacing = if (UiHelpers.IS_NOTHING_THEME) 0.06f else 0f
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
        })
        serverHeader.addView(TextView(this).apply {
            text = UiHelpers.formatHeading("Reload")
            isFocusable = true
            isClickable = true
            setTextColor(Color.parseColor(UiHelpers.COLOR_ACCENT))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
            setTypeface(UiHelpers.headingTypeface(), Typeface.BOLD)
            background = UiHelpers.focusableBg(UiHelpers.COLOR_BG, 4, this@PlayerActivity, null, 0, UiHelpers.COLOR_ACCENT, 2)
            setPadding(UiHelpers.dp(this@PlayerActivity, 10), UiHelpers.dp(this@PlayerActivity, 4), UiHelpers.dp(this@PlayerActivity, 10), UiHelpers.dp(this@PlayerActivity, 4))
            setOnClickListener { loadCurrentStream() }
        })
        belowCol.addView(serverHeader)

        serverStrip = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        belowCol.addView(HorizontalScrollView(this).apply {
            isHorizontalScrollBarEnabled = false
            setPadding(0, 0, 0, UiHelpers.dp(this@PlayerActivity, 12))
            addView(serverStrip)
        })

        shieldStatusView = TextView(this).apply {
            setTextColor(Color.parseColor(UiHelpers.COLOR_TEXT_SECONDARY))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 11.5f)
            setPadding(0, 0, 0, UiHelpers.dp(this@PlayerActivity, 12))
        }
        belowCol.addView(shieldStatusView)

        episodeControlsContainer = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(0, 0, 0, UiHelpers.dp(this@PlayerActivity, 12))
        }
        belowCol.addView(episodeControlsContainer)

        detailsView = TextView(this).apply {
            setTextColor(Color.parseColor(UiHelpers.COLOR_TEXT_SECONDARY))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
            setLineSpacing(UiHelpers.dp(this@PlayerActivity, 4).toFloat(), 1f)
            background = UiHelpers.roundedBg(UiHelpers.COLOR_SURFACE, UiHelpers.cardRadiusDp(), this@PlayerActivity, UiHelpers.COLOR_BORDER)
            setPadding(UiHelpers.dp(this@PlayerActivity, 14), UiHelpers.dp(this@PlayerActivity, 14), UiHelpers.dp(this@PlayerActivity, 14), UiHelpers.dp(this@PlayerActivity, 14))
        }
        belowCol.addView(detailsView)

        belowScroll.addView(belowCol)
        mainCol.addView(belowScroll)
        rootContainer.addView(mainCol)
        buildTvOverlays()
        setContentView(rootContainer)

        setupBackHandler()
        updateCastButton()
        updateSaveButton()
        updateCursorButton()
        updateTvHudEpVisibility()
        renderServerChips()
        renderEpisodeControls()
        renderDetails()
        updateShieldCounter()
        loadCurrentStream()
        resolveMetadataOnDevice()
        if (receiveCastCode != null && receiveCastBaseUrl != null) {
            toggleInlineFullscreen(true)
            showTvHud()
            castPollHandler.postDelayed(castReceiveRunnable, 900L)
        } else if (UiHelpers.isTvDevice(this)) {
            showTvToast("Press OK / Menu for controls · Hold Arrows in Cursor mode")
        }
    }

    private fun buildTvOverlays() {
        tvToastView = TextView(this).apply {
            visibility = View.GONE
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.5f)
            setTypeface(UiHelpers.headingTypeface(), Typeface.BOLD)
            background = GradientDrawable().apply {
                shape = GradientDrawable.RECTANGLE
                cornerRadius = UiHelpers.dp(this@PlayerActivity, 8).toFloat()
                setColor(Color.parseColor("#DD0B0B0F"))
                setStroke(UiHelpers.dp(this@PlayerActivity, 1), Color.parseColor("#55FFFFFF"))
            }
            setPadding(UiHelpers.dp(this@PlayerActivity, 14), UiHelpers.dp(this@PlayerActivity, 7), UiHelpers.dp(this@PlayerActivity, 14), UiHelpers.dp(this@PlayerActivity, 7))
            elevation = UiHelpers.dp(this@PlayerActivity, 36).toFloat()
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.WRAP_CONTENT,
                FrameLayout.LayoutParams.WRAP_CONTENT,
                Gravity.TOP or Gravity.CENTER_HORIZONTAL
            ).apply {
                topMargin = UiHelpers.dp(this@PlayerActivity, 16)
            }
        }
        rootContainer.addView(tvToastView)

        tvHudOverlay = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            visibility = View.GONE
            background = GradientDrawable().apply {
                shape = GradientDrawable.RECTANGLE
                cornerRadius = UiHelpers.dp(this@PlayerActivity, 12).toFloat()
                setColor(Color.parseColor("#EA09090D"))
                setStroke(UiHelpers.dp(this@PlayerActivity, 1), Color.parseColor("#44FFFFFF"))
            }
            setPadding(UiHelpers.dp(this@PlayerActivity, 10), UiHelpers.dp(this@PlayerActivity, 8), UiHelpers.dp(this@PlayerActivity, 10), UiHelpers.dp(this@PlayerActivity, 8))
            elevation = UiHelpers.dp(this@PlayerActivity, 34).toFloat()
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.WRAP_CONTENT,
                FrameLayout.LayoutParams.WRAP_CONTENT,
                Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL
            ).apply {
                bottomMargin = UiHelpers.dp(this@PlayerActivity, 20)
                leftMargin = UiHelpers.dp(this@PlayerActivity, 12)
                rightMargin = UiHelpers.dp(this@PlayerActivity, 12)
            }
        }

        fun makeHudBtn(label: String, isAccent: Boolean = false, onClick: () -> Unit): Button =
            Button(this).apply {
                text = label
                isAllCaps = false
                isFocusable = true
                minWidth = 0
                minimumWidth = 0
                setTextColor(Color.WHITE)
                setTypeface(UiHelpers.headingTypeface(), Typeface.BOLD)
                textSize = 11.5f
                background = if (isAccent) {
                    UiHelpers.focusableBg(UiHelpers.COLOR_ACCENT, 8, this@PlayerActivity, UiHelpers.COLOR_ACCENT, 1, "#FFFFFF", 2)
                } else {
                    UiHelpers.focusableBg("#22222B", 8, this@PlayerActivity, "#44FFFFFF", 1, "#34D399", 2)
                }
                setPadding(UiHelpers.dp(this@PlayerActivity, 12), 0, UiHelpers.dp(this@PlayerActivity, 12), 0)
                layoutParams = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                    UiHelpers.dp(this@PlayerActivity, 40)
                ).apply {
                    setMargins(UiHelpers.dp(this@PlayerActivity, 3), 0, UiHelpers.dp(this@PlayerActivity, 3), 0)
                }
                setOnClickListener {
                    scheduleHudAutoHide()
                    onClick()
                }
            }

        val rewBtn = makeHudBtn("−10s") { seekRelativeSmart(-10) }
        tvHudPlayBtn = makeHudBtn("▶ / ❚❚", isAccent = true) { togglePlayPauseSmart("toggle") }
        val fwdBtn = makeHudBtn("+10s") { seekRelativeSmart(10) }
        val muteBtn = makeHudBtn("Mute") { toggleMuteSmart() }
        val srvBtn = makeHudBtn("Server") { hideTvHud(); showServerPickerDialog() }
        val langBtn = makeHudBtn("Lang") { hideTvHud(); showLanguagePickerDialog() }
        tvHudEpBtn = makeHudBtn("Ep") { hideTvHud(); showEpisodePickerDialog() }
        tvHudCursorBtn = makeHudBtn("Cursor") { toggleCursorMode() }
        tvHudScrollBtn = makeHudBtn("Scroll") { toggleScrollMode() }
        val scrUpBtn = makeHudBtn("Scr ▲") { scrollUnderCursor(dirY = -1) }
        val scrDownBtn = makeHudBtn("Scr ▼") { scrollUnderCursor(dirY = 1) }
        val reloadBtn = makeHudBtn("Reload") { showTvToast("Reloading..."); loadCurrentStream() }
        val exitBtn = makeHudBtn("Exit") {
            hideTvHud()
            if (isInlineFullscreen && receiveCastCode == null) {
                toggleInlineFullscreen(false)
            } else {
                finish()
            }
        }

        val hudScrollRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        hudScrollRow.addView(rewBtn)
        hudScrollRow.addView(tvHudPlayBtn)
        hudScrollRow.addView(fwdBtn)
        hudScrollRow.addView(muteBtn)
        hudScrollRow.addView(srvBtn)
        hudScrollRow.addView(langBtn)
        hudScrollRow.addView(tvHudEpBtn)
        hudScrollRow.addView(tvHudCursorBtn)
        hudScrollRow.addView(tvHudScrollBtn)
        hudScrollRow.addView(scrUpBtn)
        hudScrollRow.addView(scrDownBtn)
        hudScrollRow.addView(reloadBtn)
        hudScrollRow.addView(exitBtn)
        tvHudOverlay.addView(HorizontalScrollView(this).apply {
            isHorizontalScrollBarEnabled = false
            addView(hudScrollRow)
        })
        rootContainer.addView(tvHudOverlay)

        val cursorSize = UiHelpers.dp(this, 22)
        tvCursorView = View(this).apply {
            visibility = View.GONE
            isClickable = false
            isFocusable = false
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
            elevation = UiHelpers.dp(this@PlayerActivity, 50).toFloat()
            background = GradientDrawable().apply {
                shape = GradientDrawable.OVAL
                setColor(Color.parseColor("#E6FFFFFF"))
                setStroke(UiHelpers.dp(this@PlayerActivity, 2), Color.parseColor("#10B981"))
            }
            layoutParams = FrameLayout.LayoutParams(cursorSize, cursorSize, Gravity.TOP or Gravity.START)
        }
        rootContainer.addView(tvCursorView)
    }

    private fun updateTvHudEpVisibility() {
        if (!::tvHudEpBtn.isInitialized) return
        tvHudEpBtn.visibility = if (item.mediaType == "tv" || item.mediaType == "anime") View.VISIBLE else View.GONE
    }

    private fun showTvToast(msg: String) {
        if (!::tvToastView.isInitialized) return
        tvToastView.text = msg
        tvToastView.visibility = View.VISIBLE
        tvToastView.bringToFront()
        hudHandler.removeCallbacks(hideToastRunnable)
        hudHandler.postDelayed(hideToastRunnable, 1900L)
    }

    private fun scheduleHudAutoHide() {
        hudHandler.removeCallbacks(hideHudRunnable)
        hudHandler.postDelayed(hideHudRunnable, 6000L)
    }

    private fun showTvHud() {
        if (!::tvHudOverlay.isInitialized) return
        tvHudVisible = true
        updateTvHudEpVisibility()
        tvHudOverlay.visibility = View.VISIBLE
        tvHudOverlay.bringToFront()
        tvHudPlayBtn.post { tvHudPlayBtn.requestFocus() }
        scheduleHudAutoHide()
    }

    private fun hideTvHud() {
        if (!::tvHudOverlay.isInitialized) return
        tvHudVisible = false
        hudHandler.removeCallbacks(hideHudRunnable)
        tvHudOverlay.visibility = View.GONE
        if (!webViewCrashed) webView.requestFocus()
    }

    private fun toggleTvHud() {
        if (tvHudVisible) hideTvHud() else showTvHud()
    }

    private fun updateCursorButton() {
        if (::cursorBtn.isInitialized) {
            if (cursorModeEnabled) {
                cursorBtn.text = "Cursor ON"
                cursorBtn.setTextColor(Color.parseColor("#34D399"))
                cursorBtn.background = UiHelpers.focusableBg(UiHelpers.COLOR_SURFACE_ALT, UiHelpers.btnRadiusDp(), this, "#10B981", 1, "#34D399", 2)
            } else {
                cursorBtn.text = "Cursor"
                cursorBtn.setTextColor(Color.parseColor(UiHelpers.COLOR_TEXT))
                cursorBtn.background = UiHelpers.focusableBg(UiHelpers.COLOR_SURFACE, UiHelpers.btnRadiusDp(), this, UiHelpers.COLOR_BORDER)
            }
        }
        if (::tvHudCursorBtn.isInitialized) {
            tvHudCursorBtn.text = if (cursorModeEnabled) "Cursor ON" else "Cursor"
            tvHudCursorBtn.setTextColor(if (cursorModeEnabled) Color.parseColor("#34D399") else Color.WHITE)
        }
        if (::tvHudScrollBtn.isInitialized) {
            tvHudScrollBtn.text = if (scrollModeEnabled) "Scroll ON" else "Scroll"
            tvHudScrollBtn.setTextColor(if (scrollModeEnabled) Color.parseColor("#FBBF24") else Color.WHITE)
        }
        if (::tvCursorView.isInitialized) {
            val strokeHex = if (scrollModeEnabled) "#F59E0B" else "#10B981"
            tvCursorView.background = GradientDrawable().apply {
                shape = GradientDrawable.OVAL
                setColor(Color.parseColor("#E6FFFFFF"))
                setStroke(UiHelpers.dp(this@PlayerActivity, 2), Color.parseColor(strokeHex))
            }
        }
    }

    private fun toggleCursorMode(forceState: Boolean? = null) {
        val next = forceState ?: !cursorModeEnabled
        cursorModeEnabled = next
        if (!next) {
            scrollModeEnabled = false
        }
        if (next) {
            hideTvHud()
            if (cursorX <= 0f || cursorY <= 0f) {
                cursorX = (rootContainer.width.takeIf { it > 0 } ?: resources.displayMetrics.widthPixels) / 2f
                cursorY = (rootContainer.height.takeIf { it > 0 } ?: resources.displayMetrics.heightPixels) / 2f
            }
            applyCursorPosition()
            tvCursorView.visibility = View.VISIBLE
            tvCursorView.bringToFront()
            showTvToast("Cursor ON · Arrows Move · OK Click · Ch± Scroll · Back Off")
        } else {
            tvCursorView.visibility = View.GONE
            showTvToast("Cursor OFF")
        }
        updateCursorButton()
    }

    private fun toggleScrollMode(forceState: Boolean? = null) {
        val next = forceState ?: !scrollModeEnabled
        scrollModeEnabled = next
        if (next) {
            hideTvHud()
            cursorModeEnabled = true
            if (cursorX <= 0f || cursorY <= 0f) {
                cursorX = (rootContainer.width.takeIf { it > 0 } ?: resources.displayMetrics.widthPixels) / 2f
                cursorY = (rootContainer.height.takeIf { it > 0 } ?: resources.displayMetrics.heightPixels) / 2f
            }
            applyCursorPosition()
            tvCursorView.visibility = View.VISIBLE
            tvCursorView.bringToFront()
            showTvToast("Scroll ON · Arrows Scroll List · OK Click · Back Off")
        } else {
            showTvToast(if (cursorModeEnabled) "Scroll OFF · Cursor Move Mode" else "Scroll OFF")
        }
        updateCursorButton()
    }

    private fun applyCursorPosition() {
        if (!::tvCursorView.isInitialized) return
        val w = (rootContainer.width.takeIf { it > 0 } ?: resources.displayMetrics.widthPixels).toFloat()
        val h = (rootContainer.height.takeIf { it > 0 } ?: resources.displayMetrics.heightPixels).toFloat()
        val half = UiHelpers.dp(this, 11).toFloat()
        cursorX = cursorX.coerceIn(half, (w - half).coerceAtLeast(half))
        cursorY = cursorY.coerceIn(half, (h - half).coerceAtLeast(half))
        tvCursorView.translationX = cursorX - half
        tvCursorView.translationY = cursorY - half
    }

    private fun moveCursor(dirX: Int, dirY: Int, stepBoost: Boolean = false) {
        if (!cursorModeEnabled) toggleCursorMode(true)
        val now = SystemClock.uptimeMillis()
        if (!stepBoost && now - lastCursorMoveAt < 260L) {
            cursorAccelStep = (cursorAccelStep + 1).coerceAtMost(8)
        } else if (!stepBoost) {
            cursorAccelStep = 0
        }
        lastCursorMoveAt = now
        val dpStep = if (stepBoost) 38 else (18 + cursorAccelStep * 5)
        val pxStep = UiHelpers.dp(this, dpStep).toFloat()
        cursorX += dirX * pxStep
        cursorY += dirY * pxStep
        applyCursorPosition()
        tvCursorView.bringToFront()
    }

    private fun dispatchTapAtRoot(rootX: Float, rootY: Float) {
        if (webViewCrashed) return
        val targetView: View = fullscreenContainer ?: webView
        val rootLoc = IntArray(2)
        val targetLoc = IntArray(2)
        rootContainer.getLocationOnScreen(rootLoc)
        targetView.getLocationOnScreen(targetLoc)
        val localX = (rootX + rootLoc[0] - targetLoc[0]).coerceIn(1f, (targetView.width - 1).coerceAtLeast(1).toFloat())
        val localY = (rootY + rootLoc[1] - targetLoc[1]).coerceIn(1f, (targetView.height - 1).coerceAtLeast(1).toFloat())

        val downTime = SystemClock.uptimeMillis()
        val down = MotionEvent.obtain(downTime, downTime, MotionEvent.ACTION_DOWN, localX, localY, 0).apply {
            source = InputDevice.SOURCE_TOUCHSCREEN
        }
        targetView.dispatchTouchEvent(down)
        down.recycle()
        hudHandler.postDelayed({
            val up = MotionEvent.obtain(downTime, SystemClock.uptimeMillis(), MotionEvent.ACTION_UP, localX, localY, 0).apply {
                source = InputDevice.SOURCE_TOUCHSCREEN
            }
            targetView.dispatchTouchEvent(up)
            up.recycle()
        }, 45L)
    }

    private fun dispatchScrollAtRoot(rootX: Float, rootY: Float, dirX: Int, dirY: Int) {
        if (webViewCrashed) return
        val targetView: View = fullscreenContainer ?: webView
        val rootLoc = IntArray(2)
        val targetLoc = IntArray(2)
        rootContainer.getLocationOnScreen(rootLoc)
        targetView.getLocationOnScreen(targetLoc)
        val maxW = (targetView.width - 10).coerceAtLeast(10).toFloat()
        val maxH = (targetView.height - 10).coerceAtLeast(10).toFloat()
        val startX = (rootX + rootLoc[0] - targetLoc[0]).coerceIn(10f, maxW)
        val startY = (rootY + rootLoc[1] - targetLoc[1]).coerceIn(10f, maxH)

        // Finger drags opposite of scroll direction (drag up to scroll list down)
        val totalDragPx = UiHelpers.dp(this, 200).toFloat()
        val steps = 8
        val stepDx = (-dirX * totalDragPx) / steps
        val stepDy = (-dirY * totalDragPx) / steps

        val downTime = SystemClock.uptimeMillis()
        val down = MotionEvent.obtain(downTime, downTime, MotionEvent.ACTION_DOWN, startX, startY, 0).apply {
            source = InputDevice.SOURCE_TOUCHSCREEN
        }
        targetView.dispatchTouchEvent(down)
        down.recycle()

        var curX = startX
        var curY = startY
        for (i in 1..steps) {
            val delay = i * 18L
            val nextX = (startX + stepDx * i).coerceIn(4f, maxW)
            val nextY = (startY + stepDy * i).coerceIn(4f, maxH)
            curX = nextX
            curY = nextY
            val isLast = (i == steps)
            hudHandler.postDelayed({
                val move = MotionEvent.obtain(downTime, SystemClock.uptimeMillis(), MotionEvent.ACTION_MOVE, nextX, nextY, 0).apply {
                    source = InputDevice.SOURCE_TOUCHSCREEN
                }
                targetView.dispatchTouchEvent(move)
                move.recycle()
                if (isLast) {
                    val up = MotionEvent.obtain(downTime, SystemClock.uptimeMillis(), MotionEvent.ACTION_UP, curX, curY, 0).apply {
                        source = InputDevice.SOURCE_TOUCHSCREEN
                    }
                    targetView.dispatchTouchEvent(up)
                    up.recycle()
                }
            }, delay)
        }
    }

    private fun scrollUnderCursor(dirX: Int = 0, dirY: Int = 0) {
        val w = (rootContainer.width.takeIf { it > 0 } ?: resources.displayMetrics.widthPixels).toFloat()
        val h = (rootContainer.height.takeIf { it > 0 } ?: resources.displayMetrics.heightPixels).toFloat()
        val sx = if (cursorX > 0f) cursorX else w / 2f
        val sy = if (cursorY > 0f) cursorY else h / 2f
        dispatchScrollAtRoot(sx, sy, dirX, dirY)
        val msg = when {
            dirY < 0 -> "Scroll Up"
            dirY > 0 -> "Scroll Down"
            dirX < 0 -> "Scroll Left"
            else -> "Scroll Right"
        }
        showTvToast(msg)
    }

    private fun dispatchWebKey(keyCode: Int) {
        if (webViewCrashed) return
        val now = SystemClock.uptimeMillis()
        webView.dispatchKeyEvent(KeyEvent(now, now, KeyEvent.ACTION_DOWN, keyCode, 0))
        webView.dispatchKeyEvent(KeyEvent(now, now + 20L, KeyEvent.ACTION_UP, keyCode, 0))
    }

    private fun clickAtCursor() {
        val w = (rootContainer.width.takeIf { it > 0 } ?: resources.displayMetrics.widthPixels).toFloat()
        val h = (rootContainer.height.takeIf { it > 0 } ?: resources.displayMetrics.heightPixels).toFloat()
        if (cursorX <= 0f || cursorY <= 0f) {
            cursorX = w / 2f
            cursorY = h / 2f
            applyCursorPosition()
        }
        dispatchTapAtRoot(cursorX, cursorY)
        showTvToast("Clicked")
    }

    private fun tapWebCenter() {
        val w = (rootContainer.width.takeIf { it > 0 } ?: resources.displayMetrics.widthPixels).toFloat()
        val h = (rootContainer.height.takeIf { it > 0 } ?: resources.displayMetrics.heightPixels).toFloat()
        dispatchTapAtRoot(w / 2f, h / 2f)
    }

    private fun togglePlayPauseSmart(preferMode: String = "toggle") {
        if (webViewCrashed) return
        val jsAction = when (preferMode) {
            "play" -> "v.play().catch(function(){});"
            "pause" -> "v.pause();"
            else -> "if(v.paused){v.play().catch(function(){});}else{v.pause();}"
        }
        val script = "(function(){var hit=0;function walk(d){if(!d)return;d.querySelectorAll('video').forEach(function(v){hit++;try{\$jsAction}catch(e){}});d.querySelectorAll('iframe').forEach(function(f){try{walk(f.contentDocument);}catch(e){}});}walk(document);return hit>0?'HANDLED':'NONE';})();"
        webView.evaluateJavascript(script) { res ->
            if (res == null || !res.contains("HANDLED")) {
                tapWebCenter()
            }
            showTvToast(if (preferMode == "pause") "Pause" else if (preferMode == "play") "Play" else "Play / Pause")
        }
    }

    private fun seekRelativeSmart(deltaSec: Int) {
        if (webViewCrashed) return
        val label = if (deltaSec < 0) "\${deltaSec}s" else "+\${deltaSec}s"
        val script = "(function(){var hit=0;function walk(d){if(!d)return;d.querySelectorAll('video').forEach(function(v){hit++;try{v.currentTime=Math.max(0,Math.min((v.duration||1e9),(v.currentTime||0)+(\$deltaSec)));}catch(e){}});d.querySelectorAll('iframe').forEach(function(f){try{walk(f.contentDocument);}catch(e){}});}walk(document);return hit>0?'HANDLED':'NONE';})();"
        webView.evaluateJavascript(script) { res ->
            if (res == null || !res.contains("HANDLED")) {
                dispatchWebKey(if (deltaSec < 0) KeyEvent.KEYCODE_DPAD_LEFT else KeyEvent.KEYCODE_DPAD_RIGHT)
            }
            showTvToast(label)
        }
    }

    private fun toggleMuteSmart() {
        if (webViewCrashed) return
        val script = "(function(){var hit=0;function walk(d){if(!d)return;d.querySelectorAll('video').forEach(function(v){hit++;try{v.muted=!v.muted;}catch(e){}});d.querySelectorAll('iframe').forEach(function(f){try{walk(f.contentDocument);}catch(e){}});}walk(document);return hit>0?'HANDLED':'NONE';})();"
        webView.evaluateJavascript(script) { res ->
            if (res == null || !res.contains("HANDLED")) {
                val am = getSystemService(Context.AUDIO_SERVICE) as? AudioManager
                runCatching {
                    am?.adjustStreamVolume(AudioManager.STREAM_MUSIC, AudioManager.ADJUST_TOGGLE_MUTE, AudioManager.FLAG_SHOW_UI)
                }
            }
            showTvToast("Mute toggled")
        }
    }

    private fun adjustVolume(direction: Int) {
        val am = getSystemService(Context.AUDIO_SERVICE) as? AudioManager
        runCatching {
            am?.adjustStreamVolume(AudioManager.STREAM_MUSIC, direction, AudioManager.FLAG_SHOW_UI)
        }
    }

    private fun executeRemoteControl(cmd: String, delta: Int = 0) {
        when (cmd) {
            "play_pause" -> togglePlayPauseSmart("toggle")
            "play" -> togglePlayPauseSmart("play")
            "pause" -> togglePlayPauseSmart("pause")
            "seek_back" -> seekRelativeSmart(if (delta < 0) delta else -10)
            "seek_forward" -> seekRelativeSmart(if (delta > 0) delta else 10)
            "mute" -> toggleMuteSmart()
            "vol_up" -> adjustVolume(AudioManager.ADJUST_RAISE)
            "vol_down" -> adjustVolume(AudioManager.ADJUST_LOWER)
            "fullscreen" -> toggleInlineFullscreen()
            "cursor_toggle" -> toggleCursorMode()
            "scroll_mode_toggle" -> toggleScrollMode()
            "scroll_up" -> scrollUnderCursor(dirY = -1)
            "scroll_down" -> scrollUnderCursor(dirY = 1)
            "scroll_left" -> scrollUnderCursor(dirX = -1)
            "scroll_right" -> scrollUnderCursor(dirX = 1)
            "dpad_up" -> if (scrollModeEnabled) scrollUnderCursor(dirY = -1) else moveCursor(0, -1, stepBoost = true)
            "dpad_down" -> if (scrollModeEnabled) scrollUnderCursor(dirY = 1) else moveCursor(0, 1, stepBoost = true)
            "dpad_left" -> if (scrollModeEnabled) scrollUnderCursor(dirX = -1) else moveCursor(-1, 0, stepBoost = true)
            "dpad_right" -> if (scrollModeEnabled) scrollUnderCursor(dirX = 1) else moveCursor(1, 0, stepBoost = true)
            "dpad_ok" -> if (cursorModeEnabled) clickAtCursor() else { tapWebCenter(); showTvToast("OK / Play-Pause") }
            "tap_center" -> { tapWebCenter(); showTvToast("Tapped Center") }
            "hud_toggle" -> toggleTvHud()
            "back" -> {
                when {
                    scrollModeEnabled -> toggleScrollMode(false)
                    cursorModeEnabled -> toggleCursorMode(false)
                    tvHudVisible -> hideTvHud()
                    fullscreenContainer != null && !webViewCrashed -> webView.webChromeClient?.onHideCustomView()
                    isInlineFullscreen && receiveCastCode == null -> toggleInlineFullscreen(false)
                    else -> finish()
                }
            }
        }
    }

    private fun showLanguagePickerDialog() {
        val dialog = Dialog(this)
        dialog.window?.setBackgroundDrawableResource(android.R.color.transparent)
        val panel = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = UiHelpers.roundedBg(UiHelpers.COLOR_SURFACE, 12, this@PlayerActivity, UiHelpers.COLOR_BORDER_STRONG)
            setPadding(UiHelpers.dp(this@PlayerActivity, 18), UiHelpers.dp(this@PlayerActivity, 16), UiHelpers.dp(this@PlayerActivity, 18), UiHelpers.dp(this@PlayerActivity, 16))
            layoutParams = ViewGroup.LayoutParams(UiHelpers.dp(this@PlayerActivity, 360), ViewGroup.LayoutParams.WRAP_CONTENT)
        }
        panel.addView(TextView(this).apply {
            text = UiHelpers.formatHeading("Preferred Audio Language")
            setTextColor(Color.parseColor(UiHelpers.COLOR_TEXT))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 16f)
            UiHelpers.markDotHeading(this, bold = true)
            setPadding(0, 0, 0, UiHelpers.dp(this@PlayerActivity, 4))
        })
        panel.addView(TextView(this).apply {
            text = "Syncs between phone and TV. For players with an internal menu, use Cursor + Scroll ▲/▼."
            setTextColor(Color.parseColor(UiHelpers.COLOR_TEXT_MUTED))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 11.5f)
            setPadding(0, 0, 0, UiHelpers.dp(this@PlayerActivity, 10))
        })
        val listCol = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        var initialFocus: View? = null
        UserStore.PREFERRED_LANGUAGES.forEach { (code, label) ->
            val active = code == preferredLanguage
            val row = Button(this).apply {
                text = if (active) "✓  \$label" else label
                isAllCaps = false
                isFocusable = true
                gravity = Gravity.START or Gravity.CENTER_VERTICAL
                setTextColor(if (active) Color.parseColor("#34D399") else Color.parseColor(UiHelpers.COLOR_TEXT))
                setTypeface(UiHelpers.headingTypeface(), Typeface.BOLD)
                textSize = 13.5f
                background = UiHelpers.focusableBg(
                    if (active) UiHelpers.COLOR_SURFACE_ALT else UiHelpers.COLOR_BG,
                    8,
                    this@PlayerActivity,
                    if (active) "#10B981" else UiHelpers.COLOR_BORDER,
                    1,
                    "#FFFFFF",
                    2
                )
                setPadding(UiHelpers.dp(this@PlayerActivity, 14), 0, UiHelpers.dp(this@PlayerActivity, 14), 0)
                layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, UiHelpers.dp(this@PlayerActivity, 42)).apply {
                    setMargins(0, 0, 0, UiHelpers.dp(this@PlayerActivity, 5))
                }
                setOnClickListener {
                    preferredLanguage = code
                    userStore.setPreferredLanguage(code)
                    applyPreferredLanguageJs(webView)
                    loadCurrentStream()
                    showTvToast("Language: \$label")
                    dialog.dismiss()
                }
            }
            if (active) initialFocus = row
            listCol.addView(row)
        }
        panel.addView(ScrollView(this).apply {
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, UiHelpers.dp(this@PlayerActivity, 320))
            addView(listCol)
        })
        dialog.setContentView(panel)
        dialog.show()
        initialFocus?.post { initialFocus?.requestFocus() }
    }

    private fun applyPreferredLanguageJs(targetView: WebView?) {
        if (targetView == null || webViewCrashed) return
        val code = preferredLanguage.trim().lowercase()
        if (code.isBlank() || code == "auto") return
        val label = userStore.getLanguageLabel(code).lowercase()
        val js = "(function(){var code='\$code',name='\$label';function match(s){s=(s||'').toLowerCase();return s===code||s.indexOf(code)===0||s.indexOf(name)>=0;}function walk(d){if(!d)return;d.querySelectorAll('video').forEach(function(v){try{if(v.audioTracks&&v.audioTracks.length){var found=false;for(var k=0;k<v.audioTracks.length;k++){if(match(v.audioTracks[k].language)||match(v.audioTracks[k].label)){found=true;break;}}if(found){for(var i=0;i<v.audioTracks.length;i++){var t=v.audioTracks[i];t.enabled=match(t.language)||match(t.label);}}}if(v.textTracks&&v.textTracks.length){for(var j=0;j<v.textTracks.length;j++){var tt=v.textTracks[j];if(match(tt.language)||match(tt.label)){tt.mode='showing';}}}}catch(e){}});d.querySelectorAll('iframe').forEach(function(f){try{walk(f.contentDocument);}catch(e){}});}walk(document);})();"
        targetView.evaluateJavascript(js, null)
    }

    private fun showServerPickerDialog() {
        val dialog = Dialog(this)
        dialog.window?.setBackgroundDrawableResource(android.R.color.transparent)
        val panel = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = UiHelpers.roundedBg(UiHelpers.COLOR_SURFACE, 12, this@PlayerActivity, UiHelpers.COLOR_BORDER_STRONG)
            setPadding(UiHelpers.dp(this@PlayerActivity, 18), UiHelpers.dp(this@PlayerActivity, 16), UiHelpers.dp(this@PlayerActivity, 18), UiHelpers.dp(this@PlayerActivity, 16))
            layoutParams = ViewGroup.LayoutParams(UiHelpers.dp(this@PlayerActivity, 360), ViewGroup.LayoutParams.WRAP_CONTENT)
        }
        panel.addView(TextView(this).apply {
            text = UiHelpers.formatHeading("Select Stream Server")
            setTextColor(Color.parseColor(UiHelpers.COLOR_TEXT))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 16f)
            UiHelpers.markDotHeading(this, bold = true)
            setPadding(0, 0, 0, UiHelpers.dp(this@PlayerActivity, 10))
        })
        val listCol = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        val servers = when (item.mediaType) {
            "anime" -> StreamSources.ANIME_SERVERS
            "tv" -> StreamSources.TV_SERVERS
            else -> StreamSources.MOVIE_SERVERS
        }
        var initialFocus: View? = null
        servers.forEach { srv ->
            val active = srv.id == activeServerId
            val row = Button(this).apply {
                text = if (active) "✓  \${srv.label}" else srv.label
                isAllCaps = false
                isFocusable = true
                gravity = Gravity.START or Gravity.CENTER_VERTICAL
                setTextColor(if (active) Color.parseColor("#34D399") else Color.parseColor(UiHelpers.COLOR_TEXT))
                setTypeface(UiHelpers.headingTypeface(), Typeface.BOLD)
                textSize = 13.5f
                background = UiHelpers.focusableBg(
                    if (active) UiHelpers.COLOR_SURFACE_ALT else UiHelpers.COLOR_BG,
                    8,
                    this@PlayerActivity,
                    if (active) "#10B981" else UiHelpers.COLOR_BORDER,
                    1,
                    "#FFFFFF",
                    2
                )
                setPadding(UiHelpers.dp(this@PlayerActivity, 14), 0, UiHelpers.dp(this@PlayerActivity, 14), 0)
                layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, UiHelpers.dp(this@PlayerActivity, 44)).apply {
                    setMargins(0, 0, 0, UiHelpers.dp(this@PlayerActivity, 6))
                }
                setOnClickListener {
                    activeServerId = srv.id
                    renderServerChips()
                    loadCurrentStream()
                    showTvToast("Server: \${srv.label}")
                    dialog.dismiss()
                }
            }
            if (active) initialFocus = row
            listCol.addView(row)
        }
        if (item.mediaType == "anime") {
            listCol.addView(Button(this).apply {
                text = if (animeDub) "Audio: DUB  (switch to SUB)" else "Audio: SUB  (switch to DUB)"
                isAllCaps = false
                isFocusable = true
                setTextColor(Color.WHITE)
                setTypeface(UiHelpers.headingTypeface(), Typeface.BOLD)
                textSize = 13f
                background = UiHelpers.focusableBg(UiHelpers.COLOR_ACCENT, 8, this@PlayerActivity, UiHelpers.COLOR_ACCENT, 1, "#FFFFFF", 2)
                layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, UiHelpers.dp(this@PlayerActivity, 44)).apply {
                    setMargins(0, UiHelpers.dp(this@PlayerActivity, 6), 0, 0)
                }
                setOnClickListener {
                    animeDub = !animeDub
                    renderServerChips()
                    loadCurrentStream()
                    showTvToast(if (animeDub) "Audio: DUB" else "Audio: SUB")
                    dialog.dismiss()
                }
            })
        }
        panel.addView(ScrollView(this).apply {
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, UiHelpers.dp(this@PlayerActivity, 320))
            addView(listCol)
        })
        dialog.setContentView(panel)
        dialog.show()
        initialFocus?.post { initialFocus?.requestFocus() }
    }

    private fun showEpisodePickerDialog() {
        if (item.mediaType != "tv" && item.mediaType != "anime") return
        val dialog = Dialog(this)
        dialog.window?.setBackgroundDrawableResource(android.R.color.transparent)
        val panel = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = UiHelpers.roundedBg(UiHelpers.COLOR_SURFACE, 12, this@PlayerActivity, UiHelpers.COLOR_BORDER_STRONG)
            setPadding(UiHelpers.dp(this@PlayerActivity, 18), UiHelpers.dp(this@PlayerActivity, 16), UiHelpers.dp(this@PlayerActivity, 18), UiHelpers.dp(this@PlayerActivity, 16))
            layoutParams = ViewGroup.LayoutParams(UiHelpers.dp(this@PlayerActivity, 360), ViewGroup.LayoutParams.WRAP_CONTENT)
        }
        panel.addView(TextView(this).apply {
            text = UiHelpers.formatHeading(if (item.mediaType == "tv") "Season \$activeSeason · Episodes" else "Episodes")
            setTextColor(Color.parseColor(UiHelpers.COLOR_TEXT))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 16f)
            UiHelpers.markDotHeading(this, bold = true)
            setPadding(0, 0, 0, UiHelpers.dp(this@PlayerActivity, 10))
        })

        val stepRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            setPadding(0, 0, 0, UiHelpers.dp(this@PlayerActivity, 10))
        }
        stepRow.addView(Button(this).apply {
            text = "‹ Prev Ep"
            isAllCaps = false
            isFocusable = true
            setTextColor(Color.WHITE)
            background = UiHelpers.focusableBg(UiHelpers.COLOR_BG, 8, this@PlayerActivity, UiHelpers.COLOR_BORDER_STRONG, 1, "#34D399", 2)
            layoutParams = LinearLayout.LayoutParams(0, UiHelpers.dp(this@PlayerActivity, 42), 1f).apply {
                setMargins(0, 0, UiHelpers.dp(this@PlayerActivity, 6), 0)
            }
            setOnClickListener {
                if (activeEpisode > 1) {
                    activeEpisode -= 1
                    renderEpisodeControls()
                    loadCurrentStream()
                    showTvToast("Episode \$activeEpisode")
                    dialog.dismiss()
                }
            }
        })
        stepRow.addView(Button(this).apply {
            text = "Next Ep ›"
            isAllCaps = false
            isFocusable = true
            setTextColor(Color.WHITE)
            background = UiHelpers.focusableBg(UiHelpers.COLOR_ACCENT, 8, this@PlayerActivity, UiHelpers.COLOR_ACCENT, 1, "#FFFFFF", 2)
            layoutParams = LinearLayout.LayoutParams(0, UiHelpers.dp(this@PlayerActivity, 42), 1f)
            setOnClickListener {
                activeEpisode += 1
                renderEpisodeControls()
                loadCurrentStream()
                showTvToast("Episode \$activeEpisode")
                dialog.dismiss()
            }
        })
        panel.addView(stepRow)

        val listCol = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        val eps = if (item.mediaType == "anime") {
            val total = (item.totalEpisodes ?: item.episodes.size).coerceAtLeast(12).coerceAtMost(200)
            (1..total).map { EpisodeInfo(1, it, "Episode \$it") }
        } else {
            item.episodes.filter { it.season == activeSeason }.ifEmpty {
                (1..20).map { EpisodeInfo(activeSeason, it, "Episode \$it") }
            }
        }
        var activeBtn: View? = null
        eps.forEach { ep ->
            val isAct = ep.episode == activeEpisode
            val b = Button(this).apply {
                text = if (isAct) "✓  E\${ep.episode} · \${ep.title}" else "E\${ep.episode} · \${ep.title}"
                isAllCaps = false
                isFocusable = true
                gravity = Gravity.START or Gravity.CENTER_VERTICAL
                maxLines = 1
                ellipsize = TextUtils.TruncateAt.END
                setTextColor(if (isAct) Color.parseColor("#34D399") else Color.parseColor(UiHelpers.COLOR_TEXT))
                textSize = 13f
                background = UiHelpers.focusableBg(
                    if (isAct) UiHelpers.COLOR_SURFACE_ALT else UiHelpers.COLOR_BG,
                    8,
                    this@PlayerActivity,
                    if (isAct) "#10B981" else UiHelpers.COLOR_BORDER,
                    1,
                    "#FFFFFF",
                    2
                )
                setPadding(UiHelpers.dp(this@PlayerActivity, 12), 0, UiHelpers.dp(this@PlayerActivity, 12), 0)
                layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, UiHelpers.dp(this@PlayerActivity, 42)).apply {
                    setMargins(0, 0, 0, UiHelpers.dp(this@PlayerActivity, 5))
                }
                setOnClickListener {
                    activeEpisode = ep.episode
                    renderEpisodeControls()
                    loadCurrentStream()
                    showTvToast("Episode \${ep.episode}")
                    dialog.dismiss()
                }
            }
            if (isAct) activeBtn = b
            listCol.addView(b)
        }
        panel.addView(ScrollView(this).apply {
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, UiHelpers.dp(this@PlayerActivity, 270))
            addView(listCol)
        })
        dialog.setContentView(panel)
        dialog.show()
        activeBtn?.post { activeBtn?.requestFocus() }
    }

    private fun updateCastButton() {
        val code = receiveCastCode ?: pairedCastCode
        if (code != null) {
            castBtn.text = if (receiveCastCode != null) "RX \${code.take(3)}" else "TV \${code.take(3)}"
            castBtn.setTextColor(Color.parseColor("#34D399"))
            castBtn.background = UiHelpers.focusableBg(UiHelpers.COLOR_SURFACE_ALT, UiHelpers.btnRadiusDp(), this, "#10B981", 1, "#34D399", 2)
        } else {
            castBtn.text = "Cast"
            castBtn.setTextColor(Color.parseColor(UiHelpers.COLOR_TEXT))
            castBtn.background = UiHelpers.focusableBg(UiHelpers.COLOR_SURFACE, UiHelpers.btnRadiusDp(), this, UiHelpers.COLOR_BORDER)
        }
    }

    private fun pushCastStateIfPaired(forceReload: Boolean = false) {
        if (receiveCastCode != null) return
        val code = pairedCastCode ?: return
        val base = userStore.getCastServerUrl().takeIf { it.isNotBlank() } ?: return
        if (!forceReload && !userStore.isCastAutoSyncEnabled()) return
        val syncKey = "\$code:\${item.imdbId}:\$activeSeason:\$activeEpisode:\$activeServerId:\$animeDub:\$preferredLanguage:\${item.tmdbId.orEmpty()}:\${item.malId.orEmpty()}"
        if (!forceReload && lastSyncedCastKey == syncKey) return
        lastSyncedCastKey = syncKey
        val payload = JSONObject().apply {
            put("action", if (forceReload) "reload" else "load")
            put("media", item.toJson())
            put("season", activeSeason)
            put("episode", activeEpisode)
            put("serverId", activeServerId)
            put("dub", animeDub)
            put("language", preferredLanguage)
            put("controllerName", "Android App")
            put("nonce", System.currentTimeMillis())
        }
        repo.runAsync({ repo.sendCastCommand(base, code, payload) }) { _ -> }
    }

    private fun updateSaveButton() {
        val saved = userStore.isSaved(item.imdbId)
        saveBtn.text = if (saved) "✓ Saved" else "+ Save"
        saveBtn.background = UiHelpers.focusableBg(
            if (saved) UiHelpers.COLOR_SURFACE_ALT else UiHelpers.COLOR_SURFACE,
            UiHelpers.btnRadiusDp(),
            this,
            if (saved) UiHelpers.COLOR_ACCENT else UiHelpers.COLOR_BORDER,
            1,
            if (saved) "#FFFFFF" else UiHelpers.COLOR_ACCENT,
            2
        )
    }

    private fun toggleInlineFullscreen(forceState: Boolean? = null) {
        val next = forceState ?: !isInlineFullscreen
        isInlineFullscreen = next
        if (next) {
            topBar.visibility = View.GONE
            topDivider.visibility = View.GONE
            belowScroll.visibility = View.GONE
            playerBox.layoutParams = (playerBox.layoutParams as LinearLayout.LayoutParams).apply {
                height = LinearLayout.LayoutParams.MATCH_PARENT
            }
            fullscreenBtn.text = "Exit Full"
            setFullscreenSystemBars(true)
            webView.requestFocus()
        } else {
            topBar.visibility = View.VISIBLE
            topDivider.visibility = View.VISIBLE
            belowScroll.visibility = View.VISIBLE
            playerBox.layoutParams = (playerBox.layoutParams as LinearLayout.LayoutParams).apply {
                height = playerHeightNormal
            }
            fullscreenBtn.text = "Fullscreen"
            setFullscreenSystemBars(false)
        }
        playerBox.requestLayout()
    }

    private fun updateShieldCounter() {
        val streamCount = detectedMediaStreams.size
        downloadBtn.text = if (streamCount > 0) "Download (\$streamCount)" else "Download"
        shieldStatusView.text =
            "Ad, Popup & Privacy Shield Active · \${AdBlocker.blockedCounter.get()} ads/trackers blocked · Reduced UA & popup tabs blocked"
    }

    private fun resolveMetadataOnDevice() {
        if (item.mediaType == "anime") {
            val alId = item.resolvedAnilistId()
            repo.runAsync({
                val mapping = repo.fetchAnimeMapping(alId)
                val full = if (item.synopsis.isNullOrBlank() || item.episodes.isEmpty()) {
                    repo.fetchAnimeById(alId)
                } else null
                mapping to full
            }) { (mapping, full) ->
                val hadNoMal = item.malId.isNullOrBlank() && (!mapping?.malId.isNullOrBlank() || !full?.malId.isNullOrBlank())
                if (mapping != null) animeMapping = mapping
                if (full != null || mapping?.malId != null) {
                    item = item.copy(
                        malId = item.malId ?: mapping?.malId ?: full?.malId,
                        title = full?.title?.ifBlank { item.title } ?: item.title,
                        synopsis = item.synopsis ?: full?.synopsis,
                        rating = item.rating ?: full?.rating,
                        posterUrl = item.posterUrl ?: full?.posterUrl,
                        backdropUrl = item.backdropUrl ?: full?.backdropUrl,
                        totalEpisodes = item.totalEpisodes ?: full?.totalEpisodes,
                        episodes = if (item.episodes.isNotEmpty()) item.episodes else (full?.episodes ?: emptyList())
                    )
                    topTitleView.text = item.title
                    renderEpisodeControls()
                    renderDetails()
                    if (hadNoMal && activeServerId == "zokoanime-anime" && currentEmbedUrl == null) {
                        loadCurrentStream()
                    }
                }
            }
            return
        }

        val needsDetails = item.tmdbId.isNullOrBlank() || item.synopsis.isNullOrBlank() ||
            (item.mediaType == "tv" && item.episodes.isEmpty())
        if (!needsDetails || !item.imdbId.startsWith("tt", true)) return

        repo.runAsync({
            repo.fetchDetails(item.imdbId, item.mediaType)
        }) { remote ->
            if (remote != null) {
                val hadNoTmdb = item.tmdbId.isNullOrBlank() && !remote.tmdbId.isNullOrBlank()
                val prevType = item.mediaType
                val nextType = if (item.mediaType == "tv" || remote.mediaType == "tv") "tv" else "movie"
                item = item.copy(
                    tmdbId = item.tmdbId ?: remote.tmdbId,
                    mediaType = nextType,
                    title = if (item.title.startsWith("IMDb Feature", true)) remote.title else item.title,
                    year = item.year ?: remote.year,
                    runtime = item.runtime ?: remote.runtime,
                    genres = if (item.genres.size > 1) item.genres else remote.genres,
                    director = item.director ?: remote.director,
                    cast = item.cast.ifBlank { remote.cast },
                    synopsis = item.synopsis ?: remote.synopsis,
                    rating = item.rating ?: remote.rating,
                    posterUrl = item.posterUrl ?: remote.posterUrl,
                    backdropUrl = item.backdropUrl ?: remote.backdropUrl,
                    languages = if (item.languages.isNotEmpty()) item.languages else remote.languages,
                    regions = if (item.regions.isNotEmpty()) item.regions else remote.regions,
                    episodes = if (item.episodes.isNotEmpty()) item.episodes else remote.episodes
                )
                if (prevType != "tv" && nextType == "tv") {
                    activeServerId = StreamSources.TV_SERVERS.first().id
                }
                topTitleView.text = item.title
                renderServerChips()
                renderEpisodeControls()
                renderDetails()
                if (hadNoTmdb || currentEmbedUrl == null || (prevType != nextType)) {
                    loadCurrentStream()
                }
            }
        }
    }

    private fun renderServerChips() {
        serverStrip.removeAllViews()
        val servers = when (item.mediaType) {
            "anime" -> StreamSources.ANIME_SERVERS
            "tv" -> StreamSources.TV_SERVERS
            else -> StreamSources.MOVIE_SERVERS
        }
        servers.forEach { srv ->
            serverStrip.addView(UiHelpers.makeChipButton(this, srv.label, srv.id == activeServerId) {
                activeServerId = srv.id
                renderServerChips()
                loadCurrentStream()
            })
        }
        if (item.mediaType == "anime") {
            serverStrip.addView(UiHelpers.makeChipButton(this, if (animeDub) "Audio: DUB" else "Audio: SUB", animeDub) {
                animeDub = !animeDub
                renderServerChips()
                loadCurrentStream()
            })
        }
    }

    private fun renderEpisodeControls() {
        episodeControlsContainer.removeAllViews()
        if (item.mediaType != "tv" && item.mediaType != "anime") return

        val seasons = if (item.mediaType == "tv" && item.episodes.isNotEmpty()) {
            item.episodes.map { it.season }.distinct().sorted()
        } else {
            listOf(1)
        }

        if (item.mediaType == "tv" && seasons.size > 1) {
            val seasonRow = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
            seasons.forEach { s ->
                seasonRow.addView(UiHelpers.makeChipButton(this, "Season \$s", s == activeSeason) {
                    activeSeason = s
                    activeEpisode = 1
                    renderEpisodeControls()
                    loadCurrentStream()
                })
            }
            episodeControlsContainer.addView(HorizontalScrollView(this).apply {
                isHorizontalScrollBarEnabled = false
                setPadding(0, 0, 0, UiHelpers.dp(this@PlayerActivity, 8))
                addView(seasonRow)
            })
        }

        val epRow = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        val epsForSeason = if (item.mediaType == "anime") {
            val total = (item.totalEpisodes ?: item.episodes.size).coerceAtLeast(12).coerceAtMost(200)
            (1..total).map { EpisodeInfo(1, it, "Ep \$it") }
        } else {
            item.episodes.filter { it.season == activeSeason }.ifEmpty {
                (1..20).map { EpisodeInfo(activeSeason, it, "Ep \$it") }
            }
        }

        epsForSeason.forEach { ep ->
            val label = if (item.mediaType == "tv") "E\${ep.episode}" else "Ep \${ep.episode}"
            epRow.addView(UiHelpers.makeChipButton(this, label, ep.episode == activeEpisode) {
                activeEpisode = ep.episode
                renderEpisodeControls()
                loadCurrentStream()
            })
        }
        episodeControlsContainer.addView(HorizontalScrollView(this).apply {
            isHorizontalScrollBarEnabled = false
            addView(epRow)
        })
    }

    private fun renderDetails() {
        val metaLine = listOfNotNull(
            item.year?.toString(),
            item.runtime,
            item.rating?.let { String.format(Locale.US, "★ %.1f", it) },
            item.genres.joinToString(", ").takeIf { it.isNotEmpty() }
        ).joinToString(" · ")
        val sb = StringBuilder()
        if (metaLine.isNotEmpty()) sb.append(metaLine).append("\\n\\n")
        if (!item.synopsis.isNullOrBlank()) sb.append(item.synopsis).append("\\n\\n")
        if (!item.director.isNullOrBlank()) sb.append("Director / Studio: ").append(item.director).append("\\n")
        if (item.cast.isNotBlank()) sb.append("Cast: ").append(item.cast).append("\\n")
        sb.append("ID: ").append(item.imdbId)
        if (!item.tmdbId.isNullOrBlank()) sb.append(" · TMDB: ").append(item.tmdbId)
        detailsView.text = sb.toString().trim()
    }

    private fun loadCurrentStream() {
        detectedMediaStreams.clear()
        updateShieldCounter()

        val url = when (item.mediaType) {
            "anime" -> StreamSources.getAnimeEmbedUrl(activeServerId, item, activeEpisode, animeDub, animeMapping?.malId)
            "tv" -> StreamSources.getTvEmbedUrl(activeServerId, item, activeSeason, activeEpisode, preferredLanguage)
            else -> StreamSources.getMovieEmbedUrl(activeServerId, item, preferredLanguage)
        }
        currentEmbedUrl = url

        if (url != null) {
            playerPlaceholder.visibility = View.GONE
            webView.visibility = View.VISIBLE
            playerProgress.progress = 15
            playerProgress.visibility = View.VISIBLE
            // Load embed inside a full-bleed iframe matching the web player so providers like 2Embed
            // see proper iframe context (window.self !== window.top), genuine referrerpolicy="no-referrer",
            // and can switch nested mirror iframes without main-frame redirect blocking.
            val isHdPlay4u = activeServerId.startsWith("hdplay4u")
            val refPolicy = if (isHdPlay4u) "origin-when-cross-origin" else "no-referrer"
            val allowAttr = if (isHdPlay4u) {
                "autoplay; encrypted-media; fullscreen; picture-in-picture; clipboard-write"
            } else {
                "autoplay; fullscreen; picture-in-picture; encrypted-media"
            }
            val safeSrc = TextUtils.htmlEncode(url)
            val iframeHtml = """<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no" />
<meta name="referrer" content="\$refPolicy" />
<style>
html,body{margin:0;padding:0;width:100%;height:100%;background:#000;overflow:hidden;}
iframe{position:fixed;inset:0;width:100%;height:100%;border:0;background:#000;}
</style>
</head>
<body>
<iframe id="om-player-frame" tabindex="0" src="\$safeSrc" allow="\$allowAttr" allowfullscreen="true" referrerpolicy="\$refPolicy"></iframe>
</body>
</html>"""
            webView.loadDataWithBaseURL(
                "https://openmovies.app/",
                iframeHtml,
                "text/html",
                "UTF-8",
                null
            )
            if (UiHelpers.isTvDevice(this)) {
                webView.requestFocus()
            }
            pushCastStateIfPaired(forceReload = false)
        } else {
            showMissingTmdbFallback()
        }
    }

    private fun showMissingTmdbFallback() {
        webView.visibility = View.GONE
        playerProgress.visibility = View.GONE
        playerPlaceholder.visibility = View.VISIBLE
        playerPlaceholder.removeAllViews()

        val isAnimeMissingMal = item.mediaType == "anime"
        playerPlaceholder.addView(TextView(this).apply {
            text = UiHelpers.formatHeading(
                if (isAnimeMissingMal) "MAL ID needed for ZokoAnime" else "TMDB ID needed for this server"
            )
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
            setTypeface(UiHelpers.headingTypeface(), Typeface.BOLD)
            gravity = Gravity.CENTER
        })
        playerPlaceholder.addView(TextView(this).apply {
            text = if (isAnimeMissingMal) {
                "Switch to Server 1 · Vidrift to stream this anime directly using its AniList ID."
            } else {
                "Switch to Server 9 · MultiEmbed (uses IMDb ID directly) or enter a TMDB ID below."
            }
            setTextColor(Color.parseColor("#B4B4B8"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
            gravity = Gravity.CENTER
            setPadding(0, UiHelpers.dp(this@PlayerActivity, 6), 0, UiHelpers.dp(this@PlayerActivity, 12))
        })

        val switchBtn = Button(this).apply {
            text = if (isAnimeMissingMal) "Switch to Server 1 · Vidrift" else "Switch to Server 9 · MultiEmbed"
            isAllCaps = false
            setTypeface(UiHelpers.headingTypeface(), Typeface.BOLD)
            setTextColor(Color.WHITE)
            textSize = 12f
            background = UiHelpers.roundedBg(UiHelpers.COLOR_ACCENT, UiHelpers.btnRadiusDp(), this@PlayerActivity)
            setPadding(UiHelpers.dp(this@PlayerActivity, 14), 0, UiHelpers.dp(this@PlayerActivity, 14), 0)
            setOnClickListener {
                activeServerId = when (item.mediaType) {
                    "anime" -> "vidrift-anime"
                    "tv" -> "multiembed-tv"
                    else -> "multiembed-movie"
                }
                renderServerChips()
                loadCurrentStream()
            }
        }
        playerPlaceholder.addView(switchBtn)

        val tmdbRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
            setPadding(0, UiHelpers.dp(this@PlayerActivity, 10), 0, 0)
        }
        val tmdbInput = EditText(this).apply {
            hint = if (isAnimeMissingMal) "MAL ID (e.g. 16498)" else "TMDB ID (e.g. 27205)"
            setHintTextColor(Color.parseColor("#8A8A8E"))
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
            inputType = InputType.TYPE_CLASS_NUMBER
            background = UiHelpers.roundedBg("#18181B", UiHelpers.btnRadiusDp(), this@PlayerActivity, "#3F3F46")
            setPadding(UiHelpers.dp(this@PlayerActivity, 10), UiHelpers.dp(this@PlayerActivity, 6), UiHelpers.dp(this@PlayerActivity, 10), UiHelpers.dp(this@PlayerActivity, 6))
            layoutParams = LinearLayout.LayoutParams(UiHelpers.dp(this@PlayerActivity, 150), UiHelpers.dp(this@PlayerActivity, 36)).apply {
                setMargins(0, 0, UiHelpers.dp(this@PlayerActivity, 8), 0)
            }
        }
        val applyBtn = Button(this).apply {
            text = UiHelpers.formatHeading("Load")
            isAllCaps = false
            setTextColor(Color.WHITE)
            setTypeface(UiHelpers.headingTypeface(), Typeface.BOLD)
            textSize = 12f
            background = UiHelpers.roundedBg("#18181B", UiHelpers.btnRadiusDp(), this@PlayerActivity, "#3F3F46")
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, UiHelpers.dp(this@PlayerActivity, 36))
            setOnClickListener {
                val entered = tmdbInput.text?.toString()?.filter { it.isDigit() }.orEmpty()
                if (entered.isNotEmpty()) {
                    item = if (isAnimeMissingMal) item.copy(malId = entered) else item.copy(tmdbId = entered)
                    renderDetails()
                    loadCurrentStream()
                }
            }
        }
        tmdbRow.addView(tmdbInput)
        tmdbRow.addView(applyBtn)
        playerPlaceholder.addView(tmdbRow)
    }

    // ==================== NATIVE DEVICE DOWNLOADS SHEET ====================

    private fun showDownloadSheet() {
        val sheet = BottomSheetDialog(this)
        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.parseColor(UiHelpers.COLOR_SURFACE))
            setPadding(UiHelpers.dp(this@PlayerActivity, 18), UiHelpers.dp(this@PlayerActivity, 18), UiHelpers.dp(this@PlayerActivity, 18), UiHelpers.dp(this@PlayerActivity, 24))
        }

        box.addView(TextView(this).apply {
            text = "Download on Device — \${item.title}"
            setTextColor(Color.parseColor(UiHelpers.COLOR_TEXT))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 16.5f)
            setTypeface(UiHelpers.headingTypeface(), Typeface.BOLD)
        })
        box.addView(TextView(this).apply {
            text = "All mirror requests & downloads run directly from your phone with ad/popup blocking active."
            setTextColor(Color.parseColor(UiHelpers.COLOR_TEXT_MUTED))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
            setPadding(0, UiHelpers.dp(this@PlayerActivity, 4), 0, UiHelpers.dp(this@PlayerActivity, 14))
        })

        val hdhubUrl = StreamSources.getHdhub4uSearchUrl(item)
        if (hdhubUrl != null) {
            box.addView(Button(this).apply {
                text = "Search HDHub4u Downloads (Ad-Blocked In-App)"
                isAllCaps = false
                isFocusable = true
                setTextColor(Color.WHITE)
                setTypeface(UiHelpers.headingTypeface(), Typeface.BOLD)
                textSize = 13f
                background = UiHelpers.focusableBg(UiHelpers.COLOR_ACCENT, UiHelpers.btnRadiusDp(), this@PlayerActivity, UiHelpers.COLOR_ACCENT, 1, "#FFFFFF", 2)
                layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, UiHelpers.dp(this@PlayerActivity, 44)).apply {
                    setMargins(0, 0, 0, UiHelpers.dp(this@PlayerActivity, 10))
                }
                setOnClickListener {
                    sheet.dismiss()
                    openInAppDownloadBrowser(hdhubUrl, "HDHub4u Search")
                }
            })
        }

        val streamripUrl = StreamSources.getStreamripUrl(item, activeSeason, activeEpisode, animeMapping)
        if (streamripUrl != null) {
            box.addView(Button(this).apply {
                text = "Open Streamrip Mirrors (Ad-Blocked In-App)"
                isAllCaps = false
                isFocusable = true
                setTextColor(if (hdhubUrl == null) Color.WHITE else Color.parseColor(UiHelpers.COLOR_TEXT))
                setTypeface(UiHelpers.headingTypeface(), Typeface.BOLD)
                textSize = 13f
                background = if (hdhubUrl == null) {
                    UiHelpers.focusableBg(UiHelpers.COLOR_ACCENT, UiHelpers.btnRadiusDp(), this@PlayerActivity, UiHelpers.COLOR_ACCENT, 1, "#FFFFFF", 2)
                } else {
                    UiHelpers.focusableBg(UiHelpers.COLOR_BG, 4, this@PlayerActivity, UiHelpers.COLOR_BORDER)
                }
                layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, UiHelpers.dp(this@PlayerActivity, 44)).apply {
                    setMargins(0, 0, 0, UiHelpers.dp(this@PlayerActivity, 10))
                }
                setOnClickListener {
                    sheet.dismiss()
                    openInAppDownloadBrowser(streamripUrl, "Streamrip Mirrors")
                }
            })
        }

        val vidriftUrl = StreamSources.getVidriftDownloadUrl(item, activeSeason, activeEpisode, animeDub)
        if (vidriftUrl != null) {
            box.addView(Button(this).apply {
                text = "Open Vidrift Direct Files (Ad-Blocked In-App)"
                isAllCaps = false
                isFocusable = true
                setTextColor(Color.parseColor(UiHelpers.COLOR_TEXT))
                textSize = 13f
                background = UiHelpers.focusableBg(UiHelpers.COLOR_BG, 4, this@PlayerActivity, UiHelpers.COLOR_BORDER)
                layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, UiHelpers.dp(this@PlayerActivity, 44)).apply {
                    setMargins(0, 0, 0, UiHelpers.dp(this@PlayerActivity, 12))
                }
                setOnClickListener {
                    sheet.dismiss()
                    openInAppDownloadBrowser(vidriftUrl, "Vidrift Files")
                }
            })
        }

        // Direct Sniffed Streams Section
        val captured = detectedMediaStreams.toList()
        box.addView(TextView(this).apply {
            text = if (captured.isEmpty()) {
                "Direct Streams Captured from Player (Play video for 3s to detect .mp4 / .m3u8)"
            } else {
                "Direct Streams Captured by Phone (\${captured.size})"
            }
            setTextColor(Color.parseColor(UiHelpers.COLOR_TEXT))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.5f)
            setTypeface(UiHelpers.headingTypeface(), Typeface.BOLD)
            setPadding(0, UiHelpers.dp(this@PlayerActivity, 4), 0, UiHelpers.dp(this@PlayerActivity, 8))
        })

        captured.take(6).forEach { mediaUrl ->
            val cleanExt = mediaUrl.substringBefore('?').substringAfterLast('.', "stream").uppercase(Locale.US)
            val isHls = cleanExt == "M3U8" || cleanExt == "MPD"
            val row = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER_VERTICAL
                background = UiHelpers.roundedBg(UiHelpers.COLOR_BG, UiHelpers.btnRadiusDp(), this@PlayerActivity, UiHelpers.COLOR_BORDER)
                setPadding(UiHelpers.dp(this@PlayerActivity, 10), UiHelpers.dp(this@PlayerActivity, 8), UiHelpers.dp(this@PlayerActivity, 10), UiHelpers.dp(this@PlayerActivity, 8))
                layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply {
                    setMargins(0, 0, 0, UiHelpers.dp(this@PlayerActivity, 6))
                }
            }
            row.addView(TextView(this).apply {
                text = "[\$cleanExt] \${mediaUrl.take(48)}..."
                setTextColor(Color.parseColor(UiHelpers.COLOR_TEXT_SECONDARY))
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 11f)
                isSingleLine = true
                ellipsize = TextUtils.TruncateAt.MIDDLE
                layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
            })
            row.addView(Button(this).apply {
                text = if (isHls) "Open / Copy" else "Download"
                isAllCaps = false
                setTextColor(Color.WHITE)
                setTypeface(UiHelpers.headingTypeface(), Typeface.BOLD)
                textSize = 11f
                background = UiHelpers.roundedBg(UiHelpers.COLOR_ACCENT, UiHelpers.btnRadiusDp(), this@PlayerActivity)
                setPadding(UiHelpers.dp(this@PlayerActivity, 10), 0, UiHelpers.dp(this@PlayerActivity, 10), 0)
                layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, UiHelpers.dp(this@PlayerActivity, 32))
                setOnClickListener {
                    if (isHls) {
                        UiHelpers.copyToClipboard(this@PlayerActivity, "Stream URL", mediaUrl)
                        runCatching {
                            startActivity(Intent(Intent.ACTION_VIEW).apply {
                                setDataAndType(Uri.parse(mediaUrl), "video/*")
                            })
                        }
                    } else {
                        UiHelpers.enqueueDeviceDownload(
                            context = this@PlayerActivity,
                            url = mediaUrl,
                            titleHint = item.title,
                            referer = currentEmbedUrl
                        )
                    }
                }
            })
            box.addView(row)
        }

        sheet.setContentView(box)
        sheet.show()
    }

    private fun showCastToTvSheet() {
        val sheet = BottomSheetDialog(this)
        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.parseColor(UiHelpers.COLOR_SURFACE))
            setPadding(UiHelpers.dp(this@PlayerActivity, 18), UiHelpers.dp(this@PlayerActivity, 18), UiHelpers.dp(this@PlayerActivity, 18), UiHelpers.dp(this@PlayerActivity, 24))
        }

        box.addView(TextView(this).apply {
            text = UiHelpers.formatHeading("Watch on TV / Mirror Screen")
            setTextColor(Color.parseColor(UiHelpers.COLOR_TEXT))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 16f)
            UiHelpers.markDotHeading(this, bold = true)
        })
        box.addView(TextView(this).apply {
            text = "Mirror using Android Smart View / Chromecast, beam a captured stream directly to a TV app, or link with a 6-digit TV Receiver code."
            setTextColor(Color.parseColor(UiHelpers.COLOR_TEXT_MUTED))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
            setPadding(0, UiHelpers.dp(this@PlayerActivity, 4), 0, UiHelpers.dp(this@PlayerActivity, 14))
        })

        // 1. System Wireless Display (Miracast / Smart View / Cast)
        box.addView(Button(this).apply {
            text = "Screen Mirror (Smart View / Chromecast)"
            isAllCaps = false
            isFocusable = true
            setTextColor(Color.WHITE)
            setTypeface(UiHelpers.headingTypeface(), Typeface.BOLD)
            textSize = 13f
            background = UiHelpers.focusableBg(UiHelpers.COLOR_ACCENT, UiHelpers.btnRadiusDp(), this@PlayerActivity, UiHelpers.COLOR_ACCENT, 1, "#FFFFFF", 2)
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, UiHelpers.dp(this@PlayerActivity, 44)).apply {
                setMargins(0, 0, 0, UiHelpers.dp(this@PlayerActivity, 10))
            }
            setOnClickListener {
                sheet.dismiss()
                val opened = runCatching {
                    startActivity(Intent(Settings.ACTION_CAST_SETTINGS))
                    true
                }.getOrDefault(false)
                if (!opened) {
                    runCatching { startActivity(Intent(Settings.ACTION_DISPLAY_SETTINGS)) }
                        .onFailure {
                            Toast.makeText(this@PlayerActivity, "Open Cast / Smart View from Quick Settings.", Toast.LENGTH_SHORT).show()
                        }
                }
            }
        })

        // 2. Direct Stream Cast to VLC / Web Video Caster / BubbleUPnP
        val firstDirectStream = detectedMediaStreams.firstOrNull()
        if (firstDirectStream != null) {
            box.addView(Button(this).apply {
                text = "Beam Stream to TV App (VLC / Web Video Caster)"
                isAllCaps = false
                isFocusable = true
                setTextColor(Color.parseColor(UiHelpers.COLOR_TEXT))
                setTypeface(UiHelpers.headingTypeface(), Typeface.BOLD)
                textSize = 12.5f
                background = UiHelpers.focusableBg(UiHelpers.COLOR_BG, UiHelpers.btnRadiusDp(), this@PlayerActivity, UiHelpers.COLOR_BORDER_STRONG)
                layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, UiHelpers.dp(this@PlayerActivity, 44)).apply {
                    setMargins(0, 0, 0, UiHelpers.dp(this@PlayerActivity, 10))
                }
                setOnClickListener {
                    sheet.dismiss()
                    val isHls = firstDirectStream.contains(".m3u8", ignoreCase = true)
                    val intent = Intent(Intent.ACTION_VIEW).apply {
                        setDataAndType(Uri.parse(firstDirectStream), if (isHls) "application/x-mpegURL" else "video/*")
                        putExtra("title", item.title)
                    }
                    runCatching {
                        startActivity(Intent.createChooser(intent, "Cast stream to TV app"))
                    }.onFailure {
                        UiHelpers.copyToClipboard(this@PlayerActivity, "Stream URL", firstDirectStream)
                        Toast.makeText(this@PlayerActivity, "No TV cast app found — stream URL copied.", Toast.LENGTH_SHORT).show()
                    }
                }
            })
        }

        // 3. JioHotstar-style 6-Digit TV Code Pairing
        val pairingSection = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = UiHelpers.roundedBg(UiHelpers.COLOR_BG, 8, this@PlayerActivity, UiHelpers.COLOR_BORDER)
            setPadding(UiHelpers.dp(this@PlayerActivity, 12), UiHelpers.dp(this@PlayerActivity, 12), UiHelpers.dp(this@PlayerActivity, 12), UiHelpers.dp(this@PlayerActivity, 12))
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply {
                setMargins(0, UiHelpers.dp(this@PlayerActivity, 4), 0, 0)
            }
        }
        pairingSection.addView(TextView(this).apply {
            val activeCode = pairedCastCode
            text = if (activeCode != null) {
                "Paired with TV \${activeCode.substring(0, 3)} \${activeCode.substring(3)}"
            } else {
                "Link with 6-digit TV Code (Web / Android TV)"
            }
            setTextColor(Color.parseColor(UiHelpers.COLOR_TEXT))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
            setTypeface(UiHelpers.headingTypeface(), Typeface.BOLD)
            setPadding(0, 0, 0, UiHelpers.dp(this@PlayerActivity, 6))
        })

        val serverUrlInput = EditText(this).apply {
            hint = "https://openmovies.thamapra.workers.dev"
            setText(userStore.getCastServerUrl())
            setHintTextColor(Color.parseColor(UiHelpers.COLOR_HINT))
            setTextColor(Color.parseColor(UiHelpers.COLOR_TEXT))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
            isSingleLine = true
            background = UiHelpers.roundedBg(UiHelpers.COLOR_SURFACE, UiHelpers.btnRadiusDp(), this@PlayerActivity, UiHelpers.COLOR_BORDER)
            setPadding(UiHelpers.dp(this@PlayerActivity, 10), UiHelpers.dp(this@PlayerActivity, 8), UiHelpers.dp(this@PlayerActivity, 10), UiHelpers.dp(this@PlayerActivity, 8))
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, UiHelpers.dp(this@PlayerActivity, 40)).apply {
                setMargins(0, 0, 0, UiHelpers.dp(this@PlayerActivity, 8))
            }
        }
        val codeInput = EditText(this).apply {
            hint = "6-digit TV code"
            setText(pairedCastCode ?: "")
            inputType = InputType.TYPE_CLASS_NUMBER
            setHintTextColor(Color.parseColor(UiHelpers.COLOR_HINT))
            setTextColor(Color.parseColor(UiHelpers.COLOR_TEXT))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
            isSingleLine = true
            background = UiHelpers.roundedBg(UiHelpers.COLOR_SURFACE, UiHelpers.btnRadiusDp(), this@PlayerActivity, UiHelpers.COLOR_BORDER)
            setPadding(UiHelpers.dp(this@PlayerActivity, 10), UiHelpers.dp(this@PlayerActivity, 8), UiHelpers.dp(this@PlayerActivity, 10), UiHelpers.dp(this@PlayerActivity, 8))
            layoutParams = LinearLayout.LayoutParams(0, UiHelpers.dp(this@PlayerActivity, 40), 1f).apply {
                setMargins(0, 0, UiHelpers.dp(this@PlayerActivity, 8), 0)
            }
        }
        val statusMsg = TextView(this).apply {
            text = ""
            setTextColor(Color.parseColor(UiHelpers.COLOR_TEXT_SECONDARY))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 11.5f)
            setPadding(0, UiHelpers.dp(this@PlayerActivity, 6), 0, 0)
        }
        val pairRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        pairRow.addView(codeInput)
        pairRow.addView(Button(this).apply {
            text = "Cast to TV"
            isAllCaps = false
            isFocusable = true
            setTextColor(Color.WHITE)
            setTypeface(UiHelpers.headingTypeface(), Typeface.BOLD)
            textSize = 12f
            background = UiHelpers.focusableBg(UiHelpers.COLOR_ACCENT, UiHelpers.btnRadiusDp(), this@PlayerActivity, UiHelpers.COLOR_ACCENT, 1, "#FFFFFF", 2)
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, UiHelpers.dp(this@PlayerActivity, 40))
            setOnClickListener {
                val base = repo.normalizeCastBaseUrl(serverUrlInput.text?.toString().orEmpty())
                val code = codeInput.text?.toString()?.filter { it.isDigit() }?.take(6).orEmpty()
                if (base == null) {
                    statusMsg.text = "Enter your Open Movies web URL first."
                    return@setOnClickListener
                }
                if (code.length != 6) {
                    statusMsg.text = "Enter the 6-digit code shown on your TV."
                    return@setOnClickListener
                }
                userStore.setCastServerUrl(base)
                statusMsg.text = "Sending to TV..."
                val payload = JSONObject().apply {
                    put("action", "load")
                    put("media", item.toJson())
                    put("season", activeSeason)
                    put("episode", activeEpisode)
                    put("serverId", activeServerId)
                    put("dub", animeDub)
                    put("language", preferredLanguage)
                    put("controllerName", "Android App")
                    put("nonce", System.currentTimeMillis())
                }
                repo.runAsync({ repo.sendCastCommand(base, code, payload) }) { (ok, err) ->
                    if (ok) {
                        pairedCastCode = code
                        userStore.setPairedTvCode(code)
                        lastSyncedCastKey = "\$code:\${item.imdbId}:\$activeSeason:\$activeEpisode:\$activeServerId:\$animeDub:\$preferredLanguage:\${item.tmdbId.orEmpty()}:\${item.malId.orEmpty()}"
                        updateCastButton()
                        Toast.makeText(this@PlayerActivity, "Casting to TV \${code.take(3)} \${code.takeLast(3)}", Toast.LENGTH_SHORT).show()
                        sheet.dismiss()
                    } else {
                        statusMsg.text = err ?: "Could not connect to TV."
                    }
                }
            }
        })

        pairingSection.addView(serverUrlInput)
        pairingSection.addView(pairRow)
        pairingSection.addView(statusMsg)

        if (pairedCastCode != null) {
            val remoteBox = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                setPadding(0, UiHelpers.dp(this@PlayerActivity, 10), 0, 0)
            }
            fun sendRemote(cmd: String, label: String, delta: Int = 0) {
                val code = pairedCastCode ?: return
                val base = userStore.getCastServerUrl().takeIf { it.isNotBlank() } ?: return
                val payload = JSONObject().apply {
                    put("action", "control")
                    put("remoteCommand", cmd)
                    if (delta != 0) put("remoteDelta", delta)
                    put("controllerName", "Android Phone")
                    put("nonce", System.currentTimeMillis())
                }
                statusMsg.text = "Sent \$label to TV"
                repo.runAsync({ repo.sendCastCommand(base, code, payload) }) { (ok, err) ->
                    if (!ok && err != null) statusMsg.text = err
                }
            }
            fun rBtn(label: String, weight: Float = 1f, accent: Boolean = false, onClick: () -> Unit): Button =
                Button(this).apply {
                    text = label
                    isAllCaps = false
                    minWidth = 0
                    minimumWidth = 0
                    setTextColor(if (accent) Color.WHITE else Color.parseColor(UiHelpers.COLOR_TEXT))
                    setTypeface(UiHelpers.headingTypeface(), Typeface.BOLD)
                    textSize = 11.5f
                    background = if (accent) {
                        UiHelpers.focusableBg(UiHelpers.COLOR_ACCENT, UiHelpers.btnRadiusDp(), this@PlayerActivity, UiHelpers.COLOR_ACCENT, 1, "#FFFFFF", 2)
                    } else {
                        UiHelpers.focusableBg(UiHelpers.COLOR_SURFACE, UiHelpers.btnRadiusDp(), this@PlayerActivity, UiHelpers.COLOR_BORDER)
                    }
                    setPadding(UiHelpers.dp(this@PlayerActivity, 4), 0, UiHelpers.dp(this@PlayerActivity, 4), 0)
                    layoutParams = LinearLayout.LayoutParams(0, UiHelpers.dp(this@PlayerActivity, 40), weight).apply {
                        setMargins(UiHelpers.dp(this@PlayerActivity, 3), 0, UiHelpers.dp(this@PlayerActivity, 3), 0)
                    }
                    setOnClickListener { onClick() }
                }

            val transportRow = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                setPadding(0, 0, 0, UiHelpers.dp(this@PlayerActivity, 6))
            }
            transportRow.addView(rBtn("−10s") { sendRemote("seek_back", "−10s", -10) })
            transportRow.addView(rBtn("▶ / ❚❚", 1.5f, accent = true) { sendRemote("play_pause", "Play / Pause") })
            transportRow.addView(rBtn("+10s") { sendRemote("seek_forward", "+10s", 10) })
            remoteBox.addView(transportRow)

            val audioRow = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                setPadding(0, 0, 0, UiHelpers.dp(this@PlayerActivity, 6))
            }
            audioRow.addView(rBtn("Mute") { sendRemote("mute", "Mute") })
            audioRow.addView(rBtn("Vol−") { sendRemote("vol_down", "Volume −") })
            audioRow.addView(rBtn("Vol+") { sendRemote("vol_up", "Volume +") })
            audioRow.addView(rBtn("Cursor") { sendRemote("cursor_toggle", "Cursor") })
            audioRow.addView(rBtn("Full") { sendRemote("fullscreen", "Fullscreen") })
            remoteBox.addView(audioRow)

            val dpadRow = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                setPadding(0, 0, 0, UiHelpers.dp(this@PlayerActivity, 6))
            }
            dpadRow.addView(rBtn("◄") { sendRemote("dpad_left", "Left") })
            dpadRow.addView(rBtn("▲") { sendRemote("dpad_up", "Up") })
            dpadRow.addView(rBtn("OK", 1.2f, accent = false) { sendRemote("dpad_ok", "OK") })
            dpadRow.addView(rBtn("▼") { sendRemote("dpad_down", "Down") })
            dpadRow.addView(rBtn("►") { sendRemote("dpad_right", "Right") })
            remoteBox.addView(dpadRow)

            val scrollRow = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                setPadding(0, 0, 0, UiHelpers.dp(this@PlayerActivity, 6))
            }
            scrollRow.addView(rBtn("Scr ▲") { sendRemote("scroll_up", "Scroll Up") })
            scrollRow.addView(rBtn("Scr ▼") { sendRemote("scroll_down", "Scroll Down") })
            scrollRow.addView(rBtn("Scroll Mode", 1.2f) { sendRemote("scroll_mode_toggle", "Scroll Mode") })
            scrollRow.addView(rBtn("Lang") { sheet.dismiss(); showLanguagePickerDialog() })
            remoteBox.addView(scrollRow)

            val utilRow = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                setPadding(0, 0, 0, UiHelpers.dp(this@PlayerActivity, 6))
            }
            utilRow.addView(rBtn("Tap Ctr") { sendRemote("tap_center", "Tap Center") })
            utilRow.addView(rBtn("Server") { sheet.dismiss(); showServerPickerDialog() })
            utilRow.addView(rBtn("Back") { sendRemote("back", "Back") })
            remoteBox.addView(utilRow)

            if (item.mediaType == "tv" || item.mediaType == "anime") {
                val epCtrlRow = LinearLayout(this).apply {
                    orientation = LinearLayout.HORIZONTAL
                    setPadding(0, 0, 0, UiHelpers.dp(this@PlayerActivity, 6))
                }
                epCtrlRow.addView(rBtn("‹ Prev Ep") {
                    if (activeEpisode > 1) {
                        activeEpisode -= 1
                        renderEpisodeControls()
                        loadCurrentStream()
                        statusMsg.text = "Switched TV to Episode \$activeEpisode"
                    }
                })
                epCtrlRow.addView(rBtn("Next Ep ›") {
                    activeEpisode += 1
                    renderEpisodeControls()
                    loadCurrentStream()
                    statusMsg.text = "Switched TV to Episode \$activeEpisode"
                })
                if (item.mediaType == "anime") {
                    epCtrlRow.addView(rBtn(if (animeDub) "DUB" else "SUB", 0.8f) {
                        animeDub = !animeDub
                        renderServerChips()
                        loadCurrentStream()
                        statusMsg.text = "TV audio: \${if (animeDub) "DUB" else "SUB"}"
                    })
                }
                remoteBox.addView(epCtrlRow)
            }

            val remoteRow = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
            }
            remoteRow.addView(Button(this).apply {
                text = "Reload TV"
                isAllCaps = false
                setTextColor(Color.parseColor(UiHelpers.COLOR_TEXT))
                textSize = 11.5f
                background = UiHelpers.focusableBg(UiHelpers.COLOR_SURFACE, UiHelpers.btnRadiusDp(), this@PlayerActivity, UiHelpers.COLOR_BORDER)
                layoutParams = LinearLayout.LayoutParams(0, UiHelpers.dp(this@PlayerActivity, 36), 1f).apply {
                    setMargins(0, 0, UiHelpers.dp(this@PlayerActivity, 6), 0)
                }
                setOnClickListener {
                    pushCastStateIfPaired(forceReload = true)
                    Toast.makeText(this@PlayerActivity, "Reloaded TV stream", Toast.LENGTH_SHORT).show()
                }
            })
            remoteRow.addView(Button(this).apply {
                text = "Disconnect TV"
                isAllCaps = false
                setTextColor(Color.parseColor(UiHelpers.COLOR_ACCENT))
                textSize = 11.5f
                background = UiHelpers.focusableBg(UiHelpers.COLOR_SURFACE, UiHelpers.btnRadiusDp(), this@PlayerActivity, UiHelpers.COLOR_ACCENT)
                layoutParams = LinearLayout.LayoutParams(0, UiHelpers.dp(this@PlayerActivity, 36), 1f)
                setOnClickListener {
                    val code = pairedCastCode
                    val base = userStore.getCastServerUrl()
                    if (code != null && base.isNotBlank()) {
                        val payload = JSONObject().apply {
                            put("action", "disconnect")
                            put("controllerName", "Android App")
                        }
                        repo.runAsync({ repo.sendCastCommand(base, code, payload) }) { }
                    }
                    pairedCastCode = null
                    lastSyncedCastKey = ""
                    userStore.setPairedTvCode(null)
                    updateCastButton()
                    sheet.dismiss()
                }
            })
            remoteBox.addView(remoteRow)
            pairingSection.addView(remoteBox)
        }

        box.addView(pairingSection)
        val scroll = ScrollView(this).apply { addView(box) }
        sheet.setContentView(scroll)
        sheet.show()
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun openInAppDownloadBrowser(startUrl: String, sheetTitle: String) {
        val dialog = Dialog(this, android.R.style.Theme_Black_NoTitleBar_Fullscreen)
        val container = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.parseColor(UiHelpers.COLOR_BG))
        }

        val header = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setBackgroundColor(Color.parseColor(UiHelpers.COLOR_SURFACE))
            setPadding(UiHelpers.dp(this@PlayerActivity, 12), UiHelpers.dp(this@PlayerActivity, 10), UiHelpers.dp(this@PlayerActivity, 12), UiHelpers.dp(this@PlayerActivity, 10))
        }
        header.addView(TextView(this).apply {
            text = "\$sheetTitle · Ad-Blocked"
            setTextColor(Color.parseColor(UiHelpers.COLOR_TEXT))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
            setTypeface(UiHelpers.headingTypeface(), Typeface.BOLD)
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
        })
        header.addView(Button(this).apply {
            text = "Close"
            isAllCaps = false
            setTextColor(Color.WHITE)
            textSize = 12f
            background = UiHelpers.roundedBg(UiHelpers.COLOR_ACCENT, 4, this@PlayerActivity)
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, UiHelpers.dp(this@PlayerActivity, 34))
            setOnClickListener { dialog.dismiss() }
        })

        val portalWeb = WebView(this).apply {
            setBackgroundColor(Color.parseColor(UiHelpers.COLOR_BG))
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f)
        }
        configurePlayerWebView(portalWeb, isDownloadPortal = true)
        portalWeb.loadUrl(
            startUrl,
            mapOf(
                "DNT" to "1",
                "Sec-GPC" to "1"
            )
        )

        container.addView(header)
        container.addView(portalWeb)
        dialog.setContentView(container)
        dialog.setOnDismissListener { portalWeb.destroy() }
        dialog.show()
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun configurePlayerWebView(targetWeb: WebView, isDownloadPortal: Boolean = false) {
        CookieManager.getInstance().setAcceptCookie(true)
        // Allow cookies inside nested cross-origin player iframes (required by 2Embed & mirror hosts);
        // ad/tracker domains are still blocked at request level by AdBlocker.shouldBlockRequest.
        CookieManager.getInstance().setAcceptThirdPartyCookies(targetWeb, true)

        targetWeb.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            cacheMode = WebSettings.LOAD_DEFAULT
            mediaPlaybackRequiresUserGesture = false
            setSupportMultipleWindows(true)
            javaScriptCanOpenWindowsAutomatically = true
            allowFileAccess = false
            allowContentAccess = true
            mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
            loadWithOverviewMode = true
            useWideViewPort = true
            setSupportZoom(false)
            builtInZoomControls = false
            displayZoomControls = false
            // Use reduced desktop Chrome UA on Android TV so embed players serve TV/desktop HTML5 controls;
            // use reduced generic mobile Chrome UA on phones/tablets without leaking device model/build.
            userAgentString = if (UiHelpers.isTvDevice(this@PlayerActivity)) {
                "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
            } else {
                "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36"
            }
        }

        targetWeb.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView?,
                request: WebResourceRequest?
            ): WebResourceResponse? {
                val uri = request?.url
                if (AdBlocker.shouldBlockRequest(uri)) {
                    if (!isDownloadPortal) {
                        runOnUiThread { updateShieldCounter() }
                    }
                    val pathLower = uri?.path?.lowercase(Locale.US) ?: ""
                    val mime = if (pathLower.endsWith(".js") || pathLower.contains("disable-devtool") || (uri?.host?.contains("tagivi", true) == true)) {
                        "application/javascript"
                    } else {
                        "text/plain"
                    }
                    return AdBlocker.emptyResponse(mime)
                }
                if (!isDownloadPortal && AdBlocker.isDirectMediaStreamUrl(uri) && detectedMediaStreams.size < 12) {
                    if (detectedMediaStreams.add(uri.toString())) {
                        runOnUiThread { updateShieldCounter() }
                    }
                }
                return super.shouldInterceptRequest(view, request)
            }

            override fun shouldOverrideUrlLoading(
                view: WebView?,
                request: WebResourceRequest?
            ): Boolean {
                val uri = request?.url ?: return false
                val scheme = uri.scheme?.lowercase(Locale.US) ?: ""
                if (scheme != "http" && scheme != "https") return true
                if (AdBlocker.shouldBlockRequest(uri)) return true

                if (AdBlocker.isDownloadableFileUrl(uri)) {
                    UiHelpers.enqueueDeviceDownload(
                        context = this@PlayerActivity,
                        url = uri.toString(),
                        titleHint = item.title,
                        userAgent = targetWeb.settings.userAgentString,
                        referer = targetWeb.url ?: currentEmbedUrl
                    )
                    return true
                }

                if (request.isForMainFrame) {
                    val host = uri.host?.lowercase(Locale.US) ?: ""
                    if (host == "openmovies.app" || AdBlocker.isAllowedNavigationHost(host) || request.isRedirect) {
                        return false
                    }
                    // Block popunder main-frame ad redirects
                    AdBlocker.blockedCounter.incrementAndGet()
                    runOnUiThread { updateShieldCounter() }
                    return true
                }
                return false
            }

            override fun onPageStarted(view: WebView?, url: String?, favicon: android.graphics.Bitmap?) {
                super.onPageStarted(view, url, favicon)
                view?.evaluateJavascript(AdBlocker.POPUP_GUARD_JS, null)
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                if (!isDownloadPortal) {
                    playerProgress.visibility = View.GONE
                    applyPreferredLanguageJs(view)
                }
                view?.evaluateJavascript(AdBlocker.POPUP_GUARD_JS, null)
            }

            override fun onRenderProcessGone(view: WebView?, detail: RenderProcessGoneDetail?): Boolean {
                if (isDownloadPortal) return true
                webViewCrashed = true
                runOnUiThread {
                    if (view != null) {
                        (view.parent as? ViewGroup)?.removeView(view)
                    }
                    playerProgress.visibility = View.GONE
                    playerPlaceholder.visibility = View.VISIBLE
                    playerPlaceholder.removeAllViews()
                    playerPlaceholder.addView(TextView(this@PlayerActivity).apply {
                        text = UiHelpers.formatHeading("Player memory reset")
                        setTextColor(Color.WHITE)
                        setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
                        setTypeface(UiHelpers.headingTypeface(), Typeface.BOLD)
                        gravity = Gravity.CENTER
                    })
                    playerPlaceholder.addView(Button(this@PlayerActivity).apply {
                        text = "Reopen Player"
                        isAllCaps = false
                        isFocusable = true
                        setTextColor(Color.WHITE)
                        background = UiHelpers.focusableBg(UiHelpers.COLOR_ACCENT, UiHelpers.btnRadiusDp(), this@PlayerActivity, UiHelpers.COLOR_ACCENT, 1, "#FFFFFF", 2)
                        layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, UiHelpers.dp(this@PlayerActivity, 40)).apply {
                            setMargins(0, UiHelpers.dp(this@PlayerActivity, 14), 0, 0)
                        }
                        setOnClickListener { recreate() }
                    })
                    Toast.makeText(this@PlayerActivity, "Player restarted to recover memory", Toast.LENGTH_SHORT).show()
                }
                return true
            }
        }

        targetWeb.webChromeClient = object : WebChromeClient() {
            override fun onProgressChanged(view: WebView?, newProgress: Int) {
                super.onProgressChanged(view, newProgress)
                if (isDownloadPortal) return
                if (newProgress in 1..99) {
                    playerProgress.visibility = View.VISIBLE
                    playerProgress.progress = newProgress
                } else if (newProgress >= 100) {
                    playerProgress.visibility = View.GONE
                }
            }

            override fun onCreateWindow(
                view: WebView?,
                isDialog: Boolean,
                isUserGesture: Boolean,
                resultMsg: Message?
            ): Boolean {
                // Sinkhole popup requests safely without ever attaching a window or loading ad URLs.
                // Returning a detached decoy WebView lets anti-sandbox probes used by 2Embed2's
                // vidsrc.buzz / videm.buzz players see a non-closed window from window.open('about:blank')
                // and close it immediately instead of falsely showing "Sandbox is not allowed".
                AdBlocker.blockedCounter.incrementAndGet()
                runOnUiThread { updateShieldCounter() }
                val transport = resultMsg?.obj as? WebView.WebViewTransport ?: return false
                val decoy = WebView(this@PlayerActivity)
                var decoyDestroyed = false
                val destroyDecoy = {
                    if (!decoyDestroyed) {
                        decoyDestroyed = true
                        runCatching {
                            decoy.stopLoading()
                            decoy.destroy()
                        }
                    }
                }
                decoy.settings.javaScriptEnabled = false
                decoy.settings.allowFileAccess = false
                decoy.settings.allowContentAccess = false
                decoy.webViewClient = object : WebViewClient() {
                    override fun shouldOverrideUrlLoading(v: WebView?, r: WebResourceRequest?): Boolean = true
                    override fun shouldInterceptRequest(v: WebView?, r: WebResourceRequest?): WebResourceResponse? =
                        AdBlocker.emptyResponse()
                }
                decoy.webChromeClient = object : WebChromeClient() {
                    override fun onCloseWindow(window: WebView?) {
                        popupHandler.post { destroyDecoy() }
                    }
                }
                transport.webView = decoy
                resultMsg.sendToTarget()
                popupHandler.postDelayed({ destroyDecoy() }, 1200L)
                return true
            }

            override fun getDefaultVideoPoster(): Bitmap {
                return Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888)
            }

            override fun onPermissionRequest(request: PermissionRequest?) {
                if (request == null) return
                val allowed = request.resources.filter {
                    it == PermissionRequest.RESOURCE_PROTECTED_MEDIA_ID
                }.toTypedArray()
                runOnUiThread {
                    if (allowed.isNotEmpty()) {
                        request.grant(allowed)
                    } else {
                        request.deny()
                    }
                }
            }

            override fun onShowCustomView(view: View?, callback: CustomViewCallback?) {
                if (isDownloadPortal || fullscreenContainer != null) {
                    callback?.onCustomViewHidden()
                    return
                }
                val container = FrameLayout(this@PlayerActivity).apply {
                    setBackgroundColor(Color.BLACK)
                    isFocusable = true
                    layoutParams = FrameLayout.LayoutParams(
                        FrameLayout.LayoutParams.MATCH_PARENT,
                        FrameLayout.LayoutParams.MATCH_PARENT
                    )
                    addView(view)
                }
                fullscreenContainer = container
                customViewCallback = callback
                rootContainer.addView(container)
                if (!UiHelpers.isTvDevice(this@PlayerActivity)) {
                    requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
                }
                setFullscreenSystemBars(true)
                view?.requestFocus()
            }

            override fun onHideCustomView() {
                fullscreenContainer?.let { rootContainer.removeView(it) }
                fullscreenContainer = null
                customViewCallback?.onCustomViewHidden()
                customViewCallback = null
                if (!UiHelpers.isTvDevice(this@PlayerActivity)) {
                    requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
                }
                setFullscreenSystemBars(isInlineFullscreen)
            }
        }

        targetWeb.setDownloadListener { url, ua, contentDisposition, mimetype, _ ->
            UiHelpers.enqueueDeviceDownload(
                context = this,
                url = url,
                titleHint = item.title,
                userAgent = ua,
                referer = targetWeb.url ?: currentEmbedUrl,
                mimeType = mimetype,
                contentDisposition = contentDisposition
            )
        }
    }

    private fun setFullscreenSystemBars(fullscreen: Boolean) {
        val controller = WindowInsetsControllerCompat(window, window.decorView)
        if (fullscreen) {
            controller.systemBarsBehavior =
                WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            controller.hide(WindowInsetsCompat.Type.systemBars())
        } else {
            controller.show(WindowInsetsCompat.Type.systemBars())
        }
    }

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        if (event.action == KeyEvent.ACTION_DOWN) {
            if (scrollModeEnabled) {
                when (event.keyCode) {
                    KeyEvent.KEYCODE_DPAD_UP -> { scrollUnderCursor(dirY = -1); return true }
                    KeyEvent.KEYCODE_DPAD_DOWN -> { scrollUnderCursor(dirY = 1); return true }
                    KeyEvent.KEYCODE_DPAD_LEFT -> { scrollUnderCursor(dirX = -1); return true }
                    KeyEvent.KEYCODE_DPAD_RIGHT -> { scrollUnderCursor(dirX = 1); return true }
                    KeyEvent.KEYCODE_DPAD_CENTER, KeyEvent.KEYCODE_ENTER, KeyEvent.KEYCODE_NUMPAD_ENTER -> {
                        clickAtCursor()
                        return true
                    }
                    KeyEvent.KEYCODE_MENU, KeyEvent.KEYCODE_INFO, KeyEvent.KEYCODE_PROG_YELLOW -> {
                        toggleTvHud()
                        return true
                    }
                    KeyEvent.KEYCODE_BACK -> {
                        toggleScrollMode(false)
                        return true
                    }
                }
            } else if (cursorModeEnabled) {
                when (event.keyCode) {
                    KeyEvent.KEYCODE_DPAD_UP -> { moveCursor(0, -1); return true }
                    KeyEvent.KEYCODE_DPAD_DOWN -> { moveCursor(0, 1); return true }
                    KeyEvent.KEYCODE_DPAD_LEFT -> { moveCursor(-1, 0); return true }
                    KeyEvent.KEYCODE_DPAD_RIGHT -> { moveCursor(1, 0); return true }
                    KeyEvent.KEYCODE_DPAD_CENTER, KeyEvent.KEYCODE_ENTER, KeyEvent.KEYCODE_NUMPAD_ENTER -> {
                        clickAtCursor()
                        return true
                    }
                    KeyEvent.KEYCODE_CHANNEL_UP, KeyEvent.KEYCODE_PAGE_UP, KeyEvent.KEYCODE_MEDIA_PREVIOUS -> {
                        scrollUnderCursor(dirY = -1)
                        return true
                    }
                    KeyEvent.KEYCODE_CHANNEL_DOWN, KeyEvent.KEYCODE_PAGE_DOWN, KeyEvent.KEYCODE_MEDIA_NEXT -> {
                        scrollUnderCursor(dirY = 1)
                        return true
                    }
                    KeyEvent.KEYCODE_MENU, KeyEvent.KEYCODE_INFO, KeyEvent.KEYCODE_PROG_YELLOW -> {
                        toggleTvHud()
                        return true
                    }
                    KeyEvent.KEYCODE_BACK -> {
                        toggleCursorMode(false)
                        return true
                    }
                }
            }

            when (event.keyCode) {
                KeyEvent.KEYCODE_CHANNEL_UP, KeyEvent.KEYCODE_PAGE_UP -> {
                    scrollUnderCursor(dirY = -1)
                    return true
                }
                KeyEvent.KEYCODE_CHANNEL_DOWN, KeyEvent.KEYCODE_PAGE_DOWN -> {
                    scrollUnderCursor(dirY = 1)
                    return true
                }
                KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE, KeyEvent.KEYCODE_SPACE -> {
                    togglePlayPauseSmart("toggle")
                    return true
                }
                KeyEvent.KEYCODE_MEDIA_PLAY -> {
                    togglePlayPauseSmart("play")
                    return true
                }
                KeyEvent.KEYCODE_MEDIA_PAUSE -> {
                    togglePlayPauseSmart("pause")
                    return true
                }
                KeyEvent.KEYCODE_MEDIA_FAST_FORWARD, KeyEvent.KEYCODE_MEDIA_SKIP_FORWARD -> {
                    seekRelativeSmart(10)
                    return true
                }
                KeyEvent.KEYCODE_MEDIA_REWIND, KeyEvent.KEYCODE_MEDIA_SKIP_BACKWARD -> {
                    seekRelativeSmart(-10)
                    return true
                }
                KeyEvent.KEYCODE_VOLUME_MUTE -> {
                    toggleMuteSmart()
                    return true
                }
                KeyEvent.KEYCODE_MENU, KeyEvent.KEYCODE_INFO, KeyEvent.KEYCODE_PROG_YELLOW -> {
                    toggleTvHud()
                    return true
                }
                KeyEvent.KEYCODE_PROG_BLUE -> {
                    toggleCursorMode()
                    return true
                }
                KeyEvent.KEYCODE_PROG_GREEN -> {
                    toggleScrollMode()
                    return true
                }
                KeyEvent.KEYCODE_PROG_RED -> {
                    showServerPickerDialog()
                    return true
                }
            }

            if (tvHudVisible) {
                if (event.keyCode == KeyEvent.KEYCODE_BACK) {
                    hideTvHud()
                    return true
                }
                scheduleHudAutoHide()
            } else if ((isInlineFullscreen || receiveCastCode != null || UiHelpers.isTvDevice(this)) && !webViewCrashed && webView.hasFocus()) {
                when (event.keyCode) {
                    KeyEvent.KEYCODE_DPAD_CENTER, KeyEvent.KEYCODE_ENTER, KeyEvent.KEYCODE_NUMPAD_ENTER,
                    KeyEvent.KEYCODE_DPAD_UP, KeyEvent.KEYCODE_DPAD_DOWN -> {
                        showTvHud()
                        return true
                    }
                    KeyEvent.KEYCODE_DPAD_LEFT -> {
                        seekRelativeSmart(-10)
                        return true
                    }
                    KeyEvent.KEYCODE_DPAD_RIGHT -> {
                        seekRelativeSmart(10)
                        return true
                    }
                }
            }
        }
        return super.dispatchKeyEvent(event)
    }

    private fun setupBackHandler() {
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (scrollModeEnabled) {
                    toggleScrollMode(false)
                    return
                }
                if (cursorModeEnabled) {
                    toggleCursorMode(false)
                    return
                }
                if (tvHudVisible) {
                    hideTvHud()
                    return
                }
                if (fullscreenContainer != null && !webViewCrashed) {
                    webView.webChromeClient?.onHideCustomView()
                    return
                }
                if (isInlineFullscreen && receiveCastCode == null) {
                    toggleInlineFullscreen(false)
                    return
                }
                if (!webViewCrashed && webView.canGoBack()) {
                    webView.goBack()
                    return
                }
                isEnabled = false
                onBackPressedDispatcher.onBackPressed()
            }
        })
    }

    override fun onPause() {
        if (!webViewCrashed) webView.onPause()
        super.onPause()
    }

    override fun onResume() {
        super.onResume()
        if (!webViewCrashed) webView.onResume()
    }

    override fun onDestroy() {
        receiveCastCode = null
        castPollHandler.removeCallbacksAndMessages(null)
        hudHandler.removeCallbacksAndMessages(null)
        popupHandler.removeCallbacksAndMessages(null)
        if (!webViewCrashed) webView.destroy()
        super.onDestroy()
    }
}
`;
}

export function buildUiKotlinFiles(): AndroidProjectFile[] {
  return [
    { name: 'app/src/main/java/com/openmovies/app/UiHelpers.kt', content: buildUiHelpersKt() },
    { name: 'app/src/main/java/com/openmovies/app/MainActivity.kt', content: buildMainActivityKt() },
    { name: 'app/src/main/java/com/openmovies/app/PlayerActivity.kt', content: buildPlayerActivityKt() },
  ];
}
