package com.openmovies.app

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
                            showTvToast("Language: ${userStore.getLanguageLabel(nextLang)}")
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
        val script = "(function(){var hit=0;function walk(d){if(!d)return;d.querySelectorAll('video').forEach(function(v){hit++;try{$jsAction}catch(e){}});d.querySelectorAll('iframe').forEach(function(f){try{walk(f.contentDocument);}catch(e){}});}walk(document);return hit>0?'HANDLED':'NONE';})();"
        webView.evaluateJavascript(script) { res ->
            if (res == null || !res.contains("HANDLED")) {
                tapWebCenter()
            }
            showTvToast(if (preferMode == "pause") "Pause" else if (preferMode == "play") "Play" else "Play / Pause")
        }
    }

    private fun seekRelativeSmart(deltaSec: Int) {
        if (webViewCrashed) return
        val label = if (deltaSec < 0) "${deltaSec}s" else "+${deltaSec}s"
        val script = "(function(){var hit=0;function walk(d){if(!d)return;d.querySelectorAll('video').forEach(function(v){hit++;try{v.currentTime=Math.max(0,Math.min((v.duration||1e9),(v.currentTime||0)+($deltaSec)));}catch(e){}});d.querySelectorAll('iframe').forEach(function(f){try{walk(f.contentDocument);}catch(e){}});}walk(document);return hit>0?'HANDLED':'NONE';})();"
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
                text = if (active) "✓  $label" else label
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
                    showTvToast("Language: $label")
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
        val js = "(function(){var code='$code',name='$label';function match(s){s=(s||'').toLowerCase();return s===code||s.indexOf(code)===0||s.indexOf(name)>=0;}function walk(d){if(!d)return;d.querySelectorAll('video').forEach(function(v){try{if(v.audioTracks&&v.audioTracks.length){var found=false;for(var k=0;k<v.audioTracks.length;k++){if(match(v.audioTracks[k].language)||match(v.audioTracks[k].label)){found=true;break;}}if(found){for(var i=0;i<v.audioTracks.length;i++){var t=v.audioTracks[i];t.enabled=match(t.language)||match(t.label);}}}if(v.textTracks&&v.textTracks.length){for(var j=0;j<v.textTracks.length;j++){var tt=v.textTracks[j];if(match(tt.language)||match(tt.label)){tt.mode='showing';}}}}catch(e){}});d.querySelectorAll('iframe').forEach(function(f){try{walk(f.contentDocument);}catch(e){}});}walk(document);})();"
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
                text = if (active) "✓  ${srv.label}" else srv.label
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
                    showTvToast("Server: ${srv.label}")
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
            text = UiHelpers.formatHeading(if (item.mediaType == "tv") "Season $activeSeason · Episodes" else "Episodes")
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
                    showTvToast("Episode $activeEpisode")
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
                showTvToast("Episode $activeEpisode")
                dialog.dismiss()
            }
        })
        panel.addView(stepRow)

        val listCol = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        val eps = if (item.mediaType == "anime") {
            val total = (item.totalEpisodes ?: item.episodes.size).coerceAtLeast(12).coerceAtMost(200)
            (1..total).map { EpisodeInfo(1, it, "Episode $it") }
        } else {
            item.episodes.filter { it.season == activeSeason }.ifEmpty {
                (1..20).map { EpisodeInfo(activeSeason, it, "Episode $it") }
            }
        }
        var activeBtn: View? = null
        eps.forEach { ep ->
            val isAct = ep.episode == activeEpisode
            val b = Button(this).apply {
                text = if (isAct) "✓  E${ep.episode} · ${ep.title}" else "E${ep.episode} · ${ep.title}"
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
                    showTvToast("Episode ${ep.episode}")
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
            castBtn.text = if (receiveCastCode != null) "RX ${code.take(3)}" else "TV ${code.take(3)}"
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
        val syncKey = "$code:${item.imdbId}:$activeSeason:$activeEpisode:$activeServerId:$animeDub:$preferredLanguage:${item.tmdbId.orEmpty()}:${item.malId.orEmpty()}"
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
        downloadBtn.text = if (streamCount > 0) "Download ($streamCount)" else "Download"
        shieldStatusView.text =
            "Ad, Popup & Privacy Shield Active · ${AdBlocker.blockedCounter.get()} ads/trackers blocked · Reduced UA & popup tabs blocked"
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
                seasonRow.addView(UiHelpers.makeChipButton(this, "Season $s", s == activeSeason) {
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
            (1..total).map { EpisodeInfo(1, it, "Ep $it") }
        } else {
            item.episodes.filter { it.season == activeSeason }.ifEmpty {
                (1..20).map { EpisodeInfo(activeSeason, it, "Ep $it") }
            }
        }

        epsForSeason.forEach { ep ->
            val label = if (item.mediaType == "tv") "E${ep.episode}" else "Ep ${ep.episode}"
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
        if (metaLine.isNotEmpty()) sb.append(metaLine).append("\n\n")
        if (!item.synopsis.isNullOrBlank()) sb.append(item.synopsis).append("\n\n")
        if (!item.director.isNullOrBlank()) sb.append("Director / Studio: ").append(item.director).append("\n")
        if (item.cast.isNotBlank()) sb.append("Cast: ").append(item.cast).append("\n")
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
<meta name="referrer" content="$refPolicy" />
<style>
html,body{margin:0;padding:0;width:100%;height:100%;background:#000;overflow:hidden;}
iframe{position:fixed;inset:0;width:100%;height:100%;border:0;background:#000;}
</style>
</head>
<body>
<iframe id="om-player-frame" tabindex="0" src="$safeSrc" allow="$allowAttr" allowfullscreen="true" referrerpolicy="$refPolicy"></iframe>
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
            text = "Download on Device — ${item.title}"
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
                "Direct Streams Captured by Phone (${captured.size})"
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
                text = "[$cleanExt] ${mediaUrl.take(48)}..."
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
                "Paired with TV ${activeCode.substring(0, 3)} ${activeCode.substring(3)}"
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
                        lastSyncedCastKey = "$code:${item.imdbId}:$activeSeason:$activeEpisode:$activeServerId:$animeDub:$preferredLanguage:${item.tmdbId.orEmpty()}:${item.malId.orEmpty()}"
                        updateCastButton()
                        Toast.makeText(this@PlayerActivity, "Casting to TV ${code.take(3)} ${code.takeLast(3)}", Toast.LENGTH_SHORT).show()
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
                statusMsg.text = "Sent $label to TV"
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
                        statusMsg.text = "Switched TV to Episode $activeEpisode"
                    }
                })
                epCtrlRow.addView(rBtn("Next Ep ›") {
                    activeEpisode += 1
                    renderEpisodeControls()
                    loadCurrentStream()
                    statusMsg.text = "Switched TV to Episode $activeEpisode"
                })
                if (item.mediaType == "anime") {
                    epCtrlRow.addView(rBtn(if (animeDub) "DUB" else "SUB", 0.8f) {
                        animeDub = !animeDub
                        renderServerChips()
                        loadCurrentStream()
                        statusMsg.text = "TV audio: ${if (animeDub) "DUB" else "SUB"}"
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
            text = "$sheetTitle · Ad-Blocked"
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
