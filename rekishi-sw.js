// つながる歴史だけのオフライン用。ほかのページには触らない（scope は ./rekishi.html）
const C='rekishi-1',P='./rekishi.html',F=/^https:\/\/fonts\.(googleapis|gstatic)\.com\//;
const put=async(k,r)=>{if(r&&r.ok)await (await caches.open(C)).put(k,r.clone());return r};
self.addEventListener('install',e=>e.waitUntil(fetch(P,{cache:'no-cache'}).then(r=>{if(!r.ok)throw 0;return put(P,r)}).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('rekishi-')&&x!=C).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
self.addEventListener('message',e=>{if(Array.isArray(e.data))e.waitUntil(Promise.all(e.data.filter(u=>F.test(u)).map(async u=>{if(!await caches.match(u))await fetch(u).then(r=>put(u,r)).catch(()=>{})})))});
self.addEventListener('fetch',e=>{const q=e.request,u=new URL(q.url);if(q.method!='GET')return;
if(q.mode=='navigate'&&u.pathname.endsWith('/rekishi.html')){
 const net=fetch(q).then(r=>put(P,r));e.waitUntil(net.catch(()=>{}));
 // 電波が弱いときは4秒で手元の写しに切り替える
 e.respondWith((async()=>{const c=await caches.match(P);if(!c)return net;return Promise.race([net.then(r=>r.ok?r:c),new Promise(s=>setTimeout(s,4000,c))]).catch(()=>c)})());return}
if(F.test(q.url))e.respondWith(caches.match(q.url).then(c=>c||fetch(q).then(r=>put(q.url,r))))});
