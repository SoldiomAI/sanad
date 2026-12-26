self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('push',e=>{
 let p;try{p=e.data.json()}catch{return}
 if(!p||!/^[a-zA-Z0-9_-]{1,128}$/.test(p.id))return;
 const state=p.test?'تجربة الإشعار':p.level==='disputed'?'تعارض في الروايات':p.level==='corroborated'?'تقارب مصدرين':'رصد أولي';
 e.waitUntil(self.registration.showNotification(state+' · '+p.source,{body:p.title,dir:'auto',lang:'ar',icon:'./logo.png',tag:'isnad-'+p.id,data:{id:p.id}}))
});
self.addEventListener('notificationclick',e=>{
 e.notification.close();
 const id=e.notification.data?.id;if(!/^[a-zA-Z0-9_-]{1,128}$/.test(id))return;
 const target=new URL('./',self.registration.scope);target.searchParams.set('event',id);
 e.waitUntil((async()=>{
  const clients=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  const existing=clients.find(w=>w.url.startsWith(self.registration.scope));
  if(existing){
   try{const page=await existing.navigate(target.href);if(page){await page.focus();return}}catch{}
  }
  await self.clients.openWindow(target.href)
 })())
});
