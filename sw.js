const V='gro-1.117.0';
const FILES=['vault.js','backup.js','food.js','fooddata.js','zxing.js','sync.js','track.js','pwa.js','anna.js', 'facts.js','letters.js','show.js','sense.js','brain.js','hands.js','more.js','studio.js','plan.js','bob.js','speech.js','remind.js','anna-art.js', 'app.js', 'calc.js', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'lang.js', 'look.js', 'mail.js', 'gmail.js', 'manifest.json', 'money.js', 'bank.js', 'wealth.js', 'notes.js', 'parse.js', 'planner.js', 'settings.js', 'store.js', 'style.css', 'tasks.js', 'today.js'];
self.addEventListener('notificationclick',e=>{e.notification.close();e.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(l=>l.length?l[0].focus():self.clients.openWindow('./')));});
self.addEventListener('install',e=>{e.waitUntil(caches.open(V).then(c=>c.addAll(['./','index.html',...FILES])));self.skipWaiting();});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==V).map(x=>caches.delete(x)))).then(()=>self.clients.claim()));});
self.addEventListener('fetch',e=>{if(e.request.method!=='GET'||new URL(e.request.url).origin!==location.origin)return;
e.respondWith(fetch(e.request).then(r=>{const c=r.clone();caches.open(V).then(x=>x.put(e.request,c));return r;}).catch(()=>caches.match(e.request).then(r=>r||caches.match('index.html'))));});
