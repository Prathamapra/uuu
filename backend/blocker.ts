export const EMBED_DOMAINS = [
  'vidrift.net',
  'vidrift.in',
  'multiembed.mov',
  'streamingnow.mov',
  'apiplayer.ru',
  '2embed.cc',
  '2embed.skin',
  '2embed.top',
  '2embed.org',
  '2embed.to',
  '2embed.stream',
  'streamsrcs.2embed.cc',
  'videm.buzz',
  'vidcore.net',
  'vidcore.io',
  'hdplay4u.tv',
  'hdhub4v.cc',
  'zokoanime.video',
  'player4u.xyz',
  'wishfast.top',
  'vidsrc.mov',
  'vidsrc.buzz',
  'vidsrc.to',
  'vidsrc.me',
  'vidsrc.xyz',
  'vidsrc.in',
  'vidsrc.pm',
  'vidsrc.net',
  'vidsrc.icu',
  'vidsrc.vip',
  'vidsrc.pro',
  'vidsrc.nl',
  '111movies.net',
  '111movies.com',
  'streamrip.fun',
  'cloudnestra.com',
  'shadowlandschronicles.com',
  'megacloud.tv',
  'megacloud.blog',
  'megacloud.club',
  'rapid-cloud.co',
  'vidplay.site',
  'filemoon.sx',
  'streamwish.to',
  'doodstream.com',
  'dood.wf',
  'mixdrop.co',
  'embedsu.com',
  'videasy.net',
  'vidlink.pro',
  'autoembed.cc',
  'autoembed.co',
  'smashystream.com',
  'smashy.stream',
  'rivestream.org',
  'vidbinge.com',
  'warezcdn.link',
];

export const AD_BLOCK_DOMAINS = [
  'popads.net',
  'popcash.net',
  'onclickalgo.com',
  'onclkds.com',
  'acscdn.com',
  'highperformanceformat.com',
  'topcreativeformat.com',
  'profitabledisplaynetwork.com',
  'profitablecpmrate.com',
  'effectivegatecpm.com',
  'adsterra.com',
  'propellerads.com',
  'hilltopads.net',
  'monetag.com',
  'exoclick.com',
  'realsrv.com',
  'tsyndicate.com',
  'histats.com',
  'mc.yandex.ru',
  'googlesyndication.com',
  'doubleclick.net',
  'adnxs.com',
  'pubmatic.com',
  'rubiconproject.com',
  'criteo.com',
  'taboola.com',
  'outbrain.com',
  'juicyads.com',
  'trafficjunky.net',
  'bidgear.com',
  'mgid.com',
  'a-ads.com',
  'coinzilla.com',
  'admaven.com',
  'pushance.com',
  'notifpush.com',
  'clickadu.com',
  'alwingulla.com',
  'bebi.com',
  'richpush.co',
  'galaksion.com',
  'evadav.com',
  'pushame.com',
  'in-page-push.com',
  'betterbanner.org',
  'cpmstar.com',
  'revcontent.com',
  'rtmark.net',
  'whos.amung.us',
  'google-analytics.com',
  'googletagmanager.com',
  'analytics.google.com',
  'static.cloudflareinsights.com',
  'beacon.cloudflare.com',
  'sentry.io',
  'browser.sentry-cdn.com',
  'hotjar.com',
  'clarity.ms',
  'amplitude.com',
  'mixpanel.com',
  'segment.io',
  'segment.com',
  'fingerprintjs.com',
  'fpjs.io',
  'openfpcdn.io',
  'fullstory.com',
  'bugsnag.com',
  'scorecardresearch.com',
  'quantserve.com',
  'matomo.cloud',
  'plausible.io',
  'yandex.ru',
  'facebook.net',
  'connect.facebook.net',
  'bat.bing.com',
  'pixel.advertising.com',
  'tagivi.com',
  'adplox.com',
  'unfortunatelyejectinflected.com',
  'lahochat.com',
  'umami.vidcore.net',
  'butchestusker.com',
];

