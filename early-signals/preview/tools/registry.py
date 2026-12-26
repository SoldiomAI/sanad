"""Rebuild the merged registry without executing downloaded code.
python3 tools/registry.py [--cache /path/to/pinned-checkouts] [--out file]
With --cache, use cache/{sanad,sanad-data}/... without making any network calls.
Only feed availability and date parsing were sampled, not assertion correctness.
"""
import argparse,ast,collections,hashlib,json,re,urllib.parse as u,urllib.request
from pathlib import Path
BOOK=Path(__file__).resolve().parents[1]/'app'/'book.json'
SHAS={'sanad':'249f5689c56597dff8fc5614c4cc2625487d24a6','sanad-data':'43fcd33ffaddf947144490891384d081337d9dd8'}
EXPECTED={
 'daily/live_state.json':'43881be0ef720d0616f2c8e2eaba1f028c90cbb8ac27d1c1a187a9c51714a2a4',
 'daily/coverage.json':'93391df34842d1695bd536b64296539f996a22056eaab72c70e6be849e9d462a',
 'daily/osint_seeds.json':'0bf5d2cf72551774e63d757867b7e8f2a6aa27ad09b8faa9c81bf82c0d65c1ce',
 'pipeline/daily_anchor.py':'1b94f139827a81a62ace3c58ad22980031b396026626264bad6e2c3694767888',
 'pipeline/sources_live.py':'95a4c4ff97c2ef97a838f0bcb69700a0dc8018b611b0f450917a1c5659fc604d',
 'pipeline/osint_watch.py':'277bd01c3c0d556410beea8c1b31f95e6bcf6c176430488c33804da84fd8fc1e',
 'api/live_feed.js':'e055cae8de251c231390b86337f2bf4dd036a4d10c04c696d474831f9f673653'
}
def dump(v):return json.dumps(v,ensure_ascii=False,separators=(',',':')).encode()
def digest(b):return hashlib.sha256(b).hexdigest()
def require(x,msg):
 if not x:raise ValueError(msg)
