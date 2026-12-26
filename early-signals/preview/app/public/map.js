// All rendering, hit testing and coordinate selection stay on this device.
// The owner decides when to persist a selected zone.
const rad=Math.PI/180, R=6371.0088/1.609344
const clamp=(x,min,max)=>Math.max(min,Math.min(max,x))
const wrap=x=>((x+540)%360+360)%360-180
const rounded=x=>Math.round(x*100)/100
const valid=p=>Number.isFinite(p?.lat)&&Math.abs(p.lat)<=90&&Number.isFinite(p.lon)&&Math.abs(p.lon)<=180
const presets=[
 ['مدينة الكويت',29.38,47.98],['الجهراء',29.34,47.66],['الأحمدي',29.08,48.08],['الوفرة',28.64,47.93],['العبدلي',30.02,47.71],
 ['الرياض',24.71,46.68],['الدمام',26.42,50.09],['المنامة',26.23,50.59],['الدوحة',25.29,51.53],
 ['أبوظبي',24.45,54.38],['دبي',25.2,55.27],['مسقط',23.59,58.41],['البصرة',30.51,47.81],['بغداد',33.31,44.36],
 ['مضيق هرمز',26.57,56.25],['جدة',21.54,39.17],['مكة المكرمة',21.42,39.83],['عمّان',31.95,35.93],['بيروت',33.89,35.5],
 ['القاهرة',30.04,31.24],['إسطنبول',41.01,28.98],['لندن',51.51,-.13],['نيويورك',40.71,-74.01],['طوكيو',35.68,139.69]]
const towns=[...presets,['الخفجي',28.44,48.49],['الفاو',29.98,48.47],['حفر الباطن',28.43,45.96],
 ['عبادان',30.34,48.3],['بوشهر',28.92,50.84],['الجبيل',27,49.66],
 ['الناصرية',31.04,46.25],['الأهواز',31.32,48.67],['الزبير',30.39,47.71],
 ['السالمية',29.34,48.08],['جزيرة فيلكا',29.44,48.33],['الزور',28.73,48.38],['جزيرة بوبيان',29.79,48.25]]
// Delta-coded lon,lat pairs in hundredths of a degree. Five payload bits per character.
function decode(encoded) {
 let x=0,y=0,k=0,n=0,dx=true,west=180,east=-180,north=-90,south=90
 const line=[]
 for(const ch of encoded){
  const c=ch.charCodeAt(0)-64
  n|=(c&31)<<k
  if(c>=32){k+=5;continue}
  const d=(n>>>1)^-(n&1)
  if(dx)x+=d
  else{
   y+=d
   line.push([x/100,y/100]);west=Math.min(west,x/100);east=Math.max(east,x/100)
   north=Math.max(north,y/100);south=Math.min(south,y/100)
  }
  n=k=0;dx=!dx
 }
 return {line,west,east,north,south}
}
let atlas
function getAtlas(){
 return atlas??=fetch(new URL('world.json',import.meta.url)).then(r=>{
  if(!r.ok)throw Error('atlas')
  return r.json()
 }).then(d=>({rings:d.rings.map(decode),labels:d.labels})).catch(e=>{atlas=null;throw e})
}
const target='<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/></svg>'
const digits=v=>Number(v).toLocaleString('ar-KW',{maximumFractionDigits:1,useGrouping:false,numberingSystem:'arab'})