export function buildPopupGuardScriptBody(isUserscript: boolean): string {
  const domainsJson = JSON.stringify(EMBED_DOMAINS);
  return `(() => {
  'use strict';

  const EMBED_DOMAINS = ${domainsJson};

  const hostMatches = (hostname) => {
    if (!hostname) return false;
    const h = String(hostname).toLowerCase();
    return EMBED_DOMAINS.some((d) => h === d || h.endsWith('.' + d));
  };

  const referrerMatches = () => {
    try {
      if (!document.referrer) return false;
      return hostMatches(new URL(document.referrer).hostname);
    } catch {
      return false;
    }
  };

  const ancestorMatches = () => {
    try {
      const list = location.ancestorOrigins;
      if (!list || !list.length) return false;
      for (let i = 0; i < list.length; i++) {
        const origin = list[i];
        try {
          if (hostMatches(new URL(origin).hostname)) return true;
        } catch {
          // Ignore invalid origin
        }
      }
    } catch {
      // Ignore ancestor read errors
    }
    return false;
  };

  if (!${isUserscript}) {
    const signalIfAppPage = () => {
      try {
        if (document.querySelector('meta[name="openmovies-app"]')) {
          document.documentElement.setAttribute('data-openmovies-blocker', '1.1.0');
          window.dispatchEvent(new CustomEvent('openmovies-blocker-ready'));
        }
      } catch {
        // Ignore DOM errors
      }
    };
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', signalIfAppPage, { once: true });
    } else {
      signalIfAppPage();
    }
  }

  if (!hostMatches(location.hostname) && !ancestorMatches() && !referrerMatches()) {
    return;
  }

  const targetWin = ${isUserscript ? "typeof unsafeWindow !== 'undefined' ? unsafeWindow : window" : 'window'};
  if (targetWin.__openMoviesPopupGuardInstalled) return;
  try {
    Object.defineProperty(targetWin, '__openMoviesPopupGuardInstalled', {
      value: true,
      configurable: false,
    });
  } catch {
    targetWin.__openMoviesPopupGuardInstalled = true;
  }

  // Privacy Shield: hide referrer, drop analytics beacons, and return generic non-identifying device values
  try {
    Object.defineProperty(targetWin.document, 'referrer', {
      get: () => '',
      configurable: true,
    });
  } catch {
    // Ignore locked referrer property
  }

  try {
    if (targetWin.navigator) {
      const navProto = Object.getPrototypeOf(targetWin.navigator) || targetWin.navigator;
      const safeDefine = (obj, prop, getter) => {
        try {
          Object.defineProperty(obj, prop, { get: getter, configurable: true });
        } catch {
          try {
            Object.defineProperty(targetWin.navigator, prop, { get: getter, configurable: true });
          } catch {
            // Ignore locked navigator property
          }
        }
      };

      safeDefine(navProto, 'doNotTrack', () => '1');
      safeDefine(navProto, 'globalPrivacyControl', () => true);
      safeDefine(navProto, 'deviceMemory', () => 4);
      safeDefine(navProto, 'hardwareConcurrency', () => 4);
      safeDefine(navProto, 'language', () => 'en-US');
      safeDefine(navProto, 'languages', () => ['en-US', 'en']);

      try {
        targetWin.navigator.sendBeacon = () => true;
      } catch {
        // Ignore locked sendBeacon
      }

      if (typeof targetWin.navigator.getBattery === 'function') {
        try {
          targetWin.navigator.getBattery = () =>
            Promise.resolve({
              charging: true,
              chargingTime: 0,
              dischargingTime: Infinity,
              level: 1,
              addEventListener: () => {},
              removeEventListener: () => {},
            });
        } catch {
          // Ignore locked getBattery
        }
      }

      if (targetWin.navigator.clipboard) {
        try {
          targetWin.navigator.clipboard.readText = () => Promise.resolve('');
          targetWin.navigator.clipboard.read = () => Promise.resolve([]);
        } catch {
          // Ignore locked clipboard
        }
      }
    }
  } catch {
    // Ignore privacy shield override errors
  }

  const isAllowedUrl = (raw) => {
    if (!raw || typeof raw !== 'string') return false;
    const trimmed = raw.trim();
    if (!trimmed || trimmed === 'about:blank' || trimmed.startsWith('javascript:')) return false;
    if (trimmed.startsWith('blob:')) return true;
    try {
      const parsed = new URL(trimmed, location.href);
      if (/\\.(mp4|mkv|webm|mov|m3u8|mpd|srt|vtt|zip)(\\?|$)/i.test(parsed.pathname)) {
        return true;
      }
      if (parsed.hostname.endsWith('streamrip.fun')) return true;
      if (parsed.searchParams.has('download') && parsed.hostname === location.hostname) {
        return true;
      }
    } catch {
      return false;
    }
    return false;
  };

  const noop = () => {};
  const makeDecoyWindow = () => {
    const decoyLoc = {
      href: '',
      assign: noop,
      replace: noop,
      reload: noop,
      toString: () => '',
    };
    const decoyDoc = {
      open: noop,
      write: noop,
      writeln: noop,
      close: noop,
      createElement: () => ({}),
      body: {},
      head: {},
    };
    return {
      closed: false,
      opener: null,
      focus: noop,
      blur: noop,
      close: noop,
      postMessage: noop,
      location: decoyLoc,
      document: decoyDoc,
      moveTo: noop,
      resizeTo: noop,
      scrollTo: noop,
    };
  };

  const originalOpen = targetWin.open;
  const guardedOpen = function (url, target, features) {
    if (typeof url === 'string' && isAllowedUrl(url)) {
      return originalOpen.call(targetWin, url, target, features);
    }
    return makeDecoyWindow();
  };

  try {
    Object.defineProperty(targetWin, 'open', {
      get: () => guardedOpen,
      set: noop,
      configurable: true,
    });
  } catch {
    try {
      targetWin.open = guardedOpen;
    } catch {
      // Ignore locked window.open
    }
  }

  try {
    if (targetWin.Window && targetWin.Window.prototype) {
      Object.defineProperty(targetWin.Window.prototype, 'open', {
        value: guardedOpen,
        writable: false,
        configurable: true,
      });
    }
  } catch {
    // Ignore prototype lock
  }

  try {
    const anchorProto = targetWin.HTMLAnchorElement && targetWin.HTMLAnchorElement.prototype;
    if (anchorProto && anchorProto.click) {
      const originalAnchorClick = anchorProto.click;
      anchorProto.click = function () {
        const href = this.getAttribute('href') || this.href || '';
        const tgt = (this.target || '').toLowerCase();
        const isDownload = this.hasAttribute('download') || isAllowedUrl(href);
        if (!isDownload && (tgt === '_blank' || (tgt && tgt !== '_self'))) {
          return;
        }
        return originalAnchorClick.apply(this, arguments);
      };
    }
  } catch {
    // Ignore anchor prototype errors
  }

  try {
    const formProto = targetWin.HTMLFormElement && targetWin.HTMLFormElement.prototype;
    if (formProto && formProto.submit) {
      const originalFormSubmit = formProto.submit;
      formProto.submit = function () {
        const tgt = (this.target || '').toLowerCase();
        const action = this.getAttribute('action') || this.action || '';
        if (tgt === '_blank' && !isAllowedUrl(action)) {
          return;
        }
        return originalFormSubmit.apply(this, arguments);
      };
    }
  } catch {
    // Ignore form prototype errors
  }

  const blockBlankLinkEvent = (e) => {
    const el = e.target && e.target.closest ? e.target.closest('a') : null;
    if (!el) return;
    const href = el.getAttribute('href') || el.href || '';
    const tgt = (el.target || '').toLowerCase();
    if (el.hasAttribute('download') || isAllowedUrl(href)) return;
    if (tgt === '_blank' || (tgt && tgt !== '_self')) {
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    try {
      const linkHost = href ? new URL(href, location.href).hostname : '';
      if (linkHost && linkHost !== location.hostname && !hostMatches(linkHost)) {
        const style = targetWin.getComputedStyle ? targetWin.getComputedStyle(el) : null;
        if (
          style &&
          (style.position === 'fixed' || style.position === 'absolute') &&
          (parseInt(style.zIndex || '0', 10) > 10 || style.opacity === '0')
        ) {
          e.preventDefault();
          e.stopImmediatePropagation();
        }
      }
    } catch {
      // Ignore URL parse error
    }
  };

  targetWin.addEventListener('click', blockBlankLinkEvent, true);
  targetWin.addEventListener('auxclick', blockBlankLinkEvent, true);
})();
`;
}

