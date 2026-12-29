// 画像を隠す（2026-12-29 本人「外で見えないようにしたい」→ Face ID・画像全般）
// 開いたときはいつも隠れている。Face ID（使えない端末は4けたの番号）で見える。アプリを離れるとまた隠れる。
//   Kakusu.open()    … 今、見えているか
//   Kakusu.unlock()  … 押したときに呼ぶ。見えるようになったら true
//   Kakusu.lock()    … 隠す
//   Kakusu.on(fn)    … 変わったときに fn(見えているか)
// 埋めこみ（iframe）の中では、親のページと同じ状態を使う。見える状態はどこにも保存しない。
// これは「人に見られない」ための目かくし。データそのものは合言葉で守っている。
(() => {
  "use strict";
  const CRED = "kakusu_cred", PIN = "kakusu_pin", TOKEN = "atelier_phone_token";
  let core = null;
  try { if (window.parent !== window && window.parent.Kakusu) core = window.parent.Kakusu._core; } catch (e) { /* 別のサイトの中 */ }
  const own = !core;
  if (own) {
    core = {
      shown: false, busy: false, fns: [],
      set(v) {
        if (this.shown === v) return;
        this.shown = v;
        // 閉じた iframe の分は呼べなくなるので、そのときは外す
        this.fns = this.fns.filter((f) => { try { if (f.win.closed) return false; f.fn(v); } catch (e) { console.error(e); } return true; });
      },
    };
    // Face ID の画面が出ている間は、一瞬うしろに回っても隠さない（終わったあとに見えていなければ開けない）
    const hide = () => { if (!core.busy) core.set(false); };
    document.addEventListener("visibilitychange", () => { if (document.hidden) hide(); });
    window.addEventListener("pagehide", hide);
  }

  const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
  const bin = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const rnd = (n) => crypto.getRandomValues(new Uint8Array(n));
  const get = (k) => { try { return localStorage.getItem(k) || ""; } catch (e) { return ""; } };
  const put = (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch (e) { /* 保存できない */ } };

  async function faceOk() {
    try { return !!(window.PublicKeyCredential && navigator.credentials && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()); }
    catch (e) { return false; }
  }
  // 押してから待つと Safari が「押した操作」とみなさなくなるので、先に調べておく
  const faceP = own ? faceOk() : null;
  // はじめて: この端末に登録する（Face ID を通るので、そのまま見えるようにしてよい）
  async function faceNew() {
    const c = await navigator.credentials.create({ publicKey: {
      challenge: rnd(32), rp: { name: "くまの記録" },
      user: { id: new TextEncoder().encode("kuma-kakusu"), name: "くまの記録", displayName: "くまの記録" },
      pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required", residentKey: "discouraged" },
      attestation: "none", timeout: 60000 } });
    if (!c) return false;
    put(CRED, b64(c.rawId));
    return true;
  }
  async function faceGet() {
    return !!await navigator.credentials.get({ publicKey: {
      challenge: rnd(32), allowCredentials: [{ type: "public-key", id: bin(get(CRED)), transports: ["internal"] }],
      userVerification: "required", timeout: 60000 } });
  }

  // 小さい画面（番号・失敗したとき）。押したボタンの値を返す。背景を押すと null
  function ask({ title, text = "", input = null, buttons }) {
    return new Promise((done) => {
      const bg = document.createElement("div"), box = document.createElement("div");
      bg.className = "kakusu-ask";
      bg.style.cssText = "position:fixed;inset:0;z-index:9999;background:rgba(10,20,40,.6);display:flex;align-items:center;justify-content:center;padding:20px";
      box.style.cssText = "background:#fff;color:#22406b;border-radius:14px;padding:18px;width:100%;max-width:320px;display:flex;flex-direction:column;gap:12px;font-size:15px";
      const h = document.createElement("b"); h.textContent = title; box.append(h);
      if (text) { const p = document.createElement("div"); p.textContent = text; p.style.cssText = "font-size:13px;line-height:1.6"; box.append(p); }
      let f = null;
      const end = (v) => { bg.remove(); done(v === null ? null : { v, text: f ? f.value.trim() : "" }); };
      if (input) {
        f = document.createElement("input"); f.type = "password"; f.autocomplete = "off"; Object.assign(f, input);
        f.style.cssText = "font-size:20px;padding:10px;border:1px solid #9cc8e0;border-radius:10px;width:100%;box-sizing:border-box;background:#fff;color:#22406b";
        f.onkeydown = (e) => { if (e.key === "Enter" && !e.isComposing) end(buttons[0][0]); };
        box.append(f);
      }
      for (const [v, t] of buttons) {
        const b = document.createElement("button"); b.type = "button"; b.textContent = t; b.onclick = () => end(v);
        b.style.cssText = "font-size:15px;padding:12px;border-radius:10px;border:0;background:#e3f2fb;color:#22406b;width:100%";
        box.append(b);
      }
      bg.onclick = (e) => { if (e.target === bg) end(null); };
      bg.append(box); document.body.append(bg);
      if (f) f.focus();
    });
  }

  const hash = async (salt, pin) => b64(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: 200000 },
    await crypto.subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, ["deriveBits"]), 256));
  async function pinNew(needToken) {
    if (needToken) {
      const t = await ask({ title: "番号を作り直す", text: "アプリの合言葉を入れてください。", input: { placeholder: "合言葉" }, buttons: [["ok", "つぎへ"]] });
      if (!t) return false;
      if (!get(TOKEN) || t.text !== get(TOKEN)) { await ask({ title: "合言葉がちがいます", buttons: [["ok", "とじる"]] }); return false; }
    }
    const r = await ask({ title: "4けたの番号を決める", text: "この端末では Face ID が使えないので、番号で開けます。番号はこの端末にだけ残ります。",
      input: { inputMode: "numeric", maxLength: 4, placeholder: "4けた" }, buttons: [["ok", "決める"]] });
    if (!r) return false;
    if (!/^\d{4}$/.test(r.text)) { await ask({ title: "数字4けたで入れてください", buttons: [["ok", "とじる"]] }); return false; }
    const salt = rnd(16);
    put(PIN, b64(salt) + "." + await hash(salt, r.text));
    return true;
  }
  async function pinGo() {
    if (!get(PIN)) return pinNew(!!get(CRED));   // Face ID を登録ずみの端末で、番号の道から入られないように
    const r = await ask({ title: "4けたの番号", input: { inputMode: "numeric", maxLength: 4 }, buttons: [["ok", "見る"], ["new", "番号を忘れた"]] });
    if (!r) return false;
    if (r.v === "new") return pinNew(true);
    const [s, h] = get(PIN).split(".");
    if (await hash(bin(s), r.text) === h) return true;
    await ask({ title: "番号がちがいます", buttons: [["ok", "とじる"]] });
    return false;
  }

  async function unlock() {
    if (core.shown) return true;
    if (core.busy) return false;
    core.busy = true;
    let ok = false;
    try {
      if (!await faceP) ok = await pinGo();
      else {
        try { ok = get(CRED) ? await faceGet() : await faceNew(); }
        catch (e) {
          // 取り消しと「登録が消えている」は区別できないので、どちらでも選べるようにする
          const r = await ask({ title: "開けませんでした", text: "もう一度ためすか、この端末の Face ID を登録し直せます。", buttons: [["re", "もう一度"], ["new", "登録し直す"], ["no", "やめる"]] });
          if (r && r.v !== "no") { try { ok = r.v === "re" && get(CRED) ? await faceGet() : await faceNew(); } catch (e2) { ok = false; } }
        }
      }
      // Face ID の画面のせいで一瞬うしろに回っていることがあるので、少しだけ待つ
      for (let i = 0; ok && document.hidden && i < 10; i++) await new Promise((r) => setTimeout(r, 100));
    } finally { core.busy = false; }
    if (ok && !document.hidden) core.set(true);
    return core.shown;
  }

  // 見えている間だけ出る「隠す」ボタン（外で人が来たとき、アプリを閉じずに隠せる）
  if (own) {
    let b = null;
    core.fns.push({ win: window, fn: (v) => {
      if (!b) {
        b = document.createElement("button"); b.type = "button"; b.id = "kakusuBtn"; b.textContent = "🔒 隠す"; b.onclick = () => core.set(false);
        b.style.cssText = "position:fixed;z-index:9000;right:10px;bottom:calc(70px + env(safe-area-inset-bottom));padding:9px 14px;border:0;border-radius:20px;background:rgba(34,64,107,.88);color:#fff;font-size:13px;font-weight:700;box-shadow:0 2px 8px rgba(0,0,0,.3)";
        document.body.append(b);
      }
      b.style.display = v ? "" : "none";
    } });
  }

  // iframe は高さが中身に合わせてあり、番号の画面が見えない位置に出ることがあるので、親のページで開ける
  window.Kakusu = { _core: core, open: () => core.shown, unlock: own ? unlock : () => window.parent.Kakusu.unlock(), lock: () => core.set(false), on: (fn) => { core.fns.push({ fn, win: window }); } };
})();
