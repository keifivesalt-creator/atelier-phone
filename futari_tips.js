// ふたりのストレス解消メモ（2026-12-11 本人「ストレス解消方法とかお互い見れる状態にしたらよくない？」。step21_tips.sql）
// kanojo.html と kibun.html の両方で使う。ページ側の rpc() / token() / toast() を使う。
// mountTips(要素, { me: "わたし", other: "かれ", onLoad }) で描く。消せるのは自分の分だけ。
(function () {
  const KINDS = [
    ["self", "🌿 自分で効くこと"],
    ["ask", "🤝 そのとき相手にしてほしいこと"],
    ["ng", "🙅 そのときはしないでほしいこと"],
  ];
  const SHORT = { self: "🌿 自分で効く", ask: "🤝 してほしい", ng: "🙅 しないでほしい" };
  const STARTERS = {
    self: ["散歩", "お風呂", "寝る", "甘いもの", "音楽", "ゲーム", "1人で泣く", "推しを見る"],
    ask: ["話を聞いてほしい", "ハグ", "そばにいるだけ", "1人にしてほしい", "甘いものを買ってきて", "あとで話そうと言ってほしい"],
    ng: ["アドバイスより共感がほしい", "理由を問い詰めない", "正論で返さない", "ため息・無視", "「気にしすぎ」と言わない"],
  };
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const st = document.createElement("style");
  st.textContent = `
  .tips h3 { margin: 6px 0 2px; font-size: 14px; }
  .tips .tk { font-size: 12px; color: var(--sub); margin: 4px 0 2px; }
  .tips .tl { display: flex; flex-wrap: wrap; gap: 4px; }
  .tips .tp { display: inline-flex; align-items: center; gap: 4px; border: 1.5px solid var(--line); border-radius: 14px; padding: 3px 4px 3px 10px; font-size: 14px; background: var(--card); }
  .tips .tp.o { padding-right: 10px; }
  .tips .tp button { border: none; background: none; padding: 2px 6px; font-size: 14px; color: var(--sub); min-height: 0; box-shadow: none; width: auto; }
  .tips .none { font-size: 12px; color: var(--sub); }
  .tips .ks { display: flex; gap: 4px; flex-wrap: wrap; }
  .tips .ks button { font-size: 12px; padding: 5px 8px; min-height: 0; width: auto; }
  .tips .ks button.on { background: var(--acc); color: #fff; border-color: var(--acc); }
  .tips .st button { font-size: 12px; padding: 4px 8px; min-height: 0; border-style: dashed; width: auto; }
  .tips .add { display: flex; gap: 6px; } .tips .add input { flex: 1; min-width: 0; }
  .tips .add button { width: auto; flex-shrink: 0; }`;
  document.head.appendChild(st);

  window.mountTips = function (el, opt) {
    let data = { me: null, tips: [] }, kind = "self";
    el.classList.add("tips");
    async function load() {
      try { data = await rpc("futari_tips", { token: token() }); draw(); opt.onLoad && opt.onLoad(true); }
      catch (e) { opt.onLoad && opt.onLoad(false); }
    }
    function person(who, label, mine) {
      let h = `<h3>${label}</h3>`;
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
      el.innerHTML = person(me, opt.me, true) + person(other, opt.other, false) +
        `<h3>➕ ${esc(opt.me)}の分を足す</h3><div class="ks">` +
        KINDS.map(([k, kl]) => `<button data-kind="${k}" class="${k === kind ? "on" : ""}">${SHORT[k]}</button>`).join("") +
        `</div><div class="tl st">` + STARTERS[kind].filter((s) => !mineBodies.has(s)).map((s) => `<button data-st="${esc(s)}">＋${esc(s)}</button>`).join("") +
        `</div><div class="add"><input placeholder="自分のことばで（例：コンビニのアイス）" maxlength="200"><button>足す</button></div>` +
        `<div class="sub">ここに書いたものだけ相手にも見えます（毎日の記録の中身は見えません）。消せるのは自分の分だけ。</div>`;
      el.querySelectorAll("[data-kind]").forEach((b) => b.onclick = () => { kind = b.dataset.kind; draw(); });
      el.querySelectorAll("[data-st]").forEach((b) => b.onclick = () => add(b.dataset.st));
      el.querySelectorAll("[data-del]").forEach((b) => b.onclick = () => del(+b.dataset.del));
      const inp = el.querySelector(".add input");
      el.querySelector(".add button").onclick = () => add(inp.value);
      inp.onkeydown = (e) => { if (e.key === "Enter") add(inp.value); };
    }
    async function add(body) {
      body = (body || "").trim(); if (!body) return;
      try { await rpc("futari_tip_add", { token: token(), kind, body }); toast("足しました"); await load(); }
      catch (e) { toast(/too many/.test(e.message) ? "30個までです。どれか消してね" : "足せませんでした"); }
    }
    async function del(id) {
      try { await rpc("futari_tip_del", { token: token(), id }); await load(); }
      catch (e) { toast("消せませんでした"); }
    }
    load();
    return { reload: load };
  };
})();