export function buildBlockerUserscript(): string {
  const matchLines = EMBED_DOMAINS.map((d) => `// @match        *://*.${d}/*`).join('\n');
  const rootMatchLines = EMBED_DOMAINS.map((d) => `// @match        *://${d}/*`).join('\n');
  return `// ==UserScript==
// @name         Open Movies Ad & Popup Blocker
// @namespace    https://openmovies.app/
// @version      1.1.0
// @description  Stops popup tabs, popunders, and overlay ad clicks across all Open Movies stream servers without iframe sandboxing.
// @author       Open Movies
${matchLines}
${rootMatchLines}
// @run-at       document-start
// @grant        unsafeWindow
// @allFrames    true
// ==/UserScript==

${buildPopupGuardScriptBody(true)}
`;
}

function buildExtensionManifest(): string {
  return JSON.stringify(
    {
      manifest_version: 3,
      name: 'Open Movies Ad & Popup Blocker',
      version: '1.1.0',
      description:
        'Blocks popup tabs, popunders, and ad trackers on all Open Movies stream servers without using iframe sandbox.',
      permissions: ['declarativeNetRequest'],
      declarative_net_request: {
        rule_resources: [
          {
            id: 'ad_block_rules',
            enabled: true,
            path: 'rules.json',
          },
        ],
      },
      content_scripts: [
        {
          matches: ['<all_urls>'],
          all_frames: true,
          run_at: 'document_start',
          world: 'MAIN',
          js: ['popup-guard.js'],
        },
      ],
      action: {
        default_title: 'Open Movies Ad & Popup Blocker',
        default_popup: 'popup.html',
      },
    },
    null,
    2
  );
}

