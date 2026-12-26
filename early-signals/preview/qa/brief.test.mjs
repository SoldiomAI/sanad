import test from 'node:test';
import assert from 'node:assert/strict';
import {makeBrief,extractArticle,selectFacts,isArabic} from '../app/brief.mjs';

// Deterministic fixtures only. This suite never contacts a publisher or translation service.
const en='A new sea crossing is under review';
const enAr='دراسة إنشاء معبر بحري جديد';
const sentences=['The proposal covers two fishing villages along the coast.','The council will discuss it on Monday.','No construction date has been set.'];
const arabic=['يشمل المقترح قريتين للصيد على الساحل.','سيناقشه المجلس يوم الاثنين.','لم يُحدد موعد لبدء الإنشاء.'];
const bg='Китай ще увеличи бюджетните разходи през 2027 г. за стимулиране на икономическия растеж';
const bgAr='الصين ستزيد الإنفاق في الميزانية عام 2027 لتحفيز النمو الاقتصادي';
const url='https://news.example.org/story/21';
const story={id:'one',source:'Coastal News',title:en,url};
function ld(data){return '<script type="application/ld+json">'+JSON.stringify(data)+'</script>'}
const article=ld({'@graph':[
  {'@type':'NewsArticle',url:'/story/other',articleBody:'A different story. '.repeat(7)},
  {'@type':'NewsArticle',url,articleBody:sentences.join(' ')}
]});
function fixtures(){
 const calls=[],pages=[];
 const translations=new Map([[en,enAr],[bg,bgAr],...sentences.map((s,i)=>[s,arabic[i]])]);
 const translate=async text=>{
  calls.push(text);
  const lines=text.split('\n').map(s=>translations.get(s));
  if(!lines.every(Boolean))throw Error('Unexpected translation input');
  return {text:lines.join('\n'),language:text===bg?'bg':'en'};
 };
 const read=async (target,options)=>{pages.push({target,options});return {text:article,code:200}};
 return {calls,pages,translate,read};
}

test('English article yields a concise Arabic digest with source order and negation preserved',async()=>{
 const io=fixtures();
 const service=makeBrief({...io,allowPage:e=>e.id===story.id});
 const event={...story,summary:'A much shorter feed excerpt.'};
 const result=await service.digest(event);
 assert.equal(result.id,event.id);
 assert.equal(result.title,enAr);
 assert.equal(result.language,'en');
 assert.equal(result.automatic,true);
 assert.equal(result.basis,'article');
 assert.deepEqual(result.lines,arabic);
 assert.equal(result.translationFailed,false);
 assert.deepEqual(result.more,[]);
 assert.deepEqual(io.pages,[{target:url,options:{sameOrigin:true}}]);
 assert.equal(event.title,en);
 assert.equal(event.summary,'A much shorter feed excerpt.');
 assert.ok(io.calls.every(t=>!t.includes(url)&&!t.includes('different story')));
});

test('Bulgarian headline keeps 2027 and reports title-only if the source provides no substance',async()=>{
 const io=fixtures();
 const result=await makeBrief(io).digest({...story,title:bg,summary:bg,cc:'BG'});
 assert.equal(result.language,'bg');
 assert.equal(result.title,bgAr);
 assert.equal(result.basis,'title');
 assert.deepEqual(result.lines,[]);
 assert.deepEqual(result.more,[]);
 assert.equal(result.automatic,true);
 assert.equal(result.translationFailed,false);
 assert.deepEqual(io.calls,[bg]);
 assert.equal(io.pages.length,0);
});

test('Native Arabic works offline, keeps source facts and makes no translator or article calls',async()=>{
 const io=fixtures();
 const service=makeBrief({...io,offline:true,allowPage:()=>true});
 const result=await service.digest({...story,title:enAr,summary:arabic.join(' ')});
 assert.equal(result.automatic,false);
 assert.equal(result.language,'ar');
 assert.equal(result.title,enAr);
 assert.deepEqual(result.lines,arabic);
 assert.equal(result.basis,'feed');
 assert.equal(result.translationFailed,false);
 assert.deepEqual(io.calls,[]);
 assert.deepEqual(io.pages,[]);
 assert.equal(isArabic(bg),false);
 assert.equal(isArabic('کاهش سرعت در جاده‌ها'),false);
 assert.equal(isArabic(enAr),true);
});

test('An existing Arabic title is honored offline. Other foreign headlines remain available as originals',async()=>{
 const io=fixtures(),service=makeBrief({...io,offline:true});
 const rendered=await service.digest({...story,titleAr:enAr});
 assert.equal(rendered.title,enAr);
 assert.equal(rendered.basis,'title');
 assert.equal(rendered.translationFailed,false);
 assert.equal(await service.translateTitle(story),en);
 assert.equal((await service.digest(story)).translationFailed,true);
 assert.deepEqual(io.calls,[]);
 assert.deepEqual(io.pages,[]);
});

test('Only concise source sentences survive title, duplicate, boilerplate and truncated text filters',()=>{
 const sample=[en+'.',sentences[0],sentences[0],sentences[1],'Subscribe today for the entire story.','Read more on the website.','This last line is incomplete…'].join(' ');
 assert.deepEqual(selectFacts(sample,en),sentences.slice(0,2));
 assert.deepEqual(selectFacts('',en),[]);
 assert.deepEqual(selectFacts(en,en),[]);
 const longBody=['The first 12 sites opened for inspection yesterday.','The ferry will carry up to 75 people.','Public comment closes on May 20.','Contractors anticipate 18 months of work.','Meetings are scheduled in 3 coastal towns.'].join(' ');
 const excerpt=selectFacts(longBody,en);
 assert.ok(excerpt.length<=3&&excerpt.join('').length<=520);
 for(const fact of excerpt)assert.ok(longBody.includes(fact));
});

