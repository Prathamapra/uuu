package com.openmovies.app

import android.net.Uri
import android.util.Base64
import android.webkit.WebResourceResponse
import java.io.ByteArrayInputStream
import java.util.Locale
import java.util.concurrent.atomic.AtomicLong

object AdBlocker {

    private val AD_HOSTS = setOf(
        "popads.net",
        "popcash.net",
        "onclickalgo.com",
        "onclkds.com",
        "acscdn.com",
        "highperformanceformat.com",
        "topcreativeformat.com",
        "profitabledisplaynetwork.com",
        "profitablecpmrate.com",
        "effectivegatecpm.com",
        "adsterra.com",
        "propellerads.com",
        "hilltopads.net",
        "monetag.com",
        "exoclick.com",
        "realsrv.com",
        "tsyndicate.com",
        "histats.com",
        "mc.yandex.ru",
        "googlesyndication.com",
        "doubleclick.net",
        "adnxs.com",
        "pubmatic.com",
        "rubiconproject.com",
        "criteo.com",
        "taboola.com",
        "outbrain.com",
        "juicyads.com",
        "trafficjunky.net",
        "bidgear.com",
        "mgid.com",
        "a-ads.com",
        "coinzilla.com",
        "admaven.com",
        "pushance.com",
        "notifpush.com",
        "clickadu.com",
        "alwingulla.com",
        "bebi.com",
        "richpush.co",
        "galaksion.com",
        "evadav.com",
        "pushame.com",
        "in-page-push.com",
        "betterbanner.org",
        "cpmstar.com",
        "revcontent.com",
        "rtmark.net",
        "whos.amung.us",
        "google-analytics.com",
        "googletagmanager.com",
        "analytics.google.com",
        "static.cloudflareinsights.com",
        "beacon.cloudflare.com",
        "sentry.io",
        "browser.sentry-cdn.com",
        "hotjar.com",
        "clarity.ms",
        "amplitude.com",
        "mixpanel.com",
        "segment.io",
        "segment.com",
        "fingerprintjs.com",
        "fpjs.io",
        "openfpcdn.io",
        "fullstory.com",
        "bugsnag.com",
        "scorecardresearch.com",
        "quantserve.com",
        "matomo.cloud",
        "plausible.io",
        "yandex.ru",
        "facebook.net",
        "connect.facebook.net",
        "bat.bing.com",
        "pixel.advertising.com",
        "tagivi.com",
        "adplox.com",
        "unfortunatelyejectinflected.com",
        "lahochat.com",
        "umami.vidcore.net",
        "butchestusker.com"
    )

    private val EMBED_HOSTS = setOf(
        "vidrift.net",
        "vidrift.in",
        "multiembed.mov",
        "streamingnow.mov",
        "apiplayer.ru",
        "2embed.cc",
        "2embed.skin",
        "2embed.top",
        "2embed.org",
        "2embed.to",
        "2embed.stream",
        "streamsrcs.2embed.cc",
        "videm.buzz",
        "vidcore.net",
        "vidcore.io",
        "hdplay4u.tv",
        "hdhub4v.cc",
        "zokoanime.video",
        "player4u.xyz",
        "wishfast.top",
        "vidsrc.mov",
        "vidsrc.buzz",
        "vidsrc.to",
        "vidsrc.me",
        "vidsrc.xyz",
        "vidsrc.in",
        "vidsrc.pm",
        "vidsrc.net",
        "vidsrc.icu",
        "vidsrc.vip",
        "vidsrc.pro",
        "vidsrc.nl",
        "111movies.net",
        "111movies.com",
        "streamrip.fun",
        "cloudnestra.com",
        "shadowlandschronicles.com",
        "megacloud.tv",
        "megacloud.blog",
        "megacloud.club",
        "rapid-cloud.co",
        "vidplay.site",
        "filemoon.sx",
        "streamwish.to",
        "doodstream.com",
        "dood.wf",
        "mixdrop.co",
        "embedsu.com",
        "videasy.net",
        "vidlink.pro",
        "autoembed.cc",
        "autoembed.co",
        "smashystream.com",
        "smashy.stream",
        "rivestream.org",
        "vidbinge.com",
        "warezcdn.link"
    )

