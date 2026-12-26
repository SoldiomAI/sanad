// Shared by the map, on-device alerts and server-side Web Push.
// Great-circle miles on the mean Earth sphere, not road distance.
const radiusMiles = 6371008.8 / 1609.344;
const rad = Math.PI / 180;
const valid = p => Number.isFinite(p?.lat) && Math.abs(p.lat) <= 90 &&
  Number.isFinite(p?.lon) && Math.abs(p.lon) <= 180;

export function distanceMiles(a,b) {
  if (!valid(a) || !valid(b)) return Infinity;
  const dLat = (b.lat-a.lat)*rad;
  const dLon = ((b.lon-a.lon+540)%360-180)*rad;
  const h = Math.sin(dLat/2)**2 + Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*Math.sin(dLon/2)**2;
  return 2*radiusMiles*Math.asin(Math.sqrt(Math.min(1,Math.max(0,h))));
}

export function normalizeZone(z) {
  if (!valid(z) || !Number.isFinite(z.miles) || z.miles < 1 || z.miles > 2000) return null;
  return {lat:z.lat,lon:z.lon,miles:z.miles};
}


// CAP areas in this preview are limited to Kuwait's official warning feed.
// Their rings specify separate alert regions, not holes. Never use a centroid.
const turn = (a,b,c) => (b[0]-a[0])*(c[1]-a[1])-(c[0]-a[0])*(b[1]-a[1]);
function intersects(a,b,c,d) {
  for (const j of [0,1]) {
    if (Math.min(a[j],b[j])>Math.max(c[j],d[j]) || Math.max(a[j],b[j])<Math.min(c[j],d[j])) return false;
  }
  return turn(a,b,c)*turn(a,b,d)<=0 && turn(c,d,a)*turn(c,d,b)<=0;
}
function validRing(ring) {
  if (!Array.isArray(ring) || ring.length<4 || ring.length>256) return false;
  for (const p of ring) if (!Array.isArray(p) || p.length!==2 || !Number.isFinite(p[0]) ||
    !Number.isFinite(p[1]) || p[0]<27 || p[0]>31.5 || p[1]<45 || p[1]>50) return false;
  const n=ring.length-1;
  if (ring[0][0]!==ring[n][0] || ring[0][1]!==ring[n][1]) return false;
  let area=0;
  for (let i=0;i<n;i++) {
    const a=ring[i], b=ring[i+1], prev=ring[(i+n-1)%n];
    if (a[0]===b[0] && a[1]===b[1]) return false;
    if (turn(prev,a,b)===0 && (prev[0]-a[0])*(b[0]-a[0])+(prev[1]-a[1])*(b[1]-a[1])>0) return false;
    area+=turn(ring[0],a,b);
    for (let j=i+2;j<n;j++) {
      if (i===0 && j===n-1) continue;
      if (intersects(a,b,ring[j],ring[j+1])) return false;
    }
  }
  return Math.abs(area)>1e-12;
}
export function validArea(geo,now=Date.now()) {
  if (geo?.precision!=='area' || geo.method!=='cap:polygon' ||
    !Number.isSafeInteger(geo.expires) || geo.expires<=now || !Array.isArray(geo.rings) ||
    !geo.rings.length || geo.rings.length>16) return false;
  for (const ring of geo.rings) if (!validRing(ring)) return false;
  return true;
}

// The gnomonic projection makes the small great-circle arcs around Kuwait
// straight for the point-in-polygon test. Distances are computed on the sphere.
function vertex(lat,lon) {
  const phi=lat*rad, lambda=(lon-47.5)*rad;
  const v=[Math.cos(phi)*Math.cos(lambda),Math.cos(phi)*Math.sin(lambda),Math.sin(phi)];
  return {lat,lon,v,x:v[1]/v[0],y:v[2]/v[0]};
}
const cross = (a,b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
function ringDistance(ring,p) {
  let a=vertex(...ring[0]), inside=false, miles=Infinity;
  for (let i=1;i<ring.length;i++) {
    const b=vertex(...ring[i]);
    if (p.v[0]>0 && (a.y>p.y)!==(b.y>p.y) && p.x<a.x+(p.y-a.y)*(b.x-a.x)/(b.y-a.y)) inside=!inside;
    miles=Math.min(miles,distanceMiles(a,p));
    const normal=cross(a.v,b.v), length=Math.hypot(...normal);
    // The perpendicular foot contributes only if on the minor arc.
    if (length && dot(cross(a.v,p.v),normal)>=0 && dot(cross(p.v,b.v),normal)>=0) {
      const sine=Math.min(1,Math.abs(dot(normal,p.v))/length);
      miles=Math.min(miles,radiusMiles*Math.asin(sine));
    }
    a=b;
  }
  return inside || miles<1e-8 ? 0 : miles;
}
export function eventDistance(geo,zone) {
  if (!valid(zone)) return Infinity;
  if (geo?.precision==='point' && ['georss:point','geo:lat/long'].includes(geo.method))
    return distanceMiles(geo,zone);
  if (!validArea(geo)) return Infinity;
  const p=vertex(zone.lat,zone.lon);
  return Math.min(...geo.rings.map(r=>ringDistance(r,p)));
}
export function inZone(geo,zone) {
  return normalizeZone(zone)!==null && eventDistance(geo,zone)<=zone.miles+1e-9;
}
