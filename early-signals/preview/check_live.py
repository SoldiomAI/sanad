from pathlib import Path
import subprocess as sp,json,hashlib,concurrent.futures as cf,time,datetime as dt,sys
root=Path(__file__).parent.resolve();out=root/'evidence'/'live'
uri='https://esnad-signals-preview.up.railway.app/sanad-v2/'
def get(s):
 return sp.check_output(['curl','-fsSL','--max-time','27','--retry','2','--compressed',s if s.startswith('https:')else uri+s])
def test(q):
 s,u=q
 raw=get(u)
 if s.startswith('old-'):
  f=root.parent.parent/'esnad.html';dog=hashlib.sha256(raw).hexdigest();return [s,raw==f.read_bytes(),dog]
 if s.startswith('static-'):
  f=root/'app'/('public'if u not in ('engine.mjs','geo.mjs') else '')/u;return [s,raw==f.read_bytes(),hashlib.sha256(raw).hexdigest()]
 if s=='sse':
  return
 d=json.loads(raw)
 (out/(s+'.json')).write_bytes(raw)
 if s=='status':return [s,d]
 if s=='timing':return [s,d['total'],d['probes']]
 if s=='social':return [s,d['total'],sum(i.get('stream',False)for i in d['items']),[i['name']for i in d['items'] if i['state']!='live']]
 return [s,d.get('total'),[(i.get('source',i.get('name')),i.get('via'),i.get('state')) for i in d.get('items',[])[:2]]]
def main():
 out.mkdir(exist_ok=True,parents=True)
 tasks={k:'api/'+v for k,v in dict(status='status',benchmark='benchmark',receipts='receipts',geo='geo',timing='timing',social='sources?kind=social',direct='feed?mode=direct',primary='feed?mode=primary',candidate='feed?mode=candidate',kw='feed?cc=KW',met='sources?cc=KW&kind=rss',disputed='feed?level=disputed',corroborated='feed?level=corroborated',review='review').items()}
 tasks.update({'old-'+r:'https://www.isnad.news/'+r for r in ['esnad','pulse','first-alert']})
 tasks.update({'static-'+r:r for r in ['desk.html','desk.js','desk.css','index.html','geo.mjs','reader.js','map.js','map.css','world.json','engine.mjs','app.webmanifest','sw.js','client.js','style.css','hero.webp','logo.png']})
 with cf.ThreadPoolExecutor(5) as pool:cases=list(pool.map(test,tasks.items()))
 (out/'validation.json').write_text(json.dumps(cases,ensure_ascii=False,indent=2))
 for a in cases:print(str(a)[:275])
 if 'full' in sys.argv:
  book=json.loads(sp.check_output(['node','--input-type=module','-e',"import {readDirectory} from './monitor.mjs';console.log(JSON.stringify(readDirectory().book))"],cwd=root/'app'))
  def page(q):
   k,i=q
   return json.loads(get(f'api/sources?kind={k}&offset={i}'))['items']
  pairs=[(k,i)for k in ['rss','tg']for i in range(0,sum(v['kind']==k for v in book),35)]
  with cf.ThreadPoolExecutor(4) as pool:expanded=[x for g in pool.map(page,pairs)for x in g]
  assert sorted((v['id'],v['url'])for v in expanded)==sorted((v['id'],v['url'])for v in book if v['kind']in ('rss','tg'))
  print('Exact matches',len(expanded))
  (out/'urlcheck.json').write_text(json.dumps({'checked_utc':dt.datetime.now(dt.timezone.utc).isoformat(),'pages':len(pairs),'matched':len(expanded),'missing':0,'snapshot':[{'id':v['id'],'state':v['state'],'attempted':v.get('at')}for v in expanded]}))
if __name__=='__main__':main()
