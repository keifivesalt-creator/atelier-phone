// 音の出ないカメラ（2026-12-29 本人「カシャって音を消したい」）
// iPhone のカメラアプリを呼ばず、ページの中に映像を出して1コマを写真にする。だめなときは、ふつうのカメラに切りかえられる。
function quietCam(input, done) {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return; // 使えない環境では今までどおり
  let plain = false;
  input.addEventListener("click", (e) => {
    if (plain) { plain = false; return; }
    e.preventDefault(); open();
  });
  function open() {
    if (document.getElementById("qcam")) return;
    const box = document.createElement("div"); box.id = "qcam";
    box.style.cssText = "position:fixed;inset:0;z-index:200;background:#000;display:flex;flex-direction:column;touch-action:none";
    const view = document.createElement("div"); view.style.cssText = "flex:1;min-height:0;position:relative;display:flex;align-items:center;justify-content:center";
    const v = document.createElement("video"); v.muted = true; v.playsInline = true; v.autoplay = true; v.setAttribute("playsinline", ""); v.setAttribute("muted", "");
    const c = document.createElement("canvas");
    for (const el of [v, c]) el.style.cssText = "position:absolute;inset:0;width:100%;height:100%;object-fit:contain";
    c.style.display = "none";
    const msg = document.createElement("div"); msg.style.cssText = "position:relative;color:#fff;font-size:15px;line-height:1.7;text-align:center;padding:20px"; msg.textContent = "カメラを準備しています…";
    view.append(v, c, msg);
    const bar = document.createElement("div"); bar.style.cssText = "display:flex;align-items:center;justify-content:space-between;gap:10px;padding:16px 18px calc(18px + env(safe-area-inset-bottom))";
    box.append(view, bar); document.body.appendChild(box);
    let stream = null, closed = false;
    const stop = () => { if (stream) stream.getTracks().forEach((t) => t.stop()); stream = null; };
    const close = () => { closed = true; stop(); document.removeEventListener("visibilitychange", hide); box.remove(); };
    const hide = () => { if (document.hidden && c.style.display === "none") close(); }; // 撮ったあとの確認中は残す
    document.addEventListener("visibilitychange", hide);
    const mk = (text, fn, main) => {
      const b = document.createElement("div"); b.setAttribute("role", "button"); b.textContent = text; b.onclick = fn;
      b.style.cssText = "flex:1;min-height:52px;display:flex;align-items:center;justify-content:center;border-radius:14px;font-weight:800;font-size:16px;cursor:pointer;" + (main ? "background:#fff;color:#111" : "background:#2b2f36;color:#fff");
      return b;
    };
    const ng = (text) => {
      stop(); msg.textContent = text; msg.style.display = ""; v.style.display = "none";
      bar.replaceChildren(mk("やめる", close), mk("ふつうのカメラ（音あり）", () => { close(); plain = true; input.click(); }, true));
    };
    const live = async () => {
      c.style.display = "none"; v.style.display = ""; msg.style.display = ""; msg.textContent = "カメラを準備しています…";
      bar.replaceChildren(mk("やめる", close));
      try {
        const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 2560 }, height: { ideal: 1920 } } });
        if (closed) { s.getTracks().forEach((t) => t.stop()); return; }
        stream = s; v.srcObject = s; await v.play();
      } catch (e) {
        if (!closed) ng(e && e.name === "NotAllowedError" ? "カメラが許可されていません。設定でカメラを許可すると、音なしで撮れます。" : "カメラを開けませんでした。");
        return;
      }
      if (closed) return;
      msg.style.display = "none"; bar.replaceChildren(mk("やめる", close), mk("📷 撮る", shoot, true));
    };
    const shoot = () => {
      if (!v.videoWidth) return;
      c.width = v.videoWidth; c.height = v.videoHeight; c.getContext("2d").drawImage(v, 0, 0);
      c.style.display = ""; v.style.display = "none"; stop();
      bar.replaceChildren(mk("撮り直す", live), mk("これを使う", use, true));
    };
    const use = () => c.toBlob((b) => { if (closed) return; close(); if (b) done([new File([b], "cam.jpg", { type: "image/jpeg" })]); }, "image/jpeg", 0.92);
    live();
  }
}