export function mountMap(el,{zone,events=[],onChange=()=>{},onOpen=()=>{}}={}){
 let z={lat:29.38,lon:47.98,miles:100},view={...z},extent,world,frame,dead=false,request=0
 let w,h,sx,sy,markers=[],moved=false,drag,pinch
 const fingers=new Map()
 el.innerHTML=`<div class="geo-picker">
 <div class="geo-start">
 <button type="button" data-geo="locate">${target}موقعي الحالي</button>
 <select aria-label="اختيار مدينة أو معلم"><option value="">اختر مكانًا</option>${presets.map(([name],i)=>'<option value="'+i+'">'+name+'</option>').join('')}</select>
 </div>
 <div class="geo-frame">
 <canvas aria-label="خريطة تفاعلية. اضغط لاختيار المركز، أو حرّك العرض بالأسهم واضغط إدخال لتثبيت المركز." tabindex="0"></canvas>
 <div class="geo-tools">
 <button type="button" data-geo="in" aria-label="تكبير الخريطة">+</button>
 <button type="button" data-geo="out" aria-label="تصغير الخريطة">−</button>
 <button type="button" data-geo="center" aria-label="العودة لمركز النطاق">${target}</button></div>
 <span class="geo-credit" lang="en">Natural Earth</span>
 <button data-geo="pin" type="button" hidden>ثبّت المركز هنا</button>
 </div>
 <div class="geo-meta"><b>نصف القطر</b><output aria-live="polite"></output></div>
 <div class="geo-options">
 <button type="button" data-miles="100">١٠٠ ميل</button>
 <button type="button" data-miles="200">٢٠٠ ميل</button>
 <button type="button" data-miles="custom">مخصّص</button>
 </div>
 <form class="geo-custom" hidden><input type="number" dir="ltr" inputmode="numeric" required min="1" max="2000" step="1" aria-label="نصف القطر بالأميال من ١ إلى ٢٠٠٠"><span>ميل</span><button type="submit">تطبيق</button></form>
 <div class="geo-info">اضغط لتحديد المركز، واسحب لتحريك الخريطة. <span>النقطة الذهبية تفتح الحدث والتظليل الذهبي يبيّن منطقة التحذير.</span></div>
 <div class="geo-message" role="status"></div>
 <details><summary>إحداثيات المركز <bdi dir="ltr"></bdi></summary>
 <form class="geo-coords"><label>خط العرض<input type="number" dir="ltr" required min="-90" max="90" step="any"></label><label>خط الطول<input type="number" dir="ltr" required min="-180" max="180" step="any"></label><button type="submit">تحديد</button></form>
 <div class="geo-info">الحدود للتقريب. تُقرّب الإحداثيات إلى منزلتين عشريتين، وقد يؤثر ذلك في النطاقات الصغيرة. لا تُرسل الخريطة موقعك إلى مزوّد خرائط.</div></details>
 </div>`
 const $=selector=>el.querySelector(selector),btn=id=>$('[data-geo="'+id+'"]')
 const canvas=$('canvas'),ctx=canvas.getContext('2d'),place=$('select'),custom=$('.geo-custom')
 const msg=$('.geo-message'),coordinates=$('.geo-coords'),pin=btn('pin')
 const options=[...el.querySelectorAll('[data-miles]')]
 const xof=lon=>w/2+wrap(lon-view.lon)*sx,yof=lat=>h/2+(view.lat-lat)*sy
 function redraw(){if(!dead&&!frame)frame=requestAnimationFrame(draw)}
 function draw(){
  frame=0
  if(!canvas.clientWidth||!canvas.clientHeight||!ctx||dead)return
  const dpr=Math.min(3,window.devicePixelRatio||1)
  w=canvas.clientWidth;h=canvas.clientHeight
  if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){
   canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr)
  }
  ctx.setTransform(dpr,0,0,dpr,0,0)
  // Local equirectangular display. Distances and the outline use the sphere.
  sy=Math.max(Math.min(w,h)*R*rad/(2*extent),h/180)
  sx=Math.max(w/360,sy*Math.cos(view.lat*rad))
  const left=view.lon-w/2/sx,right=view.lon+w/2/sx,top=view.lat+h/2/sy,bottom=view.lat-h/2/sy
  const disk=(x,y,r,col)=>{ctx.fillStyle=col;ctx.beginPath();ctx.arc(x,y,r,0,2*Math.PI);ctx.fill()}
  ctx.fillStyle='#0a1826';ctx.fillRect(0,0,w,h)
  ctx.save();ctx.beginPath();ctx.rect(0,yof(90),w,180*sy);ctx.clip()
  ctx.fillStyle='#0d3046';ctx.fillRect(0,0,w,h)
  ctx.fillStyle='#234354';ctx.strokeStyle='#597887';ctx.lineWidth=.85;ctx.lineJoin='round'
  // Repeat cartography across the antimeridian.
  ctx.beginPath()
  if(world)for(const ring of world.rings){
   if(ring.north<bottom||ring.south>top)continue
   for(let shift=-360;shift<=360;shift+=360){
    if(ring.east+shift<left||ring.west+shift>right)continue
    let start=true
    for(const [lon,lat] of ring.line){
     const x=(lon+shift-left)*sx,y=yof(lat)
     if(start)ctx.moveTo(x,y);else ctx.lineTo(x,y)
     start=false
    }
    ctx.closePath()
   }
  }
  ctx.fill('evenodd');ctx.stroke()
  const step=[.01,.025,.05,.1,.25,.5,1,2,5,10,20,40,90].find(d=>d*sx>=50)||90
  ctx.strokeStyle='#a6daf816';ctx.beginPath()
  for(let i=Math.ceil(left/step);i*step<right;i++){const x=(i*step-left)*sx;ctx.moveTo(x,0);ctx.lineTo(x,h)}
  for(let i=Math.ceil(bottom/step);i*step<top;i++){const y=yof(i*step);ctx.moveTo(0,y);ctx.lineTo(w,y)}
  ctx.stroke()
  // CAP coverage is an area. Do not replace it with a point or a guessed centroid.
  const now=Date.now()
  for(const {geo} of events){
   if(geo?.precision!=='area'||!Array.isArray(geo.rings)||(geo.expires&&geo.expires<=now))continue
   for(const ring of geo.rings){
    if(!Array.isArray(ring)||ring.length<3)continue
    let previous=ring[0][1],longitude=view.lon+wrap(previous-view.lon)
    const path=new Path2D()
    for(const [lat,lon] of ring){
     longitude+=wrap(lon-previous);previous=lon
     path.lineTo((longitude-left)*sx,yof(lat))
    }
    path.closePath()
    ctx.fillStyle='#ffb7463a';ctx.strokeStyle='#ffc56b';ctx.lineWidth=1.9
    for(const shift of [0,-360,360]){
     ctx.save();ctx.translate(shift*sx,0);ctx.fill(path);ctx.stroke(path);ctx.restore()
    }
   }
  }
  const cx=xof(z.lon),cy=yof(z.lat)
  // Spherical cap intersections with latitude parallels, including polar caps.
  const r=z.miles/R,from=Math.max(-90,z.lat-r/rad),to=Math.min(90,z.lat+r/rad)
  const phi=z.lat*rad,cosR=Math.cos(r)
  const outline=[]
  for(let i=0;i<=144;i++){
   const lat=from+(to-from)*(1-Math.cos(i*Math.PI/144))/2,f=lat*rad
   const d=(cosR-Math.sin(phi)*Math.sin(f))/(Math.cos(phi)*Math.cos(f))
   outline.push([Math.acos(clamp(d,-1,1))/rad*sx,yof(lat)])
  }
  for(let off=-360;off<=360;off+=360){
   const origin=cx+off*sx
   ctx.beginPath()
   for(const [dx,y] of outline)ctx.lineTo(origin+dx,y)
   for(let i=outline.length-1;i>=0;i--)ctx.lineTo(origin-outline[i][0],outline[i][1])
   ctx.closePath();ctx.fillStyle='#32dfb725';ctx.fill();ctx.strokeStyle='#67eed0';ctx.lineWidth=1.8;ctx.stroke()
  }
  const labels=[[cx-15,cy-36,cx+15,cy+10],[0,0,57,155]]
  ctx.textAlign='center';ctx.direction='rtl'
  function label([name,lat,lon,rank],city=false){
   if(!city&&((rank>3&&sx<9)||(rank>5&&sx<22)))return
   const x=xof(lon),y=yof(lat),ty=y-(city?8:0)
   if(x<0||x>w||y<0||y>h)return
   ctx.font=city?'600 12px Tahoma,Arial,sans-serif':'bold 13px Tahoma,Arial,sans-serif'
   const sw=ctx.measureText(name).width/2+5
   if(x<sw||x+sw>w||ty<16||ty>h-10||labels.some(([a,b,c,d])=>x+sw>a&&x-sw<c&&ty+7>b&&ty-15<d))return
   labels.push([x-sw,ty-15,x+sw,ty+7])
   ctx.strokeStyle='#0f2736';ctx.lineWidth=3;ctx.strokeText(name,x,ty)
   ctx.fillStyle=city?'#e4f1fc':'#a5c5d7';ctx.fillText(name,x,ty)
   if(city)disk(x,y,2.1,'#cbdfec')
  }
  if(sx>19)for(const t of towns)label(t,true)
  if(world)for(const l of world.labels)label(l)
  markers=[]
  for(const e of events){
   if(!valid(e.geo)||e.geo.precision==='area'||(e.geo.expires&&e.geo.expires<=now))continue
   const x=xof(e.geo.lon),y=yof(e.geo.lat)
   if(x<-8||x>w+8||y<-8||y>h+8)continue
   markers.push({x,y,id:e.id})
   disk(x,y,9,'#ffbc4936');disk(x,y,5.5,'#142b3c');disk(x,y,4,'#ffca68')
  }
  // Pin tip is the chosen coordinate, not the centre of its head.
  disk(cx,cy,9,'#6effdf3b');disk(cx,cy,3,'#a8ffeb')
  ctx.fillStyle='#69f3d2';ctx.beginPath();ctx.moveTo(cx,cy-3)
  ctx.bezierCurveTo(cx-4,cy-10,cx-11,cy-14,cx-11,cy-21)
  ctx.arc(cx,cy-21,11,Math.PI,2*Math.PI)
  ctx.bezierCurveTo(cx+11,cy-14,cx+4,cy-10,cx,cy-3);ctx.fill()
  disk(cx,cy-21,4.5,'#103842')
  if(!pin.hidden){
   disk(w/2,h/2,7,'#101e2cb3');disk(w/2,h/2,2.5,'#fff')
   ctx.strokeStyle='#fff';ctx.lineWidth=1.25;ctx.beginPath();ctx.arc(w/2,h/2,8,0,Math.PI*2);ctx.stroke()
  }
  ctx.restore()
  const scale=[.1,.2,.5,1,2,5,10,20,50,100,200,500,1000,2000].filter(d=>d*sy/(R*rad)<68).pop()
  if(scale){
   const len=scale*sy/(R*rad)
   ctx.textAlign='right';ctx.font='600 11px Tahoma,Arial,sans-serif';ctx.fillStyle='#d0e6ef'
   ctx.fillText(digits(scale)+' ميل',w-12,h-18)
   ctx.fillRect(w-12-len,h-12,len,1.5)
   ctx.fillRect(w-12-len,h-15,1.5,4);ctx.fillRect(w-13,h-15,1.5,4)
  }
 }
 function center(fit=false){
  view={lat:z.lat,lon:z.lon};pin.hidden=true
  if(fit)extent=Math.max(1.45,z.miles*1.43)
  redraw()
 }
 function choose(p,notify=true,fit=true){
  if(dead||!valid(p))return
  ++request
  msg.textContent=''
  z={lat:rounded(p.lat),lon:rounded(p.lon),miles:clamp(Math.round(Number(p.miles)||z.miles),1,2000)}
  const found=presets.findIndex(t=>t[1]===z.lat&&t[2]===z.lon)
  place.value=found<0?'':String(found)
  coordinates.elements[0].value=z.lat.toFixed(2);coordinates.elements[1].value=z.lon.toFixed(2)
  $('bdi').textContent=z.lat.toFixed(2)+'°, '+z.lon.toFixed(2)+'°'
  $('output').textContent=digits(z.miles)+' ميل · '+digits(z.miles*1.609344)+' كم'
  custom.elements[0].value=z.miles;custom.hidden=true
  for(const button of options){
   const v=button.dataset.miles
   button.setAttribute('aria-pressed',String(v==='custom'?![100,200].includes(z.miles):+v===z.miles))
  }
  center(fit)
  if(notify)onChange({...z})
 }
 function zoom(factor){extent=clamp(extent*factor,1.2,12500);redraw()}
 btn('in').onclick=()=>zoom(.55);btn('out').onclick=()=>zoom(1/.55)
 btn('center').onclick=()=>center(true)
 pin.onclick=()=>choose(view,true,false)
 place.onchange=()=>{if(place.value!==''){const [,lat,lon]=presets[+place.value];choose({lat,lon})}}
 coordinates.onsubmit=e=>{
  e.preventDefault()
  choose({lat:coordinates.elements[0].valueAsNumber,lon:coordinates.elements[1].valueAsNumber})
  $('details').open=false
 }
 btn('locate').onclick=()=>{
  if(!navigator.geolocation){msg.textContent='تحديد الموقع غير متاح. اختر نقطة يدويًا.';return}
  const id=++request
  msg.textContent='جارٍ تحديد موقعك مرة واحدة…'
  navigator.geolocation.getCurrentPosition(pos=>{
   if(id!==request||dead)return
   choose({lat:pos.coords.latitude,lon:pos.coords.longitude})
   if(pos.coords.accuracy>1000)msg.textContent='موقع الجهاز تقريبي. راجع المركز قبل الحفظ.'
  },err=>{
   if(id!==request||dead)return
   msg.textContent=err.code===1?'لم تسمح بمشاركة موقعك. اختر نقطة على الخريطة.':'تعذّر تحديد موقعك. اضغط على الخريطة لاختيار المركز.'
  },{enableHighAccuracy:false,timeout:12000,maximumAge:60000})
 }
 for(const b of options)b.onclick=()=>{
  if(b.dataset.miles!=='custom'){choose({...z,miles:+b.dataset.miles});return}
  custom.hidden=!custom.hidden
  if(!custom.hidden){custom.elements[0].focus();custom.elements[0].select()}
 }
 custom.onsubmit=e=>{e.preventDefault();choose({...z,miles:custom.elements[0].valueAsNumber})}
 function pan(lat,lon){view={lat:clamp(lat,-90,90),lon:wrap(lon)};pin.hidden=false;redraw()}
 function point(e){const r=canvas.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top]}
 function gap(){const [[x,y],[a,b]]=[...fingers.values()];return Math.max(1,Math.hypot(a-x,b-y))}
 canvas.onpointerdown=e=>{
  if(e.button!==0||!sx)return
  const [x,y]=point(e)
  canvas.setPointerCapture(e.pointerId);fingers.set(e.pointerId,[x,y])
  if(fingers.size===1){moved=false;drag={x,y,...view,sx,sy}}
  else{moved=true;pinch={gap:gap(),extent}}
 }
 canvas.onpointermove=e=>{
  if(!fingers.has(e.pointerId))return
  const [x,y]=point(e);fingers.set(e.pointerId,[x,y])
  if(fingers.size>1){extent=clamp(pinch.extent*pinch.gap/gap(),1.2,12500);redraw();return}
  if(!drag)return
  if(Math.hypot(x-drag.x,y-drag.y)>6)moved=true
  if(moved)pan(drag.lat+(y-drag.y)/drag.sy,drag.lon-(x-drag.x)/drag.sx)
 }
 canvas.onpointercancel=e=>{fingers.delete(e.pointerId);moved=true;drag=null}
 canvas.onpointerup=e=>{
  if(!fingers.delete(e.pointerId))return
  drag=null
  if(moved||fingers.size)return
  const [x,y]=point(e)
  let best=15,hit
  for(const m of markers){const d=Math.hypot(m.x-x,m.y-y);if(d<best){best=d;hit=m}}
  if(hit){onOpen(hit.id);return}
  const p={lat:view.lat+(h/2-y)/sy,lon:wrap(view.lon+(x-w/2)/sx)}
  if(valid(p))choose(p,true,false)
 }
 canvas.onkeydown=e=>{
  const dirs={ArrowUp:[1,0],ArrowDown:[-1,0],ArrowRight:[0,1],ArrowLeft:[0,-1]}
  if(e.key==='Enter')choose(view,true,false)
  else if(e.key==='+'||e.key==='=')zoom(.55)
  else if(e.key==='-')zoom(1/.55)
  else if(dirs[e.key]){
   const [dy,dx]=dirs[e.key];pan(view.lat+dy*24/sy,view.lon+dx*24/sx)
  }else return
  e.preventDefault()
 }
 choose(valid(zone)?zone:z,false)
 const resize=new ResizeObserver(redraw);resize.observe(canvas)
 getAtlas().then(d=>{world=d;redraw()}).catch(()=>{
  if(!dead)msg.textContent='تعذّر تحميل الحدود. راجع الإحداثيات أو أعد تحميل الصفحة.'
 })
 return {
  update(next){events=Array.isArray(next)?next:[];redraw()},
  setZone(next){choose(next,false)},
  destroy(){dead=true;++request;resize.disconnect();cancelAnimationFrame(frame);el.replaceChildren()}
 }
}
