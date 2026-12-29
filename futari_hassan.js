// ふたりのストレス発散（2026-12-12 本人「こころのやつはおれも彼女みたいにストレス解消見れるようにしといて、その辺は一緒にしてお互い見れるようにしよ」）
// もとは kanojo.html の中にあった「🎈 ストレス発散」（2026-12-11）。kanojo.html と kibun.html の両方でこのファイルを使う。
// 記録は step27_futari_hassan.sql の futari_hassan_add。お互いの記録は mountHassanLog で見える（2026-12-12 本人「チェックはいらない、お互い見れる方がいい」→ いつも見える）。
// ページ側の rpc() / token() / toast() と、色の CSS 変数（--bg --card --line --text --sub --acc）を使う。
(function () {
  const NAME = { kare: "🐻 くま", kanojo: "🐰 うさぎ" };
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const st = document.createElement("style");
  st.textContent = `
  #hsOv { position: fixed; inset: 0; background: var(--bg); z-index: 60; display: none; overflow-y: auto;
          padding: max(16px, env(safe-area-inset-top)) 16px calc(30px + env(safe-area-inset-bottom)); }
  #hsOv.show { display: block; }
  #hsOv .in { max-width: 520px; margin: 0 auto; display: flex; flex-direction: column; gap: 12px; }
  #hsOv h1 { font-size: 20px; margin: 4px 0; }
  #hsOv .big { font-size: 16px; line-height: 1.7; }
  #hsOv button { width: 100%; }
  #hsOv button.go { background: var(--acc); color: #fff; border-color: var(--acc); font-weight: 700; font-size: 16px; padding: 13px; border-radius: 20px; }
  #hsOv .ring { width: 220px; height: 220px; margin: 10px auto; border-radius: 50%; background: radial-gradient(circle, var(--acc) 0%, transparent 70%);
                display: grid; place-items: center; font-size: 20px; font-weight: 700; transform: scale(.55); transition: transform 4s ease-in-out; color: var(--text); }
  #hsOv input[type=range] { width: 100%; padding: 0; }
  #hsOv textarea { width: 100%; min-height: 180px; }
  .hslog .hi { display: grid; grid-template-columns: auto 1fr auto; gap: 8px; align-items: center; font-size: 14px; padding: 5px 0; border-top: 1.5px dashed var(--line); }
  .hslog .hi .d { color: var(--sub); font-size: 12px; }
  .hslog .hi .v { font-weight: 700; white-space: nowrap; }
  .hslog .sm { display: flex; gap: 8px; align-items: center; font-size: 12px; color: var(--sub); margin-top: 6px; }
  .hslog .sm input { width: auto; margin: 0; }
  .hslog .more { font-size: 13px; padding: 4px 10px; min-height: 0; width: auto; align-self: flex-start; }`;
  document.head.appendChild(st);
  const ov = document.createElement("div"); ov.id = "hsOv"; ov.innerHTML = `<div class="in" id="hsIn"></div>`;
  document.body.appendChild(ov);
  const $h = (id) => document.getElementById(id);

  const MENU = [
    ["5分", [["筋肉", "💪 ぎゅっ→ふわっ（筋弛緩法）"], ["書く", "📝 モヤモヤを書いて捨てる"], ["歌う", "🎵 1曲、大きな声で歌う・踊る"]]],
    ["15分〜", [["歩く", "🚶 外を早歩き 15分"], ["お風呂", "🛁 お風呂・シャワーでゆっくり"], ["笑う", "😂 笑える動画・好きなもの"], ["話す", "📞 だれかに話す・ぐちる"]]],
  ];
  const ICON = { "筋肉": "💪", "書く": "📝", "歌う": "🎵", "歩く": "🚶", "お風呂": "🛁", "笑う": "😂", "話す": "📞" };
  const TXT = {
    "歌う": ["🎵 1曲、思いきり", "好きな曲を1曲かけて、大きめの声で歌う・体を動かす。<br>声を出すと、たまった力が抜けるよ"],
    "お風呂": ["🛁 お風呂でゆっくり", "38〜40℃くらいのぬるめに10〜15分。<br>スマホは置いて、あったかさだけ感じてね"],
    "笑う": ["😂 笑う", "好きな芸人・動物・推しの動画を10〜15分。<br>笑うとストレスホルモンが下がるよ。<br>だらだら見続けないように、終わったら戻ってきてね"],
    "話す": ["📞 だれかに話す", "友だち・家族・相手に「ちょっとぐち聞いて」。<br>アドバイスはいらないよ、って先に言うと話しやすいよ"],
  };
  let S = {}, OPT = {};
  const show = (html) => { $h("hsIn").innerHTML = html; ov.classList.add("show"); ov.scrollTop = 0; };
  const stop = () => { clearInterval(S.timer); clearTimeout(S.to); };
  const close = () => { stop(); ov.classList.remove("show"); };
  const scale = (id, label) => `<div class="big">${label} <b id="${id}V">5</b> / 10</div>
    <input type="range" id="${id}" min="0" max="10" value="5"><div style="display:flex;justify-content:space-between;font-size:12px;color:var(--sub)"><span>0 へいき</span><span>10 げんかい</span></div>`;
  const bind = (id) => { $h(id).oninput = () => { $h(id + "V").textContent = $h(id).value; }; };

  async function start() {
    stop(); S = {};
    // 2026-12-12: ふたりの元気になるメモの「🎈 つらい時にやること」「🌿 落ち着く」を、じぶんの分と相手の分（まねしてみる）で出す
    let me = null, mine = [], theirs = [], other = null;
    try { const d = await rpc("futari_tips", { token: token() }); me = d.me; other = me === "kare" ? "kanojo" : "kare";
      const pick = (w) => [...new Set((d.tips || []).filter((t) => t.who === w && (t.kind === "hassan" || t.kind === "self")).sort((a, b) => (a.kind === "hassan" ? 0 : 1) - (b.kind === "hassan" ? 0 : 1)).map((t) => t.body))];
      mine = pick(me); theirs = pick(other).filter((m) => !mine.includes(m)); } catch (e) { /* なくてもOK */ }
    const btns = (list) => list.map((m) => `<button class="go" data-h="自分" data-m="${esc(m)}">${esc(m)}</button>`).join("");
    show(`<h1>🎈 ストレス発散</h1>
      ${scale("hsBefore", "いまのモヤモヤは？")}
      ${mine.length ? `<div class="big">${NAME[me].split(" ")[0]} じぶんのリスト</div>` + btns(mine) : ""}
      ${theirs.length ? `<div class="big">${NAME[other]} のやり方（まねしてみる）</div>` + btns(theirs) : ""}
      <div class="big" style="margin-top:6px">${mine.length || theirs.length ? "ほかにも" : ""}</div>
      ${MENU.map(([t, list]) => `<div class="big">⏱ ${t}</div>` + list.map(([k, l]) => `<button class="go" data-h="${k}">${l}</button>`).join("")).join("")}
      <button id="hsX">とじる</button>`);
    bind("hsBefore");
    ov.querySelectorAll("[data-h]").forEach((b) => b.onclick = () => {
      S.before = +$h("hsBefore").value; const k = b.dataset.h;
      S.kind = k === "自分" ? "自分:" + b.dataset.m : k;
      if (STEPS[k]) STEPS[k](); else simple(k, b.dataset.m); });
    $h("hsX").onclick = close;
  }
  function simple(k, m) {
    const [t, body] = k === "自分" ? ["🌿 " + m, "いつものやり方で。終わったら戻ってきてね"] : TXT[k];
    show(`<h1>${esc(t)}</h1><div class="big">${body}</div><button class="go" id="hsDone">やった</button><button id="hsX">やめる</button>`);
    $h("hsDone").onclick = after; $h("hsX").onclick = close;
  }
  function timer(title, msg, sec) {
    show(`<h1>${title}</h1><div class="big">${msg}</div>
      <div class="ring" id="hsRing" style="transform:scale(1);font-size:22px">${Math.floor(sec / 60)}:00</div>
      <button class="go" id="hsGo">スタート</button><button id="hsDone">おわった</button>`);
    $h("hsGo").onclick = () => { const end = Date.now() + sec * 1000; $h("hsGo").style.display = "none";
      // 数える回数ではなく時計で見る（歩いている間に画面を消すと、回数だと止まってしまう。2026-12-29）
      S.timer = setInterval(() => { const r = Math.max(0, Math.ceil((end - Date.now()) / 1000)); $h("hsRing").textContent = `${Math.floor(r / 60)}:${String(r % 60).padStart(2, "0")}`;
        if (r <= 0) { clearInterval(S.timer); $h("hsRing").textContent = "おつかれさま"; S.to = setTimeout(after, 1200); } }, 1000); };
    $h("hsDone").onclick = after;
  }
  const STEPS = {
    // 漸進的筋弛緩法（PMR）: 5秒力を入れて、10秒ぬく
    "筋肉": () => {
      const P = ["両手をグーにぎゅっ", "肩を耳までぎゅっと上げる", "顔のパーツを真ん中にぎゅっ", "おなかにぎゅっと力", "足の指を丸めて脚ぜんぶにぎゅっ"];
      show(`<h1>💪 ぎゅっ → ふわっ</h1><div class="big" id="hsPart" style="text-align:center">力を入れて、ストンとぬくのを5か所</div>
        <div class="ring" id="hsRing">はじめる</div><div class="sub" id="hsN" style="text-align:center"></div><button id="hsDone">とちゅうでおわる</button>`);
      $h("hsDone").onclick = after;
      let i = 0; const ring = $h("hsRing");
      const next = () => {
        if (i >= P.length) { after(); return; }
        $h("hsPart").textContent = P[i]; $h("hsN").textContent = `${i + 1} / ${P.length}`;
        ring.style.transition = "transform 5s ease-in"; ring.style.transform = "scale(1)"; ring.textContent = "ぎゅーっ（5秒）";
        S.to = setTimeout(() => { ring.style.transition = "transform 1s ease-out"; ring.style.transform = "scale(.55)"; ring.textContent = "ふわっ…（10秒）";
          i++; S.to = setTimeout(next, 10000); }, 5000);
      };
      S.to = setTimeout(next, 800);
    },
    // 筆記開示（expressive writing）: 書くだけで保存しない
    "書く": () => {
      show(`<h1>📝 書いて、捨てる</h1>
        <div class="big">ムカついたこと・いやだったこと、なんでも。<br>きれいに書かなくていいよ。<b>どこにも保存されない</b>し、相手にも見えないよ</div>
        <textarea id="hsDump" placeholder="ここに全部ぶちまける"></textarea>
        <button class="go" id="hsTear">🗑 ビリビリにして捨てる</button>`);
      $h("hsTear").onclick = () => { const t = $h("hsDump"); t.style.transition = "transform .7s, opacity .7s"; t.style.transform = "scale(.2) rotate(25deg)"; t.style.opacity = "0";
        S.to = setTimeout(() => { t.value = ""; after(); }, 800); };
    },
    "歩く": () => timer("🚶 早歩き 15分", "少し息がはずむくらいで。外の景色を見ながらね。<br>運動はいちばん効くストレス発散だよ", 900),
  };
  function after() {
    stop();
    show(`<h1>おつかれさま</h1>${scale("hsAfter", "いまのモヤモヤは？")}
      <button class="go" id="hsFin">記録してとじる</button><button id="hsAgain">ほかのもやる</button>`);
    $h("hsAfter").value = Math.max(0, S.before - 1); $h("hsAfterV").textContent = $h("hsAfter").value; bind("hsAfter");
    const save = async () => {
      $h("hsFin").disabled = $h("hsAgain").disabled = true;   // 二度押しで2件にならないように
      const a = +$h("hsAfter").value;
      try { await rpc("futari_hassan_add", { token: token(), kind: S.kind, before: S.before, after: a }); } catch (e) { /* 記録できなくても続ける */ }
      if (OPT.onSave) { try { await OPT.onSave(S.kind, S.before, a); } catch (e) { /* 同上 */ } }
      return a;
    };
    $h("hsFin").onclick = async () => { const a = await save(); const d = S.before - a; close();
      toast(d > 0 ? `${d}下がったね、えらい` : "やってみただけでえらい"); refresh(); };
    $h("hsAgain").onclick = async () => { await save(); refresh(); start(); };
  }

  // ---------- お互いの発散の記録 ----------
  const logs = [];
  function refresh() { logs.forEach((f) => f()); }
  function label(kind) {
    if (kind.startsWith("自分:")) return "🌿 " + kind.slice(3);
    const k = kind.replace(/^発散:/, ""); return (ICON[k] || "🎈") + " " + k;
  }
  function when(at) {
    const d = new Date(at), j = new Date(d.getTime() + (9 * 60 + d.getTimezoneOffset()) * 60000);
    return `${j.getMonth() + 1}/${j.getDate()} ${j.getHours()}:${String(j.getMinutes()).padStart(2, "0")}`;
  }
  window.mountHassanLog = function (el, opt = {}) {
    el.classList.add("hslog");
    let all = false;
    async function load() {
      let d;
      try { d = await rpc("futari_hassan_list", { token: token(), days: 14 }); } catch (e) { opt.onLoad && opt.onLoad(false); return; }
      opt.onLoad && opt.onLoad(true);
      const other = d.me === "kare" ? "kanojo" : "kare";
      const items = d.items || [];
      const sum = (w) => { const x = items.filter((i) => i.who === w); const dn = x.filter((i) => i.before != null && i.after != null);
        const avg = dn.length ? (dn.reduce((s, i) => s + (i.before - i.after), 0) / dn.length).toFixed(1) : null;
        return `${NAME[w]} ${x.length}回${avg != null ? `（平均 ${avg} 下がった）` : ""}`; };
      const shown = all ? items : items.slice(0, 8);
      el.innerHTML = `<div class="sub">この2週間: ${sum(d.me)} ／ ${sum(other)}</div>` +
        (shown.length ? shown.map((i) => `<div class="hi"><span>${NAME[i.who].split(" ")[0]}</span>
          <span>${esc(label(i.kind))}<div class="d">${when(i.at)}</div></span>
          <span class="v">${i.before ?? "?"} → ${i.after ?? "?"}</span></div>`).join("") : `<div class="sub">まだ記録なし</div>`) +
        (items.length > 8 ? `<button class="more">${all ? "少なくする" : `ぜんぶ見る（${items.length}件）`}</button>` : "") +
        `<div class="sub">ふたりとも見えます（「書いて捨てる」の中身は保存しません）</div>`;
      const m = el.querySelector(".more"); if (m) m.onclick = () => { all = !all; load(); };
    }
    logs.push(load); load();
  };
  window.startHassan = function (opt = {}) { OPT = opt; start(); };
})();
