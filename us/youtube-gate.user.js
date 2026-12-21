// ==UserScript==
// @name         アトリエ・エージェント 待ち画面（iPhone）
// @namespace    atelier_agent
// @version      1.6
// @description  YouTube・X を開いたら、真っ黒な画面で深呼吸して待つ（15秒から開くたびに増えて最大30秒。PC の gate.py のスマホ版）
// @match        *://www.youtube.com/*
// @match        *://m.youtube.com/*
// @match        *://x.com/*
// @match        *://mobile.x.com/*
// @match        *://twitter.com/*
// @match        *://mobile.twitter.com/*
// @grant        none
// @run-at       document-start
// @noframes
// Pixel（Firefox＋Violentmonkey）でも同じものを使う（2026-12-20）。DEVICE は iphone のまま＝スマホとして数える
// ==/UserScript==

// 2026-10-30 Claude 作成。本人「スマホもやってみよう。ただスマホは画像を変えて真っ黒な背景に。ほかの人が見るかもしれないし」
// PC（gate.py）と同じ決まり:
//   - 開いたら WAIT_SEC 秒待つ。たったら「見る」が出る。「やめる」はいつでも
//   - 「見る」を押したら、そのサイトから GRACE_MIN 分はなれるまで出さない
//   - ただし「見る」のあと続けて WATCH_MIN 分見たら、また出す（v1.1 2026-10-31）
//   - とちゅうで閉じても、RESUME_SEC 秒以内にもどったら残りの秒数から（やり直しにはしない）
// 人に見られてもわからないように、絵は出さない（黒い画面に数字とボタンだけ）
// v1.6（2026-12-22）: YouTube お休みの日の画面（html に data-yt-off）では出さない（黒い画面がお休み画面にかぶって真っ暗になっていた）
// v1.4（2026-12-07）: 呼吸をサイクリック・サイに（丸の中に息の残り秒数・下に「あと○秒」）、🌙 今から寝る（1日1回・3時間）
// v1.2（2026-11-24 本人「深呼吸をしましょうみたいな表示」「15秒から徐々に増える」「最大30秒」「回数表示」）:
//   - 「深呼吸しましょう」と、ふくらんで・しぼむ丸（吸って4秒・吐いて4秒）
//   - 待つ秒数 = WAIT_SEC + (今日開いた回数 / EVERY)、最大 MAX_SEC。日付が変わると戻る
//   - 「今日 ○回目」を出す（サイトごと。YouTube と X は別に数える＝Safari の localStorage がサイト別のため）
(function () {
  'use strict';

  const WAIT_SEC = 15;   // 1回目の秒数
  const MAX_SEC = 30;    // これ以上は増やさない（本人 2026-11-24）
  const EVERY = 2;       // 何回開くごとに1秒増やすか（15秒 → 31回目で30秒）
  // v1.4（2026-12-07 本人「客観的に良さそうな呼吸に。秒数とか出るようにわかりやすく」）: 4-4-8 → サイクリック・サイ（周期的ため息）
  //   Balban ほか 2023（Cell Reports Medicine, 111人・1日5分×1か月）で、ボックス呼吸・マインドフルネス瞑想より気分が上がり、呼吸数も下がった。
  //   鼻で吸う → もう一口鼻で吸って肺をいっぱいに → 口からゆっくり長く吐く（吐くほうを長く）。1回 約10秒なので待つ時間でも1〜3回できる
  //   [文字, 秒, 丸の大きさ, 小さい説明]
  const BREATH = [['吸って', 3, 0.85, '鼻から'], ['もうひと吸い', 1, 1, '鼻から・肺をいっぱいに'], ['ゆっくり吐いて', 6, 0.45, '口から・長く']];
  // v1.4（2026-12-07 本人「寝るとき YouTube かけながら寝たい。一日1回だけ使える今から寝るボタン」）
  const SLEEP_KEY = 'atelier_agent_sleep';  // { day: 使った日（朝5時で切りかわる）, until: この時刻まで待ち画面を出さない }
  const SLEEP_HOURS = 3;
  const COUNT_KEY = 'atelier_agent_gate_count';  // { day: 'YYYY-MM-DD', n: 今日開いた回数 }
  const GRACE_MIN = 10;
  const RESUME_SEC = 300;
  const WATCH_MIN = 10;  // 「見る」のあと、続けてこの分数見たら、また待つ（PC の watch_minutes と同じ。本人 2026-10-31）
  const KEY = 'atelier_agent_gate';  // { passedAt, lastSeen, watched, left, pausedAt }（このサイトの中だけ）

  function load() {
    try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { return {}; }
  }
  function save(s) {
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {}
  }

  function today() {
    const d = new Date();
    return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
  }
  // 新しく待ち画面を出すたびに1回数える（とちゅうで閉じて続きから、は数えない）。今日の回数を返す
  function countUp() {
    let c = {};
    try { c = JSON.parse(localStorage.getItem(COUNT_KEY) || '{}'); } catch (e) {}
    if (c.day !== today()) c = { day: today(), n: 0 };
    c.n += 1;
    try { localStorage.setItem(COUNT_KEY, JSON.stringify(c)); } catch (e) {}
    return c.n;
  }
  function waitFor(n) {
    return Math.min(MAX_SEC, WAIT_SEC + Math.floor((n - 1) / EVERY));
  }

  let overlay = null;
  let left = 0;
  let timer = null;
  let breathTimer = null;

  // 見ているあいだは lastSeen を進める（はなれた時間は lastSeen からはかる）
  // 見ている秒数 watched も足す（1回最大4秒。画面が出ていないあいだは数えない）
  function touch() {
    const s = load();
    if (!s.passedAt) return;
    const now = Date.now();
    if (document.visibilityState === 'visible') s.watched = (s.watched || 0) + Math.min(4000, Math.max(0, now - (s.lastSeen || now)));
    s.lastSeen = now;
    save(s);
  }

  // 「今から寝る」の日付は朝5時で切りかえる（夜中の1時に使っても前の日の1回）
  function sleepDay() {
    const d = new Date(Date.now() - 5 * 3600 * 1000);
    return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
  }
  function loadSleep() {
    try { return JSON.parse(localStorage.getItem(SLEEP_KEY) || '{}'); } catch (e) { return {}; }
  }
  function sleeping() { return (loadSleep().until || 0) > Date.now(); }
  function sleepUsedToday() { return loadSleep().day === sleepDay(); }

  function passed() {
    if (sleeping()) return true;  // 「今から寝る」のあいだは出さない（10分で出しなおしもしない）
    const s = load();
    return s.passedAt && Date.now() - (s.lastSeen || s.passedAt) < GRACE_MIN * 60 * 1000
      && (s.watched || 0) < WATCH_MIN * 60 * 1000;
  }

  function pauseVideos() {
    document.querySelectorAll('video').forEach(v => { try { if (!v.paused) v.pause(); } catch (e) {} });
  }

  function button(text, color) {
    const b = document.createElement('button');
    b.textContent = text;
    b.style.cssText = 'font:600 17px -apple-system,sans-serif;color:#ddd;background:' + color + ';border:0;'
      + 'border-radius:12px;padding:12px 30px;margin:0 8px;-webkit-appearance:none';
    return b;
  }

  function open() {
    if (overlay) return;
    const s = load();
    const resume = s.pausedAt && Date.now() - s.pausedAt < RESUME_SEC * 1000 && s.left >= 0;
    let nth = s.nth;
    if (resume) {
      left = s.left;
    } else {
      nth = countUp();
      left = waitFor(nth);
      s.nth = nth;
      s.left = left;
      s.pausedAt = Date.now();
      save(s);
    }
    overlay = document.createElement('div');
    overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:#000;display:flex;'
      + 'flex-direction:column;align-items:center;justify-content:center;touch-action:none';
    const title = document.createElement('div');
    title.textContent = '深呼吸しましょう';
    title.style.cssText = 'font:400 22px -apple-system,sans-serif;color:#888;margin-bottom:36px;letter-spacing:2px';
    // ふくらむ・止まる・しぼむ丸（BREATH の順に。吸って4秒・止めて4秒・吐いて8秒）
    const ball = document.createElement('div');
    ball.style.cssText = 'width:150px;height:150px;border-radius:50%;background:radial-gradient(circle,#2c4a5a,#14232b);'
      + 'transform:scale(0.45);transition:transform 4s ease-in-out;display:flex;align-items:center;justify-content:center';
    // 丸の中に、いまの息の残り秒数（大きく）
    const phaseNum = document.createElement('div');
    phaseNum.style.cssText = 'position:absolute;inset:0;display:flex;align-items:center;justify-content:center;'
      + 'font:300 54px -apple-system,sans-serif;color:#cde';
    // 丸だけがふくらむ・しぼむ。数字は上に重ねて同じ大きさのまま
    const ballBox = document.createElement('div');
    ballBox.style.cssText = 'position:relative;width:150px;height:150px';
    ball.style.position = 'absolute';
    ball.style.inset = '0';
    ballBox.appendChild(ball);
    ballBox.appendChild(phaseNum);
    const breath = document.createElement('div');
    breath.style.cssText = 'font:500 24px -apple-system,sans-serif;color:#bdd;margin-top:22px;height:30px';
    const hint = document.createElement('div');
    hint.style.cssText = 'font:400 14px -apple-system,sans-serif;color:#688;margin-top:4px;height:18px';
    const count = document.createElement('div');
    count.style.cssText = 'font:400 16px -apple-system,sans-serif;color:#666;margin:22px 0 6px';
    const nthLine = document.createElement('div');
    nthLine.textContent = nth ? '今日 ' + nth + ' 回目' : '';
    nthLine.style.cssText = 'font:400 14px -apple-system,sans-serif;color:#555;margin-bottom:34px';
    let phase = -1;
    let phaseLeft = 0;
    // 1秒ごとに呼ぶ。息の切りかわりで丸を動かし、残り秒数を 3・2・1 と出す
    const breathe = () => {
      if (phaseLeft <= 0) {
        phase = (phase + 1) % BREATH.length;
        const [text, sec, size, sub] = BREATH[phase];
        ball.style.transition = 'transform ' + sec + 's ease-in-out';
        ball.style.transform = 'scale(' + size + ')';
        breath.textContent = text;
        hint.textContent = sub;
        phaseLeft = sec;
      }
      phaseNum.textContent = String(phaseLeft);
      phaseLeft -= 1;
      breathTimer = setTimeout(breathe, 1000);
    };
    const row = document.createElement('div');
    const stop = button('やめる', '#222');
    const watch = button('見る', '#333');
    watch.style.display = 'none';
    stop.addEventListener('click', () => {
      save({});  // 「やめる」のあとは、次に開いたら最初から（PC の「描きにもどる」と同じ）
      close(false);
      // タブを閉じられないときは空のページへ
      try { window.close(); } catch (e) {}
      location.href = 'about:blank';
    });
    watch.addEventListener('click', () => {
      const t = Date.now();
      save({ passedAt: t, lastSeen: t });
      close(true);
    });
    row.appendChild(stop);
    row.appendChild(watch);
    // 🌙 今から寝る（1日1回。すぐ見られて、SLEEP_HOURS 時間は待ち画面を出さない）。YouTube だけ
    const sleepRow = document.createElement('div');
    sleepRow.style.cssText = 'margin-top:26px';
    if (/youtube\.com$/.test(location.hostname)) {
      const used = sleepUsedToday();
      const sleepBtn = button(used ? '🌙 今日はもう使いました' : '🌙 今から寝る', '#1a1a2e');
      sleepBtn.style.fontSize = '15px';
      if (used) { sleepBtn.disabled = true; sleepBtn.style.opacity = '0.45'; }
      sleepBtn.addEventListener('click', () => {
        if (sleepUsedToday()) return;
        try { localStorage.setItem(SLEEP_KEY, JSON.stringify({ day: sleepDay(), until: Date.now() + SLEEP_HOURS * 3600 * 1000 })); } catch (e) {}
        const t = Date.now();
        save({ passedAt: t, lastSeen: t });
        close(true);
      });
      sleepRow.appendChild(sleepBtn);
      const sleepNote = document.createElement('div');
      sleepNote.textContent = '1日1回・押すと ' + SLEEP_HOURS + ' 時間この画面を出しません';
      sleepNote.style.cssText = 'font:400 12px -apple-system,sans-serif;color:#555;margin-top:8px;text-align:center';
      sleepRow.appendChild(sleepNote);
    }
    overlay.appendChild(title);
    overlay.appendChild(ballBox);
    overlay.appendChild(breath);
    overlay.appendChild(hint);
    overlay.appendChild(count);
    overlay.appendChild(nthLine);
    overlay.appendChild(row);
    overlay.appendChild(sleepRow);
    // 後ろのページをさわれないように（スクロール・タップ）
    ['touchmove', 'wheel'].forEach(ev => overlay.addEventListener(ev, e => e.preventDefault(), { passive: false }));
    (document.body || document.documentElement).appendChild(overlay);

    const draw = () => {
      count.textContent = left > 0 ? 'あと ' + left + ' 秒で「見る」' : '';
      watch.style.display = left > 0 ? 'none' : '';
    };
    draw();
    requestAnimationFrame(() => requestAnimationFrame(() => { if (overlay) breathe(); }));  // 最初の「吸って」をアニメーションさせる
    timer = setInterval(() => {
      pauseVideos();
      if (offDay()) { close(); return; }
      if (overlay && !overlay.isConnected) (document.body || document.documentElement).appendChild(overlay);
      if (left > 0) {
        left -= 1;
        const s2 = load();
        s2.left = left;
        s2.pausedAt = Date.now();  // 閉じられたら、ここからの時間で「続きから」を決める
        save(s2);
      }
      draw();
    }, 1000);
    pauseVideos();
  }

  function close() {
    clearInterval(timer);
    clearTimeout(breathTimer);
    timer = null;
    breathTimer = null;
    if (overlay) overlay.remove();
    overlay = null;
  }

  const offDay = () => document.documentElement.hasAttribute('data-yt-off');
  function check() {
    if (offDay()) { close(); return; }
    if (document.visibilityState !== 'visible') return;
    if (passed()) { touch(); return; }
    open();
  }

  // v1.3（2026-11-30 本人「X は動画を見てると自動で次の動画が見れちゃう。昨日めちゃめちゃ見た」）:
  // X で動画が終わったら、次の動画へ勝手に進ませない。
  //   ① 'ended' を window のキャプチャで止める（X 側の「終わったら次へ」の処理に届かせない）
  //   ② それでも終わってから 15 秒以内に、指でさわっていないのに別の動画が再生を始めたら止める
  //   ③ 終わった動画はもう一度再生しないように止めたまま
  if (/(^|\.)(x|twitter)\.com$/.test(location.hostname)) {
    let endedAt = 0, touchedAt = 0;
    const mark = () => { touchedAt = Date.now(); };
    ['touchstart', 'pointerdown', 'keydown'].forEach(ev => window.addEventListener(ev, mark, true));
    window.addEventListener('ended', (e) => {
      if (!(e.target instanceof HTMLMediaElement)) return;
      e.stopImmediatePropagation();
      endedAt = Date.now();
      try { e.target.pause(); } catch (err) {}
    }, true);
    window.addEventListener('play', (e) => {
      const v = e.target;
      if (!(v instanceof HTMLMediaElement)) return;
      if (endedAt && Date.now() - endedAt < 15000 && touchedAt < endedAt) {
        try { v.pause(); } catch (err) {}
      }
    }, true);
  }

  // document-start なので body がまだないことがある → documentElement に出しておく
  check();
  setInterval(() => { if (!overlay) check(); else touch(); }, 2000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
})();
