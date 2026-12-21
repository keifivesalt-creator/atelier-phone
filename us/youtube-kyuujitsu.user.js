// ==UserScript==
// @name         YouTube お休みの日（iPhone）
// @namespace    atelier_agent
// @version      1.5
// @description  お休みの日は Safari の YouTube を開いたとたんに「お休み」の画面にする（週ごとの予定は PC・気分アプリと共有。理由を押せば今日だけスキップ）
// @match        *://www.youtube.com/*
// @match        *://m.youtube.com/*
// @grant        GM.xmlHttpRequest
// @grant        GM_xmlhttpRequest
// @connect      raolgxkcevpxgosoiuvb.supabase.co
// @run-at       document-start
// @noframes
// Pixel（Firefox＋Violentmonkey）でも同じものを使う（2026-12-20）。DEVICE は iphone のまま＝スマホとして数える
// ==/UserScript==

// 2026-11-27 Claude 作成（本人「週に何回か YouTube を禁止する日を作りたい」→ 曜日は固定・iPhone も）
// 2026-12-01 v1.1 本人「気分が悪いときとか、スキップしたいときがあったほうがいい」→ お休み画面に「今日はスキップ」。
//   理由を1つ押すとその日だけ見られる。記録は localStorage の yt_skip_log（www と m は別々に数える）。
// 2026-12-07 v1.2 本人「スマホや PC でコントロールしたい。今週は選んで休みに・スキップも」→ 予定は Supabase の yt_off_*（気分アプリの⏱時間・PC の拡張と共有）。
//   読めないときは前に読んだ分（localStorage yt_remote）、それもなければ OFF_DAYS。スキップも Supabase に送る（PC でも見られるようになる）
// 2026-12-22 v1.4 本人「休みの表示、真っ暗やめて、何かしらの表示しといて」→ 明るい色に。
//   待ち画面（youtube-gate）の黒い全画面がお休み画面の上に付けなおされて真っ暗になっていた → html に data-yt-off をつけ、
//   待ち画面はそれを見たら出さない（gate v1.6）。お休み画面が消されたら出しなおす。
// 2026-12-22 v1.5 Pixel で「更新したけど真っ白」→ html の中身を入れかえる方法は Firefox だと消える・効かないことがある。
//   右下の「今日 ○分」（html に直接つけた fixed の div）は出ている → お休み画面も同じく html 直下の fixed の div に、
//   色・大きさはすべて style に !important で直接書く（ページ側の CSS に負けない）。ほかの要素は style で全部隠す。
//   見えなくなったら（外された・大きさ0）出しなおす。
// PC の Chrome 拡張「無限スクロール止め」の kyuujitsu.js と同じ動き。
// YouTube アプリは止められない → iOS のスクリーンタイムで止める（claude_memo.md「YouTube お休みの日」）
(function () {
  'use strict';
  const OFF_DAYS = [2, 5];          // 0=日 1=月 … 6=土。火・金
  const OFF_FROM = '2026-11-28';    // この日から有効
  const NAMES = '日月火水木金土';
  const REASONS = ['気分がわるい', '疲れている・休みたい', '見たい・用事がある'];
  const KEY = 'yt_skip_log';

  function ymd(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function readLog() {
    try { const v = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; }
  }
  const SB = 'https://raolgxkcevpxgosoiuvb.supabase.co/rest/v1/rpc/';
  const SB_KEY = 'sb_publishable_BOpNY_JzqQLtWUzg6R7UkA_15G0BG0t';  // 公開してよいキー
  function readRemote() { try { return JSON.parse(localStorage.getItem('yt_remote') || 'null'); } catch (e) { return null; } }
  let remote = readRemote();
  function rpc(name, body) {
    const gm = (typeof GM !== 'undefined' && GM.xmlHttpRequest) ? GM.xmlHttpRequest
      : (typeof GM_xmlhttpRequest !== 'undefined') ? GM_xmlhttpRequest : null;
    const headers = { apikey: SB_KEY, 'Content-Type': 'application/json' };
    const done = text => { try { const d = JSON.parse(text); if (d && Array.isArray(d.days)) { remote = d; localStorage.setItem('yt_remote', text); } return d; } catch (e) { return null; } };
    if (gm) return new Promise(res => { try { gm({ method: 'POST', url: SB + name, headers, data: JSON.stringify(body), timeout: 10000,
      onload: r => res(r.status < 300 ? done(r.responseText) : null), onerror: () => res(null), ontimeout: () => res(null) }); } catch (e) { res(null); } });
    return fetch(SB + name, { method: 'POST', headers, body: JSON.stringify(body) }).then(r => r.ok ? r.text().then(done) : null).catch(() => null);
  }
  function monday(d) { const x = new Date(d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return ymd(x); }
  function daysFor(d) { return remote && Array.isArray(remote.days) ? ((remote.weeks || {})[monday(d)] || remote.days) : OFF_DAYS; }
  function isOff() {
    const now = new Date();
    const t = ymd(now);
    if (readLog().some(x => x.date === t)) return false;  // 今日はスキップした
    if (remote && (remote.skips || []).some(x => x.day === t)) return false;  // PC か気分アプリでスキップした
    return t >= ((remote && remote.start) || OFF_FROM) && daysFor(now).includes(now.getDay());
  }

  let blocked = false;
  function block() {
    if (blocked) return;
    blocked = true;
    try { window.stop(); } catch (e) {}
    render();
    // あとから動き出した動画・音も止める。お休み画面が消されたら（YouTube の書きかえ・待ち画面）出しなおす
    setInterval(() => {
      document.querySelectorAll('video,audio').forEach(v => { try { v.pause(); } catch (e) {} });
      if (!shown()) render();
    }, 1000);
  }
  function css(el, text) {  // style をすべて !important で
    text.split(';').forEach(p => { const i = p.indexOf(':'); if (i > 0) el.style.setProperty(p.slice(0, i).trim(), p.slice(i + 1).trim(), 'important'); });
    return el;
  }
  function shown() {
    const w = document.getElementById('nis-off');
    if (!w || !w.isConnected) return false;
    const r = w.getBoundingClientRect();
    return r.width > 50 && r.height > 50;
  }
  function render() {
    let next = '';
    for (let i = 1; i <= 14; i++) {
      const dt = new Date(); dt.setDate(dt.getDate() + i);
      if (!daysFor(dt).includes(dt.getDay())) { next = i === 1 ? '明日' : i + '日後（' + NAMES[dt.getDay()] + '）'; break; }
    }
    const month = ymd(new Date()).slice(0, 7);
    const used = new Set(readLog().filter(x => String(x.date).startsWith(month)).map(x => x.date)
      .concat(((remote && remote.skips) || []).filter(x => x.day.startsWith(month)).map(x => x.day))).size;
    const html = document.documentElement;
    html.setAttribute('data-yt-off', '1');  // 待ち画面（gate）への目印
    document.querySelectorAll('#nis-off, #nis-off-hide').forEach(e => e.remove());
    // ほかのものは全部隠す（お休み画面と右下の表示だけ）
    const hide = document.createElement('style');
    hide.id = 'nis-off-hide';
    hide.textContent = 'html{background:#f6efe4!important;overflow:hidden!important}body{display:none!important}';
    const wrap = css(document.createElement('div'), 'position:fixed;inset:0;left:0;top:0;width:100vw;height:100vh;z-index:2147483646;display:flex;'
      + 'flex-direction:column;align-items:center;justify-content:center;box-sizing:border-box;padding:0 18px;overflow:auto;'
      + 'background:#f6efe4;color:#2b2622;font:17px/1.9 sans-serif;text-align:center;visibility:visible;opacity:1');
    wrap.id = 'nis-off';
    const add = (tag, text, style) => { const e = css(document.createElement(tag), style || ''); if (text) e.textContent = text; wrap.appendChild(e); return e; };
    add('div', '今日は YouTube お休みの日', 'font-size:24px;font-weight:bold;color:#c0392b;margin:0 0 10px');
    add('div', '今週のお休み：' + [1, 2, 3, 4, 5, 6, 0].filter(d => daysFor(new Date()).includes(d)).map(d => NAMES[d]).join('・'), 'color:#2b2622');
    if (next) add('div', '次に見られるのは ' + next, 'color:#2b2622');
    const sk = add('div', '', 'margin-top:28px;padding-top:14px;border-top:1px solid #d8cbb8;width:100%;max-width:420px');
    sk.className = 'skip';
    const t0 = css(document.createElement('div'), 'color:#2b2622'); t0.textContent = '今日はスキップする（今日だけ見られます）'; sk.appendChild(t0);
    REASONS.forEach((r, i) => {
      const b = css(document.createElement('button'), 'display:block;width:100%;margin:8px 0;padding:10px;font:16px sans-serif;color:#2b2622;'
        + 'background:#fff;border:1px solid #b9a88f;border-radius:10px');
      b.textContent = r; b.dataset.i = i; sk.appendChild(b);
    });
    const sm = css(document.createElement('div'), 'color:#6b625a;font-size:13px'); sm.textContent = '今月のスキップ：' + used + ' 回'; sk.appendChild(sm);
    html.append(hide, wrap);
    const body = wrap;
    body.querySelectorAll('.skip button').forEach(b => {
      b.addEventListener('click', () => {
        const t = ymd(new Date());
        const lg = readLog().filter(x => x.date !== t);
        lg.push({ date: t, reason: REASONS[+b.dataset.i], at: new Date().toISOString() });
        try { localStorage.setItem(KEY, JSON.stringify(lg.slice(-200))); } catch (e) {}
        const go = () => location.reload();
        rpc('yt_off_skip', { reason: REASONS[+b.dataset.i], device: 'iphone' }).then(go);  // PC にも伝える
        setTimeout(go, 3000);
      });
    });
  }

  if (isOff()) block();
  const recheck = () => { if (isOff()) block(); else if (blocked) location.reload(); };
  rpc('yt_off_get', {}).then(recheck);  // 最新の予定（気分アプリや PC で変えた分）
  setInterval(() => rpc('yt_off_get', {}).then(recheck), 60 * 1000);  // 開きっぱなしで日づけ・予定が変わったとき
})();
