// 記録を消さないための共通部品（kibun.html / kanojo.html）
// ・merge3: 「開いたときの値(base)」「自分が直した値(mine)」「いまサーバーにある値(latest)」の3つを合わせる
// ・Outbox: 送る前に端末へ控え、送れたら消す（録音・レシートの写真）
(function (root) {
  const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
  const none = (v) => v === null || v === undefined;
  function same(a, b) {
    if (none(a) && none(b)) return true;
    if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => same(x, b[i]));
    if (isObj(a) && isObj(b)) return [...new Set([...Object.keys(a), ...Object.keys(b)])].every((k) => same(a[k], b[k]));
    return a === b;
  }
  const strList = (v) => none(v) || (Array.isArray(v) && v.every((x) => typeof x === "string"));
  function joinText(a, b) {
    if (!a) return b;
    if (!b) return a;
    return a + (/[。！？\n]$/.test(a) ? "" : "。") + b;
  }
  function appendText(old, text) {
    const o = (old || "").trim(), t = (text || "").trim();
    if (!t || o.includes(t)) return o;
    return joinText(o, t);
  }
  function mergeNote(base, mine, latest) {
    const b = (base || "").trim(), m = (mine || "").trim(), l = (latest || "").trim();
    if (m === b) return l;
    if (l === b || l === m) return m;
    if (m.startsWith(b) && l.includes(m)) return l;                        // もう入っている（返事だけ届かなかったとき）
    const strip = (s) => s.replace(/^[。\n]+/, "").trim();
    if (l.startsWith(b)) return appendText(m, strip(l.slice(b.length)));   // むこうは足しただけ
    if (m.startsWith(b)) return appendText(l, strip(m.slice(b.length)));   // こっちは足しただけ
    if (m.includes(l)) return m;
    if (l.includes(m)) return l;
    return l + "\n" + m;                                                   // どちらも直した → 両方のこす
  }
  function merge3(base, mine, latest) {
    if (same(mine, base)) return latest === undefined ? mine : latest;
    if (same(latest, base)) return mine;
    if (Array.isArray(mine) || Array.isArray(base)) {
      if (!strList(mine) || !strList(base) || !strList(latest)) return mine;   // 夜中に起きた・昼寝は丸ごと1つ
      const b = base || [], m = mine || [], l = latest || [];
      const out = l.filter((x) => !(b.includes(x) && !m.includes(x)));
      for (const x of m) if (!b.includes(x) && !out.includes(x)) out.push(x);
      return out;
    }
    if (isObj(mine) || isObj(base)) {
      const b = base || {}, m = mine || {}, l = isObj(latest) ? latest : {}, out = {};
      for (const k of new Set([...Object.keys(l), ...Object.keys(b), ...Object.keys(m)])) {
        const v = merge3(b[k], m[k], l[k]);
        if (v !== undefined) out[k] = v;
      }
      return out;
    }
    return mine;
  }
  // 1日分をまとめて合わせる（note だけは文として合わせる）。latest がない日は自分の分をそのまま
  function mergeDay(base, mine, latest) {
    if (!latest) return { ...mine };
    const out = {};
    for (const k of new Set([...Object.keys(base), ...Object.keys(mine)])) {
      if (k === "day") out.day = mine.day;
      else if (k === "note") out.note = mergeNote(base.note, mine.note, latest.note);
      else out[k] = merge3(base[k], mine[k], latest[k]);
    }
    return out;
  }
  // day の記録が入るだけの日数（サーバーは 800 日まで）
  function daysBack(day, today) {
    return Math.max(0, Math.round((Date.parse(today + "T00:00:00Z") - Date.parse(day + "T00:00:00Z")) / 864e5)) + 3;
  }

  // ---- 送る前の控え（IndexedDB。使えないときはメモリ） ----
  function makeOutbox(idb) {
    const mem = new Map(); let dbp = null, seq = 0;
    const open = () => dbp || (dbp = new Promise((ok, ng) => {
      if (!idb) return ng(new Error("no idb"));
      const q = idb.open("atelier_outbox", 1);
      q.onupgradeneeded = () => q.result.createObjectStore("out", { keyPath: "key" });
      q.onsuccess = () => ok(q.result); q.onerror = () => ng(q.error); q.onblocked = () => ng(new Error("blocked"));
    }));
    const run = async (mode, fn) => {
      const db = await open();
      return new Promise((ok, ng) => {
        const tx = db.transaction("out", mode), r = fn(tx.objectStore("out"));
        tx.oncomplete = () => ok(r && r.result); tx.onerror = tx.onabort = () => ng(tx.error);
      });
    };
    return {
      // 戻り値の kept=true なら、ページを閉じても残る
      async put(kind, rpc, params, extra) {
        const it = { key: Date.now() + "-" + (++seq) + "-" + Math.random().toString(36).slice(2, 7), kind, rpc, params, extra: extra || {}, at: Date.now() };
        try { await run("readwrite", (s) => s.put(it)); it.kept = true; } catch { mem.set(it.key, it); it.kept = false; }
        return it;
      },
      async del(key) { mem.delete(key); try { await run("readwrite", (s) => s.delete(key)); } catch {} },
      async list(kind) {
        let a = [];
        try { a = (await run("readonly", (s) => s.getAll())) || []; } catch {}
        return [...a, ...mem.values()].filter((x) => x.kind === kind).sort((x, y) => x.at - y.at);
      },
    };
  }
  const api = { same, appendText, mergeNote, merge3, mergeDay, daysBack, makeOutbox };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else { let idb = null; try { idb = root.indexedDB; } catch {} root.Save = { ...api, outbox: makeOutbox(idb) }; }
})(typeof window !== "undefined" ? window : globalThis);
