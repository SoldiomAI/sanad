// node tools/expand.mjs global-candidates.json social-candidates.json additional-desks.json
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {brotliCompressSync,constants} from 'node:zlib';
const read=file=>JSON.parse(readFileSync(file)),app=f=>new URL('../app/'+f,import.meta.url);
const [world,social,desks]=process.argv.slice(2).map(read);
const existing=read(app('book.json'));
const out=[],seen=new Set(),ids=new Set(existing.map(x=>x.id));
function canonical(url){
 const u=new URL(url);
 if(u.hostname==='t.me')return 't.me/'+u.pathname.split('/').filter(Boolean).at(-1).toLowerCase();
 return u.hostname.toLowerCase().replace(/^www\./,'')+u.pathname.replace(/\/+$/,'').toLowerCase()+u.search;
}
for(const r of existing)seen.add(canonical(r.url));
function add(r){
 const {name,url,cc,proof,role,detail}=r,kind=r.kind==='telegram'?'tg':r.kind;
 let u;
 try{u=new URL(url);if(!proof||new URL(proof).protocol!=='https:')return}catch{return}
 if(!/^[A-Z]{2}$|^INT$/.test(cc)||cc==='IL'||!name||!['rss','tg','x','web'].includes(kind)||u.protocol!=='https:'||u.port||u.username||u.password||!/^([a-z0-9-]+\.)+[a-z]{2,}$/.test(u.hostname)||/\.il$|\.local$|\.mil$|\.example$|\.invalid$|\.onion$/.test(u.hostname))return;
 if(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069<>]|israel|إسرائيل|اسرائيل|ישראל|wixsite|tel[ -]?aviv|jpost\.com|ynetnews|haaretz|i24news|timesofisrael|[\?&](?:key|secret|token|auth_?key|password)=/i.test(name+url+detail))return;
 if(kind==='tg'&&!/^https:\/\/t\.me\/s\/[a-z0-9_]{4,32}$/i.test(url))return;
 if(kind==='x'&&!/^https:\/\/x\.com\/[a-z0-9_]{1,15}$/i.test(url))return;
 const key=canonical(url);
 if(seen.has(key))return;
 const id='v'+createHash('sha256').update(key).digest('hex').slice(0,14);
 if(ids.has(id))throw Error('conflicting id');
 ids.add(id);seen.add(key);
 out.push({id,name,cc,kind,url,proof,role,detail,...(r.desk?{desk:true}:{candidate:true})});
}
const countries={amri:'IQ',iraqipmo:'IQ',iqmofa:'IQ',inainaiq:'IQ',nina:'IQ',imntg:'IQ',qnatg:'QA',breaking:'LB',mayadeen:'LB',pmo:'IQ',kwmew:'KW',qamfa:'QA',aemfa:'AE',kwcb:'KW',kwmoi:'KW',embassy:'IQ',mofaiq:'IQ',mofaom:'OM',un:'INT',iaea:'INT',nasa:'US',ecb:'INT',fed:'US',ina:'IQ',inalist:'IQ',spa:'SA',qna:'QA',irna:'IR',unnews:'INT'};
for(const {name,url,deskId:id,role} of desks){
 const kind=url.includes('t.me/')?'tg':/^(pmo|kwmew|qamfa|aemfa|kwcb|kwmoi|inalist|spa|qna)$/.test(id)?'web':'rss';
 add({name,url,kind,cc:countries[id]||'IQ',role,proof:url,desk:true,detail:'دليل التحرير · ٤٫٢'});
}
for(const r of [...world,...social])add(r);
const raw=Buffer.from(JSON.stringify(out));
writeFileSync(app('directory.br'),brotliCompressSync(raw,{params:{[constants.BROTLI_PARAM_QUALITY]:8}}));
const metadata={format:'Brotli JSON UTF-8',date:'2026-12-26',sha256:createHash('sha256').update(raw).digest('hex'),rows:out.length,byKind:{},byRole:{},areas:new Set(out.map(s=>s.cc).filter(c=>c.length===2)).size};
for(const s of out){metadata.byKind[s.kind]=(metadata.byKind[s.kind]||0)+1;metadata.byRole[s.role]=(metadata.byRole[s.role]||0)+1}
writeFileSync(app('directory.json'),JSON.stringify(metadata,null,2)+'\n');
console.log(metadata);