test('Absent article text falls back to publisher description, not unrelated JSON-LD items',async()=>{
 const io=fixtures();
 const text=ld({'@type':'NewsArticle',url:'/another/',articleBody:'Other article text. '.repeat(20)})+
  '<meta property="og:description" content="'+sentences[1]+'">';
 assert.deepEqual(extractArticle(text,url),{text:sentences[1],basis:'description'});
 const result=await makeBrief({...io,allowPage:()=>true,read:async()=>({text,code:200})}).digest(story);
 assert.deepEqual(result.lines,[arabic[1]]);
 assert.equal(result.basis,'description');
 assert.equal(result.translationFailed,false);
});

test('Article failures preserve available feed evidence and never invent a detail',async()=>{
 for(const read of [async()=>{throw Error('offline')},async()=>({code:403,text:article}),async()=>({code:200,text:'<html>Sign in</html>'})]){
  const io=fixtures(),service=makeBrief({...io,read,allowPage:()=>true});
  const result=await service.digest({...story,summary:sentences[0]});
  assert.deepEqual(result.lines,[arabic[0]]);
  assert.equal(result.basis,'feed');
  assert.equal(result.translationFailed,false);
  assert.equal((await service.digest(story)).basis,'title');
 }
});

test('Parallel requests share article and translation work, and do not leak a prior summary into a new digest',async()=>{
 const io=fixtures(),service=makeBrief({...io,allowPage:()=>true});
 const [a,b,h]=await Promise.all([service.digest(story),service.digest(story),service.headline(story)]);
 assert.deepEqual(a,b);
 assert.equal(h.text,a.title);
 assert.equal(io.calls.filter(t=>t===en).length,1);
 assert.equal(io.calls.length,2);
 assert.equal(io.pages.length,1);
 await service.digest(story);
 assert.equal(io.pages.length,1);
 assert.equal(io.calls.length,2);
 const other=makeBrief(io);
 assert.deepEqual((await other.digest({...story,summary:sentences[0]})).lines,[arabic[0]]);
 assert.deepEqual((await other.digest({...story,summary:sentences[1]})).lines,[arabic[1]]);
});

test('Failure to translate preserves the original push headline, signals fallback and suppresses retry storms',async()=>{
 for(const issue of [()=>{throw Error('offline')},()=>({text:en,language:'en'}),()=>({text:'',language:'en'}),()=>null]){
  let count=0;
  const service=makeBrief({translate:async()=>{count++;return issue()}});
  const result=await service.digest(story);
  assert.equal(result.translationFailed,true);
  assert.equal(result.title,'');
  assert.deepEqual(result.lines,[]);
  assert.equal(await service.translateTitle(story),en);
  assert.equal(count,1);
 }
});

test('Partial translation failure keeps a translated headline but labels missing details',async()=>{
 const io=fixtures();
 const result=await makeBrief(io).digest({...story,summary:'A source paragraph with no matching translation in the fixture.'});
 assert.equal(result.title,enAr);
 assert.equal(result.translationFailed,true);
 assert.deepEqual(result.lines,[]);
 assert.equal(result.basis,'title');
});

test('Related material stays attributed, separate from facts, with candidate and archive items excluded',async()=>{
 const io=fixtures();
 const extra={id:'two',source:'Other source',title:sentences[1],url:'https://other.example.org/report'};
 const sources=[story,{...extra,source:story.source},{...extra,title:en},{...extra,candidate:true},{...extra,aggregator:true},{...extra,via:'archive'},extra];
 const result=await makeBrief(io).digest({...story,sources});
 assert.deepEqual(result.lines,[]);
 assert.equal(result.basis,'title');
 assert.deepEqual(result.more,[{...extra,title:arabic[1]}]);
});

test('A shared article path cannot import a body from another origin or article ID',()=>{
 const request='https://news.example.org/items?id=21';
 const text=sentences.join(' ');
 for(const alternate of ['https://other.example.org/items?id=21','https://news.example.org/items?id=23']){
  const out=extractArticle(ld({'@type':'NewsArticle',url:alternate,articleBody:text}),request);
  assert.equal(out.text,'');
 }
 const valid=extractArticle(ld({'@type':'NewsArticle',url:'/items?id=21',articleBody:text}),request);
 assert.equal(valid.text,text);
});

test('A single Arabic token is insufficient for a translated title',async()=>{
 const service=makeBrief({translate:async()=>({text:'The report is not translated yet خبر',language:'en'})});
 const output=await service.digest(story);
 assert.equal(output.translationFailed,true);
 assert.equal(output.title,'');
 assert.equal(await service.translateTitle(story),en);
});

test('Post-translation duplicates and repeated titles never become new claims',async()=>{
 const service=makeBrief({translate:async text=>({text:text===en?enAr:[enAr,arabic[0],arabic[0]].join('\n'),language:'en'})});
 const output=await service.digest({...story,summary:sentences.join(' ')});
 assert.deepEqual(output.lines,[arabic[0]]);
});
