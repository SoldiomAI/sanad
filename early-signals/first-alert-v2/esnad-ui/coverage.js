/* Map coordinates are label anchors on SANAD's existing atlas, never incident positions. */
window.EsnadCoverage=function({root,controls,T,country,icon,escape:E,button}){
  // Interior points in the 1010 x 666 world.svg viewBox. Each point was
  // sampled inside the largest polygon near its centroid, away from the
  // coastline. Very small islands reduced to line segments use a vertex.
  const anchors={
    ad:[479.3,331.4],ae:[627.6,395.6],af:[660.2,362.3],ag:[301.5,414.6],ai:[297.8,411.2],al:[531.1,336.8],
    am:[601.1,339.9],ao:[525,497.2],ar:[290.3,571.8],as:[1006,503.3],at:[515.7,311.4],au:[853.4,533.3],
    aw:[278.6,427.7],ax:[531.1,250.6],az:[608.7,339.3],ba:[525,325],bb:[307.8,425.9],bd:[727.4,392.9],
    be:[488,297.8],bf:[470.1,427.7],bg:[545.5,331.2],bh:[616.7,387.7],bi:[558.8,472.3],bj:[481.4,435.1],
    bl:[298.6,412.2],bn:[796.4,450.4],bo:[293.2,509.9],bm:[293.25,367.54],bq:[283.3,428.6],br:[334.7,496.8],
    bs:[255.9,391.8],bt:[728.5,383.2],bv:[484.5,644.8],bw:[542.3,526.5],by:[554.5,285.8],bz:[225.9,414.4],
    ca:[161.5,258.2],cc:[746.7,497.1],cd:[540.3,468.8],cf:[535.3,443.2],cg:[519.3,462.9],ch:[497.9,313.9],
    ci:[459.2,442],ck:[26.4,523.5],cl:[272.2,579.4],cm:[510,450.4],cn:[779.4,365.2],co:[269.2,453.5],
    cr:[238.8,434.8],cu:[253.2,400],cv:[408.5,420.4],cw:[281.2,428.7],cx:[771.4,492.3],cy:[568.2,358.4],
    cz:[517.5,301.8],de:[502.8,294.1],dj:[594.1,429.5],dk:[501.4,272],dm:[302.7,419.3],do:[276.8,408.8],
    dz:[483.3,382.8],ec:[255.3,466.5],eg:[557.5,387.2],ee:[547.6,258.9],eh:[437.2,391.5],er:[583.4,419.3],
    es:[465.4,339.6],et:[584.7,440.5],fi:[550.4,230.2],fj:[974.1,513.3],fk:[310.1,632.2],fm:[919,443.7],
    fo:[455.5,239.3],fr:[481.5,314.8],ga:[507.7,464.4],gb:[470.1,283.5],ge:[597.4,333.9],gd:[301.8,428.9],
    gf:[325.9,451.7],gg:[467.7,303.6],gh:[472,440.8],gi:[459.9,354.6],gl:[358.4,107.6],gm:[431.9,424.7],
    gn:[446.3,432.9],go:[607.7,495.4],gp:[301.8,417.2],gq:[504.3,458.5],gr:[536.5,342.6],gs:[372,644.6],
    gt:[221.3,420.3],gu:[881.2,425.1],gw:[434.1,428.8],gy:[309.7,449],hk:[795.3,398.7],hm:[681.2,638.5],
    hn:[231.8,421.1],hr:[521.2,318.9],ht:[272.1,408.4],hu:[530.5,313.3],id:[795,465.1],ie:[453.6,286.9],
    il:[572.8,372.1],im:[462.2,281.9],in:[698.3,397.3],io:[678.2,483.4],iq:[595.8,364.7],ir:[628.4,366.9],
    is:[421.6,223.2],it:[508.8,328.3],je:[468.9,304.6],jm:[257.8,411.4],jo:[577,372.8],jp:[863.8,354.3],
    ju:[594.9,511.3],ke:[581.4,461.4],kg:[684.4,335.2],kh:[768.4,427.4],ki:[33.2,457.8],km:[596.5,495.6],
    kn:[298.8,413.8],kp:[831.1,339.1],kr:[834.1,354.1],xk:[533.4,331.4],kw:[607.6,377.1],ky:[246.7,408],
    kz:[668.3,306.6],la:[762.8,407],lb:[575.9,361.5],lc:[303.8,423.8],li:[501.6,313.4],lk:[701.3,441.7],
    lr:[448.5,445.1],ls:[554.4,549],lt:[543.1,276.8],lu:[492,302.3],lv:[546.6,268.2],ly:[526.2,385.5],
    ma:[457.1,368.6],mc:[495.7,326.8],md:[555.2,313.1],mg:[605.9,518.6],me:[528.6,330.4],mf:[297.9,411.6],
    mh:[956.6,443.3],mk:[535.8,334.9],ml:[469.3,410.7],mo:[793.4,399.3],mm:[744.2,401.5],mn:[764.9,316.7],
    mp:[883.9,420.1],mq:[303.6,421.5],mr:[447.4,407.7],ms:[300.4,415.6],mt:[515.4,355.5],mu:[636.5,520.7],
    mv:[681.15,451.22],mw:[569.7,500.7],mx:[188,393.2],my:[796.3,453.8],mz:[573.5,514.3],na:[523.6,526.3],
    nc:[939.2,523.9],ne:[503.2,413.3],nf:[946.2,547.7],ng:[496.3,436.2],ni:[235.8,427.6],nl:[490.6,290.5],
    no:[512.7,220.6],np:[710,380.9],nr:[943.4,464.36],nu:[1008.5,517.1],nz:[952.6,601.1],om:[633.3,404.5],
    pa:[249.8,438.4],pe:[262.8,489.7],pf:[55.4,512.9],pg:[878.9,479.1],ph:[815.3,415.4],pk:[670.4,375.2],
    pl:[529.3,291],pm:[316.8,314.1],pn:[114.8,533],pr:[288.3,411.2],ps:[573.8,368.5],pt:[451.6,342.6],
    pw:[852.6,441.9],py:[311,530],qa:[618.4,389.8],re:[630.7,523.2],ro:[545.3,318.8],rs:[533,325.2],
    ru:[758.2,224.4],rw:[558.8,468.2],sa:[600.8,394.6],sb:[924.4,489.9],sc:[630.6,475.9],sd:[558.3,416],
    se:[522.1,228.2],sg:[766.3,459.1],sh:[458.8,508.1],si:[516.6,317.8],sj:[525.4,89],sk:[528.3,306.5],
    sl:[441.8,438.9],sm:[509.9,326.1],sn:[434.6,420.7],so:[605,450.2],sr:[317.7,451.4],ss:[559.9,442.7],
    st:[493.4,462.3],sv:[225.5,424.3],sx:[297.92,411.75],sy:[582.8,358.3],sz:[563.2,539.8],tc:[273.5,400.6],
    td:[527.3,419.5],tf:[669.6,622],tg:[478,438.5],th:[758.1,418.9],tj:[670.6,345.7],tk:[1001.2,487],
    tl:[828.2,487.5],tm:[642.2,343.1],tn:[500,362],to:[993.5,523.3],tr:[573.6,344.2],tt:[303,433.7],
    tv:[977.9,486.8],tw:[814.2,394.7],tz:[572.2,479.4],ua:[564,304],ug:[566.4,459.8],us:[194.3,340.6],
    uy:[317.9,560.3],uz:[653.7,334],vc:[303.1,425.7],ve:[292.7,442.4],vg:[294.36,409.75],vi:[293.2,412.6],
    vn:[774.5,415.4],vu:[943.2,506.3],wf:[985.3,503.2],ws:[1001.3,501.3],ye:[608.3,419],yt:[601.6,499],
    za:[546.2,549.5],zm:[548.3,504.7],zw:[559,516.7]
  };
  const defaults='kw sa iq ir ae om ye bh qa eg jo sy lb ps tr pk sd so in us gb ru br ua cn au za jp dz es'.split(' ');
  const reset=()=>({x:613,y:386,zoom:1,world:false});
  let camera=reset(), data={items:[],signals:new Map()}, paths=[],drag, layer='all', unavailable=false;
  function geometry(){
    const {clientWidth:w,clientHeight:h}=root;
    const scale=camera.zoom*(camera.world?Math.min(w/1010,h/588):Math.min(w/86,h/75));
    return {w,h,scale,x:w/2-camera.x*scale,y:h/2-camera.y*scale};
  }
  function draw(){
    const {items,signals,focus,filter}=data;
    const {w,h,scale,x,y}=geometry();
    if(!w||!h)return;
    const count={},early={};
    for(const item of items)for(const c of item.countries){
      if(signals.has(item.id))early[c]=(early[c]||0)+1;
      if(layer==='all'||signals.has(item.id))count[c]=(count[c]||0)+1;
    }
    const covered=Object.keys(count).filter(c=>/^[a-z]{2}$/.test(c)).sort((a,b)=>count[b]-count[a]);
    if(!paths.length){
      root.innerHTML=unavailable?'<div class="empty" style="max-height:100%;overflow:auto;touch-action:pan-y">'+
        '<p>'+T('تعذّر تحميل الخريطة','Map unavailable')+'</p>'+
        covered.map(c=>`<button class="box" data-act="country" data-key="${c}">${E(country(c))} · ${count[c]}</button>`).join(' ')+'</div>':'';
      return;
    }
    const compact=w<550,world=camera.world;
    const rtl=document.documentElement.dir==='rtl';
    // Keep the atlas in place while the user types, pans or switches reports.
    if(!root.querySelector('g')){
      root.innerHTML=`<svg width="100%" height="100%" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <defs><pattern id="dots" width="4" height="4" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r=".63" fill="#9fc3ea" opacity=".14"/></pattern></defs>
        <g>${paths.map(([code,d])=>`<path data-key="${code}" d="${d}"><title></title></path>`).join('')}</g>
        <rect width="100%" height="100%" fill="url(#dots)" pointer-events="none"/></svg><div class="markers"></div>`;
    }
    const land=root.querySelector('g');
    const projection=`translate(${x} ${y}) scale(${scale})`;
    if(land.getAttribute('transform')!==projection)land.setAttribute('transform',projection);
    for(const path of land.children){
      const code=path.dataset.key,n=count[code]||0;
      const cl=filter===code?'filter':focus?.countries.includes(code)?'focus':n?'covered':'';
      if(path.getAttribute('class')!==cl)path.setAttribute('class',cl);
      if(n&&!path.dataset.act)path.dataset.act='country';
      if(!n&&path.dataset.act)delete path.dataset.act;
      const text=country(code)+' · '+n;
      if(path.firstElementChild.textContent!==text)path.firstElementChild.textContent=text;
    }
    const positioned=[];
    const markers=[];
    const add=(code,l,t,dx=0,dy=0)=>{
      const a=l*scale+x,b=t*scale+y,n=count[code]||0;
      const px=a+dx,py=b+dy;
      const fromStart=rtl?w-px:px;
      if(a<0||a>w||b<0||b>h||px<25||px>w-25||py<18||py>h-57||
        (py<75&&fromStart<250)||(py<186&&fromStart>w-78))return;
      if(world&&!n)return;
      if(!n&&compact&&code!=='kw')return;
      const title=code==='ae'?T('الإمارات','UAE'):code==='sa'?T('السعودية','Saudi Arabia'):E(country(code));
      if(positioned.some(([x1,y1])=>Math.abs(x1-px)<(compact?52:59)&&Math.abs(y1-py)<42))return;
      positioned.push([px,py]);
      const active=filter===code||focus?.countries.includes(code);
      const color=(active?'pick ':'')+(early[code]?'early':'normal');
      const pos=`left:${px}px;top:${py}px;`;
      if(n){
        if(dx||dy)markers.push(`<i class="leader" style="left:${a}px;top:${b}px;width:${Math.hypot(dx,dy)}px;transform:rotate(${Math.atan2(dy,dx)}rad)"></i>`);
        markers.push(`<button class="pin ${color}" style="${pos}" data-act="country" data-key="${code}" aria-label="${title} · ${n}"><b>${n}</b><span>${title}</span></button>`);
      }else markers.push(`<span class="plain" style="${pos}">${title}</span>`);
      return true;
    };
    // Offset labels for neighbours on the Gulf coast. Hairlines point to the country.
    const order=new Set([filter,...(focus?.countries||[]),...covered,...defaults]);
    for(const code of order){
      if(!Object.hasOwn(anchors,code))continue;
      const [l,t]=anchors[code],near=!world&&scale<12;
      const delta=near&&code==='bh'?[-46,-1]:near&&code==='qa'?[26,-29]:near&&code==='ae'?[8,15]:[0,0];
      if(add(code,l,t,...delta)||!count[code])continue;
      // Never suppress a country's label outright at world scale. Try nearby
      // slots, leaving the country path clickable when the area is too dense.
      for(const offset of [[0,0],[0,-44],[0,44],[-61,0],[61,0],[0,-62],[0,62],[-61,-44],[61,-44],[-61,44],[61,44]]){
        if(add(code,l,t,...offset))break;
      }
    }
    root.querySelector('.markers').innerHTML=markers.join('');
  }
  function render(d){
    if(d)data=d;
    const layerName=layer==='all'?T('كل التغطية','All coverage'):T('إشارات فقط','Signals only');
    if(unavailable){
      controls.innerHTML=`<div class="maphead"><button class="box" data-act="layer">${icon('layers',16)}${layerName}${icon('switch',14)}</button></div>`;
      draw();
      return;
    }
    controls.innerHTML=`<div class="maphead">
      <button class="box" data-act="layer">${icon('layers',16)}${layerName}${icon('switch',14)}</button>
      <button class="box" data-act="world">${icon('globe',16)}${camera.world?T('الخليج','Gulf'):T('العالم','World')}</button></div>
      <div class="zoom">${button('expand',document.body.classList.contains('full')?'shrink':'expand',T('حجم الخريطة','Toggle size'))}
      ${button('plus','plus',T('تكبير','Zoom in'))}${button('minus','minus',T('تصغير','Zoom out'))}${button('resetMap','target',T('إعادة التوسيط','Reset map'))}</div>
      <div class="legend">${!paths.length?T('جارٍ تحميل الخريطة','Loading map'):T('الأرقام تحصي الأخبار حسب ذكر الدولة','Counts show country mentions')}<span><i></i>${T('إشارة','Signal')}<i></i>${T('خبر','Report')}</span></div>`;
    draw();
  }
  function act(action){
    if(action==='layer')layer=layer==='all'?'signals':'all';
    if(action==='world')camera=camera.world?reset():{x:505,y:355,world:true,zoom:1};
    if(action==='resetMap'){camera=reset();layer='all';}
    if(action==='plus'||action==='minus')camera.zoom=Math.min(6,Math.max(.67,camera.zoom*(action==='plus'?1.32:1/1.32)));
    render();
  }
  root.onpointerdown=e=>{
    if(!paths.length||e.target.closest('button')||!e.isPrimary)return;
    drag={x:e.clientX,y:e.clientY,cx:camera.x,cy:camera.y,scale:geometry().scale};
  };
  root.onpointermove=e=>{
    if(!drag||!e.isPrimary)return;
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
    if(Math.hypot(dx,dy)<5)return;
    if(!root.hasPointerCapture(e.pointerId))root.setPointerCapture(e.pointerId);
    camera.x=Math.max(0,Math.min(1010,drag.cx-dx/drag.scale));
    camera.y=Math.max(0,Math.min(666,drag.cy-dy/drag.scale));
    draw();
  };
  root.onpointerup=root.onpointercancel=root.onlostpointercapture=()=>{drag=null;};
  new ResizeObserver(draw).observe(root);
  (async()=>{
    try{
      const response=await fetch('/assets/world.svg',{signal:AbortSignal.timeout?.(10000)});
      if(!response.ok)throw Error();
      const xml=new DOMParser().parseFromString(await response.text(),'image/svg+xml');
      paths=Array.from(xml.querySelectorAll('path[id]'),p=>[p.id,p.getAttribute('d')])
        .filter(([id,d])=>/^[a-z]{2}$/.test(id)&&d&&/^[0-9mhlcztsqav., +\-]+$/i.test(d));
      if(!paths.length)throw Error();
    }catch{unavailable=true;}
    render();
  })();
  return {render,act};
};