function buildExtensionRules(): string {
  const rules = AD_BLOCK_DOMAINS.map((domain, index) => ({
    id: index + 1,
    priority: 1,
    action: { type: 'block' },
    condition: {
      urlFilter: `||${domain}^`,
      resourceTypes: ['main_frame', 'sub_frame', 'script', 'xmlhttprequest', 'ping', 'other'],
    },
  }));
  return JSON.stringify(rules, null, 2);
}

function buildExtensionPopupHtml(): string {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Open Movies Blocker</title>
    <style>
      body {
        margin: 0;
        padding: 16px;
        width: 280px;
        background: #070709;
        color: #f4f4f5;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      }
      .badge {
        display: inline-block;
        padding: 3px 8px;
        border-radius: 999px;
        background: rgba(16, 185, 129, 0.16);
        color: #34d399;
        font-size: 11px;
        font-weight: 600;
        margin-bottom: 10px;
      }
      h1 {
        margin: 0 0 6px;
        font-size: 15px;
        font-weight: 700;
      }
      p {
        margin: 0;
        font-size: 12px;
        line-height: 1.5;
        color: #a1a1aa;
      }
    </style>
  </head>
  <body>
    <span class="badge">Active on all servers</span>
    <h1>Open Movies Blocker</h1>
    <p>Blocking popups, popunders, and ad trackers across Vidrift, ApiPlayer, 111Movies, VidSrc, 2Embed, and MultiEmbed without iframe sandboxing.</p>
  </body>
</html>
`;
}

function buildExtensionReadme(): string {
  return `Open Movies Ad & Popup Blocker (Chrome / Edge / Brave / Kiwi Browser)
======================================================================

How to install:
1. Extract this ZIP folder anywhere on your device.
2. Open chrome://extensions (or edge://extensions or brave://extensions).
3. Turn ON "Developer mode" in the top-right corner.
4. Click "Load unpacked" and select the extracted folder.
5. Reload Open Movies — all 7 video servers now play with zero popups and zero sandbox errors.
`;
}

// Precompute IEEE 802.3 CRC-32 lookup table
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function createStoreZip(entries: { name: string; content: string }[]): Uint8Array {
  const encoder = new TextEncoder();
  const localChunks: Uint8Array[] = [];
  const centralChunks: Uint8Array[] = [];
  let offset = 0;

  // Fixed DOS time/date (2026-12-17 04:00)
  const dosTime = 0x2000;
  const dosDate = 0x5d91;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const dataBytes = encoder.encode(entry.content);
    const fileCrc = crc32(dataBytes);

    // Local file header (30 bytes + filename)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8 flag
    lv.setUint16(8, 0, true); // STORE method
    lv.setUint16(10, dosTime, true);
    lv.setUint16(12, dosDate, true);
    lv.setUint32(14, fileCrc, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    localChunks.push(localHeader, dataBytes);

    // Central directory header (46 bytes + filename)
    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, dosTime, true);
    cv.setUint16(14, dosDate, true);
    cv.setUint32(16, fileCrc, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    centralChunks.push(centralHeader);
    offset += localHeader.length + dataBytes.length;
  }

  const centralDirSize = centralChunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralDirSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalSize = offset + centralDirSize + eocd.length;
  const archive = new Uint8Array(totalSize);
  let pos = 0;
  for (const chunk of localChunks) {
    archive.set(chunk, pos);
    pos += chunk.length;
  }
  for (const chunk of centralChunks) {
    archive.set(chunk, pos);
    pos += chunk.length;
  }
  archive.set(eocd, pos);

  return archive;
}

export function buildBlockerExtensionZip(): Uint8Array {
  return createStoreZip([
    { name: 'manifest.json', content: buildExtensionManifest() },
    { name: 'popup-guard.js', content: buildPopupGuardScriptBody(false) },
    { name: 'rules.json', content: buildExtensionRules() },
    { name: 'popup.html', content: buildExtensionPopupHtml() },
    { name: 'README.txt', content: buildExtensionReadme() },
  ]);
}