def handle(s):return s.strip('/').split('/')[-1].lstrip('@').lower()
def main(args):
 def read(path):
  repo='sanad-data' if path.startswith('daily/') else 'sanad'
  if args.cache:b=(args.cache/repo/path).read_bytes()
  else:
   with urllib.request.urlopen(f'https://raw.githubusercontent.com/SoldiomAI/{repo}/{SHAS[repo]}/{path}',timeout=40) as response:
    b=response.read(4_000_000)
  require(digest(b)==EXPECTED[path],path+' content mismatch')
  return b.decode()
 def values(name):
  return {n.targets[0].id:ast.literal_eval(n.value) for n in ast.parse(read('pipeline/'+name+'.py')).body if isinstance(n,ast.Assign) and isinstance(n.targets[0],ast.Name) and n.targets[0].id in {'FEEDS','FREE_WIRE','_ALERT_WIRE_Q','_WIRE_AG','TELEGRAM_CHANNELS','_DEFAULT_SEEDS'}}
 book=json.loads(args.base.read_bytes())[:3540]
 require(digest(dump(book))=='85b347fe13408bc6db99c55d2d6934716555b70579ed161371de84b46412ea03','Unexpected base registry. Resolve upstream changes before rebuilding.')
 rss={v['url'].rstrip('/')for v in book if v['kind']=='rss'}
 tg={handle(v['url'])for v in book if v['kind']=='tg'}
 reg=json.loads(read('daily/live_state.json'))['sources_registry_summary']['sources']
 ledger=json.loads(read('daily/coverage.json'))['sources_ledger']['telegram']
 a=values('daily_anchor')
 seeds=values('osint_watch')['_DEFAULT_SEEDS']+json.loads(read('daily/osint_seeds.json'))['seeds']
 feed_list=[(v['title'],v['handle_or_url'])for v in reg if v['type']=='rss']+a['FEEDS']
 searches=a['FREE_WIRE']+[(name,q) for _,_,name,q in a['_WIRE_AG']]+[(q,q) for q in a['_ALERT_WIRE_Q']]
 searches += [(t,t.lstrip('#').strip())for t in list(dict.fromkeys(i['term']for i in seeds))[:40]]
 feed_list += [(n,'https://news.google.com/rss/search?q='+u.quote(q)+'&hl=ar&gl=KW&ceid=KW:ar')for n,q in searches]
 def add(kind,url,name,cc='',**props):
  uid=kind[0]+digest(url.encode())[:10]
  book.append(dict(id=uid,name=name,url=url,cc=cc,kind=kind,**props))
 primary={'https://www.gdacs.org/xml/rss.xml':'https://gdacs.org/feed_reference.aspx','https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_day.atom':'https://earthquake.usgs.gov/earthquakes/feed/v1.0/atom.php'}
 for name,url in feed_list:
  k=url.rstrip('/')
  if k in rss:continue
  rss.add(k)
  v=u.urlsplit(url)
  require(v.scheme in ('http','https')and not v.username and not v.password and not v.port and re.fullmatch(r'[A-Za-z0-9.-]+\.[a-zA-Z]{2,}',v.hostname),name)
  flags={'candidate':True}
  if url in primary:flags={'primary':True,'proof':primary[url]}
  if v.scheme=='http':flags['fetchUrl']='https:'+url[5:]
  if v.hostname=='news.google.com':name='Google News · '+name
  if re.search(r'(^|\.)(il|checkpoint\.com|sentinelone\.com|ynetnews\.com|haaretz\.com|jpost\.com|i24news\.tv|timesofisrael\.com)$|israel',v.hostname):flags['blocked']=True
  add('rss',url,name,**flags)
 hreg={handle(v['handle_or_url']):v for v in reg if v['type']=='telegram'}
 channels=list(hreg)+list(ledger)+sorted({handle(row['handle']) for row in values('sources_live')['TELEGRAM_CHANNELS']})+sorted(set(re.findall('handle: "([^"]+)"',read('api/live_feed.js'))))
 countries={'saudidcd':'SA','saudinews50':'SA','kuwaitnews':'KW','alqabas':'KW','wamnews_en':'AE','alhadath':'SA'}
 for t in channels:
  k=handle(t)
  if k in tg:continue
  tg.add(k)
  require(re.fullmatch('[a-z0-9_]{3,64}',k),k)
  row=hreg.get(k,{})
  flags={'candidate':True}
  if row.get('region')=='Israel' or re.search(r'israel|^(the_jerusalem_post|n12_news|ynetalerts|idf_telegram|idfofficial)$',k):flags['blocked']=True
  add('tg','https://t.me/s/'+k,row.get('title') or '@'+k,countries.get(k,''),**flags)
 require((len(rss),len(tg),len(book))==(2012,1300,4910),'Expected all 336 new feeds and 1,034 new Telegram handles')
 # WMO's source directory designates the issuing institutions. An empty valid
 # CAP feed remains a candidate until at least one dated item has been observed.
 wmo='https://severeweather.wmo.int/sources.html'
 extras=[
 ('KW','الأرصاد الجوية الكويتية','https://www.met.gov.kw/rss_eng/kuwait_cap.xml',wmo,True),
 ('SA','المركز الوطني للأرصاد السعودي','https://ncm.gov.sa/ar/cap-alerts',wmo,True),
 ('US','NWS · Severe weather','https://api.weather.gov/alerts/active.atom?severity=Severe','https://www.weather.gov/documentation/services-web-alerts',True),
 ('','منظمة الصحة العالمية','https://www.who.int/rss-feeds/news-arabic.xml','https://www.who.int/ar',False),
 ]
 for slug,name,dated in [('bh-meteo-ar','الأرصاد الجوية البحرينية',True),('qa-caa-ar','الطيران المدني القطري',True),('om-met-ar','الأرصاد الجوية العمانية',False),('iq-imos-ar','الأرصاد الجوية العراقية',False),('jo-meteo-ar','الأرصاد الجوية الأردنية',True),('eg-ema-en','الأرصاد الجوية المصرية',True),('ir-irimo-en','الأرصاد الجوية الإيرانية',True),('ye-yms-ar','الأرصاد الجوية اليمنية',False)]:
  extras.append((slug[:2].upper(),name,'https://cap-sources.s3.amazonaws.com/'+slug+'/rss.xml',wmo,dated))
 for cc,name,url,source,dated in extras:
  require(url.rstrip('/') not in rss,url)
  rss.add(url.rstrip('/'))
  add('rss',url,name,cc,proof=source,**({'primary':True} if dated else {'candidate':True}))
 book.extend([{'id': 'kwcap', 'name': 'الأرصاد الكويتية · حدود التحذير', 'cc': 'KW', 'kind': 'rss', 'primary': True, 'url': 'https://www.met.gov.kw/XML/cap.xml', 'proof': 'https://www.met.gov.kw/warnings/warning.php?lang=arb'}, {'id': 'usgshour', 'name': 'USGS · زلازل الساعة الأخيرة', 'cc': '', 'kind': 'rss', 'primary': True, 'zoneOnly': True, 'url': 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_hour.atom', 'proof': 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/atom.php'}])
 require(len(book)==len({v['id'] for v in book}),'Duplicate source ID')
 data=dump(book)
 if args.out.exists() and args.out==args.base and len(json.loads(args.out.read_bytes()))>3540:
  require(args.out.read_bytes()==data,'Existing additions differ. Choose a different --out file for review.')
 args.out.write_bytes(data)
 print('Count',len(book),'SHA256',digest(data))
 for kind in ['rss','tg','web','person']:
  items=[s for s in book if s['kind']==kind]
  print(kind,len(items),{flag:sum(bool(s.get(flag))for s in items) for flag in ('primary','candidate','blocked','fetchUrl')})
if __name__=='__main__':
 p=argparse.ArgumentParser(description=__doc__)
 p.add_argument('--cache',type=Path);p.add_argument('--base',type=Path,default=BOOK);p.add_argument('--out',type=Path,default=BOOK)
 main(p.parse_args())
