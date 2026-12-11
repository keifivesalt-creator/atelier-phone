// ふたりのストレス解消メモ（2026-12-11 本人「ストレス解消方法とかお互い見れる状態にしたらよくない？」。step21_tips.sql）
// ＋ いけん箱（2026-12-11 彼女さん「改善案を入れれるメモの場所欲しい」。step22_iken.sql）
// kanojo.html と kibun.html の両方で使う。ページ側の rpc() / token() / toast() を使う。
// テーマ: 彼＝🐻 くま、彼女さん＝🐰 うさぎ（2026-12-11 彼女さんの改善案）
(function () {
  const NAME = { kare: "🐻 くま", kanojo: "🐰 うさぎ" };
  window.FUTARI_NAME = NAME;
  const KINDS = [
    ["self", "🌿 こうすると落ち着く"],
    ["ask", "🤝 そのとき、してほしいこと"],
    ["ng", "🙅 そのとき、されるとつらいこと"],
  ];
  const SHORT = { self: "🌿 落ち着く", ask: "🤝 してほしい", ng: "🙅 つらい" };
  const STARTERS = {
    self: ["散歩", "お風呂", "寝る", "甘いもの", "音楽", "ゲーム", "泣く", "推しを見る"],
    ask: ["話を聞く", "ハグ", "そばにいる", "1人にする", "甘いものを買ってくる", "あとで話そうと言う"],
    ng: ["すぐアドバイス", "理由を問い詰める", "正論で返す", "ため息・無視", "「気にしすぎ」と言う"],
  };
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const st = document.createElement("style");
  st.textContent = `
  .tips h3 { margin: 10px 0 2px; font-size: 17px; }
  .tips .tk { font-size: 14px; color: var(--sub); margin: 6px 0 3px; font-weight: 700; }
  .tips .tl { display: flex; flex-wrap: wrap; gap: 6px; }
  .tips .tp { display: inline-flex; align-items: center; gap: 2px; border: 2px solid var(--line); border-radius: 18px; padding: 5px 4px 5px 12px; font-size: 16px; background: var(--card); }
  .tips .tp.o { padding-right: 12px; }
  .tips .tp button { border: none; background: none; padding: 2px 8px; font-size: 16px; color: var(--sub); min-height: 0; box-shadow: none; width: auto; }
  .tips .none { font-size: 14px; color: var(--sub); }
  .tips .ks { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
  .tips .ks button { font-size: 14px; padding: 9px 2px; min-height: 0; width: auto; }
  .tips .ks button.on { background: var(--acc); color: #fff; border-color: var(--acc); font-weight: 700; }
  .tips .st button { font-size: 14px; padding: 6px 10px; min-height: 0; border-style: dashed; width: auto; }
  .tips .add, .iken .add { display: flex; gap: 6px; margin-top: 6px; } .tips .add input { flex: 1; min-width: 0; }
  .tips .add button, .iken .add button { width: auto; flex-shrink: 0; font-size: 16px; padding: 8px 14px; }
  .iken textarea { flex: 1; min-width: 0; min-height: 60px; }
  .iken .it { border-top: 1.5px dashed var(--line); padding: 8px 0 4px; font-size: 15px; line-height: 1.5; }
  .iken .it .m { font-size: 13px; color: var(--sub); display: flex; gap: 8px; align-items: center; }
  .iken .it .m button { border: none; background: none; padding: 0 6px; color: var(--sub); min-height: 0; box-shadow: none; width: auto; font-size: 14px; }
  .iken .rep { background: var(--chip); border-radius: 12px; padding: 6px 10px; margin-top: 4px; font-size: 14px; }`;
  document.head.appendChild(st);

  // ---------- ストレス解消メモ ----------
  window.mountTips = function (el, opt = {}) {
    let data = { me: null, tips: [] }, kind = "self";
    el.classList.add("tips");
    async function load() {
      try { data = await rpc("futari_tips", { token: token() }); draw(); opt.onLoad && opt.onLoad(true); }
      catch (e) { opt.onLoad && opt.onLoad(false); }
    }
    function person(who, mine) {
      let h = `<h3>${NAME[who]}${mine ? "（じぶん）" : ""}</h3>`;
      for (const [k, kl] of KINDS) {
        const list = data.tips.filter((t) => t.who === who && t.kind === k);
        h += `<div class="tk">${kl}</div><div class="tl">` + (list.length ? list.map((t) =>
          mine ? `<span class="tp">${esc(t.body)}<button data-del="${t.id}" aria-label="消す">×</button></span>`
               : `<span class="tp o">${esc(t.body)}</span>`).join("") : `<span class="none">まだなし</span>`) + `</div>`;
      }
      return h;
    }
    function draw() {
      const me = data.me, other = me === "kare" ? "kanojo" : "kare";
      const mineBodies = new Set(data.tips.filter((t) => t.who === me && t.kind === kind).map((t) => t.body));
      el.innerHTML = person(other, false) + person(me, true) +
        `<h3>➕ 足す</h3><div class="ks">` +
        KINDS.map(([k]) => `<button data-kind="${k}" class="${k === kind ? "on" : ""}">${SHORT[k]}</button>`).join("") +
        `</div><div class="tl st" style="margin-top:6px">` + STARTERS[kind].filter((s) => !mineBodies.has(s)).map((s) => `<button data-st="${esc(s)}">＋${esc(s)}</button>`).join("") +
        `</div><div class="add"><input placeholder="じぶんの言葉で" maxlength="200"><button>足す</button></div>`;
      el.querySelectorAll("[data-kind]").forEach((b) => b.onclick = () => { kind = b.dataset.kind; draw(); });
      el.querySelectorAll("[data-st]").forEach((b) => b.onclick = () => add(b.dataset.st));
      el.querySelectorAll("[data-del]").forEach((b) => b.onclick = () => del(+b.dataset.del));
      const inp = el.querySelector(".add input");
      el.querySelector(".add button").onclick = () => add(inp.value);
      inp.onkeydown = (e) => { if (e.key === "Enter") add(inp.value); };
    }
    async function add(body) {
      body = (body || "").trim(); if (!body) return;
      try { await rpc("futari_tip_add", { token: token(), kind, body }); toast("足したよ"); await load(); }
      catch (e) { toast(/too many/.test(e.message) ? "30こまでです。どれか消してね" : "足せませんでした"); }
    }
    async function del(id) {
      try { await rpc("futari_tip_del", { token: token(), id }); await load(); }
      catch (e) { toast("消せませんでした"); }
    }
    load();
    return { reload: load };
  };

  // ---------- いけん箱 ----------
  window.mountIken = function (el, opt = {}) {
    let data = { me: null, items: [] };
    el.classList.add("iken");
    el.innerHTML = `<div class="add"><textarea placeholder="ここが使いにくい・こうしてほしい など" maxlength="1000"></textarea><button>📮 送る</button></div><div class="list"></div>`;
    const ta = el.querySelector("textarea");
    el.querySelector(".add button").onclick = async () => {
      const body = ta.value.trim(); if (!body) return;
      try { await rpc("futari_iken_add", { token: token(), body }); ta.value = ""; toast("送ったよ 📮"); await load(); }
      catch (e) { toast("送れませんでした"); }
    };
    async function load() {
      try { data = await rpc("futari_iken_list", { token: token() }); draw(); opt.onLoad && opt.onLoad(true); }
      catch (e) { opt.onLoad && opt.onLoad(false); }
    }
    function draw() {
      const fmt = (s) => { const d = new Date(s); return `${d.getMonth() + 1}/${d.getDate()}`; };
      el.querySelector(".list").innerHTML = data.items.slice(0, 10).map((it) =>
        `<div class="it"><div>${esc(it.body).replace(/\n/g, "<br>")}</div>` +
        `<div class="m"><span>${NAME[it.who]}・${fmt(it.at)}</span><span>${it.done ? "✅ なおしたよ" : "⏳ まだ"}</span>` +
        (it.who === data.me && !it.done ? `<button data-del="${it.id}">取り消す</button>` : "") + `</div>` +
        (it.reply ? `<div class="rep">${esc(it.reply)}</div>` : "") + `</div>`).join("");
      el.querySelectorAll("[data-del]").forEach((b) => b.onclick = async () => {
        try { await rpc("futari_iken_del", { token: token(), id: +b.dataset.del }); await load(); } catch (e) { toast("取り消せませんでした"); }
      });
    }
    load();
    return { reload: load };
  };
})();
