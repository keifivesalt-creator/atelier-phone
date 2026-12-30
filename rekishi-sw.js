// つながる歴史だけのオフライン用。ほかのページには触らない（scope は ./rekishi.html）
const C='rekishi-2',P='./rekishi.html',FS=[P,'rekishi-midashi.woff2'];
self.addEventListener('install',e=>e.waitUntil(caches.open(C).then(async c=>{const r=await Promise.all(FS.map(f=>fetch(f,{cache:'no-cache'})));if(!r.every(x=>x.ok))throw 0;await Promise.all(r.map((x,i)=>c.put(FS[i],x)))}).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('rekishi-')&&x!=C).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
const put=async(k,r)=>{if(r.ok){const y=r.clone();await (await caches.open(C)).put(k,y)}return r};
self.addEventListener('fetch',e=>{const q=e.request,u=new URL(q.url);if(q.method!='GET'||u.origin!=location.origin)return;
if(q.mode=='navigate'&&u.pathname.endsWith('/rekishi.html')){
 const net=fetch(q).then(r=>put(P,r));e.waitUntil(net.catch(()=>{}));
 // 電波が弱いときは4秒で手元の写しに切り替える
 e.respondWith((async()=>{const c=await caches.match(P);if(!c)return net;return Promise.race([net.then(r=>r.ok?r:c),new Promise(s=>setTimeout(s,4000,c))]).catch(()=>c)})());return}
// 見出しの字は写し優先。保存ボタン（cache:'reload'）は必ず取り直す
if(u.pathname.endsWith('/rekishi-midashi.woff2')&&q.cache!='reload')e.respondWith(caches.match(FS[1]).then(c=>c||fetch(q).then(r=>put(FS[1],r))))});
