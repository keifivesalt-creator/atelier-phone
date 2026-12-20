// ==UserScript==
// @name         アトリエ・エージェント YouTube記録（iPhone）
// @namespace    atelier_agent
// @version      1.5
// @description  YouTube を再生していた秒数（X は開いていた秒数）を Supabase の youtube_watch に送る
// @match        *://www.youtube.com/*
// @match        *://m.youtube.com/*
// @match        *://x.com/*
// @match        *://mobile.x.com/*
// @match        *://twitter.com/*
// @match        *://mobile.twitter.com/*
// @grant        GM.xmlHttpRequest
// @grant        GM_xmlhttpRequest
// @connect      raolgxkcevpxgosoiuvb.supabase.co
// @run-at       document-end
// @noframes
// Pixel（Firefox＋Violentmonkey）でも同じものを使う（2026-12-20）。DEVICE は iphone のまま＝スマホとして数える
// ==/UserScript==

// 2026-10-27 Claude 作成（Supabase＋iPhone記録 ステップ3）
// 2026-10-31 X も数える（本人「YouTube の合計時間を測ってるやつに X も追加して」）。PC と同じく YouTube と同じ合計に入る。
//   X は動画でなくタイムラインを見るので「画面に出ているあいだ」を数える。video_id なし・title 'X' で送る
// 送るのは「前回送ってから増えた秒数」。anon は INSERT しかできないので return=minimal で送る
(function () {
  'use strict';

  const ENDPOINT = 'https://raolgxkcevpxgosoiuvb.supabase.co/rest/v1/youtube_watch';
  const KEY = 'sb_publishable_BOpNY_JzqQLtWUzg6R7UkA_15G0BG0t';  // 公開してよいキー（できるのは追加だけ）
  const DEVICE = 'iphone';
  const IS_X = /(^|\.)(x|twitter)\.com$/.test(location.hostname);
  const FLUSH_SEC = 60;            // この秒数ごとにまとめて送る
  const MAX_GAP_MS = 70 * 1000;    // タイマーが止まっていたときに数えすぎない上限
  const QUEUE_KEY = 'atelier_agent_queue';
  const MAX_AGE_MS = 47 * 3600 * 1000;  // RLS は started_at 2日前まで。それより古い未送信は捨てる

  const sessionId = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  let pending = 0;        // まだ送っていない秒数（小数あり）
  let chunk = null;       // { started_at, video_id, title }
  let lastTick = Date.now();
  let sending = false;

  function log(...a) { try { console.log('[atelier_agent]', ...a); } catch (e) {} }

  // 右下の小さな表示（今日この iPhone で見た合計時間）。SHOW_BADGE = false で消える
  const SHOW_BADGE = true;
  const TODAY_KEY = 'atelier_agent_today';  // { day: 'YYYY-MM-DD', seconds: 数 }（この iPhone の Safari の中だけ）
  let badge = null;
  function show(text) {
    if (!SHOW_BADGE) return;
    try {
      if (!badge || !badge.isConnected) {
        badge = document.createElement('div');
        badge.style.cssText = 'position:fixed;right:6px;bottom:70px;z-index:2147483647;padding:2px 6px;'
          + 'font:11px sans-serif;color:#fff;background:rgba(0,0,0,.65);border-radius:6px;pointer-events:none';
        document.documentElement.appendChild(badge);
      }
      badge.textContent = text;
    } catch (e) {}
  }
  let lastResult = '';  // 送れなかったときだけ表示に出す

  function localDay() {
    const d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function addToday(sec) {
    let t;
    try { t = JSON.parse(localStorage.getItem(TODAY_KEY) || 'null'); } catch (e) { t = null; }
    if (!t || t.day !== localDay()) t = { day: localDay(), seconds: 0 };
    t.seconds += sec;
    try { localStorage.setItem(TODAY_KEY, JSON.stringify(t)); } catch (e) {}
    return t.seconds;
  }
  function formatTime(sec) {
    const m = Math.floor(sec / 60);
    return m >= 60 ? Math.floor(m / 60) + '時間' + (m % 60) + '分' : m + '分';
  }

  function currentVideoId() {
    const u = new URL(location.href);
    const v = u.searchParams.get('v');
    if (v) return v.slice(0, 32);
    const m = u.pathname.match(/^\/(?:shorts|live)\/([\w-]{6,32})/);
    return m ? m[1] : null;  // ホームや検索のプレビュー再生は数えない
  }

  // m.youtube.com は document.title が「YouTube」のままのことがあるので、先に mediaSession を見る
  function currentTitle() {
    let t = '';
    try { t = (navigator.mediaSession && navigator.mediaSession.metadata && navigator.mediaSession.metadata.title) || ''; } catch (e) {}
    if (!t) t = document.title.replace(/^\(\d+\)\s*/, '').replace(/\s*-\s*YouTube$/, '');
    return t === 'YouTube' ? '' : t.slice(0, 300);
  }

  function isPlaying() {
    return Array.from(document.querySelectorAll('video'))
      .some(v => !v.paused && !v.ended && v.readyState > 2);
  }

  // ---- 未送信の行（localStorage に保存して、失敗しても次に送る） ----
  function loadQueue() {
    try { return JSON.parse(localStorage.getItem(QUEUE_KEY) || '[]'); } catch (e) { return []; }
  }
  function saveQueue(q) {
    try { localStorage.setItem(QUEUE_KEY, JSON.stringify(q)); } catch (e) {}
  }

  // GM.xmlHttpRequest は拡張機能が送るので YouTube の CSP に止められない。fetch は最後の手段
  function post(rows, keepalive) {
    const body = JSON.stringify(rows);
    const headers = { apikey: KEY, 'Content-Type': 'application/json', Prefer: 'return=minimal' };
    const gm = (typeof GM !== 'undefined' && GM.xmlHttpRequest) ? GM.xmlHttpRequest
      : (typeof GM_xmlhttpRequest !== 'undefined') ? GM_xmlhttpRequest : null;
    if (gm) {
      return new Promise(resolve => {
        try {
          gm({
            method: 'POST', url: ENDPOINT, headers, data: body, timeout: 15000,
            onload: r => resolve(r.status), onerror: () => resolve(0), ontimeout: () => resolve(0),
          });
        } catch (e) { resolve(0); }
      });
    }
    return fetch(ENDPOINT, { method: 'POST', headers, body, keepalive: !!keepalive })
      .then(r => r.status).catch(() => 0);
  }

  async function sendQueue(keepalive) {
    if (sending) return;
    const now = Date.now();
    let q = loadQueue().filter(r => now - Date.parse(r.started_at) < MAX_AGE_MS);
    if (!q.length) { saveQueue([]); return; }
    sending = true;
    saveQueue([]);
    const status = await post(q, keepalive);
    sending = false;
    if (status >= 200 && status < 300) {
      log('送信OK', q.length + '行');
      lastResult = '';
    } else if (status === 0 || status === 429 || status >= 500) {
      saveQueue(q.concat(loadQueue()));  // 通信エラー → あとでもう一度
      log('送信失敗（あとで再送）', status);
      lastResult = '（未送信あり）';
    } else {
      log('送信拒否（捨てる）', status, q);  // RLS などで断られた行は何度送ってもだめ
      lastResult = '✗拒否 ' + status;
    }
  }

  function flush(reason) {
    const s = Math.floor(pending);
    if (!chunk) return;
    if (s < 1) { chunk = null; return; }  // ほぼ止まっていた → 送らずに区切り直す
    pending -= s;
    const q = loadQueue();
    q.push({
      device: DEVICE,
      video_id: IS_X ? null : chunk.video_id,
      title: IS_X ? 'X' : chunk.title,
      started_at: chunk.started_at,
      seconds: Math.min(s, 3600),
      reason: reason,
      session_id: sessionId,
    });
    saveQueue(q);
    chunk = null;
  }

  function tick() {
    const now = Date.now();
    const gap = Math.min(now - lastTick, MAX_GAP_MS);
    lastTick = now;

    const vid = IS_X ? 'X' : currentVideoId();
    const active = IS_X ? document.visibilityState === 'visible' : !!(vid && isPlaying());
    if (chunk && vid !== chunk.video_id) {
      flush('video_change');
      sendQueue(false);
    }
    let todaySec = addToday(0);
    if (active) {
      if (!chunk) chunk = { started_at: new Date(now - gap).toISOString(), video_id: vid, title: currentTitle() };
      pending += gap / 1000;
      todaySec = addToday(gap / 1000);
      if (!chunk.title) chunk.title = currentTitle();
    }
    if (chunk && now - Date.parse(chunk.started_at) >= FLUSH_SEC * 1000) {
      flush('interval');
      sendQueue(false);
    }
    show((active ? '● ' : '') + (IS_X ? '今日のX ' : '今日 ') + formatTime(todaySec) + (lastResult ? ' ' + lastResult : ''));
  }

  setInterval(tick, 1000);

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      tick();
      flush('hidden');
      sendQueue(true);
    } else {
      lastTick = Date.now();  // 見えていなかった間は数えない
      sendQueue(false);
    }
  });

  window.addEventListener('pagehide', () => {
    tick();
    flush('pagehide');
    sendQueue(true);
  });

  sendQueue(false);  // 前回送れなかった分
  log('開始', sessionId);
})();