    private val DOWNLOAD_FILE_REGEX = Regex(
        "\\.(mp4|mkv|webm|mov|avi|zip|srt|vtt|mobileconfig)(\\?|$)",
        RegexOption.IGNORE_CASE
    )

    private val DIRECT_MEDIA_REGEX = Regex(
        "\\.(mp4|mkv|webm|mov|m3u8|mpd)(\\?|$)",
        RegexOption.IGNORE_CASE
    )

    val blockedCounter = AtomicLong(0L)

    val POPUP_GUARD_JS: String by lazy {
        val bytes = Base64.decode("KCgpID0+IHsKICAndXNlIHN0cmljdCc7CgogIGNvbnN0IEVNQkVEX0RPTUFJTlMgPSBbInZpZHJpZnQubmV0IiwidmlkcmlmdC5pbiIsIm11bHRpZW1iZWQubW92Iiwic3RyZWFtaW5nbm93Lm1vdiIsImFwaXBsYXllci5ydSIsIjJlbWJlZC5jYyIsIjJlbWJlZC5za2luIiwiMmVtYmVkLnRvcCIsIjJlbWJlZC5vcmciLCIyZW1iZWQudG8iLCIyZW1iZWQuc3RyZWFtIiwic3RyZWFtc3Jjcy4yZW1iZWQuY2MiLCJ2aWRlbS5idXp6IiwidmlkY29yZS5uZXQiLCJ2aWRjb3JlLmlvIiwiaGRwbGF5NHUudHYiLCJoZGh1YjR2LmNjIiwiem9rb2FuaW1lLnZpZGVvIiwicGxheWVyNHUueHl6Iiwid2lzaGZhc3QudG9wIiwidmlkc3JjLm1vdiIsInZpZHNyYy5idXp6Iiwidmlkc3JjLnRvIiwidmlkc3JjLm1lIiwidmlkc3JjLnh5eiIsInZpZHNyYy5pbiIsInZpZHNyYy5wbSIsInZpZHNyYy5uZXQiLCJ2aWRzcmMuaWN1Iiwidmlkc3JjLnZpcCIsInZpZHNyYy5wcm8iLCJ2aWRzcmMubmwiLCIxMTFtb3ZpZXMubmV0IiwiMTExbW92aWVzLmNvbSIsInN0cmVhbXJpcC5mdW4iLCJjbG91ZG5lc3RyYS5jb20iLCJzaGFkb3dsYW5kc2Nocm9uaWNsZXMuY29tIiwibWVnYWNsb3VkLnR2IiwibWVnYWNsb3VkLmJsb2ciLCJtZWdhY2xvdWQuY2x1YiIsInJhcGlkLWNsb3VkLmNvIiwidmlkcGxheS5zaXRlIiwiZmlsZW1vb24uc3giLCJzdHJlYW13aXNoLnRvIiwiZG9vZHN0cmVhbS5jb20iLCJkb29kLndmIiwibWl4ZHJvcC5jbyIsImVtYmVkc3UuY29tIiwidmlkZWFzeS5uZXQiLCJ2aWRsaW5rLnBybyIsImF1dG9lbWJlZC5jYyIsImF1dG9lbWJlZC5jbyIsInNtYXNoeXN0cmVhbS5jb20iLCJzbWFzaHkuc3RyZWFtIiwicml2ZXN0cmVhbS5vcmciLCJ2aWRiaW5nZS5jb20iLCJ3YXJlemNkbi5saW5rIl07CgogIGNvbnN0IGhvc3RNYXRjaGVzID0gKGhvc3RuYW1lKSA9PiB7CiAgICBpZiAoIWhvc3RuYW1lKSByZXR1cm4gZmFsc2U7CiAgICBjb25zdCBoID0gU3RyaW5nKGhvc3RuYW1lKS50b0xvd2VyQ2FzZSgpOwogICAgcmV0dXJuIEVNQkVEX0RPTUFJTlMuc29tZSgoZCkgPT4gaCA9PT0gZCB8fCBoLmVuZHNXaXRoKCcuJyArIGQpKTsKICB9OwoKICBjb25zdCByZWZlcnJlck1hdGNoZXMgPSAoKSA9PiB7CiAgICB0cnkgewogICAgICBpZiAoIWRvY3VtZW50LnJlZmVycmVyKSByZXR1cm4gZmFsc2U7CiAgICAgIHJldHVybiBob3N0TWF0Y2hlcyhuZXcgVVJMKGRvY3VtZW50LnJlZmVycmVyKS5ob3N0bmFtZSk7CiAgICB9IGNhdGNoIHsKICAgICAgcmV0dXJuIGZhbHNlOwogICAgfQogIH07CgogIGNvbnN0IGFuY2VzdG9yTWF0Y2hlcyA9ICgpID0+IHsKICAgIHRyeSB7CiAgICAgIGNvbnN0IGxpc3QgPSBsb2NhdGlvbi5hbmNlc3Rvck9yaWdpbnM7CiAgICAgIGlmICghbGlzdCB8fCAhbGlzdC5sZW5ndGgpIHJldHVybiBmYWxzZTsKICAgICAgZm9yIChsZXQgaSA9IDA7IGkgPCBsaXN0Lmxlbmd0aDsgaSsrKSB7CiAgICAgICAgY29uc3Qgb3JpZ2luID0gbGlzdFtpXTsKICAgICAgICB0cnkgewogICAgICAgICAgaWYgKGhvc3RNYXRjaGVzKG5ldyBVUkwob3JpZ2luKS5ob3N0bmFtZSkpIHJldHVybiB0cnVlOwogICAgICAgIH0gY2F0Y2ggewogICAgICAgICAgLy8gSWdub3JlIGludmFsaWQgb3JpZ2luCiAgICAgICAgfQogICAgICB9CiAgICB9IGNhdGNoIHsKICAgICAgLy8gSWdub3JlIGFuY2VzdG9yIHJlYWQgZXJyb3JzCiAgICB9CiAgICByZXR1cm4gZmFsc2U7CiAgfTsKCiAgaWYgKCFmYWxzZSkgewogICAgY29uc3Qgc2lnbmFsSWZBcHBQYWdlID0gKCkgPT4gewogICAgICB0cnkgewogICAgICAgIGlmIChkb2N1bWVudC5xdWVyeVNlbGVjdG9yKCdtZXRhW25hbWU9Im9wZW5tb3ZpZXMtYXBwIl0nKSkgewogICAgICAgICAgZG9jdW1lbnQuZG9jdW1lbnRFbGVtZW50LnNldEF0dHJpYnV0ZSgnZGF0YS1vcGVubW92aWVzLWJsb2NrZXInLCAnMS4xLjAnKTsKICAgICAgICAgIHdpbmRvdy5kaXNwYXRjaEV2ZW50KG5ldyBDdXN0b21FdmVudCgnb3Blbm1vdmllcy1ibG9ja2VyLXJlYWR5JykpOwogICAgICAgIH0KICAgICAgfSBjYXRjaCB7CiAgICAgICAgLy8gSWdub3JlIERPTSBlcnJvcnMKICAgICAgfQogICAgfTsKICAgIGlmIChkb2N1bWVudC5yZWFkeVN0YXRlID09PSAnbG9hZGluZycpIHsKICAgICAgZG9jdW1lbnQuYWRkRXZlbnRMaXN0ZW5lcignRE9NQ29udGVudExvYWRlZCcsIHNpZ25hbElmQXBwUGFnZSwgeyBvbmNlOiB0cnVlIH0pOwogICAgfSBlbHNlIHsKICAgICAgc2lnbmFsSWZBcHBQYWdlKCk7CiAgICB9CiAgfQoKICBpZiAoIWhvc3RNYXRjaGVzKGxvY2F0aW9uLmhvc3RuYW1lKSAmJiAhYW5jZXN0b3JNYXRjaGVzKCkgJiYgIXJlZmVycmVyTWF0Y2hlcygpKSB7CiAgICByZXR1cm47CiAgfQoKICBjb25zdCB0YXJnZXRXaW4gPSB3aW5kb3c7CiAgaWYgKHRhcmdldFdpbi5fX29wZW5Nb3ZpZXNQb3B1cEd1YXJkSW5zdGFsbGVkKSByZXR1cm47CiAgdHJ5IHsKICAgIE9iamVjdC5kZWZpbmVQcm9wZXJ0eSh0YXJnZXRXaW4sICdfX29wZW5Nb3ZpZXNQb3B1cEd1YXJkSW5zdGFsbGVkJywgewogICAgICB2YWx1ZTogdHJ1ZSwKICAgICAgY29uZmlndXJhYmxlOiBmYWxzZSwKICAgIH0pOwogIH0gY2F0Y2ggewogICAgdGFyZ2V0V2luLl9fb3Blbk1vdmllc1BvcHVwR3VhcmRJbnN0YWxsZWQgPSB0cnVlOwogIH0KCiAgLy8gUHJpdmFjeSBTaGllbGQ6IGhpZGUgcmVmZXJyZXIsIGRyb3AgYW5hbHl0aWNzIGJlYWNvbnMsIGFuZCByZXR1cm4gZ2VuZXJpYyBub24taWRlbnRpZnlpbmcgZGV2aWNlIHZhbHVlcwogIHRyeSB7CiAgICBPYmplY3QuZGVmaW5lUHJvcGVydHkodGFyZ2V0V2luLmRvY3VtZW50LCAncmVmZXJyZXInLCB7CiAgICAgIGdldDogKCkgPT4gJycsCiAgICAgIGNvbmZpZ3VyYWJsZTogdHJ1ZSwKICAgIH0pOwogIH0gY2F0Y2ggewogICAgLy8gSWdub3JlIGxvY2tlZCByZWZlcnJlciBwcm9wZXJ0eQogIH0KCiAgdHJ5IHsKICAgIGlmICh0YXJnZXRXaW4ubmF2aWdhdG9yKSB7CiAgICAgIGNvbnN0IG5hdlByb3RvID0gT2JqZWN0LmdldFByb3RvdHlwZU9mKHRhcmdldFdpbi5uYXZpZ2F0b3IpIHx8IHRhcmdldFdpbi5uYXZpZ2F0b3I7CiAgICAgIGNvbnN0IHNhZmVEZWZpbmUgPSAob2JqLCBwcm9wLCBnZXR0ZXIpID0+IHsKICAgICAgICB0cnkgewogICAgICAgICAgT2JqZWN0LmRlZmluZVByb3BlcnR5KG9iaiwgcHJvcCwgeyBnZXQ6IGdldHRlciwgY29uZmlndXJhYmxlOiB0cnVlIH0pOwogICAgICAgIH0gY2F0Y2ggewogICAgICAgICAgdHJ5IHsKICAgICAgICAgICAgT2JqZWN0LmRlZmluZVByb3BlcnR5KHRhcmdldFdpbi5uYXZpZ2F0b3IsIHByb3AsIHsgZ2V0OiBnZXR0ZXIsIGNvbmZpZ3VyYWJsZTogdHJ1ZSB9KTsKICAgICAgICAgIH0gY2F0Y2ggewogICAgICAgICAgICAvLyBJZ25vcmUgbG9ja2VkIG5hdmlnYXRvciBwcm9wZXJ0eQogICAgICAgICAgfQogICAgICAgIH0KICAgICAgfTsKCiAgICAgIHNhZmVEZWZpbmUobmF2UHJvdG8sICdkb05vdFRyYWNrJywgKCkgPT4gJzEnKTsKICAgICAgc2FmZURlZmluZShuYXZQcm90bywgJ2dsb2JhbFByaXZhY3lDb250cm9sJywgKCkgPT4gdHJ1ZSk7CiAgICAgIHNhZmVEZWZpbmUobmF2UHJvdG8sICdkZXZpY2VNZW1vcnknLCAoKSA9PiA0KTsKICAgICAgc2FmZURlZmluZShuYXZQcm90bywgJ2hhcmR3YXJlQ29uY3VycmVuY3knLCAoKSA9PiA0KTsKICAgICAgc2FmZURlZmluZShuYXZQcm90bywgJ2xhbmd1YWdlJywgKCkgPT4gJ2VuLVVTJyk7CiAgICAgIHNhZmVEZWZpbmUobmF2UHJvdG8sICdsYW5ndWFnZXMnLCAoKSA9PiBbJ2VuLVVTJywgJ2VuJ10pOwoKICAgICAgdHJ5IHsKICAgICAgICB0YXJnZXRXaW4ubmF2aWdhdG9yLnNlbmRCZWFjb24gPSAoKSA9PiB0cnVlOwogICAgICB9IGNhdGNoIHsKICAgICAgICAvLyBJZ25vcmUgbG9ja2VkIHNlbmRCZWFjb24KICAgICAgfQoKICAgICAgaWYgKHR5cGVvZiB0YXJnZXRXaW4ubmF2aWdhdG9yLmdldEJhdHRlcnkgPT09ICdmdW5jdGlvbicpIHsKICAgICAgICB0cnkgewogICAgICAgICAgdGFyZ2V0V2luLm5hdmlnYXRvci5nZXRCYXR0ZXJ5ID0gKCkgPT4KICAgICAgICAgICAgUHJvbWlzZS5yZXNvbHZlKHsKICAgICAgICAgICAgICBjaGFyZ2luZzogdHJ1ZSwKICAgICAgICAgICAgICBjaGFyZ2luZ1RpbWU6IDAsCiAgICAgICAgICAgICAgZGlzY2hhcmdpbmdUaW1lOiBJbmZpbml0eSwKICAgICAgICAgICAgICBsZXZlbDogMSwKICAgICAgICAgICAgICBhZGRFdmVudExpc3RlbmVyOiAoKSA9PiB7fSwKICAgICAgICAgICAgICByZW1vdmVFdmVudExpc3RlbmVyOiAoKSA9PiB7fSwKICAgICAgICAgICAgfSk7CiAgICAgICAgfSBjYXRjaCB7CiAgICAgICAgICAvLyBJZ25vcmUgbG9ja2VkIGdldEJhdHRlcnkKICAgICAgICB9CiAgICAgIH0KCiAgICAgIGlmICh0YXJnZXRXaW4ubmF2aWdhdG9yLmNsaXBib2FyZCkgewogICAgICAgIHRyeSB7CiAgICAgICAgICB0YXJnZXRXaW4ubmF2aWdhdG9yLmNsaXBib2FyZC5yZWFkVGV4dCA9ICgpID0+IFByb21pc2UucmVzb2x2ZSgnJyk7CiAgICAgICAgICB0YXJnZXRXaW4ubmF2aWdhdG9yLmNsaXBib2FyZC5yZWFkID0gKCkgPT4gUHJvbWlzZS5yZXNvbHZlKFtdKTsKICAgICAgICB9IGNhdGNoIHsKICAgICAgICAgIC8vIElnbm9yZSBsb2NrZWQgY2xpcGJvYXJkCiAgICAgICAgfQogICAgICB9CiAgICB9CiAgfSBjYXRjaCB7CiAgICAvLyBJZ25vcmUgcHJpdmFjeSBzaGllbGQgb3ZlcnJpZGUgZXJyb3JzCiAgfQoKICBjb25zdCBpc0FsbG93ZWRVcmwgPSAocmF3KSA9PiB7CiAgICBpZiAoIXJhdyB8fCB0eXBlb2YgcmF3ICE9PSAnc3RyaW5nJykgcmV0dXJuIGZhbHNlOwogICAgY29uc3QgdHJpbW1lZCA9IHJhdy50cmltKCk7CiAgICBpZiAoIXRyaW1tZWQgfHwgdHJpbW1lZCA9PT0gJ2Fib3V0OmJsYW5rJyB8fCB0cmltbWVkLnN0YXJ0c1dpdGgoJ2phdmFzY3JpcHQ6JykpIHJldHVybiBmYWxzZTsKICAgIGlmICh0cmltbWVkLnN0YXJ0c1dpdGgoJ2Jsb2I6JykpIHJldHVybiB0cnVlOwogICAgdHJ5IHsKICAgICAgY29uc3QgcGFyc2VkID0gbmV3IFVSTCh0cmltbWVkLCBsb2NhdGlvbi5ocmVmKTsKICAgICAgaWYgKC9cLihtcDR8bWt2fHdlYm18bW92fG0zdTh8bXBkfHNydHx2dHR8emlwKShcP3wkKS9pLnRlc3QocGFyc2VkLnBhdGhuYW1lKSkgewogICAgICAgIHJldHVybiB0cnVlOwogICAgICB9CiAgICAgIGlmIChwYXJzZWQuaG9zdG5hbWUuZW5kc1dpdGgoJ3N0cmVhbXJpcC5mdW4nKSkgcmV0dXJuIHRydWU7CiAgICAgIGlmIChwYXJzZWQuc2VhcmNoUGFyYW1zLmhhcygnZG93bmxvYWQnKSAmJiBwYXJzZWQuaG9zdG5hbWUgPT09IGxvY2F0aW9uLmhvc3RuYW1lKSB7CiAgICAgICAgcmV0dXJuIHRydWU7CiAgICAgIH0KICAgIH0gY2F0Y2ggewogICAgICByZXR1cm4gZmFsc2U7CiAgICB9CiAgICByZXR1cm4gZmFsc2U7CiAgfTsKCiAgY29uc3Qgbm9vcCA9ICgpID0+IHt9OwogIGNvbnN0IG1ha2VEZWNveVdpbmRvdyA9ICgpID0+IHsKICAgIGNvbnN0IGRlY295TG9jID0gewogICAgICBocmVmOiAnJywKICAgICAgYXNzaWduOiBub29wLAogICAgICByZXBsYWNlOiBub29wLAogICAgICByZWxvYWQ6IG5vb3AsCiAgICAgIHRvU3RyaW5nOiAoKSA9PiAnJywKICAgIH07CiAgICBjb25zdCBkZWNveURvYyA9IHsKICAgICAgb3Blbjogbm9vcCwKICAgICAgd3JpdGU6IG5vb3AsCiAgICAgIHdyaXRlbG46IG5vb3AsCiAgICAgIGNsb3NlOiBub29wLAogICAgICBjcmVhdGVFbGVtZW50OiAoKSA9PiAoe30pLAogICAgICBib2R5OiB7fSwKICAgICAgaGVhZDoge30sCiAgICB9OwogICAgcmV0dXJuIHsKICAgICAgY2xvc2VkOiBmYWxzZSwKICAgICAgb3BlbmVyOiBudWxsLAogICAgICBmb2N1czogbm9vcCwKICAgICAgYmx1cjogbm9vcCwKICAgICAgY2xvc2U6IG5vb3AsCiAgICAgIHBvc3RNZXNzYWdlOiBub29wLAogICAgICBsb2NhdGlvbjogZGVjb3lMb2MsCiAgICAgIGRvY3VtZW50OiBkZWNveURvYywKICAgICAgbW92ZVRvOiBub29wLAogICAgICByZXNpemVUbzogbm9vcCwKICAgICAgc2Nyb2xsVG86IG5vb3AsCiAgICB9OwogIH07CgogIGNvbnN0IG9yaWdpbmFsT3BlbiA9IHRhcmdldFdpbi5vcGVuOwogIGNvbnN0IGd1YXJkZWRPcGVuID0gZnVuY3Rpb24gKHVybCwgdGFyZ2V0LCBmZWF0dXJlcykgewogICAgaWYgKHR5cGVvZiB1cmwgPT09ICdzdHJpbmcnICYmIGlzQWxsb3dlZFVybCh1cmwpKSB7CiAgICAgIHJldHVybiBvcmlnaW5hbE9wZW4uY2FsbCh0YXJnZXRXaW4sIHVybCwgdGFyZ2V0LCBmZWF0dXJlcyk7CiAgICB9CiAgICByZXR1cm4gbWFrZURlY295V2luZG93KCk7CiAgfTsKCiAgdHJ5IHsKICAgIE9iamVjdC5kZWZpbmVQcm9wZXJ0eSh0YXJnZXRXaW4sICdvcGVuJywgewogICAgICBnZXQ6ICgpID0+IGd1YXJkZWRPcGVuLAogICAgICBzZXQ6IG5vb3AsCiAgICAgIGNvbmZpZ3VyYWJsZTogdHJ1ZSwKICAgIH0pOwogIH0gY2F0Y2ggewogICAgdHJ5IHsKICAgICAgdGFyZ2V0V2luLm9wZW4gPSBndWFyZGVkT3BlbjsKICAgIH0gY2F0Y2ggewogICAgICAvLyBJZ25vcmUgbG9ja2VkIHdpbmRvdy5vcGVuCiAgICB9CiAgfQoKICB0cnkgewogICAgaWYgKHRhcmdldFdpbi5XaW5kb3cgJiYgdGFyZ2V0V2luLldpbmRvdy5wcm90b3R5cGUpIHsKICAgICAgT2JqZWN0LmRlZmluZVByb3BlcnR5KHRhcmdldFdpbi5XaW5kb3cucHJvdG90eXBlLCAnb3BlbicsIHsKICAgICAgICB2YWx1ZTogZ3VhcmRlZE9wZW4sCiAgICAgICAgd3JpdGFibGU6IGZhbHNlLAogICAgICAgIGNvbmZpZ3VyYWJsZTogdHJ1ZSwKICAgICAgfSk7CiAgICB9CiAgfSBjYXRjaCB7CiAgICAvLyBJZ25vcmUgcHJvdG90eXBlIGxvY2sKICB9CgogIHRyeSB7CiAgICBjb25zdCBhbmNob3JQcm90byA9IHRhcmdldFdpbi5IVE1MQW5jaG9yRWxlbWVudCAmJiB0YXJnZXRXaW4uSFRNTEFuY2hvckVsZW1lbnQucHJvdG90eXBlOwogICAgaWYgKGFuY2hvclByb3RvICYmIGFuY2hvclByb3RvLmNsaWNrKSB7CiAgICAgIGNvbnN0IG9yaWdpbmFsQW5jaG9yQ2xpY2sgPSBhbmNob3JQcm90by5jbGljazsKICAgICAgYW5jaG9yUHJvdG8uY2xpY2sgPSBmdW5jdGlvbiAoKSB7CiAgICAgICAgY29uc3QgaHJlZiA9IHRoaXMuZ2V0QXR0cmlidXRlKCdocmVmJykgfHwgdGhpcy5ocmVmIHx8ICcnOwogICAgICAgIGNvbnN0IHRndCA9ICh0aGlzLnRhcmdldCB8fCAnJykudG9Mb3dlckNhc2UoKTsKICAgICAgICBjb25zdCBpc0Rvd25sb2FkID0gdGhpcy5oYXNBdHRyaWJ1dGUoJ2Rvd25sb2FkJykgfHwgaXNBbGxvd2VkVXJsKGhyZWYpOwogICAgICAgIGlmICghaXNEb3dubG9hZCAmJiAodGd0ID09PSAnX2JsYW5rJyB8fCAodGd0ICYmIHRndCAhPT0gJ19zZWxmJykpKSB7CiAgICAgICAgICByZXR1cm47CiAgICAgICAgfQogICAgICAgIHJldHVybiBvcmlnaW5hbEFuY2hvckNsaWNrLmFwcGx5KHRoaXMsIGFyZ3VtZW50cyk7CiAgICAgIH07CiAgICB9CiAgfSBjYXRjaCB7CiAgICAvLyBJZ25vcmUgYW5jaG9yIHByb3RvdHlwZSBlcnJvcnMKICB9CgogIHRyeSB7CiAgICBjb25zdCBmb3JtUHJvdG8gPSB0YXJnZXRXaW4uSFRNTEZvcm1FbGVtZW50ICYmIHRhcmdldFdpbi5IVE1MRm9ybUVsZW1lbnQucHJvdG90eXBlOwogICAgaWYgKGZvcm1Qcm90byAmJiBmb3JtUHJvdG8uc3VibWl0KSB7CiAgICAgIGNvbnN0IG9yaWdpbmFsRm9ybVN1Ym1pdCA9IGZvcm1Qcm90by5zdWJtaXQ7CiAgICAgIGZvcm1Qcm90by5zdWJtaXQgPSBmdW5jdGlvbiAoKSB7CiAgICAgICAgY29uc3QgdGd0ID0gKHRoaXMudGFyZ2V0IHx8ICcnKS50b0xvd2VyQ2FzZSgpOwogICAgICAgIGNvbnN0IGFjdGlvbiA9IHRoaXMuZ2V0QXR0cmlidXRlKCdhY3Rpb24nKSB8fCB0aGlzLmFjdGlvbiB8fCAnJzsKICAgICAgICBpZiAodGd0ID09PSAnX2JsYW5rJyAmJiAhaXNBbGxvd2VkVXJsKGFjdGlvbikpIHsKICAgICAgICAgIHJldHVybjsKICAgICAgICB9CiAgICAgICAgcmV0dXJuIG9yaWdpbmFsRm9ybVN1Ym1pdC5hcHBseSh0aGlzLCBhcmd1bWVudHMpOwogICAgICB9OwogICAgfQogIH0gY2F0Y2ggewogICAgLy8gSWdub3JlIGZvcm0gcHJvdG90eXBlIGVycm9ycwogIH0KCiAgY29uc3QgYmxvY2tCbGFua0xpbmtFdmVudCA9IChlKSA9PiB7CiAgICBjb25zdCBlbCA9IGUudGFyZ2V0ICYmIGUudGFyZ2V0LmNsb3Nlc3QgPyBlLnRhcmdldC5jbG9zZXN0KCdhJykgOiBudWxsOwogICAgaWYgKCFlbCkgcmV0dXJuOwogICAgY29uc3QgaHJlZiA9IGVsLmdldEF0dHJpYnV0ZSgnaHJlZicpIHx8IGVsLmhyZWYgfHwgJyc7CiAgICBjb25zdCB0Z3QgPSAoZWwudGFyZ2V0IHx8ICcnKS50b0xvd2VyQ2FzZSgpOwogICAgaWYgKGVsLmhhc0F0dHJpYnV0ZSgnZG93bmxvYWQnKSB8fCBpc0FsbG93ZWRVcmwoaHJlZikpIHJldHVybjsKICAgIGlmICh0Z3QgPT09ICdfYmxhbmsnIHx8ICh0Z3QgJiYgdGd0ICE9PSAnX3NlbGYnKSkgewogICAgICBlLnByZXZlbnREZWZhdWx0KCk7CiAgICAgIGUuc3RvcEltbWVkaWF0ZVByb3BhZ2F0aW9uKCk7CiAgICAgIHJldHVybjsKICAgIH0KICAgIHRyeSB7CiAgICAgIGNvbnN0IGxpbmtIb3N0ID0gaHJlZiA/IG5ldyBVUkwoaHJlZiwgbG9jYXRpb24uaHJlZikuaG9zdG5hbWUgOiAnJzsKICAgICAgaWYgKGxpbmtIb3N0ICYmIGxpbmtIb3N0ICE9PSBsb2NhdGlvbi5ob3N0bmFtZSAmJiAhaG9zdE1hdGNoZXMobGlua0hvc3QpKSB7CiAgICAgICAgY29uc3Qgc3R5bGUgPSB0YXJnZXRXaW4uZ2V0Q29tcHV0ZWRTdHlsZSA/IHRhcmdldFdpbi5nZXRDb21wdXRlZFN0eWxlKGVsKSA6IG51bGw7CiAgICAgICAgaWYgKAogICAgICAgICAgc3R5bGUgJiYKICAgICAgICAgIChzdHlsZS5wb3NpdGlvbiA9PT0gJ2ZpeGVkJyB8fCBzdHlsZS5wb3NpdGlvbiA9PT0gJ2Fic29sdXRlJykgJiYKICAgICAgICAgIChwYXJzZUludChzdHlsZS56SW5kZXggfHwgJzAnLCAxMCkgPiAxMCB8fCBzdHlsZS5vcGFjaXR5ID09PSAnMCcpCiAgICAgICAgKSB7CiAgICAgICAgICBlLnByZXZlbnREZWZhdWx0KCk7CiAgICAgICAgICBlLnN0b3BJbW1lZGlhdGVQcm9wYWdhdGlvbigpOwogICAgICAgIH0KICAgICAgfQogICAgfSBjYXRjaCB7CiAgICAgIC8vIElnbm9yZSBVUkwgcGFyc2UgZXJyb3IKICAgIH0KICB9OwoKICB0YXJnZXRXaW4uYWRkRXZlbnRMaXN0ZW5lcignY2xpY2snLCBibG9ja0JsYW5rTGlua0V2ZW50LCB0cnVlKTsKICB0YXJnZXRXaW4uYWRkRXZlbnRMaXN0ZW5lcignYXV4Y2xpY2snLCBibG9ja0JsYW5rTGlua0V2ZW50LCB0cnVlKTsKfSkoKTsK", Base64.DEFAULT)
        String(bytes, Charsets.UTF_8)
    }

    private fun isHostBlocked(uri: Uri?): Boolean {
        if (uri == null) return false
        val host = uri.host?.lowercase(Locale.US) ?: return false
        if (AD_HOSTS.any { bad -> host == bad || host.endsWith(".$bad") }) {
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
            clean == allowed || clean.endsWith(".$allowed")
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
