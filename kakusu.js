// 画像を隠す（2026-12-29 本人「外で見えないようにしたい」→ Face ID・画像全般）
// 12/29 夜 本人「基本は見えていて、家の外っぽかったら隠す」に変更:
//   家にいる（家の場所をまだ決めていないときも）→ 見える。外・場所がわからない → 隠れていて、Face ID（使えない端末は4けたの番号）で見える。
//   「🔒 隠す」を手で押したら、Face ID で開けるまで家でも隠れたまま。アプリを離れている間は隠す（アプリ切り替えの縮小画像に写らないように）。
//   場所を見るのは、開いたとき・もどったときに1回だけ（3分以内に家だったら見ない）。家の場所はこの端末の localStorage にだけ置き、どこにも送らない。
//   Kakusu.open()    … 今、見えているか
//   Kakusu.unlock()  … 押したときに呼ぶ。見えるようになったら true
//   Kakusu.lock()    … 手で隠す（Face ID で開けるまで隠れたまま）
//   Kakusu.home()    … 家の場所を決める・消す画面
//   Kakusu.on(fn)    … 変わったときに fn(見えているか)
// 埋めこみ（iframe）の中では、親のページと同じ状態を使う。見える状態はどこにも保存しない。
// これは「人に見られない」ための目かくし。データそのものは合言葉で守っている。
(() => {
  "use strict";
  const CRED = "kakusu_cred", PIN = "kakusu_pin", TOKEN = "atelier_phone_token";
  const HOME = "kakusu_home", SEEN = "kakusu_seen", MANUAL = "kakusu_manual";   // 家「緯度,経度」/「later:時刻」/「off」・最後に家だった時刻・手で隠した印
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
    document.addEventListener("visibilitychange", () => { if (document.hidden) hide(); else judge(); });
    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", (e) => { if (e.persisted) judge(); });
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

  // ---- 家にいるか（判定は「見える」にするだけで、自分からは隠さない）
  let msgT = 0;
  function msg(text, ms = 4000) {   // 画面の上に出る、押せない小さいお知らせ
    let m = document.getElementById("kakusuMsg");
    if (!m) {
      m = document.createElement("div"); m.id = "kakusuMsg"; m.setAttribute("role", "status");
      m.style.cssText = "position:fixed;z-index:9500;left:50%;top:calc(12px + env(safe-area-inset-top));transform:translateX(-50%);max-width:86vw;padding:8px 14px;border-radius:16px;background:rgba(34,64,107,.9);color:#fff;font-size:13px;line-height:1.5;pointer-events:none";
      document.body.append(m);
    }
    clearTimeout(msgT); m.textContent = text; m.style.display = text ? "" : "none";
    if (text) msgT = setTimeout(() => { m.style.display = "none"; }, ms);
  }
  const homePos = () => { const p = get(HOME).split(",").map(Number); return p.length === 2 && p.every(Number.isFinite) ? p : null; };
  const far = (a, b) => {   // 2点の距離（m）
    const r = Math.PI / 180, x = (b[1] - a[1]) * r * Math.cos((a[0] + b[0]) / 2 * r), y = (b[0] - a[0]) * r;
    return Math.hypot(x, y) * 6371000;
  };
  const where = (o) => new Promise((ok, ng) => {
    if (!navigator.geolocation) return ng({ code: 2 });
    navigator.geolocation.getCurrentPosition((p) => ok(p.coords), ng, o);
  });
  const recent = () => { const d = Date.now() - Number(get(SEEN)); return d >= 0 && d < 180000; };
  // 場所を見なくても決まるとき: true / false。見ないとわからない: null
  const quick = () => get(MANUAL) ? false : !homePos() || recent() ? true : null;
  let judging = false;
  async function judge() {
    if (core.busy || core.shown || document.hidden) return;
    const q = quick();
    if (q !== null) { if (q) core.set(true); return; }
    if (judging) return;
    judging = true;
    const t = setTimeout(() => { if (!core.shown && !core.busy) msg("📍 場所を確認中…", 20000); }, 700);
    let c = null, err = null;
    try {
      try { c = await where({ enableHighAccuracy: false, maximumAge: 120000, timeout: 6000 }); }
      catch (e) { if (e.code === 1) throw e; c = await where({ enableHighAccuracy: false, maximumAge: 120000, timeout: 12000 }); }
    } catch (e) { err = e; }
    clearTimeout(t); msg(""); judging = false;
    const h = homePos();
    if (c && h && c.accuracy <= 1000) {
      if (far(h, [c.latitude, c.longitude]) > 120 + Math.min(c.accuracy, 130)) { put(SEEN, ""); return; }   // 外。何も言わない
      put(SEEN, String(Date.now()));
      if (!core.busy && !document.hidden && !get(MANUAL)) core.set(true);   // 待っている間に手で隠した・離れたときは、そのまま
    } else if (!core.shown && !core.busy && !document.hidden) {
      msg(err && err.code === 1 ? "位置情報が使えないので隠しています（Face ID で開けます）" : "場所がわからなかったので隠しています（Face ID で開けます）");
    }
  }
  async function setHome() {
    msg("📍 場所を調べています…", 20000);
    let c;
    try { c = await where({ enableHighAccuracy: true, maximumAge: 0, timeout: 15000 }); }
    catch (e) {
      msg("");
      await ask({ title: "場所を調べられませんでした", text: e.code === 1 ? "位置情報が許可されていません。iPhone の「設定」→「プライバシーとセキュリティ」→「位置情報サービス」→「Safari の Web サイト」を「使用中のみ許可」にしてから、もう一度ためしてください。" : "少し待ってから、もう一度ためしてください。", buttons: [["ok", "とじる"]] });
      return false;
    }
    msg("");
    if (c.accuracy > 300) { await ask({ title: "場所が大まかすぎました", text: `誤差が約${Math.round(c.accuracy)}m あります。「Safari の Web サイト」の位置情報で「正確な位置情報」をオンにしてから、もう一度ためしてください。`, buttons: [["ok", "とじる"]] }); return false; }
    put(HOME, c.latitude.toFixed(4) + "," + c.longitude.toFixed(4)); put(SEEN, String(Date.now()));
    msg("ここを家にしました。外で開くと、自動で隠れます");
    return true;
  }
  let asking = false;
  async function firstAsk() {   // 家が決まっていないとき、1日に1回だけ聞く
    const h = get(HOME);
    if (asking || homePos() || h === "off" || !get(TOKEN) || !core.shown || core.busy || !navigator.geolocation || document.querySelector(".kakusu-ask")) return;
    if (h.startsWith("later:") && Date.now() - Number(h.slice(6)) < 86400000) return;
    asking = true;
    const r = await ask({ title: "いま家にいますか？", text: "家の場所を決めると、外で開いたときだけ絵を隠します。場所はこのスマホの中にだけ残り、どこにも送りません。", buttons: [["ok", "ここを家にする"], ["no", "あとで"]] });
    if (!r || r.v !== "ok" || !await setHome()) put(HOME, "later:" + Date.now());
    asking = false;
  }
  async function home() {
    if (!core.shown && !await unlock()) return;
    const h = homePos();
    const r = await ask({ title: "📍 家の場所", text: h ? "決めてあります。外で開くと絵を隠し、家では見えたままです。" : "まだ決めていないので、どこで開いても見えます。",
      buttons: [["ok", h ? "いまいる場所に決め直す" : "ここを家にする"], ...(h ? [["off", "やめる（どこでも見える）"]] : []), ["no", "とじる"]] });
    if (r && r.v === "ok") await setHome();
    if (r && r.v === "off") { put(HOME, "off"); put(SEEN, ""); msg("どこでも見えるようにしました"); }
  }
  const lock = () => { put(MANUAL, "1"); core.set(false); };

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
    if (ok) put(MANUAL, "");
    if (ok && !document.hidden) { msg(""); core.set(true); }
    return core.shown;
  }

  // 見えている間だけ出る「隠す」ボタン（外で人が来たとき、アプリを閉じずに隠せる）
  if (own) {
    let b = null;
    const btn = (v) => {
      if (!b) {
        b = document.createElement("button"); b.type = "button"; b.id = "kakusuBtn"; b.textContent = "🔒 隠す"; b.onclick = lock;
        b.style.cssText = "position:fixed;z-index:9000;right:10px;bottom:calc(70px + env(safe-area-inset-bottom));padding:9px 14px;border:0;border-radius:20px;background:rgba(34,64,107,.88);color:#fff;font-size:13px;font-weight:700;box-shadow:0 2px 8px rgba(0,0,0,.3)";
        document.body.append(b);
      }
      b.style.display = v ? "" : "none";
    };
    core.fns.push({ win: window, fn: btn });
    // 最初から見えてよいときは、はじめの描画から見える状態にする（ちらつかないように）
    if (!document.hidden && quick()) { core.shown = true; btn(true); } else judge();
    setTimeout(firstAsk, 2500);
  }

  // iframe は高さが中身に合わせてあり、番号の画面が見えない位置に出ることがあるので、親のページで開ける
  window.Kakusu = { _core: core, open: () => core.shown, unlock: own ? unlock : () => window.parent.Kakusu.unlock(), lock: own ? lock : () => window.parent.Kakusu.lock(), home: own ? home : () => window.parent.Kakusu.home(), on: (fn) => { core.fns.push({ fn, win: window }); } };
})();
