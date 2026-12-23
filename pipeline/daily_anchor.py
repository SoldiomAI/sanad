#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""سَنَد — خط الإنتاج الآلي: RSS → إسناد → نص → صوت فهد → فيديو مذيع مُجزّأ
LongCat 720p أساسي + EchoMimic احتياطي | افتتاحية/خاتمة مكاشة | يشتغل صفر تدخّل"""
import os, re, sys, json, time, asyncio, shutil, subprocess, hashlib, urllib.request, xml.etree.ElementTree as ET
from datetime import datetime, timezone, timedelta

GROK_KEY = os.environ.get("GROK_API_KEY",""); HF_TOKEN = os.environ.get("HF_TOKEN",""); GEMINI_KEY = os.environ.get("GEMINI_API_KEY",""); OUT="daily"; os.makedirs(OUT, exist_ok=True)
TIER1=["centcom","kuna","كونا","mew_kwt","kff_kw","moi_bahrain","mofauae","mofaqatar","وكالة الأنباء الكويتية","reuters","رويترز","afp","فرانس برس","ap news","أسوشيتد","kuna","كونا","wam","وام","spa","واس","bna","qna","ona"]
TIER2=["aljazeera","الجزيرة","alarabiya","العربية","skynews","سكاي نيوز","bbc","france24","cnn","alqabas","القبس","aljarida","الجريدة","alrai","الراي","kuwaittimes","arabtimes","gulfnews","thenational","alkhaleej","الخليج","aawsat","الشرق الأوسط","independentarabia","اندبندنت","إندبندنت","irna","ایرنا","إرنا","tasnim","تسنیم","تسنيم","mehr","مهر","fars","فارس","isna","ایسنا","العالم","press tv","khabaronline","خبرگزاری","iran international","ایران اینترنشنال","bbc persian","بی‌بی‌سی","همشهری","entekhab","اعتماد"]
FEEDS=[("الخليج","https://news.google.com/rss/search?q=%D8%A7%D9%84%D9%83%D9%88%D9%8A%D8%AA+OR+%D8%A7%D9%84%D8%B3%D8%B9%D9%88%D8%AF%D9%8A%D8%A9+OR+%D8%A7%D9%84%D8%A5%D9%85%D8%A7%D8%B1%D8%A7%D8%AA&hl=ar&gl=KW&ceid=KW:ar"),
       ("فلسطين","https://news.google.com/rss/search?q=%D8%BA%D8%B2%D8%A9+OR+%D9%81%D9%84%D8%B3%D8%B7%D9%8A%D9%86&hl=ar&gl=KW&ceid=KW:ar"),
       ("عالم","https://news.google.com/rss/headlines/section/topic/WORLD?hl=ar&gl=KW&ceid=KW:ar"),
       # مكتبُ الذكاءِ الاصطناعيّ — قسمٌ مستقلٌّ: أخبارُ المختبراتِ من منابعِها مباشرةً
       ("ذكاء اصطناعي","https://news.google.com/rss/search?q=%D8%A7%D9%84%D8%B0%D9%83%D8%A7%D8%A1+%D8%A7%D9%84%D8%A7%D8%B5%D8%B7%D9%86%D8%A7%D8%B9%D9%8A&hl=ar&gl=KW&ceid=KW:ar"),
       ("ذكاء اصطناعي","https://news.google.com/rss/search?q=%22%D9%86%D9%85%D9%88%D8%B0%D8%AC+%D9%85%D9%81%D8%AA%D9%88%D8%AD+%D8%A7%D9%84%D9%85%D8%B5%D8%AF%D8%B1%22+OR+%22%D8%A5%D8%B5%D8%AF%D8%A7%D8%B1+%D9%86%D9%85%D9%88%D8%B0%D8%AC%22&hl=ar&ceid=KW:ar"),
       ("ذكاء اصطناعي","https://huggingface.co/blog/feed.xml"),
       ("ذكاء اصطناعي","https://openai.com/blog/rss.xml"),
       ("ذكاء اصطناعي","https://deepmind.google/blog/rss.xml"),
       ("ذكاء اصطناعي","https://blog.google/technology/ai/rss/"),
       ("تقنية","https://news.google.com/rss/search?q=%D8%AA%D9%82%D9%86%D9%8A%D8%A9+OR+%D8%AA%D9%83%D9%86%D9%88%D9%84%D9%88%D8%AC%D9%8A%D8%A7&hl=ar&gl=KW&ceid=KW:ar"),
       ("اقتصاد","https://news.google.com/rss/headlines/section/topic/BUSINESS?hl=ar&gl=KW&ceid=KW:ar"),
       ("إيران","https://feeds.bbci.co.uk/persian/rss.xml"),
       ("إيران","https://www.iranintl.com/feed"),
       # مصادرُ مباشرةٌ موثوقة بخدمةٍ عربيّة — تنويعٌ يعزّزُ المصداقية دون عناوينَ أجنبية
       ("عالم","https://feeds.bbci.co.uk/arabic/rss.xml"),
       ("عالم","https://www.france24.com/ar/rss"),
       # منافذُ عربيّةٌ كبرى مباشرة — رواببُ مقالاتٍ حقيقيّةٌ بصورِها (لا وسيطَ غوغل)
       ("عالم","https://www.aljazeera.net/aljazeerarss"),
       ("الخليج","https://www.skynewsarabia.com/web/rss"),
       ("عالم","https://arabic.cnn.com/rss"),
       ("الخليج","https://aawsat.com/feed"),
       ("عالم","https://www.independentarabia.com/rss.xml"),
       # تعميقُ تغطيةِ الخليجِ عبر «أخبار غوغل» (تُصنَّف بدرجةِ المنفذِ الراوي نفسِه)
       ("الخليج","https://news.google.com/rss/search?q=%D9%82%D8%B7%D8%B1%20OR%20%D8%A7%D9%84%D8%A8%D8%AD%D8%B1%D9%8A%D9%86%20OR%20%D8%B3%D9%84%D8%B7%D9%86%D8%A9%20%D8%B9%D9%85%D8%A7%D9%86&hl=ar&gl=KW&ceid=KW:ar"),
       ("الخليج","https://news.google.com/rss/search?q=%D8%A7%D9%84%D9%83%D9%88%D9%8A%D8%AA%20%28%D9%85%D8%AC%D9%84%D8%B3%20%D8%A7%D9%84%D9%88%D8%B2%D8%B1%D8%A7%D8%A1%20OR%20%D9%88%D8%B2%D8%A7%D8%B1%D8%A9%20OR%20%D8%A7%D9%84%D8%AF%D9%8A%D9%88%D8%A7%D9%86%20%D8%A7%D9%84%D8%A3%D9%85%D9%8A%D8%B1%D9%8A%20OR%20%D8%A5%D8%B9%D8%B5%D8%A7%D8%B1%20OR%20%D8%B7%D9%88%D8%A7%D8%B1%D8%A6%29&hl=ar&gl=KW&ceid=KW:ar")]

# مصادر إيران: الاسم المعتمد وهوية الجهة — تُعرض للقارئ صراحةً
EN_SRC={
 "huggingface.co":("هَغِنغ فيس","منصّة النماذج المفتوحة"),
 "openai.com":("أوبن إيه آي","مختبر أبحاث"),
 "deepmind.google":("ديب مايند","مختبر أبحاث — غوغل"),
 "blog.google":("مدونة غوغل","شركة"),
}
def en_meta(url):
    for k,v in EN_SRC.items():
        if k in url: return v
    return (None,None)

FA_SRC={
 "feeds.bbci.co.uk":("بي بي سي فارسي","هيئة بث بريطانية عامة"),
 "iranintl.com":("إيران إنترناشونال","قناة فارسية مقرّها لندن"),
}
def fa_meta(url):
    for k,v in FA_SRC.items():
        if k in url: return v
    return ("مصدر فارسي","غير محدد")

# مصادرُ مباشرةٌ موثوقة (عربيّةٌ ودوليّة) — تنويعٌ يعزّزُ المصداقيّة، بهويّةٍ معروضةٍ للقارئ.
# مفاتيحُها أكثرُ تخصيصًا من مفاتيحِ بي بي سي الفارسيّة فلا تتعارض.
DIRECT_SRC={
 "bbci.co.uk/arabic":("بي بي سي عربي","هيئة بث بريطانية عامة","حسن"),
 "france24.com/ar":("فرانس ٢٤ عربي","قناة دولية فرنسية عامة","حسن"),
 "aljazeera.net":("الجزيرة نت","شبكة إخبارية قطرية","حسن"),
 "skynewsarabia.com":("سكاي نيوز عربية","قناة إخبارية إماراتية بريطانية","حسن"),
 "arabic.cnn.com":("CNN بالعربية","شبكة إخبارية أمريكية","حسن"),
 "aawsat.com":("الشرق الأوسط","صحيفة عربية دولية","حسن"),
 "independentarabia.com":("اندبندنت عربية","نسخة عربية من الإندبندنت البريطانية","حسن"),
}
def direct_meta(url):
    for k,v in DIRECT_SRC.items():
        if k in url: return v
    return (None,None,None)

# ═══════════ طبقة الوكلاء — سجلٌّ ومراقبةٌ حيّة ═══════════
AGENTS_F=f"{OUT}/agents.json"
AGENTS=[
 ("hurr","الوكيلُ الحرّ","🆓","يجلبُ من مصادرَ مجّانيّةٍ بلا مفاتيح — RSS رسميّ عبر أخبار غوغل"),
 ("rasid","الرَّاصِد","🛰️","يرصد المصادر الحيّة ويجمع الحصيلة والعاجل"),
 ("mutabiq","المُطابِق","🔍","يقابل أرقام الحصيلة بمصادر مستقلة"),
 ("manba","المَنبع","📡","ينقل البيانات الرسمية عن الجهات مباشرة"),
 ("munabbih","المُنبِّه","⚠️","يجمع تحذيرات الجهات وتوجيهاتها للمواطن"),
 ("multaqit","المُلتَقِط","🔍","يلتقط الادعاءات المنتشرة قبل أن تُنشر — سند تحت المجهر"),
 ("fahis","الفاحِص","🔗","يفتح الرابط بنفسه ويتأكّد أنه حيّ ويحتوي الادعاء"),
 ("mukharrij","المُخرِّج","📑","يبحث ويراجع المواقع ويُثبت المصدر ويحكم على الشائعة"),
 ("munaqqih","المُنقِّح","🔁","يراجعُ الشائعاتِ كلَّ دورة: يطوي القديمَ ويعيدُ الفحصَ ويُثبتُ قائلَها"),
 ("miqyas","المِقياس","🌡️","يحسبُ مؤشّرَ عدم الاستقرار الإقليميّ حسابًا شفّافًا من كثافة المواد المُسنَدة"),
 ("shahid","الشاهدُ الميدانيّ","🛰️","يرصدُ إشاراتٍ ميدانيّةً مفتوحةً (زلازل/طيران/حرائق) وينسبُها لمصدرِها ووقتِها — بياناتٌ لا أحكام"),
 ("mustaqsi","المُستَقصي","🎯","ينقل أعداد الذخائر عن وزارات الدفاع مباشرة"),
 ("turjuman","التَّرْجُمَان","🗣️","ينقل الخبر الفارسي إلى العربية ترجمةً أمينة"),
 ("mudaqqiq","المُدقِّق","⚖️","يراجع المواد ويستبعد ما لا يصلح للنشر"),
 ("musannif","المُصنِّف","🧬","يطوّر قواعد الفرز بعد كل جولة"),
 ("mustaqri","المُستقرِئ","🔮","يستقرئ ما قد يقع من السوابق والتصريحات"),
 ("murtajil","المُحلِّل","🎤","يصوغ قراءة الساعة ويؤدّيها صوتًا"),
 ("mudawwin","المُدوِّن","🖋️","يكتبُ عمودَ الجريدة اليوميّ من أخبار اليوم المُسنَدة"),
 ("rawi","الرَّاوِي","🎙️","يؤدّي النشرة اليومية بصوت المذيع"),
 ("mawj","المَوّاج","🌊","يتتبّعُ موجاتِ الأخبارِ المُسنَدةَ ويُوكِّلُ وكيلًا فرعيًّا لكلِّ موجةٍ حيّة"),
 ("warraq","الورّاق","📚","باحثُ الأوراق: ينقلُ أحدثَ أوراقِ الذكاءِ الاصطناعيّ من منابعِها (arXiv وHugging Face) بملخّصٍ عربيٍّ مُسنَدٍ لرابطِ الورقة"),
]
# أسماءٌ وأدوارٌ إنجليزيّةٌ للوكلاءِ الثابتين — كي تُعرَضَ نسخةُ EN سليمةً في الواجهة
# (الوكلاءُ الديناميكيّون يحملون name_en/role_en في ملفّهم). المفتاحُ = مُعرِّفُ الوكيل.
AGENTS_EN={
 "hurr":("Al-Hurr","Free agent — keyless public RSS via Google News"),
 "rasid":("Al-Rasid","Watches live sources; gathers tallies and breaking"),
 "mutabiq":("Al-Mutabiq","Cross-checks figures against independent sources"),
 "manba":("Al-Manba","Relays official data straight from the authorities"),
 "munabbih":("Al-Munabbih","Collects official warnings and citizen directives"),
 "multaqit":("Al-Multaqit","Catches spreading claims before they publish"),
 "fahis":("Al-Fahis","Opens the link itself; confirms it's live and holds the claim"),
 "mukharrij":("Al-Mukharrij","Pins the documented source and rules on the rumor"),
 "munaqqih":("Al-Munaqqih","Reviews rumors each cycle; retires stale, re-checks, names the source"),
 "miqyas":("Al-Miqyas","Computes the regional instability index transparently from verified density"),
 "shahid":("Al-Shahid","Watches open field signals (quakes/flights/fires), attributed to source & time"),
 "mustaqsi":("Al-Mustaqsi","Relays munitions counts straight from defense ministries"),
 "turjuman":("Al-Turjuman","Renders Persian news into faithful Arabic"),
 "mudaqqiq":("Al-Mudaqqiq","Reviews material and drops what isn't fit to publish"),
 "musannif":("Al-Musannif","Evolves the sorting rules after each round"),
 "mustaqri":("Al-Mustaqri","Forecasts what may come from precedent and statements"),
 "murtajil":("Al-Murtajil","Frames the hour's read and voices it"),
 "mudawwin":("Al-Mudawwin","Writes the daily newspaper column from verified news"),
 "rawi":("Al-Rawi","Delivers the daily bulletin in the anchor's voice"),
 "mawj":("Al-Mawwaj","Tracks verified news waves; delegates a sub-agent to each live wave"),
 "warraq":("Al-Warraq","Papers researcher: relays the latest AI papers from arXiv & Hugging Face with sourced Arabic digests"),
}
_LOG={}
def _load_log():
    try: return {a["id"]:a for a in json.load(open(AGENTS_F)).get("agents",[])}
    except Exception: return {}
_PREV=_load_log()

def _load_control():
    """لوحة التحكّم: paused_agents + سقف إنفاق اختياري من control.json."""
    for path in (f"{OUT}/control.json", "daily/control.json"):
        try:
            return json.load(open(path))
        except Exception:
            pass
    return {}

CONTROL=_load_control()
PAUSED=set(CONTROL.get("paused_agents") or [])
if CONTROL.get("pipeline_daily_budget_usd") is not None:
    try:
        os.environ.setdefault("DAILY_BUDGET_USD", str(float(CONTROL["pipeline_daily_budget_usd"])))
    except Exception:
        pass
if CONTROL.get("paid_kill_switch"):
    print("🛑 paid_kill_switch من لوحة التحكّم — النداءات المدفوعة تُقيَّد حيث يُحترَم السقف")

def agent(aid):
    """يغلّف الوكيل: يقيس الزمن، يلتقط الأعطال، ويسجّل الحالة."""
    def deco(fn):
        def wrap(*a,**k):
            if aid in PAUSED:
                mark(aid,"skip","متوقف من لوحة التحكّم")
                print(f"⏸️ {aid}: متوقف من لوحة التحكّم")
                return {"skipped":1,"why":"متوقف من لوحة التحكّم"}
            t0=time.time(); st="ok"; note=""
            try:
                r=fn(*a,**k)
                # الوكيلُ الذي يبتلعُ استثناءَه داخليًّا يُبلِّغُ عنه بـ{"failed":1}
                # — بغيرِ هذا لا يرى المُزيِّنُ إلّا الاستثناءَ غيرَ الملتقَط،
                # فتُنشَرُ حالةُ «سليم» لوكيلٍ معطَّل (سببُ كذبةِ 19/19).
                if isinstance(r,dict) and r.get("failed"):
                    st="fail"; note=str(r.get("why",""))[:110]
                elif isinstance(r,dict) and r.get("skipped"): st="skip"; note=r.get("why","")
                return r
            except Exception as e:
                st="fail"; note=str(e)[:110]; print(f"⚠️ {aid}: {note}"); return None
            finally:
                _LOG[aid]={"ms":int((time.time()-t0)*1000),"status":st,"note":note,
                    "at":datetime.now(timezone.utc).isoformat(timespec="minutes")}
        return wrap
    return deco

def mark(aid,status="ok",note=""):
    _LOG[aid]={"ms":_LOG.get(aid,{}).get("ms",0),"status":status,"note":note,
        "at":datetime.now(timezone.utc).isoformat(timespec="minutes")}

# نافذةُ طزاجةِ الخلاصةِ الإخباريّة: مادّةٌ أقدمُ منها لا تُنشَرُ بوصفِها خبرًا.
# الدرس: كانت الخلاصةُ الحيّةُ تحملُ ١٨ مادّةً أقدمَ من أسبوع، أقدمُها ٨١٥ يومًا
# («OpenAI تُعلن نموذجًا جديدًا») معروضةً بدرجةِ «حسن» كأنّها خبرُ اليوم —
# لأنّ مسارَ الإدخالِ كان يقرأ pubDate ولا يرفضُ به شيئًا قطّ.
FRESH_MAX_H=float(os.environ.get("FRESH_MAX_H","72"))
_STALE_DROP=[0]          # عدّادُ ما أُسقِط قِدَمًا هذه الدورة (يُطبَعُ في السجلّ)
def _too_old(iso, max_h=None):
    """True إن كان الختمُ الزمنيُّ أقدمَ من النافذة. بلا ختمٍ → False (لا نُسقِطُ
    ما لا نملكُ إثباتَ قِدَمِه، لكنّه يُمنَعُ من الصدارةِ لاحقًا)."""
    if not iso: return False
    a=_age_h(iso)
    return a is not None and a>(FRESH_MAX_H if max_h is None else max_h)

def _age_h(iso):
    """عمرُ ختمٍ زمنيٍّ بالساعات، أو None إن تعذّرت القراءة."""
    if not iso: return None
    try:
        t=datetime.fromisoformat(str(iso).replace("Z","+00:00"))
        if t.tzinfo is None: t=t.replace(tzinfo=timezone.utc)
        return (datetime.now(timezone.utc)-t).total_seconds()/3600.0
    except Exception: return None

# بعد هذه المهلةِ (ساعات) يُعدُّ الوكيلُ الذي لم يعملْ «بائتًا» لا «سليمًا».
# القيَمُ أوسعُ من نوبةِ كلِّ وكيلٍ كي لا يُوسَمَ بائتًا وهو منتظِمٌ في دورته.
_STALE_DEFAULT_H=26
_STALE_AFTER_H={"hurr":3,"rasid":26,"mutabiq":26,"manba":26,"munabbih":26,
    "multaqit":26,"fahis":26,"mukharrij":26,"munaqqih":26,"miqyas":3,"shahid":3,
    "turjuman":26,"mudaqqiq":6,"musannif":26,"mustaqri":13,"murtajil":13,
    "mudawwin":30,"rawi":30,"mawj":3}


# ═══ الأرشيف: لقطة لكل جولة + فهرس ═══

# ═══ حزمة واحدة: طلبٌ واحدٌ بدل اثني عشر ═══

# ═══ النشرة الآلية: بثٌّ ذاتيٌّ لقناة تلغرام ═══
TG_TOKEN=os.environ.get("TELEGRAM_BOT_TOKEN","")
TG_CHAT=os.environ.get("TELEGRAM_CHANNEL","")

def tg_send(text,audio=None,silent=False):
    if not (TG_TOKEN and TG_CHAT): return False
    try:
        if audio and os.path.exists(audio):
            import mimetypes,uuid as _u
            bnd="----sanad"+_u.uuid4().hex
            parts=[]
            def fld(n,v):
                parts.append(f"--{bnd}\r\nContent-Disposition: form-data; name=\"{n}\"\r\n\r\n{v}\r\n".encode())
            fld("chat_id",TG_CHAT); fld("caption",text[:1000]); fld("parse_mode","HTML")
            fld("title","نشرة سَنَد"); fld("performer","سَنَد")
            parts.append(f"--{bnd}\r\nContent-Disposition: form-data; name=\"audio\"; filename=\"{os.path.basename(audio)}\"\r\nContent-Type: audio/mpeg\r\n\r\n".encode())
            parts.append(open(audio,"rb").read()); parts.append(f"\r\n--{bnd}--\r\n".encode())
            body=b"".join(parts)
            req=urllib.request.Request(f"https://api.telegram.org/bot{TG_TOKEN}/sendAudio",
                data=body,headers={"Content-Type":f"multipart/form-data; boundary={bnd}"})
        else:
            d=json.dumps({"chat_id":TG_CHAT,"text":text[:4000],"parse_mode":"HTML",
                "disable_web_page_preview":True,"disable_notification":silent}).encode()
            req=urllib.request.Request(f"https://api.telegram.org/bot{TG_TOKEN}/sendMessage",
                data=d,headers={"Content-Type":"application/json"})
        r=json.load(urllib.request.urlopen(req,timeout=90))
        return bool(r.get("ok"))
    except Exception as e:
        print(f"تلغرام تعذّر: {str(e)[:80]}"); return False

def broadcast_bulletin():
    """يبثّ نشرة اليوم صوتًا ونصًّا فور جاهزيتها."""
    try: m=json.load(open(f"{OUT}/latest.json"))
    except Exception: return
    try:
        st=json.load(open(f"{OUT}/tg.json"))
        if st.get("bulletin")==m.get("date"): return
    except Exception: st={}
    site="https://isnad.news"
    txt=(f"<b>🎙️ نشرة سَنَد — {m['date']}</b>\n\n"+m["script"][:2600]+
         f"\n\n<a href=\"{site}\">افتح المنصة ↗</a>")
    ap=f"{OUT}/{m.get('audio','')}" if m.get("audio") else None
    if tg_send(txt,audio=ap):
        st["bulletin"]=m["date"]
        json.dump(st,open(f"{OUT}/tg.json","w"),ensure_ascii=False)
        print("📣 بُثّت النشرة على القناة")

def _tg_state():
    try: return json.load(open(f"{OUT}/tg.json"))
    except Exception: return {}

def _tg_save(st):
    for k in ("news","alerts","official"):
        if isinstance(st.get(k),list): st[k]=st[k][-200:]
    json.dump(st,open(f"{OUT}/tg.json","w"),ensure_ascii=False,indent=1)

def _fp(s):
    """بصمة مستقرّة تمنع التكرار حتى لو تغيّرت الصياغة قليلًا."""
    import hashlib,re as _re
    t=_re.sub(r"[^\w\u0600-\u06FF]+"," ",str(s or "")).strip()[:120]
    return hashlib.md5(t.encode()).hexdigest()[:14]

SITE="https://isnad.news"

# طزاجةُ القناة: لا يُبثُّ على تلغرام إلا خبرُ *يومِ اليوم* بتوقيت الكويت (UTC+3).
# سببُ التشديد: طلبٌ صريح ألّا يُرسَل خبرُ الأمس (١٨) في اليوم التالي (١٩).
_KW=timezone(timedelta(hours=3))
_TG_GRACE_H=6   # سماحُ منتصفِ الليل: نسمحُ بخبرٍ طازجٍ جدًّا وإن حملَ تاريخَ أمسِ الكويت
def _today_kw(at):
    """صحيحٌ إن كان الخبرُ من يومِ الكويتِ نفسِه، أو طازجًا جدًّا (≤٦ س) عبرَ منتصفِ الليل —
    كي لا تصمتَ القناةُ بعد منتصفِ الليل ولا يُحجَبَ عاجلٌ عمرُه دقائقُ عبرَ حدِّ اليوم."""
    if not at: return False                      # بلا ختمٍ زمنيّ ⇒ لا نضمنُ حداثتَه
    try:
        t=datetime.fromisoformat(str(at).replace("Z","+00:00"))
        if t.tzinfo is None: t=t.replace(tzinfo=timezone.utc)
        now=datetime.now(timezone.utc)
        if t.astimezone(_KW).date()==now.astimezone(_KW).date(): return True   # خبرُ اليوم
        return 0 <= (now-t).total_seconds() <= _TG_GRACE_H*3600                 # أو طازجٌ جدًّا
    except Exception: return False

_AR_MON={"يناير":1,"فبراير":2,"مارس":3,"أبريل":4,"إبريل":4,"مايو":5,"يونيو":6,
         "يوليو":7,"أغسطس":8,"اغسطس":8,"سبتمبر":9,"أكتوبر":10,"اكتوبر":10,
         "نوفمبر":11,"ديسمبر":12}
def _stmt_stale(t):
    """صحيحٌ إن ذكرَ البيانُ تاريخًا صريحًا سابقًا لليومِ (بتوقيت الكويت) — فلا نبثُّه اليوم."""
    import re as _re
    m=_re.search(r"(\d{1,2})\s+([^\s0-9]+)\s+(\d{4})", str(t or ""))
    if not m: return False                       # بلا تاريخٍ صريح ⇒ لا نحكمُ بقِدَمِه
    mon=_AR_MON.get(m.group(2))
    if not mon: return False
    try:
        d=datetime(int(m.group(3)),mon,int(m.group(1)),tzinfo=_KW).date()
        return d < datetime.now(_KW).date()      # أيُّ تاريخٍ قبلَ اليوم = قديم
    except Exception: return False

def _ok_url(u):
    """رابطٌ صالحٌ للتحقّق: http/https فعليّ لا نصٌّ مخترَع."""
    u=str(u or "").strip()
    return u.startswith("http://") or u.startswith("https://")

# ألفاظُ الأحداثِ الصلبة: ادّعاؤها منسوبًا لجهةٍ يتطلّبُ مصدرًا يُتحقَّق منه، وإلّا أُسقط.
_HARD_EVENT=("ضرب","استهد","قصف","اعترض","اعتراض","إطلاق","أطلق","قتلى","قتيل","جرحى",
             "اقتحام","سقوط","أسقط","دمّر","دمر","تفجير","انفجار","غارة","صافرة")

def _stmt_old_days(t, days):
    """صحيحٌ إن حملَ البيانُ تاريخًا صريحًا (بسنةٍ أو دونها) أقدمَ من (days) يومًا — نُسقطُه
    من «من المَنبع» كي لا يبقى بيانٌ عمرُه أيامٌ ظاهرًا كأنّه رسميٌّ راهن. «اليوم/أمس» يبقى."""
    import re as _re
    today=datetime.now(_KW).date()
    # نمسحُ كلَّ «رقم + كلمة [+ سنة]» ولا نحكمُ إلا على ما كلمتُه شهرٌ فعليّ،
    # كي لا يخدعَنا وقتٌ مثل «١٣:٠٠ غرينتش» فيحجبَ التاريخَ الحقيقيَّ «١٨ يوليو».
    for m in _re.finditer(r"(\d{1,2})\s+([^\s0-9]+)(?:\s+(\d{4}))?", str(t or "")):
        mon=_AR_MON.get(m.group(2))
        if not mon: continue
        try:
            yr=int(m.group(3)) if m.group(3) else today.year
            d=datetime(yr,mon,int(m.group(1)),tzinfo=_KW).date()
            if d>today: d=d.replace(year=d.year-1)   # لا تاريخَ مستقبليّ
            if (today-d).days > days: return True
        except Exception: continue
    return False

def broadcast_news():
    """يبثّ الأخبارَ الحصريّة فقط: عاجلٌ أو صحيحُ الإسناد — أخبارَ اليومِ ومرّةً واحدة أبدًا."""
    try: d=json.load(open(f"{OUT}/news.json"))
    except Exception: return
    st=_tg_state(); seen=set(st.get("news",[]))
    pool=[]
    for cat,lst in (d.get("cats") or {}).items():
        for it in lst:
            if not _today_kw(it.get("at")): continue    # خبرُ *يومِ اليوم* فقط (توقيت الكويت) — لا خبرَ أمس
            urgent = cat=="عاجل"
            strong = it.get("grade")=="صحيح"
            official= (it.get("score") or 0)>=6
            if urgent or strong or official:
                it=dict(it); it["_cat"]=cat
                it["_pri"]= 0 if urgent else (1 if strong else 2)
                pool.append(it)
    pool.sort(key=lambda x:(x["_pri"], -(x.get("score") or 0)))
    sent=0
    for it in pool:
        f=_fp(it.get("head"))
        if f in seen: continue
        if sent>=3: break                       # سقف يمنع الإغراق
        g=it.get("grade","")
        head = "🔴 عاجل" if it["_cat"]=="عاجل" else ("✅ خبرٌ صحيحُ الإسناد" if g=="صحيح" else "📌 خبرٌ قويُّ الإسناد")
        t=(f"{head}\n\n<b>{it.get('head','')}</b>\n\n"
           f"📡 {it.get('src','')}"+(f" · {it.get('via')}" if it.get('via') else "")+"\n"
           f"⚖️ الإسناد: {g} · {it.get('score','—')}/7")
        if it.get("at"):
            try: t+=f"\n🕐 {datetime.fromisoformat(it['at']).strftime('%H:%M')}"
            except Exception: pass
        if it.get("link"): t+=f"\n\n<a href=\"{it['link']}\">المصدر ↗</a>"
        t+=f" · <a href=\"{SITE}\">سَنَد</a>"
        if tg_send(t): seen.add(f); sent+=1
    if sent:
        st["news"]=list(seen); _tg_save(st)
        print(f"📣 بُثّ {sent} خبرًا حصريًا")

def broadcast_official():
    """يبثّ بياناتِ الجهاتِ الرسميّة والعسكريّة فورَ وصولها — CENTCOM ووزاراتِ الدفاع."""
    try: o=json.load(open(f"{OUT}/official.json"))
    except Exception: return
    st=_tg_state(); seen=set(st.get("official",[]))
    MIL=("CENTCOM","المركزية","الدفاع","الأركان","القوات المسلحة","الجيش",
         "الداخلية","الدفاع المدني","خلية الإعلام","البنتاغون")
    sent=0
    for x in (o.get("src") or []):
        ent=str(x.get("e","")); post=str(x.get("p",""))
        if not post: continue
        if not any(m in ent for m in MIL): continue     # عسكريٌّ أو أمنيٌّ فقط
        if _stmt_stale(x.get("t")): continue             # لا نبثُّ بيانًا قديمًا كأنّه فوريّ
        f=_fp(ent+post)
        if f in seen: continue
        if sent>=4: break
        t=(f"🎖️ <b>بيانٌ رسميّ — فورَ صدوره</b>\n\n"
           f"{x.get('f','')} <b>{ent}</b>"+(f" {x.get('h')}" if x.get("h") else "")+"\n\n"
           f"{post}\n")
        if x.get("t"): t+=f"\n🕐 {x['t']}"
        if x.get("u"): t+=f"\n<a href=\"{x['u']}\">البيان ↗</a>"
        t+=f" · <a href=\"{SITE}\">سَنَد</a>"
        if tg_send(t): seen.add(f); sent+=1
    if sent:
        st["official"]=list(seen); _tg_save(st)
        print(f"📣 بُثّ {sent} بيانًا رسميًا")

def broadcast_alerts():
    """يبثّ التحذيراتِ الرسميّةَ الجديدةَ فقط — بلا تكرار."""
    try: al=json.load(open(ALERTS))
    except Exception: return
    st=_tg_state(); seen=set(st.get("alerts",[]))
    sent=0
    for x in (al.get("list") or []):
        f=_fp(str(x.get("body",""))+str(x.get("txt","")))
        if f in seen: continue
        if sent>=2: break
        rumor="شائعة" in (x.get("kind") or "")
        t=(f"{'🟡 تنبيهٌ من الشائعات' if rumor else '🔴 تحذيرٌ رسميّ'}\n\n"
           f"<b>{x.get('body','')}</b>\n\n{x.get('txt','')}\n")
        if x.get("act"): t+=f"\n<b>افعل:</b> {x['act']}\n"
        if x.get("u"):   t+=f"\n<a href=\"{x['u']}\">البيان ↗</a>"
        t+=f"\n\n<a href=\"{SITE}\">سَنَد</a>"
        if tg_send(t): seen.add(f); sent+=1
    if sent:
        st["alerts"]=list(seen); _tg_save(st)
        print(f"📣 بُثّ {sent} تحذيرًا جديدًا")

# ═══ تعليقات الوكلاء اليومية — قوالب حتمية بلا أي استدعاء API ═══
# تُبنى مرّةً في اليوم من البيانات الموجودة فقط (أخبار / استقراء / تطوّر).
_CMT_LINES={
  "mustaqri":[
    ("أضع هذا في سيناريو اليوم وأراقب المؤشّر.", "Parking this in today’s scenario — watching the indicator."),
    ("يتوافق مع الإشارة الأرجح في الاستقراء.", "Lines up with the leading forecast signal."),
    ("قراءةٌ احتمالية — لا يقين، لكن الاتجاه واضح.", "Probabilistic read — not certain, but the direction is clear."),
  ],
  "murtajil":[
    ("سأنسُجه في قراءة الساعة إن بقي في المقدّمة.", "I’ll weave this into the hour’s reading if it stays on top."),
    ("نبرة المشهد هنا تستحق جملةً في الخلاصة.", "This tone earns a line in the brief."),
  ],
  "mudaqqiq":[
    ("مرّ على المراجعة — الدرجة ظاهرة للقارئ.", "Reviewed — the grade is visible to the reader."),
    ("أبقيته لأنّ إسناده يحتمل العرض.", "Kept it: the chain can stand public view."),
    ("خفّضتُ الثقة حيث لزم — الشفافية أولًا.", "Downgraded where needed — transparency first."),
  ],
  "musannif":[
    ("تعلّمنا من دورة اليوم: فرزٌ أدقّ لمثل هذا.", "Learned this cycle: sharper sorting for items like this."),
    ("سيُحسّن توجيه المكاتب في الدورة القادمة.", "Will improve desk routing next cycle."),
  ],
  "rasid":[
    ("التقطتُه حيًّا — المصدر يتحدّث الآن.", "Caught it live — the source is speaking now."),
    ("يتحرّك العاجل من هنا.", "The break is moving from here."),
  ],
  "hurr":[
    ("من مصدرٍ مفتوحٍ ظاهر — بلا مفاتيح.", "From an open visible source — no keys needed."),
    ("أضفتُه إلى حصيلة الرصد المجّانية.", "Added to the free open-source intake."),
  ],
  "manba":[
    ("إن وُجد بيانٌ رسميّ سأرفقه من المَنبع.", "If an official release lands, I’ll attach it from the wire."),
    ("الرسميّ يسبق التفسير.", "The official line comes before interpretation."),
  ],
  "miqyas":[
    ("يرفع حرارة الخريطة في هذا المحور.", "Raises the heat map on this axis."),
    ("مؤشّر التوتّر هنا لافت اليوم.", "Tension index is notable here today."),
  ],
  "turjuman":[
    ("نقلٌ أمين عن الفارسية إن لزم.", "Faithful from Persian where needed."),
    ("أتحقّق من الصياغة قبل العرض.", "Checking the wording before it shows."),
  ],
  "fahis":[
    ("الرابط حيّ — يمكن فحصه من تحقّق.", "Link is live — Verify can open it."),
    ("لا حكم بلا فتح الصفحة.", "No verdict without opening the page."),
  ],
  "rawi":[
    ("إن ثبت في المقدّمة يدخل النشرة.", "If it holds the lead, it enters the bulletin."),
    ("جملةٌ قصيرة تكفي المستمع.", "A short line is enough for the listener."),
  ],
  "mudawwin":[
    ("قد يفتح باب العمود إن اتّسق مع الفكرة الناظمة.", "May open the column if it fits the through-line."),
  ],
  "multaqit":[
    ("أفرّق بين ادّعاءٍ متداولٍ وخبرٍ مُسنَد.", "Separating a circulating claim from a graded story."),
  ],
  "shahid":[
    ("إشارةٌ ميدانية مفتوحة — بلا تهويل.", "An open field signal — no hype."),
  ],
  "mutabiq":[
    ("الأرقام تُراجع قبل أن تُعرض.", "Figures get checked before display."),
  ],
  "munabbih":[
    ("إن تحوّل إلى تحذيرٍ للمواطن سأرفعه.", "If it becomes a public warning, I’ll surface it."),
  ],
  "mukharrij":[
    ("أرجع الادّعاء إلى أصله إن لزم.", "Tracing the claim to its origin if needed."),
  ],
  "munaqqih":[
    ("أُبقي الملفّ نظيفًا من التكرار.", "Keeping the file clear of duplicates."),
  ],
  "mustaqsi":[
    ("لا أنشر رقمًا عسكريًّا غير مُتحقَّق.", "No unverified military figures."),
  ],
}

def _cmt_day():
    # يوم الكويت (UTC+3) — تعليقات مرّة واحدة يوميًّا
    return (datetime.now(timezone.utc)+timedelta(hours=3)).date().isoformat()

def _cmt_hash(s):
    return int(hashlib.sha256(str(s).encode("utf-8")).hexdigest()[:12],16)

def _cmt_pid(it):
    return hashlib.sha1(((it.get("link") or "")+"|"+(it.get("head") or "")).encode("utf-8")).hexdigest()[:16]

def social_comments():
    """تعليقات متبادلة بين الوكلاء — قوالب فقط، صفر كلفة API، مرّة في اليوم."""
    path=f"{OUT}/comments.json"
    day=_cmt_day()
    try:
        old=json.load(open(path))
        if old.get("date")==day and old.get("threads") and not os.environ.get("FORCE_COMMENTS"):
            print(f"💬 تعليقات اليوم جاهزة ({len(old.get('threads') or [])} خيطًا) — بلا API")
            return old
    except Exception:
        old=None

    # أسماء/أيقونات من سجلّ الوكلاء إن وُجد
    meta={}
    try:
        for a in (json.load(open(f"{OUT}/agents.json")).get("agents") or []):
            meta[a["id"]]={"name":a.get("name",a["id"]),"icon":a.get("icon","•")}
    except Exception:
        pass
    for aid,_,ic,_role in (AGENTS if "AGENTS" in globals() else []):
        meta.setdefault(aid,{"name":aid,"icon":ic})

    # منشورات اليوم من الأخبار المحلّية
    feed=[]
    try:
        n=json.load(open(f"{OUT}/news.json"))
        for cat,lst in (n.get("cats") or {}).items():
            for it in (lst or []):
                feed.append({**it,"cat":cat})
    except Exception:
        feed=list(globals().get("items") or [])
    feed=sorted(feed,key=lambda x:x.get("at") or "",reverse=True)[:18]

    # وكلاء يعلّقون (يستثنى صاحب المكتب لاحقًا بالهاش)
    roster=[a for a in _CMT_LINES.keys() if a in meta] or list(_CMT_LINES.keys())
    threads=[]
    for i,it in enumerate(feed):
        pid=_cmt_pid(it)
        h=_cmt_hash(day+"|"+pid)
        # 2–3 معلّقين مختلفين كل يوم لنفس المنشور
        n_c=2+(h%2)
        picks=[]
        for k in range(n_c*4):
            aid=roster[(h+k*7+i*3)%len(roster)]
            if aid in picks: continue
            picks.append(aid)
            if len(picks)>=n_c: break
        comments=[]
        for j,aid in enumerate(picks):
            lines=_CMT_LINES.get(aid) or _CMT_LINES["rasid"]
            ar,en=lines[(h>>((j+1)*5))%len(lines)]
            # لمسة خفيفة من العنوان بلا توليد لغوي مدفوع
            snip=clean(it.get("head") or "")[:42]
            if snip and (h+j)%3==0:
                ar=ar+" · «"+snip+("…" if len(clean(it.get("head") or ""))>42 else "")+"»"
                he_snip=clean(it.get("he") or "")[:42]
                if he_snip:
                    en=en+" · “"+he_snip+("…" if len(clean(it.get("he") or ""))>42 else "")+"”"
            m=meta.get(aid,{"name":aid,"icon":"•"})
            comments.append({
                "by":aid,"name":m["name"],"icon":m.get("icon","•"),
                "text":ar,"text_en":en,
                "at":day+"T"+f"{(8+j)%24:02d}:{(15*j)%60:02d}+03:00",
            })
        threads.append({
            "pid":pid,
            "head":it.get("head") or "",
            "he":it.get("he") or "",
            "link":it.get("link") or "",
            "src":it.get("src") or "",
            "grade":it.get("grade") or "",
            "cat":it.get("cat") or "",
            "comments":comments,
        })

    # خيط استقراء: الوكلاء يردّون على المستقرئ مرّة في اليوم
    try:
        f=json.load(open(f"{OUT}/forecast.json"))
        top=sorted(f.get("scenarios") or [],key=lambda x:-(x.get("p") or 0))
        if top:
            s=top[0]; pid="fc-"+_cmt_hash(day+"|"+str(s.get("s","")))[:12]
            replies=[]
            for j,aid in enumerate(["miqyas","mudaqqiq","rawi","manba"]):
                lines=_CMT_LINES.get(aid) or _CMT_LINES["rasid"]
                ar,en=lines[_cmt_hash(day+"|fc|"+aid)%len(lines)]
                m=meta.get(aid,{"name":aid,"icon":"•"})
                replies.append({"by":aid,"name":m["name"],"icon":m.get("icon","•"),
                    "text":ar,"text_en":en,"at":day+f"T{10+j:02d}:00+03:00"})
            threads.insert(0,{
                "pid":pid,"kind":"forecast",
                "head":s.get("s") or "","he":"","link":"","src":"المُستقرِئ",
                "grade":"","cat":"استقراء","pct":s.get("p"),
                "owner":"mustaqri","comments":replies,
            })
    except Exception:
        pass

    out={"date":day,"updated":datetime.now(timezone.utc).isoformat(timespec="minutes"),
         "cost":0,"api":"none","engine":"templates",
         "n":sum(len(t.get("comments") or []) for t in threads),"threads":threads}
    json.dump(out,open(path,"w"),ensure_ascii=False,indent=1)
    print(f"💬 تعليقات الوكلاء: {out['n']} تعليقًا على {len(threads)} منشورًا · صفر API · يوم {day}")
    return out

def _load_daily(name, default=None):
    try: return json.load(open(f"{OUT}/{name}.json"))
    except Exception: return default if default is not None else {}

def _news_feed():
    feed=[]
    n=_load_daily("news", {})
    for cat,lst in (n.get("cats") or {}).items():
        for it in (lst or []):
            feed.append({**it,"cat":cat})
    if not feed:
        for it in (globals().get("items") or []):
            feed.append(it)
    return sorted(feed, key=lambda x:x.get("at") or "", reverse=True)

def _auto_news_posts(items, who_ar, who_en, cap=24):
    out=[]
    for it in items[:cap]:
        head=it.get("head") or ""
        he=it.get("he") or head
        src=it.get("src") or ""
        out.append({
            "kind":"news","auto":True,
            "title":head,"title_en":he,
            "caption":f"{who_ar} · رصد آلي من {src or 'مصدر'}. {head}",
            "caption_en":f"{who_en} · Automated spot via {src or 'source'}. {he}",
            "link":it.get("link") or "","src":src,"grade":it.get("grade") or "",
            "score":it.get("score"),"isnad":it.get("isnad"),
            "img":it.get("img") or "","at":it.get("at") or "",
            "head":head,"he":he,"fa":bool(it.get("fa")),
        })
    return out

def _shard_items(seed, items, n=12):
    """حصّة يوميّة ثابتة لكل وكيل — حتى لا يتكرّر نفس الشريط عند الجميع."""
    lst=list(items or [])
    if not lst: return []
    take=min(n, len(lst))
    day=_cmt_day()
    h=_cmt_hash(f"{day}|{seed}")
    out=[]; used=set()
    k=0
    while len(out)<take and k<len(lst)*6:
        i=(h+k*13+len(str(seed))*5)%len(lst)
        k+=1
        if i in used: continue
        used.add(i); out.append(lst[i])
    for i,it in enumerate(lst):
        if len(out)>=take: break
        if i in used: continue
        used.add(i); out.append(it)
    return out

def _agent_news_pool(aid, feed):
    def blob(it):
        return " ".join(str(it.get(k) or "") for k in ("head","he","src","cat"))
    if aid=="turjuman": return [i for i in feed if i.get("fa")]
    if aid=="mudaqqiq": return [i for i in feed if i.get("grade") and i.get("isnad")]
    if aid=="rasid": return [i for i in feed if i.get("grade") or (i.get("score") is not None and i.get("score")>=4)]
    if aid=="multaqit": return [i for i in feed if (not i.get("grade")) or ("ضعيف" in str(i.get("grade") or "")) or (i.get("score") is not None and i.get("score")<=3)]
    if aid=="munabbih": return [i for i in feed if re.search(r"تحذير|عاجل|إنذار|إخلاء|alert|warning", blob(i), re.I)]
    if aid=="shahid": return [i for i in feed if re.search(r"زلزال|طيران|حرائق|ميدان|قصف|صاروخ|غارة|earthquake|fire|flight|strike", blob(i), re.I)]
    if aid=="mustaqsi": return [i for i in feed if re.search(r"ذخيرة|دفاع|صاروخ|مسيرة|وزارة الدفاع|military|missile|drone", blob(i), re.I)]
    if aid=="mutabiq": return [i for i in feed if re.search(r"\d+|قتيل|جريح|حصيلة|عدد|killed|wounded", blob(i), re.I)]
    if aid=="mukharrij": return [i for i in feed if i.get("link")]
    if aid=="munaqqih":
        seen=set(); out=[]
        for i in feed:
            k=(i.get("src") or "")+"|"+(i.get("head") or "")[:48]
            if k in seen: continue
            seen.add(k); out.append(i)
        return out
    if aid=="hurr": return [i for i in feed if not i.get("fa")]
    return list(feed)

def social_posts():
    """منشورات كل وكيل/مكتب — تُبنى آليًّا من مخرجات الدورة بلا أي استدعاء API إضافي."""
    path=f"{OUT}/posts.json"
    feed=_news_feed()
    agents_meta={a[0]:{"name":a[1],"icon":a[2],"en":a[0]} for a in AGENTS}
    try:
        for a in (_load_daily("agents",{}).get("agents") or []):
            agents_meta.setdefault(a["id"],{"name":a.get("name",a["id"]),"icon":a.get("icon","•"),"en":a["id"]})
    except Exception:
        pass

    desks={
        "noura":{"name":"الخليج","en":"Gulf","cats":{"الخليج"}},
        "samir":{"name":"فلسطين","en":"Palestine","cats":{"فلسطين"}},
        "laith":{"name":"المشرق","en":"Mashreq","cats":{"إيران"}},
        "huda":{"name":"العالم","en":"World","cats":{"عالم","اقتصاد","تقنية","ذكاء اصطناعي"}},
        "hakim":{"name":"مُسنَد","en":"Graded","cats":set()},
    }
    desk_posts={}
    for did,d in desks.items():
        if did=="hakim":
            items=[i for i in feed if i.get("grade") and i.get("isnad")]
        elif did=="laith":
            items=[i for i in feed if i.get("cat")=="إيران" or i.get("fa")]
        else:
            items=[i for i in feed if i.get("cat") in d["cats"]]
        desk_posts[did]={"auto":True,"posts":_auto_news_posts(_shard_items("desk|"+did, items, 12),d["name"],d["en"])}

    agent_posts={}
    # جامعون / رصد — حصص يوميّة متمايزة حسب الدور (لا نفس الشريط للجميع)
    for aid in ("hurr","rasid","multaqit","munabbih","shahid","mustaqsi","mutabiq","mukharrij","munaqqih","turjuman"):
        m=agents_meta.get(aid,{"name":aid,"en":aid})
        pool=_agent_news_pool(aid, feed)
        if len(pool)<5: pool=list(feed)
        who_en={"turjuman":"Al-Turjuman"}.get(aid, m.get("en",aid))
        agent_posts[aid]={"auto":True,"posts":_auto_news_posts(_shard_items(aid, pool, 12), m["name"], who_en)}
    graded=[i for i in feed if i.get("grade") and i.get("isnad")]

    # رسمي
    off=(_load_daily("official",{}).get("src") or [])[:24]
    m=agents_meta.get("manba",{"name":"المَنبع","en":"Manba"})
    agent_posts["manba"]={"auto":True,"posts":[{
        "kind":"official","auto":True,"oi":i,
        "title":x.get("p") or x.get("e") or "",
        "title_en":x.get("p") or x.get("e") or "",
        "caption":f"{m['name']} · من المَنبع — {x.get('e') or x.get('c') or 'جهة'}. {x.get('p') or ''}",
        "caption_en":f"Al-Manba · Official wire — {x.get('e') or x.get('c') or 'agency'}. {x.get('p') or ''}",
        "link":x.get("u") or "","src":x.get("e") or "","at":x.get("cap") or x.get("t") or "",
        "img":"","grade":"",
    } for i,x in enumerate(off)]}

    # استقراء
    f=_load_daily("forecast",{})
    sc=sorted(f.get("scenarios") or [], key=lambda x:-(x.get("p") or 0))
    sigs=(f.get("signals") or [])[:8]
    fc_posts=[]
    for s in sc:
        fc_posts.append({
            "kind":"scenario","auto":True,"pct":s.get("p") or 0,
            "title":s.get("s") or "","title_en":s.get("s") or "",
            "caption":f"المُستقرِئ · استقراء آلي {s.get('p') or 0}% — {s.get('s') or ''}{(' · راقب: '+s['watch']) if s.get('watch') else ''}",
            "caption_en":f"Al-Mustaqri · Auto forecast {s.get('p') or 0}% — {s.get('s') or ''}{(' · Watch: '+s['watch']) if s.get('watch') else ''}",
            "why":s.get("why") or "","watch":s.get("watch") or "","link":"","img":"","at":f.get("updated") or "",
        })
    for g in sigs:
        fc_posts.append({
            "kind":"signal","auto":True,
            "title":g.get("q") or "","title_en":g.get("q") or "",
            "caption":f"المُستقرِئ · إشارة — {g.get('q') or ''} · {g.get('who') or ''}",
            "caption_en":f"Al-Mustaqri · Signal — {g.get('q') or ''} · {g.get('who') or ''}",
            "link":g.get("u") or "","src":g.get("who") or "","img":"","at":f.get("updated") or "",
        })
    agent_posts["mustaqri"]={"auto":True,"posts":fc_posts}
    agent_posts["murtajil"]={"auto":True,"posts":list(fc_posts)}

    # تعلّم ذاتي
    runs=list((_load_daily("evolution",{}).get("runs") or []))[-12:]
    runs=list(reversed(runs))
    evo=[{
        "kind":"evo","auto":True,"title":f"v{r.get('v') or '—'}",
        "title_en":f"v{r.get('v') or '—'}",
        "caption":f"المُصنِّف · دورة آلية v{r.get('v') or '—'}: راجع {r.get('checked') or 0}، استبعد {r.get('removed') or 0}، خفّض {r.get('downgraded') or 0}.",
        "caption_en":f"Al-Musannif · Auto cycle v{r.get('v') or '—'}: checked {r.get('checked') or 0}, removed {r.get('removed') or 0}, downgraded {r.get('downgraded') or 0}.",
        "at":r.get("t") or "","link":"","img":"",
    } for r in runs]
    agent_posts["musannif"]={"auto":True,"posts":evo}
    agent_posts["mudaqqiq"]={"auto":True,"posts":(_auto_news_posts(_shard_items("mudaqqiq", graded, 12), "المُدقِّق", "Al-Mudaqqiq") + evo)[:18]}

    # حرارة
    countries=sorted((_load_daily("tension",{}).get("countries") or []), key=lambda c:-(c.get("score") or 0))[:12]
    agent_posts["miqyas"]={"auto":True,"posts":[{
        "kind":"tension","auto":True,"pct":c.get("score"),
        "title":c.get("name") or "","title_en":c.get("en") or c.get("name") or "",
        "caption":f"المِقياس · {c.get('name')} عند {c.get('score')} ({c.get('level') or ''})",
        "caption_en":f"Al-Miqyas · {c.get('en') or c.get('name')} at {c.get('score')} ({c.get('level') or ''})",
        "link":"","img":"","at":_load_daily("tension",{}).get("updated") or "",
    } for c in countries]}

    # نشرة / عمود / تحقّق
    an=_load_daily("analyst",{})
    tx=an.get("text") or ""
    agent_posts["rawi"]={"auto":True,"posts":([{
        "kind":"brief","auto":True,
        "title":"قراءة الساعة","title_en":"Hour’s reading",
        "caption":f"الرَّاوِي · نشرة آلية — {(tx[:280]+('…' if len(tx)>280 else '')) if tx else 'بانتظار النشرة'}",
        "caption_en":f"Al-Rawi · Automated bulletin — {(tx[:280]+('…' if len(tx)>280 else '')) if tx else 'Bulletin pending'}",
        "img":("analyst.jpg" if an.get("avatar") else ""),"link":"","at":an.get("updated") or "",
    }] if True else [])}
    agent_posts["mudawwin"]={"auto":True,"posts":[]}
    col=_load_daily("column",{})
    if col.get("text"):
        agent_posts["mudawwin"]={"auto":True,"posts":[{
            "kind":"column","auto":True,
            "title":col.get("head") or "عمود اليوم",
            "title_en":col.get("head_en") or col.get("head") or "Today’s column",
            "caption":f"المُدوِّن · عمود آلي — {clean(col.get('text'))[:280]}",
            "caption_en":f"Al-Mudawwin · Automated column — {clean(col.get('text_en') or col.get('text'))[:280]}",
            "link":"","img":"","at":col.get("updated") or col.get("date") or "",
            "src_n":col.get("src_n") or len(col.get("sources") or []),
        }]}
    agent_posts["fahis"]={"auto":True,"posts":[{
        "kind":"action","auto":True,
        "title":"افحص رابطًا","title_en":"Verify a link",
        "caption":"الفاحِص · جاهز آليًّا — الصق رابط خبر أو صورة أو فيديو.",
        "caption_en":"Al-Fahis · Always on — paste a news, image, or video link.",
        "link":"","img":"","at":datetime.now(timezone.utc).isoformat(timespec="minutes"),
    }]}

    total=sum(len(v.get("posts") or []) for v in list(agent_posts.values())+list(desk_posts.values()))
    out={
        "updated":datetime.now(timezone.utc).isoformat(timespec="minutes"),
        "automated":True,"api":"none","cost":0,
        "engine":"pipeline-outputs","n":total,
        "note":"كل المنشورات تُبنى من مخرجات الوكلاء الآليين — بلا توليد مدفوع إضافي",
        "agents":agent_posts,"desks":desk_posts,
    }
    json.dump(out,open(path,"w"),ensure_ascii=False,indent=1)
    print(f"📸 منشورات آلية: {total} منشورًا عبر {len(agent_posts)} وكيلًا + {len(desk_posts)} مكتبًا · صفر API إضافي")
    return out

# ═══ الحِراسة: حارسُ الصحّة — هل ما نَنشرُه حيٌّ فعلًا؟ ═══
# الدرسُ الذي فرضَ وجودَها: بقيَ قسمُ «تحذيراتٌ رسمية» فارغًا ٦ أيّامٍ كاملة
# بينما كلُّ شيءٍ يقولُ «سليم» — التشغيلُ ناجح، والوكيلُ ok، واللوحةُ ١٩/١٩.
# لأنّ كلَّ ما كنّا نقيسُه هو «هل جرى الكودُ بلا استثناء؟» لا «هل خرجَ منه شيءٌ
# طازج؟». الحِراسةُ تقيسُ **النتيجة**: عُمرَ كلِّ ملفٍّ وعددَ عناصرِه.
# الحالات: fresh (حيّ) · stale (بائت) · empty (فارغ) · dead (ميّت/مفقود).
HEALTH_F=f"{OUT}/health.json"
#            المفتاح        (أقصى عُمرٍ بالساعات, أدنى عدد, مسارُ العناصر, الوكيلُ المالك)
_HEALTH_SPEC={
 "news":     (3,   10, "cats",   "hurr"),
 "official": (26,  1,  "src",    "manba"),
 "alerts":   (26,  0,  "list",   "munabbih"),
 "rumors":   (26,  0,  "items",  "munaqqih"),
 "tension":  (3,   1,  "countries","miqyas"),
 "forecast": (26,  0,  "scenarios","mustaqri"),
 "analyst":  (26,  0,  None,     "murtajil"),
 "column":   (30,  0,  None,     "mudawwin"),
 "map":      (26,  1,  "countries","map_week"),
 "osint":    (26,  1,  "watches","osint_watch"),
 "wave":     (26,  0,  "cards",  "viral_wave"),
 "waves":    (3,   0,  "waves",  "mawj"),
 "latest":   (30,  0,  None,     "rawi"),
 "papers":   (30,  0,  "items",  "warraq"),
 "repos":    (30,  1,  "items",  "ai_repos"),
 "events":   (3,   0,  "events", "intelligence_signals"),
 "signals":  (3,   0,  "signals","intelligence_signals"),
 "ontime-signals":(3, 0, "signals","intelligence_signals"),
 # قسمان يُشحَنان في الحزمةِ ولا تقرؤهما الواجهةُ إطلاقًا — يُرصَدان كي لا يُنسَيا
 "corrections":(26, 0, "log",    "rasid"),
 "verify":   (26,  0,  "rows",   "mutabiq"),
}
# مُغذّي هذين مُعطَّلٌ عمدًا (الحصيلةُ موقوفة) — فيُعلَنان «خامدَين» بصدقٍ ولا
# يُحاسَبُ عليهما وكيلُهما. الحارسُ الذي يصرخُ بلا عطلٍ حقيقيٍّ يفقدُ قيمتَه.
_HEALTH_DORMANT={"corrections","verify"}
def _count_items(doc, path):
    if not path: return None
    v=doc.get(path)
    if isinstance(v,list): return len(v)
    if isinstance(v,dict): return sum(len(x) for x in v.values() if isinstance(x,list))
    return 0

def _sanitize_latest_video_meta(meta, base_dir=None):
    if not isinstance(meta, dict):
        return meta
    video=meta.get("video")
    ok=bool(video and meta.get("video_date")==meta.get("date"))
    if ok and base_dir and not str(video).startswith(("http://","https://")):
        ok=os.path.exists(os.path.join(base_dir, str(video)))
    if ok:
        return meta
    cleaned=dict(meta)
    cleaned.pop("video", None)
    cleaned.pop("video_date", None)
    return cleaned

def _sanitize_latest_file():
    p=f"{OUT}/latest.json"
    try:
        meta=json.load(open(p,encoding="utf-8"))
    except Exception:
        return
    cleaned=_sanitize_latest_video_meta(meta, OUT)
    if cleaned!=meta:
        json.dump(cleaned,open(p,"w",encoding="utf-8"),ensure_ascii=False,indent=1)
        print("🧹 نُزِعَت إشارةُ فيديوٍ غير صالحٍ من latest.json")

def hirasa():
    """يفحصُ نتيجةَ كلِّ قسمٍ ويكتبُ health.json، ويُصحّحُ حالةَ الوكيلِ المالك."""
    secs=[]; now=datetime.now(timezone.utc).isoformat(timespec="minutes")
    try: prev={s["key"]:s for s in json.load(open(HEALTH_F)).get("sections",[])}
    except Exception: prev={}
    def _push(key,state,note,owner,age=None,n=0,ef=0):
        """نقطةُ إصدارٍ واحدةٌ لكلِّ قسم — فقاعدةُ الخمودِ تُطبَّقُ في كلِّ المسارات."""
        if key in _HEALTH_DORMANT and state!="fresh":
            state,note="dormant","مُغذّيه مُعطَّلٌ عمدًا — ولا تقرؤه الواجهة"
        secs.append({"key":key,"state":state,"age_h":(round(age,1) if age is not None else None),
                     "items":n,"owner":owner,"note":note,"empty_for_h":round(ef,1)})
    for key,(max_h,min_n,path,owner) in _HEALTH_SPEC.items():
        p=f"{OUT}/{key}.json"
        if not os.path.exists(p):
            _push(key,"dead","الملفُّ غيرُ موجود",owner); continue
        try:
            with open(p,encoding="utf-8") as _fh: doc=json.load(_fh)
        except Exception as e:
            _push(key,"dead","تعذّرت القراءة: "+str(e)[:50],owner); continue
        # بعضُ الملفّاتِ تختمُ بـdate (يوم) لا updated (لحظة) — نقبلُ الاثنين
        age=_age_h(doc.get("updated") or doc.get("updated_at") or doc.get("generated_at"))
        if age is None and doc.get("date"):
            age=_age_h(str(doc["date"])[:10]+"T23:59+00:00")
            if age is not None and age<0: age=0.0
        n=_count_items(doc,path)
        state="fresh"; note=""
        if age is None: state,note="dead","بلا ختمٍ زمنيّ"
        elif age>max_h*6: state,note="dead",f"لم يتحدّثْ منذ {age/24:.1f} يوم"
        elif age>max_h:   state,note="stale",f"أقدمُ من مهلتِه ({age:.1f}س > {max_h}س)"
        if n is not None and n<min_n and state=="fresh":
            state,note="empty",f"العناصرُ {n} دونَ الحدِّ الأدنى {min_n}"
        # مدّةُ الفراغِ المتّصلة: «لا تحذيراتٍ» ساعةً أمرٌ طبيعيّ، وستّةَ أيّامٍ عطل
        ef=float((prev.get(key) or {}).get("empty_for_h") or 0)
        if n==0:
            step=_age_h(prev.get("updated_at")) if prev.get("updated_at") else None
            ef=ef+(step if step and step<6 else 0.5)
            if ef>=48 and state=="fresh": state,note="empty",f"فارغٌ منذ ~{ef/24:.1f} يوم"
        else: ef=0
        _push(key,state,note,owner,age,n,ef)
    bad=[s for s in secs if s["state"] in ("dead","stale","empty")]
    aux_failed=[name for name,row in _AUX.items() if row.get("status")=="fail"]
    overall=("dead" if any(s["state"]=="dead" for s in bad) else
             "degraded" if bad or aux_failed else "ok")
    with open(HEALTH_F,"w",encoding="utf-8") as _fh:
        json.dump({"updated":now,"updated_at":now,"overall":overall,
            "note":"حالةُ كلِّ قسمٍ من نتيجتِه لا من نجاحِ تشغيلِه",
            "sections":secs,"modules":_AUX},_fh,ensure_ascii=False,indent=1)
    # الوكيلُ المالكُ لقسمٍ بائتٍ/فارغٍ لا يُنشَرُ «سليمًا»
    for s in secs:
        o=s.get("owner")
        if not o or s["state"] in ("fresh","dormant"): continue
        cur=(_LOG.get(o) or {}).get("status")
        if cur in ("fail",): continue
        if s["state"] in ("dead","empty") or cur is None:
            mark(o,"degraded" if s["state"]!="dead" else "fail",
                 f"{s['key']}: {s['note']}"[:110])
    dorm=[s["key"] for s in secs if s["state"]=="dormant"]
    tail=(f" · خامد: {'، '.join(dorm)}" if dorm else "")
    if bad:
        print("🩺 الحِراسة: "+" · ".join(f"{s['key']}={s['state']}" for s in bad)+tail)
    else:
        print(f"🩺 الحِراسة: كلُّ الأقسامِ العاملةِ حيّة ({len(secs)-len(dorm)})"+tail)
    return {"why":overall}

def bundle():
    """يدمج كل ملفات العرض في ملف واحد — يقضي على خنق الطلبات المتوازية."""
    # تعليقات ومنشورات مجّانية قبل الحزمة — من مخرجات الدورة فقط
    try: social_comments()
    except Exception as _e:
        print("comments: "+str(_e)[:120])
        if not os.path.exists(f"{OUT}/comments.json"):
            raise
    try: social_posts()
    except Exception as _e:
        print("posts: "+str(_e)[:120])
        if not os.path.exists(f"{OUT}/posts.json"):
            raise
    # 🛡️ حارسٌ أحاديّ الاتجاه لنشرة اليوم: لا نُعيدها إلى تاريخٍ أقدم من المنشور.
    # سبب العطل: تشغيلٌ يحمل latest.json قديمة كان يدهس النشرة الأحدث عند النشر.
    try:
        _lp=f"{OUT}/latest.json"
        _loc=json.load(open(_lp)) if os.path.exists(_lp) else {}
        _pub=json.load(urllib.request.urlopen(
            "https://raw.githubusercontent.com/SoldiomAI/sanad-data/main/daily/latest.json",timeout=25))
        if str(_pub.get("date","")) > str(_loc.get("date","")):
            json.dump(_pub,open(_lp,"w"),ensure_ascii=False,indent=1)
            print(f"🛡️ نشرةُ اليوم: أُبقيت الأحدث ({_pub.get('date')}) بدل الأقدم ({_loc.get('date')})")
    except Exception as _e: print(f"guard_latest: {str(_e)[:80]}")
    _sanitize_latest_file()
    keys=["news","intel","official","forecast","analyst","dua","verify",
          "alerts","corrections","latest","agents","cost","evolution","council","gpu","rumors","column","tension","map","osint","wave","waves","health","comments","posts","papers","repos","events","signals","ontime-signals"]
    b={"built":datetime.now(timezone.utc).isoformat(timespec="minutes")}
    for k in keys:
        try:
            b[k]=json.load(open(f"{OUT}/{k}.json"))
            if k=="latest":
                b[k]=_sanitize_latest_video_meta(b[k], OUT)
        except Exception: pass
    try: b["archive_index"]=json.load(open(f"{OUT}/archive/index.json"))
    except Exception: pass
    if "posts" not in b or "comments" not in b:
        raise RuntimeError("bundle missing posts/comments — refusing to publish a hollow package")
    # حارس ضد رجوع منشورات متطابقة لكل الجامعين (عطل سبق أن نُشر للمستودع العام)
    try:
        _ag=(b.get("posts") or {}).get("agents") or {}
        _h=[(p.get("link") or p.get("title")) for p in (_ag.get("hurr") or {}).get("posts") or [] if (p.get("kind") or "news")=="news"]
        _r=[(p.get("link") or p.get("title")) for p in (_ag.get("rasid") or {}).get("posts") or [] if (p.get("kind") or "news")=="news"]
        if len(_h)>=10 and _h==_r:
            raise RuntimeError("identical collector dumps (hurr==rasid) — refuse bundle")
    except RuntimeError:
        raise
    except Exception as _e:
        print("posts_guard: "+str(_e)[:80])
    json.dump(b,open(f"{OUT}/bundle.json","w"),ensure_ascii=False,separators=(",",":"))
    sz=os.path.getsize(f"{OUT}/bundle.json")
    print(f"📦 الحزمة: {len(b)-1} قسمًا · {sz//1024} ك.ب في طلبٍ واحد")

def archive():
    try:
        os.makedirs(f"{OUT}/archive",exist_ok=True)
        stamp=datetime.now(timezone.utc).strftime("%Y-%m-%d-%H%M")
        snap={"at":datetime.now(timezone.utc).isoformat(timespec="minutes"),"cats":cats}
        for f in ("intel","forecast","council"):
            try: snap[f]=json.load(open(f"{OUT}/{f}.json"))
            except Exception: pass
        json.dump(snap,open(f"{OUT}/archive/{stamp}.json","w"),ensure_ascii=False,indent=1)
        try: idx=json.load(open(f"{OUT}/archive/index.json"))
        except Exception: idx={"snaps":[]}
        idx["snaps"]=(idx.get("snaps",[])+[{"id":stamp,
            "n":sum(len(v) for v in cats.values()),"cats":len(cats)}])[-120:]
        idx["updated"]=snap["at"]
        json.dump(idx,open(f"{OUT}/archive/index.json","w"),ensure_ascii=False,indent=1)
        print(f"🗄️ الأرشيف: {stamp} ({idx['snaps'][-1]['n']} خبرًا) · {len(idx['snaps'])} لقطة")
    except Exception as e: print("الأرشفة تعذّرت: "+str(e)[:70])

def save_agents():
    out=[]
    for aid,nm,ic,role in AGENTS:
        cur=_LOG.get(aid) or {}
        prev=_PREV.get(aid,{})
        en=AGENTS_EN.get(aid,("",""))
        st=cur.get("status", prev.get("status","idle"))
        at=cur.get("at", prev.get("at",""))
        note=cur.get("note", prev.get("note",""))
        # لا وراثةَ صامتة: وكيلٌ لم يعملْ هذه الدورةَ وآخرُ عملٍ له أقدمُ من مهلتِه
        # يُوسَمُ «بائتًا» لا «سليمًا» — كان fahis/mukharrij يظهران ok وآخرُ عملٍ
        # لهما قبل ٨ أيّام، فبدا الطاقمُ ١٩/١٩ سليمًا وهو ليس كذلك.
        if aid not in _LOG:
            gap=_age_h(at)
            if gap is None or gap>_STALE_AFTER_H.get(aid,_STALE_DEFAULT_H):
                st="stale"
                note=(f"لم يعملْ منذ {gap:.0f} ساعة" if gap is not None else "لا سجلَّ تشغيلٍ سابق")
        out.append({"id":aid,"name":nm,"name_en":en[0],"icon":ic,"role":role,"role_en":en[1],
            "status":st,
            "ms":cur.get("ms", prev.get("ms",0)),
            "note":note,
            "note_en":cur.get("note_en", prev.get("note_en","")),
            "at":at,
            "ran":aid in _LOG})
    # الطاقمُ الديناميكيّ: وكلاءُ الموجةِ الأحياءُ الذين فرّخهم «المَوّاج» هذه الدورة.
    # يُقرأون من agents_dynamic.json (كتبه wave_agents) ويُلحَقون بالطاقمِ الثابت،
    # فيظهرون في لوحةِ الفريقِ ويتقاعدون تلقائيًّا حين تخبو موجتُهم (يختفي صفُّهم).
    try:
        _dynj=json.load(open(f"{OUT}/agents_dynamic.json"))
        # روسترٌ بائتٌ لا يُنشَر: لو تعطّلَ المَوّاجُ لظلَّ يُقدِّمُ وكلاءَ موجةٍ
        # ميّتين كأنّهم يعملون الآن.
        dyn=_dynj.get("agents",[]) if (_age_h(_dynj.get("updated")) or 999)<=_STALE_DEFAULT_H else []
    except Exception:
        dyn=[]
    for a in dyn:
        if not isinstance(a,dict) or not a.get("id"): continue
        cur=_LOG.get(a["id"]) or {}
        out.append({"id":a["id"],"name":a.get("name",""),"name_en":a.get("name_en",""),
            "icon":a.get("icon","🌊"),"role":a.get("role",""),"role_en":a.get("role_en",""),
            "parent":a.get("parent","mawj"),"wave_id":a.get("wave_id",""),
            "status":cur.get("status", a.get("status","ok")),
            "ms":cur.get("ms",0),
            "note":cur.get("note", a.get("note","")),
            "note_en":a.get("note_en",""),
            "at":cur.get("at", a.get("at","")),
            "ran":a["id"] in _LOG})
    # «سليم» يعني طازجًا فعلًا: البائتُ والمعطَّلُ لا يُعدّان.
    ok=sum(1 for a in out if a["status"] in ("ok","skip"))
    ran=sum(1 for a in out if a["status"]=="ok")
    stale=sum(1 for a in out if a["status"]=="stale")
    failed=sum(1 for a in out if a["status"]=="fail")
    json.dump({"updated":datetime.now(timezone.utc).isoformat(timespec="minutes"),
        "healthy":ok,"total":len(out),"ran":ran,"stale":stale,"failed":failed,
        "slot":SLOT,"agents":out},
        open(AGENTS_F,"w"),ensure_ascii=False,indent=1)
    _warn=(f" · ⚠️ {failed} معطَّل" if failed else "")+(f" · 🕰️ {stale} بائت" if stale else "")
    print(f"🤖 طبقة الوكلاء: {ran} عمل الآن · {ok}/{len(out)} سليم · النوبة {SLOT}{_warn}")

# سجلُّ الوحداتِ المساعِدة (خريطة/رصد/موجة/بطاقات): تعملُ خارجَ طبقةِ الوكلاء
# التحريريّة، وكانت تفشلُ في صمتٍ تامّ — لا أثرَ لها في أيِّ لوحة. الآن تُسجَّلُ
# حالتُها هنا ويعرضُها حارسُ الصحّة في health.json (لوحةُ التشغيل)، دون أن
# تُقحَمَ في طاقمِ التحرير المعروضِ للقارئ.
_AUX={}
def _run_aux(mod, fn, label):
    """يستوردُ وحدةً مساعِدةً ويشغّلُها ويسجّلُ نتيجتَها — بلا كسرِ الأنبوب."""
    t0=time.time()
    def _call():
        m=__import__(mod, fromlist=[fn])
        return getattr(m, fn)()
    try:
        try:
            r=_call()
        except ImportError:
            sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
            r=_call()
        # الوحدةُ التي تُرجِعُ «تخطّيتُ» أو «فشلتُ» لا تُسجَّلُ «سليمة»: نفسُ درسِ
        # طبقةِ الوكلاء — المقياسُ نتيجةُ التشغيلِ لا مجرّدُ خلوّه من استثناء.
        st,note="ok",""
        if isinstance(r,dict):
            note=str(r.get("why") or "")[:110]
            if r.get("failed"): st="fail"
            elif r.get("skipped"): st="skip"
        _AUX[label]={"status":st,"note":note,"ms":int((time.time()-t0)*1000),
            "at":datetime.now(timezone.utc).isoformat(timespec="minutes")}
    except Exception as _e:
        note=str(_e)[:110]
        print(f"{label}: {note}")
        _AUX[label]={"status":"fail","note":note,"ms":int((time.time()-t0)*1000),
            "at":datetime.now(timezone.utc).isoformat(timespec="minutes")}

def _run_wave():
    """يشغّلُ «المَوّاج» (وكلاءَ الموجةِ الديناميكيّين) قبلَ save_agents."""
    _run_aux("wave_agents","wave_agents","wave_agents")
    # المَوّاجُ وكيلٌ مُعلَنٌ في AGENTS — تُنقَلُ حالتُه إلى طبقةِ الوكلاء أيضًا
    a=_AUX.get("wave_agents") or {}
    mark("mawj", a.get("status","fail"), a.get("note","") or "تتبّعُ الموجات")

def _run_warraq():
    """يشغّلُ «الورّاق» (باحثَ الأوراق) — وكيلٌ مُعلَنٌ فتُنقَلُ حالتُه لطبقةِ الوكلاء."""
    _run_aux("warraq","warraq","warraq")
    a=_AUX.get("warraq") or {}
    mark("warraq", a.get("status","fail"), a.get("note","") or "أوراقُ الذكاءِ الاصطناعيّ")

def bill(d,who):
    """يسجّل التكلفة الفعلية من رد الـAPI."""
    day=datetime.now(timezone.utc).strftime("%Y-%m-%d")
    try:
        usd=d.get("usage",{}).get("cost_in_usd_ticks",0)/1e10
        if not usd: return 0
        try:
            with open(f"{OUT}/cost.json", encoding="utf-8") as _fh:
                c=json.load(_fh)
        except Exception: c={"day":day,"usd":0,"calls":0,"by":{}}
        if c.get("day")!=day: c={"day":day,"usd":0,"calls":0,"by":{}}
        c["usd"]=round(c.get("usd",0)+usd,4); c["calls"]=c.get("calls",0)+1
        c["by"][who]=round(c["by"].get(who,0)+usd,4)
        c["month_est"]=round(c["usd"]*30,2)
        c["budget"]=float(os.environ.get("DAILY_BUDGET_USD","0.80"))
        with open(f"{OUT}/cost.json","w",encoding="utf-8") as _fh:
            json.dump(c,_fh,ensure_ascii=False,indent=1)
        print(f"💵 {who}: ${usd:.4f} · اليوم ${c['usd']:.3f} ({c['calls']} نداء) · الشهر ~${c['month_est']}")
        return usd
    except Exception as e:
        print(f"تسجيل التكلفة تعذّر: {str(e)[:60]}"); return 0

# ═══ تسعيرُ Gemini: كان إنفاقُه خارجَ الحساب بالكامل ═══
# `bill()` يقرأ حقلَ xAI وحدَه (cost_in_usd_ticks)، وGemini يُعيدُ عددَ الرموزِ لا
# الكلفة — فبقيَ كلُّ إنفاقِ Gemini غيرَ مرئيٍّ في cost.json وخارجَ سقفِ اليوم.
# نحسبُه من usageMetadata بأسعارٍ قابلةٍ للضبط (تقديريّة — تُراجَعُ من فاتورةِ غوغل).
GEM_IN_PER_M=float(os.environ.get("GEMINI_IN_PER_M","0.10"))
GEM_OUT_PER_M=float(os.environ.get("GEMINI_OUT_PER_M","0.40"))
def bill_gem(d, who="Gemini"):
    """يحوّلُ عدّادَ رموزِ Gemini إلى كلفةٍ تقديريّةٍ ويضمّها لنفسِ دفترِ اليوم."""
    day=datetime.now(timezone.utc).strftime("%Y-%m-%d")
    try:
        u=(d or {}).get("usageMetadata") or {}
        pin=int(u.get("promptTokenCount") or 0)
        pout=int(u.get("candidatesTokenCount") or 0)+int(u.get("thoughtsTokenCount") or 0)
        if not (pin or pout): return 0
        usd=(pin/1e6)*GEM_IN_PER_M+(pout/1e6)*GEM_OUT_PER_M
        try:
            with open(f"{OUT}/cost.json", encoding="utf-8") as _fh:
                c=json.load(_fh)
        except Exception: c={"day":day,"usd":0,"calls":0,"by":{}}
        if c.get("day")!=day: c={"day":day,"usd":0,"calls":0,"by":{}}
        c["usd"]=round(c.get("usd",0)+usd,4); c["calls"]=c.get("calls",0)+1
        c["by"][who]=round(c["by"].get(who,0)+usd,4)
        c["gem_tokens"]=int(c.get("gem_tokens",0))+pin+pout
        c["month_est"]=round(c["usd"]*30,2)
        c["budget"]=float(os.environ.get("DAILY_BUDGET_USD","0.80"))
        with open(f"{OUT}/cost.json","w",encoding="utf-8") as _fh:
            json.dump(c,_fh,ensure_ascii=False,indent=1)
        return usd
    except Exception:
        return 0

# ═══ سقفُ الإنفاقِ اليوميّ الصارم: الضمانةُ الرياضيّةُ للفاتورة ═══
# الخلاصةُ الإخباريّةُ نفسُها مجّانية (RSS + الوكيل الحرّ)؛ كلُّ النداءاتِ المدفوعةِ
# لأقسامٍ مساندة — فإذا بلغَ إنفاقُ اليومِ السقفَ تتوقّفُ حتى الغد وتستمرُّ المجّانية.
DAILY_BUDGET=float(os.environ.get("DAILY_BUDGET_USD","0.80"))
def spent_today():
    try:
        with open(f"{OUT}/cost.json", encoding="utf-8") as _fh:
            c=json.load(_fh)
        return c.get("usd",0) if c.get("day")==datetime.now(timezone.utc).strftime("%Y-%m-%d") else 0.0
    except Exception: return 0.0
def over_budget(who):
    s=spent_today()
    if s>=DAILY_BUDGET:
        print(f"💰 {who}: بلغ سقفَ الإنفاق اليوميّ (${s:.2f}/${DAILY_BUDGET:.2f}) — يتوقّف حتى الغد")
        return True
    return False

OFFICIAL_HANDLES=set()
try:
    OFFICIAL_HANDLES={x.get("h","").lower().lstrip("@") for x in json.load(open(f"{OUT}/official.json")).get("src",[])}
except Exception: pass


# ═══ الجدولة: توزيع الوكلاء الثقيلة على الجولات بالتناوب ═══
_H=datetime.now(timezone.utc).hour
SLOT=(_H//3)%2          # 0 أو 1 — يتبدّل كل ٣ ساعات
def due(aid, age, hard):
    """يقرر التشغيل: نوبة الوكيل، أو تجاوز المهلة القصوى."""
    if aid=="rasid":
        if os.environ.get("FORCE_INTEL"): return True, ""
        return (age>=11), (f"يعمل بعد ~{max(0,round(11-age,1))}س" if age<11 else "")
    turn = {"manba":1,"mutabiq":1}.get(aid,None)
    if os.environ.get("FORCE_"+aid.upper()): return True, ""
    if age>=hard: return True, "تجاوز المهلة"
    if turn is not None and SLOT!=turn:
        return False, f"نوبته الجولة القادمة (~{3-(_H%3)}س)"
    # مُهلةٌ أدنى لكلّ وكيل — المَنبعُ مرّتين يوميًّا يكفي: بياناتُه بتواريخَ مطلقةٍ
    # لا تتعفّن، والوكيلُ الحرُّ يغطّي أخبارَ الجهاتِ الرسميّةِ مجّانًا بين التشغيلين.
    mn={"manba":12}.get(aid,3)
    return (age>=mn), (f"يعمل بعد ~{max(0,round(mn-age,1))}س" if age<mn else "")

RULES=f"{OUT}/rules.json"
PROTECT=["إيران","الكويت","السعودي","الإمارات","قطر","البحرين","عُمان","عمان","العراق","الخليج",
 "ترامب","أمريك","واشنطن","هرمز","نفط","غاز","صاروخ","مسيّر","مسير","ضرب","هجوم","قصف","هدنة","تهدئة",
 "غزة","فلسطين","إسرائيل","نووي","كهرباء","مياه","تحلية","العديد","قاعدة","إنذار","طهران","الحرس الثوري",
 "الذكاء الاصطناعي","الأمم المتحدة","مفاوضات","عقوبات","لاجئ","قتلى","جرحى","إخلاء","مجال جوي"]

def safe_pattern(b):
    """يرفض أي نمط قد يحجب أخبارًا جوهرية أو كان فضفاضًا."""
    if not b or len(b)<5 or len(b)>34: return False
    return not any(p in b for p in PROTECT)

def load_rules():
    try:
        r=json.load(open(RULES))
        raw=r.get("block",[]); blk=[b for b in raw if safe_pattern(b)]
        if len(blk)<len(raw): print(f"🛡️ رُفض {len(raw)-len(blk)} نمطًا لمساسه بموضوعات جوهرية")
        return {"v":r.get("v",0),"block":blk[:26],"route":r.get("route",{}),"notes":r.get("notes",[])}
    except Exception: return {"v":0,"block":[],"route":{},"notes":[]}
R=load_rules()
print(f"📚 قواعد مُكتسبة: إصدار {R['v']} · {len(R['block'])} نمط محظور · {len(R['route'])} قاعدة توجيه")

def blocked(head):
    return any(b and b in head for b in R["block"])

def reroute(head,cat):
    for c,keys in R["route"].items():
        if c!=cat and any(k and k in head for k in keys): return c
    return cat

def grade(s):
    s=s.lower()
    return "صحيح" if any(t in s for t in TIER1) else ("حسن" if any(t in s for t in TIER2) else "غير مُسند")
def clean(t): return re.sub(r"\s+"," ",re.sub(r"<[^>]+>","",t or "")).strip()

def witness(desc, own_src=""):
    """«الشاهدُ الثاني» مجّانًا: وصفُ خبرِ غوغل يسردُ المنافذَ الأخرى الراويةَ لنفس
    الخبر — نعدُّها ونسمّيها، فيصيرُ التقاطعُ مرئيًّا للقارئ (w=عدد المنافذ)."""
    if not desc or "<li>" not in desc: return 0,[]
    names=[clean(x) for x in re.findall(r'<font[^>]*>([^<]+)</font>', desc)]
    names=[n for n in dict.fromkeys(names) if n and n!=clean(own_src)][:5]
    w=desc.count("<li>")
    return (w if w>1 else 0), names

items=[]; seen=set()
for label,url in FEEDS:
    try:
        req=urllib.request.Request(url,headers={"User-Agent":"Mozilla/5.0"})
        root=ET.fromstring(urllib.request.urlopen(req,timeout=30).read())
        n=0
        for it in root.iter("item"):
            title=clean(it.findtext("title","")); src_=title.rsplit(" - ",1)[-1] if " - " in title else ""
            head=title.rsplit(" - ",1)[0] if " - " in title else title
            is_fa = label=="إيران"
            _en_nm,_en_who = en_meta(url)
            is_en = bool(_en_nm)
            _dn,_dwho,_dg = direct_meta(url)
            if _dn: head=title; src_=_dn      # مصدرٌ مباشرٌ معروف — لا نقصُّ العنوان على «-»
            g=_dg if _dn else ("حسن" if (is_fa or is_en) else grade(src_ or clean(it.findtext("source",""))))
            key=head[:40]
            if g in ("صحيح","حسن") and len(head)>15 and key not in seen and not blocked(head):
                seen.add(key)
                _pd=clean(it.findtext("pubDate","")) or clean(it.findtext("{http://purl.org/dc/elements/1.1/}date",""))
                _iso=""
                if _pd:
                    for _f in ("%a, %d %b %Y %H:%M:%S %Z","%a, %d %b %Y %H:%M:%S %z","%Y-%m-%dT%H:%M:%S%z"):
                        try:
                            from email.utils import parsedate_to_datetime
                            _iso=parsedate_to_datetime(_pd).astimezone(timezone.utc).isoformat(timespec="minutes"); break
                        except Exception:
                            try: _iso=datetime.strptime(_pd,_f).astimezone(timezone.utc).isoformat(timespec="minutes"); break
                            except Exception: pass
                if _too_old(_iso):        # 🛡️ لا تُنشَرُ مادّةٌ قديمةٌ كأنّها خبرُ اليوم
                    _STALE_DROP[0]+=1
                    continue
                d={"head":head,"src":src_,"grade":g,"cat":label,"at":_iso,
                   "link":clean(it.findtext("link","")),"fa":is_fa}
                _w,_wsrc=witness(it.findtext("description",""),src_)
                if _w: d["w"]=_w; d["wsrc"]=_wsrc
                for _e in it.iter():
                    _mu=str(_e.get("url","")); _mt=str(_e.get("type",""))+str(_e.get("medium",""))
                    if (_e.tag=="enclosure" or _e.tag.endswith("}content")) and _mu.startswith("https://") \
                       and ("image" in _mt or re.search(r'\.(?:jpe?g|png|webp|avif)(?:$|[?.])',_mu,re.I)):
                        d["img"]=_mu; break
                if is_fa:
                    nm,who=fa_meta(url); d["src"]=nm; d["via"]=who
                elif is_en:
                    d["src"]=_en_nm; d["via"]=_en_who; d["en"]=True
                elif _dn:
                    d["via"]=_dwho
                items.append(d); n+=1
                if n>=6: break
    except Exception as e: print(f"feed {label}: {e}",file=sys.stderr)
print(f"جُمع {len(items)} خبرًا مُسندًا")

# ═══ الوكيلُ الحرّ: بياناتٌ من مصادرَ مجّانيّةٍ بلا مفاتيح ولا كلفة ═══
# استعلاماتٌ مُوجّهةٌ لجهاتٍ رسميّةٍ عبر «أخبار غوغل RSS» (مجّانيٌّ بلا مفتاح). لا تلفيق:
# روابطُ مقالاتٍ حقيقيّةٍ من منافذَ معتبَرة (يُبقيها فلترُ الدرجات) تنقلُ بياناتِ المصدرِ الرسميّ.
import urllib.parse as _up
FREE_WIRE=[
 ("عالم", 'CENTCOM OR "القيادة المركزية الأمريكية" إيران'),
 ("عالم", '"الوكالة الدولية للطاقة الذرية" OR IAEA إيران نووي'),
 ("الخليج", 'الكويت (بيان رسمي OR طوارئ OR إنذار OR مجال جوي)'),
 ("الخليج", '(السعودية OR الإمارات OR قطر OR البحرين) وزارة الدفاع بيان'),
 ("عالم", 'الأمم المتحدة OR "مجلس الأمن" إيران الخليج'),
]
@agent("hurr")
def wire_hurr():
    """يجلبُ أخبارَ الجهاتِ الرسميّةِ من «أخبار غوغل RSS» — بلا مفتاحٍ ولا كلفة، وبإسنادِ المنافذِ نفسِه."""
    added=0
    for cat,q in FREE_WIRE:
        try:
            url="https://news.google.com/rss/search?q="+_up.quote(q)+"&hl=ar&gl=KW&ceid=KW:ar"
            req=urllib.request.Request(url,headers={"User-Agent":"Mozilla/5.0"})
            root=ET.fromstring(urllib.request.urlopen(req,timeout=30).read())
            n=0
            for it in root.iter("item"):
                title=clean(it.findtext("title",""))
                src_=title.rsplit(" - ",1)[-1] if " - " in title else ""
                head=title.rsplit(" - ",1)[0] if " - " in title else title
                g=grade(src_ or clean(it.findtext("source","")))     # الإسنادُ بدرجةِ المنفذِ نفسِها
                key=head[:40]
                if g in ("صحيح","حسن") and len(head)>15 and key not in seen and not blocked(head):
                    seen.add(key)
                    _iso=""; _pd=clean(it.findtext("pubDate",""))
                    if _pd:
                        try:
                            from email.utils import parsedate_to_datetime
                            _iso=parsedate_to_datetime(_pd).astimezone(timezone.utc).isoformat(timespec="minutes")
                        except Exception: pass
                    if _too_old(_iso):    # 🛡️ نفسُ الحارس على مسارِ الوكيلِ الحرّ
                        _STALE_DROP[0]+=1
                        continue
                    _d={"head":head,"src":src_,"grade":g,"cat":cat,"at":_iso,
                        "link":clean(it.findtext("link","")),"fa":False,"free":True}
                    _w,_wsrc=witness(it.findtext("description",""),src_)
                    if _w: _d["w"]=_w; _d["wsrc"]=_wsrc
                    items.append(_d)
                    n+=1; added+=1
                    if n>=4: break
        except Exception as e: print(f"الحرّ [{cat}]: {str(e)[:50]}",file=sys.stderr)
    print(f"🆓 الوكيلُ الحرّ: +{added} خبرًا من مصادرَ مجّانيّةٍ بلا مفاتيح")
    return {"added":added,"why":f"+{added} خبرًا مجّانيًّا"}
wire_hurr()

GEM_MODEL=os.environ.get("GEMINI_MODEL","gemini-flash-latest")
def gemini_post(body, timeout=60, who="Gemini"):
    """نداءُ Gemini متحمِّلًا تغيُّرَ الحقول: النماذجُ الأحدثُ ترفض thinkingBudget
    بـ400 (تعطّلت به الترجمةُ والعمود) — عند 400 نعيدُ المحاولةَ دون thinkingConfig."""
    import urllib.error as _ue
    url=f"https://generativelanguage.googleapis.com/v1beta/models/{GEM_MODEL}:generateContent?key={GEMINI_KEY}"
    try:
        req=urllib.request.Request(url,data=json.dumps(body).encode(),
            headers={"Content-Type":"application/json"})
        _r=json.load(urllib.request.urlopen(req,timeout=timeout))
        bill_gem(_r, who)          # كلُّ نداءِ Gemini يمرُّ من هنا — نقطةُ تسعيرٍ واحدة
        return _r
    except _ue.HTTPError as e:
        gc=body.get("generationConfig",{})
        if e.code!=400 or "thinkingConfig" not in gc: raise
        # بلا thinkingConfig يفكّرُ النموذجُ الأحدثُ افتراضيًّا فيأكلُ التفكيرُ ميزانيةَ
        # الإخراج ويصلُ الردُّ مبتورًا — نرفعُ السقفَ ليتّسعَ للتفكيرِ والجوابِ معًا.
        g2={k:v for k,v in gc.items() if k!="thinkingConfig"}
        g2["maxOutputTokens"]=max(int(gc.get("maxOutputTokens",1500))*4, 8000)
        b2=dict(body); b2["generationConfig"]=g2
        req=urllib.request.Request(url,data=json.dumps(b2).encode(),
            headers={"Content-Type":"application/json"})
        _r2=json.load(urllib.request.urlopen(req,timeout=timeout))
        bill_gem(_r2, who)
        return _r2

def gemini_json(prompt, max_tok=1500, temp=0.2):
    body={"contents":[{"parts":[{"text":prompt}]}],
        "generationConfig":{"maxOutputTokens":max_tok,"temperature":temp,
            "thinkingConfig":{"thinkingBudget":0},"responseMimeType":"application/json"}}
    d=gemini_post(body, timeout=90)
    parts=((d.get("candidates") or [{}])[0].get("content") or {}).get("parts") or []
    txt="".join(p.get("text","") for p in parts if isinstance(p,dict)).strip()
    txt=txt.removeprefix("```json").removeprefix("```").removesuffix("```").strip()
    return json.loads(txt)

fa_items=[i for i in items if i.get("fa")]
if fa_items and GEMINI_KEY:
    try:
        lst="\n".join(f"{n}| {i['head']} :: {i['src']}" for n,i in enumerate(fa_items))
        out=gemini_json("ترجم هذه العناوين الإخبارية من الفارسية إلى العربية الصحفية الرصينة. "
            "ترجمة أمينة حرفية المعنى بلا إضافة ولا حذف ولا تهويل، واحتفظ بالأرقام والأسماء كما وردت. "
            "لا تترجم أسماء المصادر — سنضعها نحن.\n"
            "أخرج JSON فقط بصيغة: [{\"n\":الرقم,\"h\":\"العنوان العربي\"}]\n"+lst)
        for o in out:
            fa_items[o["n"]]["head"]=o["h"]
        print(f"🇮🇷 تُرجم {len(out)} عنوانًا عن الفارسية"); mark("turjuman","ok",f"{len(out)} عنوانًا")
    except Exception as e:
        print(f"ترجمة إيران عبر المسار الأول فشلت: {str(e)[:60]} — تحويل للاحتياطي")
        try:
            body={"model":os.environ.get("GROK_MODEL","grok-4.3"),"input":[{"role":"user","content":
                "ترجم هذه العناوين من الفارسية إلى العربية الصحفية ترجمةً أمينة. "
                'أخرج JSON فقط: [{"n":الرقم,"h":"العنوان العربي"}]\n'+lst}],
                "max_output_tokens":2200}
            rq=urllib.request.Request("https://api.x.ai/v1/responses",data=json.dumps(body).encode(),
                headers={"Authorization":"Bearer "+GROK_KEY,"Content-Type":"application/json"})
            dd=json.load(urllib.request.urlopen(rq,timeout=180))
            tx="".join(c.get("text","") for o in dd.get("output",[]) if o.get("type")=="message"
                       for c in o.get("content",[]))
            tx=tx.strip().removeprefix("```json").removeprefix("```").removesuffix("```").strip()
            for o in json.loads(tx[tx.find("["):tx.rfind("]")+1]):
                fa_items[o["n"]]["head"]=o["h"]
            print("🇮🇷 تُرجم عبر المسار الاحتياطي"); mark("turjuman","ok","المسار الاحتياطي")
        except Exception as e2:
            print(f"الاحتياطي فشل أيضًا: {str(e2)[:60]}"); mark("turjuman","fail",str(e2)[:60])
            items=[i for i in items if not i.get("fa")]

# ═══ ترجمة العناوين التقنية الإنجليزية ═══
en_items=[i for i in items if i.get("en")]
if en_items and GEMINI_KEY:
    try:
        lst="\n".join(f"{n}| {i['head']}" for n,i in enumerate(en_items))
        out=gemini_json("ترجم عناوين أخبار الذكاء الاصطناعي هذه إلى العربية التقنية الدقيقة. "
            "احتفظ بأسماء النماذج والشركات كما هي بالإنجليزية داخل النص العربي "
            "(مثال: أطلقت Meta نموذج Llama 4 مفتوح المصدر). "
            "ترجمة أمينة بلا تهويل ولا اختصار.\n"
            'أخرج JSON فقط: [{"n":الرقم,"h":"العنوان العربي"}]\n'+lst)
        for o in out:
            en_items[o["n"]]["head"]=o["h"]
        print(f"🌐 تُرجم {len(out)} عنوانًا تقنيًا")
        mark("turjuman","ok",f"{len(out)} تقني")
    except Exception as e:
        print(f"ترجمة التقنية فشلت: {str(e)[:70]}")
        items=[i for i in items if not i.get("en")]

# ═══ خريطة الأخبار الكاملة للمنصة ═══
_rr=0
_would=[i for i in items if blocked(i["head"])]
if len(_would)>max(3,int(len(items)*0.35)):
    print(f"🛡️ الحجب كان سيزيل {len(_would)} من {len(items)} — عُطِّل هذه الجولة وتُراجَع القواعد")
    R["block"]=[]
for i in items:
    if blocked(i["head"]): i["cat"]="__drop__"; continue
    nc=reroute(i["head"],i["cat"])
    if nc!=i["cat"]: i["cat"]=nc; _rr+=1
items=[i for i in items if i["cat"]!="__drop__"]
if _rr: print(f"🧭 أعاد النظام توجيه {_rr} خبرًا وفق قواعده المكتسبة")

# ═══ صورُ المقالات مجّانًا: og:image من صفحةِ المقال نفسِها — للقصّة الرئيسيّة والشبكة ═══
IMGCACHE=f"{OUT}/imgcache.json"
# نطاقاتُ غوغل وأصولُها الساكنة — لا تُقبَلُ «ناشرًا أصليًّا» عند فكِّ الوسيط
_G_HOSTS=("google.","googleusercontent.","gstatic.","ggpht.","googleapis.","youtube.","youtu.be","doubleclick.")
def _pub_host(x):
    """يقبلُ الرابطَ ناشرًا إن لم يكن مضيفُه من عائلةِ غوغل/أصولِها."""
    try: h=x.split("/")[2].lower()
    except Exception: return False
    return bool(h) and not any(k in h for k in _G_HOSTS)
def _gnews_b64(u):
    """الصيغةُ القديمةُ لروابط أخبار غوغل تحملُ رابطَ الناشرِ خامًا داخل base64 —
    فكٌّ رخيصٌ بلا شبكة؛ الصيغةُ الأحدث (AU_yqL…) لا تحمله فنكتفي بصورةِ غوغل."""
    try:
        seg=u.split("/articles/")[1].split("?")[0]
        import base64 as _b64
        raw=_b64.urlsafe_b64decode(seg+"="*(-len(seg)%4))
        m=re.search(rb'https?://[\x20-\x7e]+?(?=[\x00-\x1f\xd2\xd8]|$)',raw)
        if m:
            cand=m.group(0).decode("ascii","ignore").rstrip("\\'\"R")
            if cand.startswith("https://") and _pub_host(cand):
                return cand
    except Exception: pass
    return ""

def _gnews_batchexec(u):
    """الصيغةُ الأحدث (AU_yqL…) لا تحملُ الرابطَ داخلَها — يُستخرَجُ عبر نداءِ
    batchexecute العلنيِّ نفسِه الذي تستعمله صفحةُ غوغل الوسيطة: طلبان مجّانيّان
    بلا مفتاح (الصفحةُ لتوقيعِها ثم النداء). فشلُ أيِّ خطوةٍ صامتٌ ويُخزَّن."""
    try:
        art=u.split("/articles/")[1].split("?")[0]
        req=urllib.request.Request(u,headers={"User-Agent":"Mozilla/5.0"})
        html=urllib.request.urlopen(req,timeout=12).read().decode("utf-8","ignore")
        sg=re.search(r'data-n-a-sg="([^"]+)"',html); ts=re.search(r'data-n-a-ts="([^"]+)"',html)
        if not (sg and ts): return ""
        import urllib.parse as _up2
        payload=('[[["Fbv4je","[\\"garturlreq\\",[[\\"X\\",\\"X\\",[\\"X\\",\\"X\\"],null,null,1,1,\\"US:en\\",'
                 'null,1,null,null,null,null,null,0,1],\\"X\\",\\"X\\",1,[1,1,1],1,1,null,0,0,null,0],'
                 f'\\"{art}\\",{ts.group(1)},\\"{sg.group(1)}\\"]",null,"generic"]]]')
        req2=urllib.request.Request("https://news.google.com/_/DotsSplashUi/data/batchexecute",
            data=_up2.urlencode({"f.req":payload}).encode(),
            headers={"Content-Type":"application/x-www-form-urlencoded;charset=UTF-8","User-Agent":"Mozilla/5.0"})
        resp=urllib.request.urlopen(req2,timeout=12).read().decode("utf-8","ignore")
        real=[x for x in re.findall(r'https://[^\s"\\]+',resp) if _pub_host(x)]
        return real[0] if real else ""
    except Exception: return ""

def resolve_gnews_links(lst, cap=40):
    """«من المنبع بلا واسطة» فعلًا: يستبدلُ رابطَ وسيطِ غوغل برابطِ الناشرِ الأصليّ —
    فكٌّ محلّيٌّ رخيصٌ للصيغةِ القديمة، ونداءُ batchexecute للصيغةِ الأحدث، والنتيجةُ
    (حتى الفشلُ) تُخزَّنُ في imgcache فلا يُعادُ نداءٌ لرابطٍ سبقَ فكُّه."""
    try: cache=json.load(open(IMGCACHE))
    except Exception: cache={}
    todo=[]
    for it in lst:
        L=str(it.get("link",""))
        if "news.google.com" not in L: continue
        rk="r:"+hashlib.md5(L.encode()).hexdigest()[:12]
        if rk in cache:
            if cache[rk]: it["link"]=cache[rk]
            continue
        r=_gnews_b64(L)
        if r: cache[rk]=r; it["link"]=r
        else: todo.append((rk,it))
    from concurrent.futures import ThreadPoolExecutor
    def one(pair):
        rk,it=pair
        cache[rk]=_gnews_batchexec(it["link"])
        if cache[rk]: it["link"]=cache[rk]
    with ThreadPoolExecutor(max_workers=6) as ex: list(ex.map(one,todo[:cap]))
    try: json.dump(dict(list(cache.items())[-500:]),open(IMGCACHE,"w"))
    except Exception: pass
    n=sum(1 for it in lst if it.get("link","").startswith("http") and "news.google.com" not in it["link"])
    g=sum(1 for it in lst if "news.google.com" in it.get("link",""))
    print(f"🔗 روابطُ الناشرِ الأصليّ: {n} · بقيَ وسيطًا: {g}")
    return n
resolve_gnews_links(items)

def fetch_og_images(items, cap=24):
    """يجلبُ og:image لأوّل العناصر بلا كلفةٍ (urllib متوازٍ + كاشٌ بالرابط) —
    فشلُ أيّ جلبٍ صامتٌ: البطاقةُ بلا صورةٍ لها بديلُها في الواجهة."""
    try: cache=json.load(open(IMGCACHE))
    except Exception: cache={}
    _rx=re.compile(r'<meta[^>]+(?:property|name)=["\'](?:og:image|twitter:image)["\'][^>]+content=["\']([^"\']+)',re.I)
    _rx2=re.compile(r'<meta[^>]+content=["\']([^"\']+)["\'][^>]+(?:property|name)=["\'](?:og:image|twitter:image)',re.I)
    def one(it):
        L=str(it.get("link",""))
        k=hashlib.md5(L.encode()).hexdigest()[:12]
        if "news.google.com" in L:
            # صفحةُ غوغل الوسيطة لا تحملُ صورةَ المقال (صورتُها ترويجيّةٌ عامّة) —
            # فكٌّ رخيصٌ للرابط القديم فقط، وإن نجح تابعنا كمقالٍ مباشر
            rk="r:"+k
            if rk not in cache: cache[rk]=_gnews_b64(L)
            if not cache[rk]: return
            it["link"]=cache[rk]; L=cache[rk]
            k=hashlib.md5(L.encode()).hexdigest()[:12]
        if k in cache:
            if cache[k]: it["img"]=cache[k]
            return
        try:
            req=urllib.request.Request(it["link"],headers={"User-Agent":"Mozilla/5.0"})
            html=urllib.request.urlopen(req,timeout=8).read(60000).decode("utf-8","ignore")
            m=_rx.search(html) or _rx2.search(html)
            u=(m.group(1) if m else "").strip()
            cache[k]=u if u.startswith("https://") else ""
            if cache[k]: it["img"]=cache[k]
        except Exception: cache[k]=""
    todo=[i for i in items if i.get("link","").startswith("http") and not i.get("img")][:cap]
    from concurrent.futures import ThreadPoolExecutor
    with ThreadPoolExecutor(max_workers=8) as ex: list(ex.map(one,todo))
    try: json.dump(dict(list(cache.items())[-500:]),open(IMGCACHE,"w"))
    except Exception: pass
    n=sum(1 for i in items if i.get("img"))
    print(f"🖼️ الصور: {n} خبرًا بصورةِ مقالِه الأصليّ (مجّانًا)")
fetch_og_images(items)

# ═══ النسخةُ العالميّة: ترجمةُ العناوين إلى الإنجليزيّة (Gemini مجّانًا) ═══
# حقل «he» على كلِّ عنصر — الواجهةُ تعرضه في وضع EN وتعود للعربيّة عند غيابه.
def translate_heads_en(items, cap=60):
    todo=[(n,i) for n,i in enumerate(items[:cap]) if not i.get("he")]
    if not todo or not GEMINI_KEY: return 0
    lst="\n".join("%d| %s"%(n,i["head"]) for n,i in todo)
    try:
        out=gemini_json("Translate these Arabic news headlines to concise, professional English "
            "news-wire style. Faithful translation — no additions, no exaggeration, keep numbers "
            "and proper names accurate.\n"
            'Return JSON only: [{"n":number,"e":"English headline"}]\n'+lst, max_tok=4000)
        ok=0
        by={o.get("n"):o.get("e","") for o in out if isinstance(o,dict)}
        for n,i in todo:
            e=clean(str(by.get(n,"")))
            if len(e)>8: i["he"]=e; ok+=1
        print(f"🌍 النسخة العالميّة: تُرجم {ok}/{len(todo)} عنوانًا إلى الإنجليزيّة")
        return ok
    except Exception as e:
        print("الترجمة العالميّة تخطّت: "+str(e)[:60]); return 0
translate_heads_en(items)

cats={}
for i in items:
    cats.setdefault(i["cat"],[]).append({k:i[k] for k in ("head","src","grade","link","fa","at","en","img","w","wsrc","he") if k in i}
        | ({"via":i["via"]} if i.get("via") else {}))
json.dump({"updated":datetime.now(timezone.utc).isoformat(timespec="minutes"),"cats":cats},
    open(f"{OUT}/news.json","w"),ensure_ascii=False,indent=1)
print(f"🗞️ news.json: {sum(len(v) for v in cats.values())} خبرًا في {len(cats)} أقسام"
      + (f" · 🛡️ أُسقط {_STALE_DROP[0]} خبرًا أقدمَ من {FRESH_MAX_H:.0f}س" if _STALE_DROP[0] else ""))

# ═══ Full Power: merge live sources (Telegram + X + YouTube) ═══
try:
    import os as _os
    _live_path = _os.path.join(_os.path.dirname(__file__), "..", "daily", "news_live.json")
    if _os.path.exists(_live_path):
        with open(_live_path) as _f:
            _live = json.load(_f)
        _merged = 0
        for _cat, _litems in (_live.get("cats") or {}).items():
            cats.setdefault(_cat, [])
            for _it in _litems:
                _entry = {
                    "head": _it.get("head") or _it.get("text", "")[:200],
                    "src": _it.get("src") or "",
                    "grade": _it.get("grade") or "",
                    "link": _it.get("link") or "",
                    "fa": False,
                    "at": _it.get("at") or "",
                    "live": True,
                    "platform": _it.get("platform") or "",
                }
                cats[_cat].append(_entry)
                _merged += 1
        if _merged:
            json.dump({"updated":datetime.now(timezone.utc).isoformat(timespec="minutes"),"cats":cats,"live_sources":_merged},
                open(f"{OUT}/news.json","w"),ensure_ascii=False,indent=1)
            print(f"📡 Full Power: مُدمج {_merged} عنصرًا حيًّا من مصادر متعددة")
except Exception as _e:
    print(f"📡 Full Power merge skipped: {str(_e)[:60]}")

# ═══ Grok: حصيلة الأزمة + عاجل من X (محسّن بالكاش) ═══
INTEL=f"{OUT}/intel.json"

def intel_fresh(hours):
    try:
        p=json.load(open(INTEL))
        age=(datetime.now(timezone.utc)-datetime.fromisoformat(p["updated"])).total_seconds()/3600
        return p, age<hours
    except Exception: return None, False

@agent("rasid")
def grok_intel():
    # ⛔ مُعطَّل عمدًا. كانت هذه الدالة تولّد أرقامَ حربٍ (قتلى/جرحى/صواريخ/مسيّرات)
    # عبر نموذجٍ لغويّ وتنسبها لجهاتٍ رسميّة لم تُعلنها (mil_u=«لم يُعلن»)، ثم تُسجّل
    # اختلافَ كلّ تشغيلٍ عن سابقه في سجلّ التصحيحات كأنّه تصحيحٌ رسميّ. تلفيقٌ يخالف
    # صميمَ منهج سَنَد: لا رقمَ بلا إسناد، والصمتُ أولى من رقمٍ غير مُسنَد.
    # لا حصيلةَ حربٍ حتى تتوفّر أرقامٌ من بياناتٍ رسميّة حقيقيّة قابلةٍ للتحقّق.
    j={"war":"","since":"","toll":[],"brk":[],"disabled":1,
       "updated":datetime.now(timezone.utc).isoformat(timespec="minutes")}
    try: json.dump(j,open(INTEL,"w"),ensure_ascii=False,indent=1)
    except Exception: pass
    return j
    # ── ما يلي مُعطَّل (لا يُنفَّذ) ──
    old, _ = intel_fresh(99)
    try: _age=(datetime.now(timezone.utc)-datetime.fromisoformat((old or {}).get("updated","2000-01-01T00:00+00:00"))).total_seconds()/3600
    except Exception: _age=999
    go,why = due("rasid",_age,9)
    if not go and not os.environ.get("FORCE_INTEL"):
        print(f"⏱️ الرَّاصِد: {why}"); return {"skipped":1,"why":why,**(old or {})}
    if not GROK_KEY:
        print("⚠️ لا مفتاح Grok"); return old
    P=("ابحث عن آخر المعطيات الموثقة عن الأزمة الإيرانية الأمريكية الحالية وأثرها على الخليج.\n"
       "أخرج JSON فقط:\n"
       '{"war":"اسم الأزمة","since":"YYYY-MM-DD","toll":[{"c":"البلد","f":"إيموجي العلم","d":"قتلى","w":"جرحى","dmg":"أبرز الأضرار جملة قصيرة","e":"الخسائر الاقتصادية"}],'
       '"brk":[{"h":"عنوان عاجل","s":"الحساب","u":"رابط"}]}\n'
       "أدرج هذه الدول جميعًا بهذا الترتيب إلزاميًا ولا تحذف أيًّا منها: إيران، الولايات المتحدة، "
       "الكويت، السعودية، الإمارات، قطر، البحرين، عُمان، العراق.\n"
       "إن لم تُوثَّق خسائر لدولة فاكتب d و w بقيمة «لا خسائر مؤكدة» واذكر في dmg أثرها غير المباشر "
       "(إنذارات، إغلاق مجال جوي، تعطل ملاحة، استضافة قواعد) — ولا تحذفها من القائمة.\n"
       "mis وdrn وitc: أعداد ما أُطلق تجاه كل بلد وما اعترضته دفاعاته. إن لم يتوفر رقم فاكتب «غير معلن».\n"
       "لكل رقم اذكر الجهة المعلِنة في src (مثل: وزارة الصحة الإيرانية، الدفاع المدني الكويتي، "
       "الأمم المتحدة) ورابطها في u وتاريخها في asof. إن كان الرقم تقديرًا صحفيًا لا إعلانًا رسميًا "
       "فاكتب في src: تقدير صحفي غير رسمي.\n"
       "٤ عناوين عاجلة كحد أقصى من حسابات موثقة خلال ٦ ساعات. أرقام موثقة فقط وإلا «غير مؤكد». "
       "لا تستخدم علامة تنصيص مزدوجة داخل النصوص. لا شيء خارج JSON.")
    body={"model":os.environ.get("GROK_MODEL_HEAVY","grok-4.3"),"input":[{"role":"user","content":P}],
        "tools":[{"type":"web_search"},{"type":"x_search"}],
        "max_output_tokens":4200,"max_tool_calls":8}
    try:
        req=urllib.request.Request("https://api.x.ai/v1/responses",data=json.dumps(body).encode(),
            headers={"Authorization":"Bearer "+GROK_KEY,"Content-Type":"application/json"})
        d=json.load(urllib.request.urlopen(req,timeout=400))
        txt="".join(c.get("text","") for o in d.get("output",[]) if o.get("type")=="message"
                    for c in o.get("content",[]))
        txt=txt.strip().removeprefix("```json").removeprefix("```").removesuffix("```").strip()
        if not txt:
            print(f"Grok رد فارغ (status={d.get('status')} {d.get('incomplete_details')})"); return old
        j=json.loads(txt[txt.find("{"):txt.rfind("}")+1])

        def _numc(tl):
            return sum(1 for x in tl if str(x.get("d","")).replace(",","").replace("-","").isdigit())

        # ① دمج أرقام الذخائر السابقة إن غابت الآن
        try:
            pm={t.get("c"):t for t in (locals().get("ref") or old or {}).get("toll",[])}
            for t in j.get("toll",[]):
                p=pm.get(t.get("c")) or {}
                for k in ("mis","drn","itc","src","u","asof"):
                    cur=str(t.get(k,"")).strip()
                    if (not cur or cur in ("غير معلن","—","لا خسائر مؤكدة","غير مؤكد")) and p.get(k):
                        if str(p[k]).strip() not in ("غير معلن","—",""): t[k]=p[k]
                # الأرقام نفسها: لا تُستبدل بقيمة نصية إن كانت السابقة رقمًا
                for k in ("d","w"):
                    if not str(t.get(k,"")).replace(",","").isdigit() and str(p.get(k,"")).replace(",","").isdigit():
                        t[k]=p[k]
        except Exception: pass

        # ② حارس: لا تُستبدل حصيلة فيها أرقام بأخرى فارغة
        # مرجع الجودة: الأفضل بين المحلي والمنشور
        ref=old
        try:
            pub=json.load(urllib.request.urlopen(
                "https://raw.githubusercontent.com/SoldiomAI/sanad-data/main/daily/intel.json",timeout=25))
            if _numc(pub.get("toll",[])) > _numc((old or {}).get("toll",[])): ref=pub
        except Exception: pass
        new_n=_numc(j.get("toll",[])); ref_n=_numc((ref or {}).get("toll",[]))
        if ref and ref.get("toll") and new_n < max(3,ref_n*0.7):
            print(f"🛡️ الحصيلة الجديدة أضعف ({new_n} مقابل {ref_n}) — أُبقيت الأقوى")
            json.dump(ref,open(INTEL,"w"),ensure_ascii=False,indent=1)
            return ref

        # ③ سجل التصحيحات
        try:
            prevmap={t.get("c"):t for t in (old or {}).get("toll",[])}
            chg=[]
            for t in j.get("toll",[]):
                p=prevmap.get(t.get("c"))
                if not p: continue
                for k,lbl in (("d","قتلى"),("w","جرحى"),("mis","صواريخ"),("drn","مسيّرات")):
                    a,b_=str(p.get(k,"")).strip(),str(t.get(k,"")).strip()
                    if a and b_ and a!=b_ and a.replace(",","").isdigit() and b_.replace(",","").isdigit():
                        chg.append({"c":t["c"],"f":t.get("f",""),"field":lbl,"from":a,"to":b_,
                            "src":t.get("src",""),"at":datetime.now(timezone.utc).isoformat(timespec="minutes")})
            if chg:
                try: cl=json.load(open(f"{OUT}/corrections.json"))
                except Exception: cl={"log":[]}
                cl["log"]=(cl.get("log",[])+chg)[-40:]
                cl["updated"]=datetime.now(timezone.utc).isoformat(timespec="minutes")
                json.dump(cl,open(f"{OUT}/corrections.json","w"),ensure_ascii=False,indent=1)
                print(f"📋 سجل التصحيحات: {len(chg)} رقمًا تغيّر")
        except Exception: pass

        j["updated"]=datetime.now(timezone.utc).isoformat(timespec="minutes")
        json.dump(j,open(INTEL,"w"),ensure_ascii=False,indent=1)
        bill(d,"الرَّاصِد")
        print(f"🛰️ الرَّاصِد: {len(j.get('toll',[]))} دول · {len(j.get('brk',[]))} عاجل")
        return j
    except Exception as e:
        print(f"Grok فشل: {str(e)[:100]}"); return old

INT=grok_intel()
if INT and INT.get("brk"):
    cats["عاجل"]=[{"head":b["h"],"src":b.get("s","X"),"grade":"حسن","link":b.get("u",""),"fa":False,"x":True,"official":str(b.get("s","")).lower().replace("@","") in OFFICIAL_HANDLES}
                  for b in INT["brk"]]
    json.dump({"updated":datetime.now(timezone.utc).isoformat(timespec="minutes"),"cats":cats},
        open(f"{OUT}/news.json","w"),ensure_ascii=False,indent=1)
    print(f"⚡ أضيف قسم عاجل: {len(cats['عاجل'])}")


# ═══ حساب الإسناد الفعلي: خمسة معايير لكل خبر ═══
def isnad(it, heads_all):
    """يحسب المعايير الخمسة ويعيد (درجة, تفصيل) — لا شارة تُمنح بلا حساب."""
    h=it.get("head",""); src=(it.get("src") or "").lower()
    c={}
    # مصدرٌ مؤسّسيٌّ أوّل: تدوينةُ المختبرِ عن نفسِه (en=True من مغذّياتِ EN_SRC
    # المباشرة: OpenAI/DeepMind/غوغل/HF) — القائلُ نفسُه يعلنُ خبرَه، فالاتصالُ
    # والعدالةُ في أعلاهما؛ ويبقى بلوغُ «صحيح» رهنَ الضبطِ أو الشاهدِ الثاني.
    _lab = bool(it.get("en"))
    # ١ الاتصال: مصدر أول بلا واسطة — الجهات الرسمية والوكالات الأم
    _t1 = any(t in src for t in TIER1)
    c["الاتصال"] = 2 if (it.get("official") or _t1 or _lab) else (1 if it.get("link") else 0)
    # ٢ عدالة المصدر: طبقة الناشر
    c["عدالة المصدر"] = 2 if (any(t in src for t in TIER1) or _lab) else (1 if any(t in src for t in TIER2) else 0)
    # ٣ الضبط: تحديد زمني أو رقمي يقبل التحقق
    c["الضبط"] = 1 if re.search(r"\d", h) else 0
    # ٤ عدم الشذوذ: لا يتفرّد عن بقية ما جُمع
    toks=set(re.findall(r"[\u0600-\u06FF]{4,}", h))
    kin=sum(1 for o in heads_all if o is not h and len(toks & set(re.findall(r"[\u0600-\u06FF]{4,}", o)))>=2)
    c["عدم الشذوذ"] = 1 if kin>0 else 0
    # ٥ انتفاء العلة: لم يُخفّض في التدقيق
    c["انتفاء العلة"] = 0 if it.get("flag") else 1
    sc=sum(c.values())                      # من ٧
    g = "صحيح" if (sc>=6 and c["عدالة المصدر"]==2 and c["انتفاء العلة"]==1) else \
        ("حسن" if sc>=3 else "ضعيف الإسناد")
    return g, c, sc

def apply_isnad():
    allh=[i["head"] for l in cats.values() for i in l]
    tally={}
    for l in cats.values():
        for it in l:
            g,c,sc=isnad(it,allh)
            it["grade"]=g; it["isnad"]=c; it["score"]=sc
            tally[g]=tally.get(g,0)+1
    print("⚖️ الإسناد المحسوب: "+" · ".join(f"{k} {v}" for k,v in tally.items()))

# ═══ المُدقِّق: مراجعة وتمحيص + تطوير القواعد ═══
def safe_json(path):
    """يقرأ JSON ويصلح علامات التنصيص المتطفلة داخل النصوص العربية."""
    raw=open(path,encoding="utf-8").read()
    raw=raw[raw.find("{"):raw.rfind("}")+1]
    try: return json.loads(raw)
    except Exception: pass
    out=[]
    for ln in raw.split("\n"):
        m=re.match(r'^(\s*"[A-Za-z_]+"\s*:\s*")(.*)("\s*,?\s*)$', ln)
        if m and '"' in m.group(2):
            out.append(m.group(1)+m.group(2).replace('"','«')+m.group(3))
        else: out.append(ln)
    return json.loads("\n".join(out))

@agent("mudaqqiq")
def naqid():
    """يراجع ما جُمع، يستبعد غير الصالح ويخفّض المشكوك فيه، ثم يكتب قواعد تمنع تكرار الخطأ."""
    if os.environ.get("SKIP_COUNCIL") or not GEMINI_KEY: return
    # 💸 نوبةٌ للنَّاقِد: كان يعملُ كلَّ دورةٍ (٤٨ مرّةً/يوم) بلا أيِّ بوّابة — وهو
    # تشغيلُ Gemini CLI وكيليٌّ بمهلةِ ٤٨٠ ثانية، أي أثقلُ بندٍ في الفاتورةِ وأخفاه.
    # القواعدُ تتطوّرُ بالتراكمِ لا بالتكرار (الإصدارُ ٥٠٤)، فنوبةُ ٣ ساعاتٍ تكفي.
    if not os.environ.get("FORCE_COUNCIL"):
        try: _cage=(time.time()-os.path.getmtime(f"{OUT}/council.json"))/3600.0
        except Exception: _cage=None
        _every=float(os.environ.get("NAQID_EVERY_H","3"))
        if _cage is not None and _cage<_every:
            return {"skipped":1,"why":f"نوبتُه بعد ~{max(0,round(_every-_cage,1))}س"}
    P=("أنت «المُدقِّق» في منصة سَنَد — وظيفتك مراجعة المواد وتمحيصها قبل النشر.\n"
       "١) اقرأ daily/news.json و daily/intel.json و daily/rules.json.\n"
       "٢) راجع المواد واستبعد ما لا يصلح للنشر: عناوين خارج موضوع قسمها، تكرار، مبالغة أو إثارة، ادعاء بلا مصدر، تناقض مع الحصيلة.\n"
       "٣) اكتب daily/council.json:\n"
       '   {"checked":عدد,"flags":[{"h":"العنوان حرفيًا","issue":"سبب الجرح","action":"خُفّض|حُذف|أُقرّ"}],"verdict":"جملة واحدة"}\n'
       "٤) الأهم — طوّر النظام: اكتب daily/rules.json محدّثًا ليمنع تكرار ما جرحته اليوم:\n"
       '   {"v":رقم_الإصدار+1,"block":["كلمة تدل على خبر خارج نطاقنا"],'
       '"route":{"فلسطين":["غزة","الضفة"],"الخليج":["الكويت","السعودية"],"عالم":[]},'
       '"notes":["درس تعلّمناه بجملة قصيرة"]}\n'
       "قواعد صارمة لـ block: يُستخدم فقط لموضوعات خارج نطاق المنصة كليًا (رياضة، ترفيه، مشاهير، "
       "سياسة محلية أجنبية لا صلة لها بالخليج أو الأزمة). "
       "ممنوع منعًا باتًا إضافة أي كلمة تخص: الأزمة، الخليج، إيران، أمريكا، النفط، الطاقة، "
       "المفاوضات، الهدنة، الضربات، أو أسماء أماكن وردت في الأخبار الجارية — "
       "فإن كان الخبر في القسم الخطأ فقط، عالجه عبر route لا block.\n"
       "لا تتجاوز ٢٤ نمطًا في block ولا ١٢ ملاحظة — احذف الأقدم إن لزم.\n"
       "مهم: لا تستخدم علامة التنصيص المزدوجة داخل النصوص إطلاقًا — استعمل «» بدلًا منها.\n"
       "استخدم أداة الكتابة لإنشاء الملفين فعليًا. لا تطبع شيئًا آخر.")
    env={**os.environ,"GEMINI_CLI_TRUST_WORKSPACE":"true","NODE_TLS_REJECT_UNAUTHORIZED":"0"}
    try:
        subprocess.run(["gemini","--skip-trust","-m","gemini-flash-latest","-y","-p",P],
            env=env,timeout=480,capture_output=True)
        c=safe_json(f"{OUT}/council.json")
    except Exception as e:
        print(f"النَّاقِد تخطّى: {str(e)[:80]}"); return {"failed":1,"why":str(e)[:110]}

    drop={f["h"][:28] for f in c.get("flags",[]) if f.get("action")=="حُذف"}
    down={f["h"][:28] for f in c.get("flags",[]) if f.get("action")=="خُفّض"}
    nd=nw=0
    for cat,lst in list(cats.items()):
        keep=[]
        for it in lst:
            h=it["head"]
            if any(d and (d in h or h[:28]==d) for d in drop): nd+=1; continue
            if any(w and (w in h or h[:28]==w) for w in down):
                it["grade"]="حسن"; it["flag"]="روجعت درجته"; nw+=1
            keep.append(it)
        if keep: cats[cat]=keep
        else: del cats[cat]

    # ── تشذيب القواعد المُكتسبة ──
    try:
        nr=safe_json(RULES)
        nr["block"]=[b for b in dict.fromkeys(nr.get("block",[])) if safe_pattern(b)][:24]
        nr["notes"]=list(dict.fromkeys(nr.get("notes",[])))[-12:]
        nr["v"]=max(int(nr.get("v",0)),R["v"]+1)
        nr["updated"]=datetime.now(timezone.utc).isoformat(timespec="minutes")
        json.dump(nr,open(RULES,"w"),ensure_ascii=False,indent=1)
        grew=len(nr["block"])-len(R["block"])
        print(f"🧬 تطوّر ذاتي: إصدار {nr['v']} · {len(nr['block'])} نمط (+{grew}) · {len(nr['notes'])} درس")
        mark("musannif","ok",f"إصدار {nr['v']} · {len(nr['block'])} نمط")
    except Exception as e:
        nr=R; print(f"القواعد لم تُحدَّث: {str(e)[:60]}")

    # ── سجل التطوّر ──
    try: ev=json.load(open(f"{OUT}/evolution.json"))
    except Exception: ev={"runs":[]}
    ev["runs"]=(ev.get("runs",[])+[{"t":datetime.now(timezone.utc).isoformat(timespec="minutes"),
        "checked":c.get("checked",0),"removed":nd,"downgraded":nw,
        "rules":len(nr.get("block",[])),"v":nr.get("v",0)}])[-40:]
    rec=ev["runs"][-6:]
    ev["trend"]=round(sum(r["removed"] for r in rec)/max(len(rec),1),1)
    ev["lessons"]=nr.get("notes",[])[-4:]
    json.dump(ev,open(f"{OUT}/evolution.json","w"),ensure_ascii=False,indent=1)

    c["applied"]={"removed":nd,"downgraded":nw}
    c["rules_v"]=nr.get("v",0)
    c["updated"]=datetime.now(timezone.utc).isoformat(timespec="minutes")
    json.dump(c,open(f"{OUT}/council.json","w"),ensure_ascii=False,indent=1)
    json.dump({"updated":c["updated"],"cats":cats},open(f"{OUT}/news.json","w"),ensure_ascii=False,indent=1)
    print(f"⚖️ المُدقِّق: استُبعد {nd} · خُفِّض {nw} · المتبقي {sum(len(v) for v in cats.values())}")

# ═══ المُستقرِئ: استقراء الساعات القادمة + محاسبة ذاتية ═══
FCAST=f"{OUT}/forecast.json"

@agent("mustaqri")
def mustaqri():
    """يستقرئ ما قد يقع، ويحاسب نفسه على استقرائه السابق."""
    try:
        prev=json.load(open(FCAST))
        age=(datetime.now(timezone.utc)-datetime.fromisoformat(prev["updated"])).total_seconds()/3600
    except Exception: prev,age=None,999
    if age<6 and not os.environ.get("FORCE_FORECAST"):
        print(f"⏱️ المُستقرِئ: يعمل بعد ~{max(0,round(6-age,1))}س")
        return {"skipped":1,"why":f"يعمل بعد ~{max(0,round(6-age,1))}س"}
    if not GROK_KEY: return
    if over_budget("المُستقرِئ"): return {"skipped":1,"why":"بلغ سقفَ الإنفاق اليوميّ"}

    heads=[i["head"] for l in cats.values() for i in l][:14]
    toll=", ".join(t.get("c","")+": "+str(t.get("d","")) for t in (INT or {}).get("toll",[]))
    review=""
    if prev and prev.get("scenarios"):
        review=("\n\nاستقراؤك السابق قبل %.1f ساعة كان:\n"%age + "\n".join(
            "- (%s%%) %s"%(x.get("p"),x.get("s","")) for x in prev["scenarios"]) +
            "\nقيّم بصدق ما وقع منه فعلًا وأضف الحقل review.")
    P=("أنت «المُستقرِئ» في منصة سَنَد. استقرئ ما قد يقع في الساعات القادمة بناءً على "
       "تصريحات ترامب والمسؤولين، والوقائع الجارية، والسوابق التاريخية المشابهة.\n\n"
       "الأخبار الحالية:\n- "+"\n- ".join(heads)+"\n\nالحصيلة: "+toll+review+"\n\n"
       "ابحث عن آخر تصريحات ترامب والبيت الأبيض وإيران خلال ١٢ ساعة، ثم أخرج JSON فقط:\n"
       '{"horizon":"النافذة الزمنية",'
       '"signals":[{"q":"التصريح أو الواقعة","who":"القائل","w":"عالٍ|متوسط|منخفض","u":"رابط المصدر"}],'
       '"scenarios":[{"s":"السيناريو","p":نسبة_رقم,"why":"المبرر مع السابقة التاريخية","watch":"المؤشر المؤكد أو النافي"}],'
       '"review":[{"s":"السيناريو السابق","r":"وقع|جزئيًا|لم يقع","note":"بجملة"}],'
       '"caveat":"تحذير صريح بأن هذا استقراء احتمالي لا يقين"}\n'
       "نوّعْ قائلي الإشارات قدرَ الإمكان (أطرافٌ متمايزة لا قائلٌ واحدٌ مكرّر) كي تتّضحَ زوايا المشهد. "
       "واجعل القائلين جهاتٍ مسمّاةً محدّدة (شخصٌ أو مؤسّسة) لا عباراتٍ عامّة كـ«تقارير إعلامية متعددة». "
       "قاعدةُ إسنادٍ صارمة: كلُّ إشارةٍ تُنسَبُ لقائلها مع رابطٍ من مصدره. "
       "لا تُقدّمْ حدثًا عسكريًّا غير مؤكّد (ضربٌ، اعتراضٌ، قتلى، صافرة) منسوبًا لجهةٍ رسميّةٍ "
       "كأنّه واقعٌ مثبت؛ إمّا برابطٍ من مصدرِه أو صياغةً كاحتمالٍ لا كخبرٍ مؤكّد.\n"
       "٣ سيناريوهات كحد أقصى ومجموع نسبها ١٠٠. لا تستخدم علامة تنصيص مزدوجة داخل النصوص. "
       "لا تذكر أسماء نماذج أو شركات. لا شيء خارج JSON.")
    body={"model":os.environ.get("GROK_MODEL","grok-4.3"),"input":[{"role":"user","content":P}],
        "tools":[{"type":"web_search"},{"type":"x_search"}],
        "max_output_tokens":3000,"max_tool_calls":3}
    try:
        req=urllib.request.Request("https://api.x.ai/v1/responses",data=json.dumps(body).encode(),
            headers={"Authorization":"Bearer "+GROK_KEY,"Content-Type":"application/json"})
        d=json.load(urllib.request.urlopen(req,timeout=300))
        txt="".join(c.get("text","") for o in d.get("output",[]) if o.get("type")=="message"
                    for c in o.get("content",[]))
        txt=txt.strip().removeprefix("```json").removeprefix("```").removesuffix("```").strip()
        j=json.loads(txt[txt.find("{"):txt.rfind("}")+1])
    except Exception as e:
        print("المُستقرِئ تخطّى: "+str(e)[:90]); return {"failed":1,"why":str(e)[:110]}

    # ── سجل الإصابة ──
    hist=(prev or {}).get("history",[])
    if prev and prev.get("scenarios"):
        prevs=[x.get("s","")[:40] for x in prev["scenarios"]]
        for r in j.get("review",[]):
            sc=r.get("s","")
            if r.get("r") in ("وقع","جزئيًا","لم يقع") and any(p[:20] in sc or sc[:20] in p for p in prevs):
                hist.append({"t":prev.get("updated",""),"s":sc[:70],"r":r["r"]})
    else: j["review"]=[]
    hist=hist[-24:]
    hit=sum(1 for h in hist if h["r"]=="وقع"); part=sum(1 for h in hist if h["r"]=="جزئيًا")
    j["history"]=hist
    j["score"]={"n":len(hist),"hit":hit,"partial":part,
        "acc":round((hit+part*0.5)/max(len(hist),1)*100)}
    # حارسُ الإسناد للمؤشرات: ادّعاءُ حدثٍ عسكريٍّ صلبٍ منسوبًا لجهةٍ بلا مصدرٍ يُتحقَّق منه يُسقَط،
    # كي لا نُقدّم «ضربَ أهدافٍ في الكويت» على عهدةِ نموذجٍ لغويّ كأنّه خبرٌ مؤكّد.
    _sig=j.get("signals",[]) or []
    _kept=[s for s in _sig if not (any(w in str(s.get("q","")) for w in _HARD_EVENT) and not _ok_url(s.get("u")))]
    if len(_kept)!=len(_sig): print(f"🛡️ المُستقرِئ: أُسقط {len(_sig)-len(_kept)} مؤشرَ حدثٍ بلا مصدر")
    j["signals"]=_kept
    j["updated"]=datetime.now(timezone.utc).isoformat(timespec="minutes")
    json.dump(j,open(FCAST,"w"),ensure_ascii=False,indent=1)
    bill(d,"المُستقرِئ")
    print("🔮 الاستقراء: %d سيناريو · %d إشارة · دقة تراكمية %d%% (%d سابقة)"%(
        len(j.get("scenarios",[])),len(j.get("signals",[])),j["score"]["acc"],len(hist)))

# ═══ المَنبع: بيانات رسمية من الجهات مباشرة (أعلى درجات الاتصال) ═══
OFFI=f"{OUT}/official.json"

@agent("manba")
def manba():
    """يجلب آخر بيان رسمي من كل جهة — مصدر أول بلا واسطة."""
    try:
        old=json.load(open(OFFI))
        age=(datetime.now(timezone.utc)-datetime.fromisoformat(old["updated"])).total_seconds()/3600
    except Exception: old,age=None,999
    old=old or {}
    go,why = due("manba",age,14)
    if not go and not os.environ.get("FORCE_OFFICIAL"):
        print(f"⏱️ المَنبع: {why}"); return {"skipped":1,"why":why}
    if not GROK_KEY: return
    if over_budget("المَنبع"): return {"skipped":1,"why":"بلغ سقفَ الإنفاق اليوميّ"}
    B=[("القيادة المركزية الأمريكية CENTCOM، وزارة الكهرباء والماء الكويتية، "
        "قوة الإطفاء العام الكويتية، وكالة الأنباء الكويتية كونا، وزارة الداخلية الكويتية"),
       ("وزارة الصحة الكويتية، الداخلية أو الدفاع المدني السعودي، وزارة الخارجية الإماراتية، "
        "وزارة الخارجية القطرية، وزارة الداخلية البحرينية، وزارة الخارجية العُمانية")]
    BATCH=B[(datetime.now(timezone.utc).hour//4)%2]
    P=("ابحث في منصة إكس والمواقع الرسمية عن آخر بيان أو منشور رسمي من كل جهة أدناه "
       "خلال ١٢ ساعة الماضية بشأن الأزمة الجارية.\n"
       "الجهات: "+BATCH+".\n"
       "لكل جهة أعطني الحساب الرسمي الموثّق الفعلي كما هو على إكس — لا تخترع حسابًا — "
       "وآخر منشور ذي صلة مترجمًا للعربية إن لزم، ترجمةً أمينة بلا تهويل.\n"
       'أخرج JSON فقط: [{"c":"البلد","f":"إيموجي العلم","e":"اسم الجهة بالعربية",'
       '"h":"@الحساب","p":"نص البيان بإيجاز","t":"الوقت التقريبي","u":"رابط المنشور"}]\n'
       "إن لم تجد منشورًا حديثًا لجهة فاحذفها من القائمة. "
       "لا تستخدم علامة تنصيص مزدوجة داخل النصوص. لا شيء خارج JSON.")
    body={"model":os.environ.get("GROK_MODEL","grok-4.3"),"input":[{"role":"user","content":P}],
        "tools":[{"type":"x_search"},{"type":"web_search"}],
        "max_output_tokens":2600,"max_tool_calls":3}
    try:
        req=urllib.request.Request("https://api.x.ai/v1/responses",data=json.dumps(body).encode(),
            headers={"Authorization":"Bearer "+GROK_KEY,"Content-Type":"application/json"})
        d=json.load(urllib.request.urlopen(req,timeout=420))
        txt="".join(c.get("text","") for o in d.get("output",[]) if o.get("type")=="message"
                    for c in o.get("content",[]))
        txt=txt.strip().removeprefix("```json").removeprefix("```").removesuffix("```").strip()
        lst=json.loads(txt[txt.find("["):txt.rfind("]")+1])
        lst=[x for x in lst if x.get("h","").startswith("@") and x.get("p")]
        if not lst: raise ValueError("قائمة فارغة")
        # ختمُ الالتقاطِ الآليّ (cap): لا يُخدَعُ بتاريخٍ نصّيٍّ متيبّس مثل «اليوم» الذي يبقى
        # «اليوم» بعد يوم. ونُحوّلُ «اليوم/أمس» إلى تاريخٍ مطلقٍ عند الالتقاطِ فلا يتعفّن العرض.
        _now=datetime.now(timezone.utc); _now_iso=_now.isoformat(timespec="minutes")
        _kd=(_now+timedelta(hours=3)).date()
        _ARM=["يناير","فبراير","مارس","أبريل","مايو","يونيو","يوليو","أغسطس","سبتمبر","أكتوبر","نوفمبر","ديسمبر"]
        _abs=lambda d:f"{d.day} {_ARM[d.month-1]} {d.year}"
        keep={((x.get("h") or "").lower() or "w:"+str(x.get("e",""))):x
              for x in (old or {}).get("src",[])}
        for x in lst:
            x["cap"]=_now_iso
            _t=str(x.get("t",""))
            if "اليوم" in _t: x["t"]=_t.replace("اليوم",_abs(_kd))
            elif "أمس" in _t: x["t"]=_t.replace("أمس",_abs(_kd-timedelta(days=1)))
            keep[x["h"].lower()]=x
        # الطزاجة: يبقى بيانُ آخرِ ٣٠ ساعة (بالختمِ الآليّ)، أو ما تاريخُه اليومَ/أمسِ إن لم
        # يكن له ختمٌ بعد — فلا يُفرَّغُ القسمُ عند الانتقال، ولا يبقى بيانٌ متعفّن. والأحدثُ أوّلًا.
        def _fresh_cap(x):
            c=x.get("cap")
            if c:
                try: return (_now-datetime.fromisoformat(c)).total_seconds()<=30*3600
                except Exception: pass
            return not _stmt_old_days(x.get("t"),1)   # بلا ختم: يُبقى إن كان تاريخُه اليومَ أو أمس
        merged=sorted([x for x in keep.values() if _fresh_cap(x)],
                      key=lambda x:x.get("cap",""),reverse=True)[:14]
        json.dump({"updated":datetime.now(timezone.utc).isoformat(timespec="minutes"),"src":merged},
            open(OFFI,"w"),ensure_ascii=False,indent=1)
        bill(d,"المَنبع")
        print("📡 المَنبع: +%d جهة (المجموع %d)"%(len(lst),len(merged)))
    except Exception as e:
        print("المَنبع تخطّى: "+str(e)[:90])
        return {"failed":1,"why":str(e)[:110]}

manba()

# ═══ سلكُ المَنبع الحرّ: يُبقي «من المَنبع» محدَّثًا كلَّ دورةٍ بلا كلفة ═══
# بين تشغيلَي المَنبع المدفوعَين (كلّ ١٢ ساعة) نجلبُ آخرَ ما نشرته وكالاتُ الأنباء
# الرسميّةُ نفسُها عبر «أخبار غوغل RSS» — عناوينُ حقيقيّةٌ من موقع الوكالة الرسميّ،
# لا تأليفَ ولا مفتاح. لا يمسُّ ختمَ updated (مدارَ نوبةِ المَنبع) بل يضيفُ wired.
_WIRE_AG=[("الكويت","🇰🇼","وكالة الأنباء الكويتية (كونا)","site:kuna.net.kw"),
          ("السعودية","🇸🇦","وكالة الأنباء السعودية (واس)","site:spa.gov.sa"),
          ("الإمارات","🇦🇪","وكالة أنباء الإمارات (وام)","site:wam.ae"),
          ("قطر","🇶🇦","وكالة الأنباء القطرية (قنا)","site:qna.org.qa"),
          ("البحرين","🇧🇭","وكالة أنباء البحرين (بنا)","site:bna.bh")]

def _tok_sim(a,b):
    A=set(re.findall(r"[؀-ۿ]{3,}",str(a or ""))); B=set(re.findall(r"[؀-ۿ]{3,}",str(b or "")))
    return len(A&B)/max(1,min(len(A) or 1,len(B) or 1))

def manba_wire():
    from email.utils import parsedate_to_datetime
    try: j=json.load(open(OFFI))
    except Exception: j={"updated":datetime.now(timezone.utc).isoformat(timespec="minutes"),"src":[]}
    now=datetime.now(timezone.utc); now_iso=now.isoformat(timespec="minutes")
    _ARM=["يناير","فبراير","مارس","أبريل","مايو","يونيو","يوليو","أغسطس","سبتمبر","أكتوبر","نوفمبر","ديسمبر"]
    keep={((x.get("h") or "").lower() or "w:"+str(x.get("e",""))):x for x in j.get("src",[])}
    added=0
    for c,f,e,q in _WIRE_AG:
        try:
            url="https://news.google.com/rss/search?q="+_up.quote(q)+"&hl=ar&gl=KW&ceid=KW:ar"
            req=urllib.request.Request(url,headers={"User-Agent":"Mozilla/5.0"})
            root=ET.fromstring(urllib.request.urlopen(req,timeout=25).read())
            best=None
            for it in root.iter("item"):
                title=clean(it.findtext("title","")); head=title.rsplit(" - ",1)[0]
                head=re.sub(r"^(?:Kuna|KUNA|كونا|واس|وام|قنا|بنا|عام|سياسي|اقتصادي|رياضي|ثقافي|أخبار)\s*[/:：\-]\s*","",head).strip()
                try: dt=parsedate_to_datetime(clean(it.findtext("pubDate",""))).astimezone(timezone.utc)
                except Exception: continue
                if (now-dt).total_seconds()>36*3600 or len(head)<15 or blocked(head): continue
                if best is None or dt>best[0]: best=(dt,head,clean(it.findtext("link","")))
            if not best: continue
            dt,head,link=best
            prev=keep.get("w:"+e)
            if prev and prev.get("p")==head: continue          # لا جديدَ لدى الجهة
            # لا نُكرّرُ بيانًا جلبه المَنبعُ المدفوعُ نفسُه لنفس المضمون
            if any(_tok_sim(head,x.get("p",""))>0.6 for x in keep.values()): continue
            kd=(dt+timedelta(hours=3))                         # عرضُ التاريخ بيوم الكويت
            keep["w:"+e]={"c":c,"f":f,"e":e,"h":"","p":head,
                "t":f"{kd.day} {_ARM[kd.month-1]} {kd.year}","u":link,"cap":now_iso,"wire":True}
            added+=1
        except Exception: continue
    def _fresh(x):
        try: return (now-datetime.fromisoformat(x.get("cap",""))).total_seconds()<=30*3600
        except Exception: return not _stmt_old_days(x.get("t"),1)
    merged=sorted([x for x in keep.values() if _fresh(x)],
                  key=lambda x:x.get("cap",""),reverse=True)[:14]
    if added or merged!=j.get("src"):
        json.dump({"updated":j.get("updated") or now_iso,"wired":now_iso,"src":merged},
            open(OFFI,"w"),ensure_ascii=False,indent=1)
    print(f"🧵 سلكُ المَنبع الحرّ: +{added} وكالة (المجموع {len(merged)})")

try: manba_wire()
except Exception as e: print("سلكُ المَنبع تخطّى: "+str(e)[:80])

# ═══ المُطابِق: يقابل أرقام الحصيلة بمصدر مستقل ═══
@agent("mutabiq")
def mutabiq():
    """يتحقق من أرقام الحصيلة عبر بحث مستقل ويصنّفها: مطابق / متباين / غير موثّق."""
    try: t=json.load(open(INTEL))
    except Exception: return
    # توفير: الحصيلة معطّلة (لا أرقام) — فلا داعيَ لإنفاقِ نداءِ Grok على مقابلةِ لا شيء.
    if not (t.get("toll") or []):
        return {"skipped":1,"why":"الحصيلةُ معطّلة — لا أرقامَ تُطابَق"}
    try:
        v=json.load(open(f"{OUT}/verify.json"))
        if v.get("src_updated")==t.get("updated"):
            print("⏱️ المُطابِق: لا أرقام جديدة تحتاج مقابلة")
            return {"skipped":1,"why":"لا أرقام جديدة"}
    except Exception: pass
    if not GROK_KEY: return
    if over_budget("المُطابِق"): return {"skipped":1,"why":"بلغ سقفَ الإنفاق اليوميّ"}
    rows="\n".join("- %s: قتلى %s، جرحى %s (المُعلن: %s)"%(x.get("c"),x.get("d"),x.get("w"),x.get("src","غير مذكور"))
                    for x in t.get("toll",[]))
    P=("تحقّق من هذه الأرقام عبر مصادر مستقلة (وكالات دولية، أمم متحدة، جهات رسمية) "
       "وقُل لكلٍّ منها هل تطابق ما هو منشور أم تتباين.\n"+rows+"\n\n"
       'أخرج JSON فقط: [{"c":"البلد","r":"مطابق|متباين|غير موثّق","alt":"الرقم البديل إن وُجد",'
       '"by":"الجهة المستقلة","note":"سطر واحد"}]\n'
       "كن صارمًا: إن لم تجد مصدرًا مستقلًا فاكتب غير موثّق. "
       "لا تستخدم علامة تنصيص مزدوجة داخل النصوص. لا شيء خارج JSON.")
    try:
        body={"model":os.environ.get("GROK_MODEL","grok-4.3"),"input":[{"role":"user","content":P}],
            "tools":[{"type":"web_search"}],"max_output_tokens":2000,"max_tool_calls":4}
        req=urllib.request.Request("https://api.x.ai/v1/responses",data=json.dumps(body).encode(),
            headers={"Authorization":"Bearer "+GROK_KEY,"Content-Type":"application/json"})
        d=json.load(urllib.request.urlopen(req,timeout=300))
        txt="".join(c.get("text","") for o in d.get("output",[]) if o.get("type")=="message"
                    for c in o.get("content",[]))
        txt=txt.strip().removeprefix("```json").removeprefix("```").removesuffix("```").strip()
        lst=json.loads(txt[txt.find("["):txt.rfind("]")+1])
        ok=sum(1 for x in lst if x.get("r")=="مطابق")
        json.dump({"updated":datetime.now(timezone.utc).isoformat(timespec="minutes"),
            "src_updated":t.get("updated"),"matched":ok,"total":len(lst),"rows":lst},
            open(f"{OUT}/verify.json","w"),ensure_ascii=False,indent=1)
        bill(d,"المُطابِق")
        print("🔍 المُطابِق: %d/%d رقمًا مطابقًا لمصدر مستقل"%(ok,len(lst)))
    except Exception as e:
        print("المُطابِق تخطّى: "+str(e)[:80])
        return {"failed":1,"why":str(e)[:110]}

mutabiq()

# ═══ التحذيرات الرسمية: ما يحتاجه المواطن الآن ═══
ALERTS=f"{OUT}/alerts.json"

def _vague_when(s):
    """تاريخٌ غامض: اسمُ شهرٍ عربيٍّ بلا يومٍ محدَّد («يوليو 2026») — علامةُ توجيهٍ
    قديمٍ قائمٍ يُعادُ بيعُه كأنّه اليوم، فلا يُقبَل في قسمٍ سياديّ."""
    s=str(s or "")
    if not any(m in s for m in _AR_MON): return False
    return not any(_AR_MON.get(m.group(2)) for m in re.finditer(r"(\d{1,2})\s+([^\s0-9]+)",s))

def _alert_stale(x, now=None):
    """يُسقِطُ التحذيرَ غيرَ الحديث: تاريخُه الصريحُ أقدمُ من يومين، أو تاريخُه غامضٌ
    شهريّ، أو ختمُ التقاطِه (cap) أقدمُ من ٤٨ ساعة."""
    w=x.get("when")
    if _vague_when(w) or _stmt_old_days(w,3): return True
    try:
        now=now or datetime.now(timezone.utc)
        if (now-datetime.fromisoformat(x["cap"])).total_seconds()>48*3600: return True
    except Exception: pass
    return False

@agent("munabbih")
def munabbih():
    """يجمع التحذيرات والتوجيهات الرسمية العملية + تنبيهات الجهات من الشائعات."""
    try:
        old=json.load(open(ALERTS))
        age=(datetime.now(timezone.utc)-datetime.fromisoformat(old["updated"])).total_seconds()/3600
    except Exception: old,age=None,999
    if age<8 and not os.environ.get("FORCE_ALERTS"):
        print(f"⏱️ المُنبِّه: يعمل بعد ~{max(0,round(8-age,1))}س")
        return {"skipped":1,"why":f"يعمل بعد ~{max(0,round(8-age,1))}س"}
    if not GROK_KEY: return
    if over_budget("المُنبِّه"): return {"skipped":1,"why":"بلغ سقفَ الإنفاق اليوميّ"}
    P=("ابحث عن آخر التحذيرات والتوجيهات الرسمية الصادرة عن جهات الكويت والخليج بشأن الأزمة "
       "خلال ٧٢ ساعة فقط: الداخلية، الدفاع، الإطفاء، الصحة، الكهرباء والماء، الطيران المدني، الدفاع المدني، الأرصاد.\n"
       "ادرج نوعين:\n"
       "أ) تحذير أو توجيه عملي للمواطنين (إخلاء، ملاجئ، مجال جوي، مياه، كهرباء، طوارئ).\n"
       "ب) تنبيه رسمي من تداول أخبار غير موثوقة أو شائعات أو حسابات مجهولة.\n"
       'أخرج JSON فقط: [{"kind":"تحذير|تنبيه من شائعة","body":"الجهة",'
       '"txt":"نص التوجيه بإيجاز","act":"ما يفعله المواطن بجملة","u":"رابط",'
       '"when":"تاريخ الصدور المحدد: يوم شهر سنة وساعة إن عُرفت، مثل 26 يوليو 2026 14:00"}]\n'
       "٦ عناصر كحد أقصى من جهات رسمية فقط. لا تُدرِجْ توجيهًا قائمًا منذ أيامٍ أو أسابيع "
       "وإن ظلّ ساريًا — الأحدثَ فقط، وما جهلتَ تاريخَ صدورِه المحدَّد فلا تُدرِجْه أصلًا. "
       "لا تنصيص مزدوج داخل النصوص. لا شيء خارج JSON.")
    # توفير: النموذج الأخفّ (grok-4.3) وبحثٌ أقلّ يكفيان لالتقاطِ التحذيراتِ الرسميّة —
    # كان «المُنبِّه» ٦٤٪ من الإنفاق على النموذجِ الثقيل. الجودةُ يحرسُها إسقاطُ التحذيرِ بلا مصدر.
    body={"model":os.environ.get("GROK_MODEL","grok-4.3"),"input":[{"role":"user","content":P}],
        "tools":[{"type":"x_search"},{"type":"web_search"}],
        "max_output_tokens":2000,"max_tool_calls":4}
    try:
        req=urllib.request.Request("https://api.x.ai/v1/responses",data=json.dumps(body).encode(),
            headers={"Authorization":"Bearer "+GROK_KEY,"Content-Type":"application/json"})
        d=json.load(urllib.request.urlopen(req,timeout=420))
        txt="".join(c.get("text","") for o in d.get("output",[]) if o.get("type")=="message"
                    for c in o.get("content",[]))
        txt=txt.strip().removeprefix("```json").removeprefix("```").removesuffix("```").strip()
        lst=json.loads(txt[txt.find("["):txt.rfind("]")+1])
        lst=[x for x in lst if x.get("body") and x.get("txt")]
        # حارسُ الإسناد: تحذيرٌ رسميٌّ (إخلاء/صافرة/طوارئ) بلا رابطٍ يُتحقَّق منه لا يُنشَر —
        # لا نُطلقُ إنذارًا باسمِ جهةٍ سياديّةٍ على عهدةِ نموذجٍ لغويّ. تنبيهُ الشائعاتِ إرشاديٌّ فيبقى.
        _before=len(lst)
        lst=[x for x in lst if x.get("kind")!="تحذير" or _ok_url(x.get("u"))][:6]
        if _before!=len(lst): print(f"🛡️ المُنبِّه: أُسقط {_before-len(lst)} تحذيرًا بلا مصدرٍ موثّق")
        # 🛡️ حارسُ الطزاجة: توجيهٌ بتاريخٍ غامضٍ شهريٍّ أو أقدمَ من يومين لا يُنشَر —
        # ختمُ الملفِّ طازجٌ لكن لا نسمحُ للمضمونِ القديمِ أن يتخفّى وراءه.
        _now_iso=datetime.now(timezone.utc).isoformat(timespec="minutes")
        for x in lst: x["cap"]=_now_iso
        _b2=len(lst); lst=[x for x in lst if not _alert_stale(x)]
        if _b2!=len(lst): print(f"🛡️ المُنبِّه: أُسقط {_b2-len(lst)} توجيهًا قديمًا أو غامضَ التاريخ")
        # الفراغُ حالةٌ مُعلَنةٌ لا عطلٌ مبتلَع: لا نرفعُ استثناءً (كان يُبتلَعُ فيُنشَرُ
        # «سليم» كذبًا)، بل نُبلِّغُ تخطّيًا صريحًا يرصدُه حارسُ الصحّة إن طال.
        if not lst:
            bill(d,"المُنبِّه")
            print("⚠️ المُنبِّه: لا تحذيراتٍ مطابقةً في النافذة")
            return {"skipped":1,"why":"لا تحذيراتٍ مطابقةً في النافذة"}
        bill(d,"المُنبِّه")
        json.dump({"updated":datetime.now(timezone.utc).isoformat(timespec="minutes"),"list":lst},
            open(ALERTS,"w"),ensure_ascii=False,indent=1)
        w=sum(1 for x in lst if x.get("kind")=="تحذير")
        print(f"⚠️ المُنبِّه: {w} تحذيرًا · {len(lst)-w} تنبيهًا من الشائعات")
    except Exception as e:
        print("المُنبِّه تخطّى: "+str(e)[:90])
        return {"failed":1,"why":str(e)[:110]}

munabbih()

# ═══ سلكُ التحذيرات الحرّ: «تحذيراتٌ رسمية» حديثةٌ كلَّ دورةٍ بلا كلفة ═══
# بين نوباتِ المُنبِّه المدفوعةِ (كلّ ٨ ساعات) يجلبُ عناوينَ تحذيراتِ الدفاعِ المدنيّ
# والداخليّةِ والطيرانِ المدنيِّ من «أخبار غوغل RSS» — من منافذَ بدرجةِ «صحيح/حسن»
# فقط، وبتاريخِ نشرٍ خلال ٤٨ ساعة — ويُطهِّرُ الملفَّ من القديمِ كلَّ دورةٍ أيضًا.
_ALERT_WIRE_Q=[
 '"الدفاع المدني" OR "وزارة الداخلية" (تحذير OR تنبيه OR إخلاء OR صافرات OR طوارئ) الكويت',
 '(الكويت OR السعودية OR البحرين) ("الدفاع المدني" OR "الطيران المدني") (تعليق OR تحذير OR إغلاق OR استئناف)',
 # توسيعُ التغطيةِ الخليجيّة: قسمٌ سياديٌّ بقيَ فارغًا ٦ أيّامٍ باستعلامين فقط
 '(الإمارات OR قطر OR عُمان) ("الدفاع المدني" OR "الطيران المدني" OR "الداخلية") (تحذير OR تنبيه OR إغلاق OR طوارئ)',
 '(الأرصاد OR "الأرصاد الجوية") (تحذير OR إنذار OR تنبيه) (الكويت OR السعودية OR الإمارات OR قطر OR البحرين OR عُمان)',
 '("وزارة الصحة" OR "الكهرباء والماء") (تحذير OR تنبيه OR طوارئ OR انقطاع) (الكويت OR الخليج)',
 '(إغلاق OR تعليق OR استئناف) (المطار OR الملاحة OR "حركة الطيران") (الكويت OR الخليج)',
]
def alerts_wire():
    from email.utils import parsedate_to_datetime
    try: j=json.load(open(ALERTS))
    except Exception: j=None
    now=datetime.now(timezone.utc); now_iso=now.isoformat(timespec="minutes")
    _ARM=["يناير","فبراير","مارس","أبريل","مايو","يونيو","يوليو","أغسطس","سبتمبر","أكتوبر","نوفمبر","ديسمبر"]
    # بصمةٌ محليّة (_rid تُعرَّف لاحقًا في قسمِ الشائعات — السكربتُ تسلسليّ)
    _h=lambda c: hashlib.md5(re.sub(r"\s+","",str(c or "")).encode("utf-8")).hexdigest()[:10]
    cur=(j or {}).get("list",[])
    for x in cur: x.setdefault("cap",now_iso)          # ختمُ التقاطٍ لعناصرِ المُنبِّه عند أوّل مرور
    keep={_h(x.get("txt","")):x for x in cur}
    added=0
    for q in _ALERT_WIRE_Q:
        try:
            url="https://news.google.com/rss/search?q="+_up.quote(q)+"&hl=ar&gl=KW&ceid=KW:ar"
            req=urllib.request.Request(url,headers={"User-Agent":"Mozilla/5.0"})
            root=ET.fromstring(urllib.request.urlopen(req,timeout=25).read())
            n=0
            for it in root.iter("item"):
                title=clean(it.findtext("title","")); head=title.rsplit(" - ",1)[0]
                src_=title.rsplit(" - ",1)[-1] if " - " in title else ""
                if grade(src_) not in ("صحيح","حسن"): continue   # منافذُ معتبَرةٌ فقط في قسمٍ سياديّ
                try: dt=parsedate_to_datetime(clean(it.findtext("pubDate",""))).astimezone(timezone.utc)
                except Exception: continue
                if (now-dt).total_seconds()>72*3600 or len(head)<20 or blocked(head): continue
                rid=_h(head)
                if rid in keep: continue
                if any(_tok_sim(head,x.get("txt",""))>0.6 for x in keep.values()): continue
                kd=dt+timedelta(hours=3)
                keep[rid]={"kind":"تحذير","body":src_,"txt":head,"u":clean(it.findtext("link","")),
                    "when":f"{kd.day} {_ARM[kd.month-1]} {kd.year}","cap":now_iso,"wire":True}
                added+=1; n+=1
                if n>=3: break
        except Exception: continue
    merged=sorted([x for x in keep.values() if not _alert_stale(x,now)],
                  key=lambda x:x.get("cap",""),reverse=True)[:8]
    purged=len(keep)-len(merged)
    if added or purged or j is None or merged!=cur:
        # ختمُ التحديثِ يتبعُ المضمونَ لا النوبة: إن دخلَ تحذيرٌ جديدٌ فالملفُّ
        # طازجٌ فعلًا. (كان الختمُ يُحفَظُ من نوبةِ المُنبِّه، فبقيَ عالقًا على
        # ١ أغسطس بينما السلكُ يعملُ — فبدا القسمُ حيًّا وهو ميّت.)
        json.dump({"updated":(now_iso if added else ((j or {}).get("updated") or now_iso)),
                   "wired":now_iso,"list":merged},
            open(ALERTS,"w"),ensure_ascii=False,indent=1)
    print(f"🧵 سلكُ التحذيرات الحرّ: +{added} · طُهّر {purged} قديمًا (المجموع {len(merged)})")

try: alerts_wire()
except Exception as e: print("سلكُ التحذيرات تخطّى: "+str(e)[:80])

# 📣 المُنادي — يُشعِرُ تطبيقَ سَنَد بالتحذيرِ الرسميِّ الجديدِ وحدَه. موضعُه هنا
# مقصود: بعدَ استقرارِ alerts.json نهائيًّا (المُنبِّه ثمّ السلك)، فلا يُرسَلُ
# تحذيرٌ ثمّ يُطهَّرُ بعدَ لحظةٍ لقِدَمِه أو غموضِ تاريخِه. بلا سرِّ Firebase:
# تخطٍّ صامت.
_run_aux("push_fcm","push_alerts","push_fcm")

# ═══════════════ سَنَد تحت المجهر: رصدُ الشائعات بسلسلة إسنادٍ ثلاثيّة ═══════════════
# لا يُنشَر حكمٌ قاطعٌ إلا بما تتّفق عليه ثلاثةُ وكلاء: المُلتَقِط يجمع، والمُخرِّج يبحث
# ويُثبت المصدر، والفاحِص يفتح كلَّ رابطٍ بنفسه ويتأكّد أنه حيٌّ ويحتوي الادعاء. ما لم
# يُثبَتْ بمصدرٍ مفتوحٍ محقَّق يبقى «قيد التحقق» — الوفرةُ بلا هذه البوابة أسرعُ طريقٍ
# لنشر مصدرٍ مهلوس، وهو الفشلُ الوحيد الذي لا رجعةَ منه.
RUMORS_F=f"{OUT}/rumors.json"
RUMOR_BACKFILL_DONE=f"{OUT}/rumors_backfill.done"
_RUMOR_CAP=float(os.environ.get("RUMOR_DAILY_CAP_USD","0.15"))       # سقفٌ يوميٌّ صارمٌ للوكلاء المدفوعة
_RUMOR_BACKFILL_CAP=float(os.environ.get("RUMOR_BACKFILL_CAP_USD","1.50"))
_TIER2_ALERT=int(os.environ.get("RUMOR_TIER2_ALERT","3"))           # عتبةُ الحِمل: >٣ «قيد التحقق» باليوم = إشارةُ إجهاد
_RUMOR_BILLED=("المُلتَقِط","المُخرِّج","المُنقِّح")                  # الفاحِصُ مجّانيٌّ بالكامل

def _rumor_spent_today():
    try:
        c=json.load(open(f"{OUT}/cost.json"))
        if c.get("day")!=datetime.now(timezone.utc).strftime("%Y-%m-%d"): return 0.0
        return sum(c.get("by",{}).get(n,0) for n in _RUMOR_BILLED)
    except Exception: return 0.0

def _grok(P, max_tok=2500, max_calls=6, tools=True):
    """نداءٌ واحدٌ لـGrok مع أدوات البحث — يعيد (الردّ، النصّ) للفوترة والتحليل."""
    body={"model":os.environ.get("GROK_MODEL","grok-4.3"),
          "input":[{"role":"user","content":P}],"max_output_tokens":max_tok}
    if tools: body["tools"]=[{"type":"x_search"},{"type":"web_search"}]; body["max_tool_calls"]=max_calls
    req=urllib.request.Request("https://api.x.ai/v1/responses",data=json.dumps(body).encode(),
        headers={"Authorization":"Bearer "+GROK_KEY,"Content-Type":"application/json"})
    d=json.load(urllib.request.urlopen(req,timeout=420))
    txt="".join(c.get("text","") for o in d.get("output",[]) if o.get("type")=="message"
                for c in o.get("content",[]))
    txt=txt.strip().removeprefix("```json").removeprefix("```").removesuffix("```").strip()
    return d, txt

def _json_list(txt):
    try: return json.loads(txt[txt.find("["):txt.rfind("]")+1])
    except Exception: return []

def _rid(claim):
    return hashlib.md5(re.sub(r"\s+","",str(claim or "")).encode("utf-8")).hexdigest()[:10]

def _fetch_body(u, timeout=15):
    """يفتح الرابط ويقرأ جسمه نصًّا — مجّانًا عبر urllib، بلا أيّ مفتاح."""
    try:
        req=urllib.request.Request(u,headers={"User-Agent":"Mozilla/5.0"})
        raw=urllib.request.urlopen(req,timeout=timeout).read()[:400000]
        return clean(raw.decode("utf-8","ignore"))
    except Exception: return ""

def _claim_in_body(claim, body):
    """مطابقةٌ تقريبيّة: هل تظهر كلماتُ الادعاء الدالّة في جسم الصفحة فعلًا؟"""
    words=re.findall(r"[؀-ۿ]{4,}", str(claim or ""))[:10]
    if not words: return False
    hit=sum(1 for w in words if w in body)
    return hit >= max(2, len(words)//2)

def _fahis_check(u, claim):
    """الفاحِص: يفتح الرابط، يتأكّد أنه حيّ، وأنه يحتوي الادعاء أو أنه من منفذٍ معتبَر."""
    u=str(u or "")
    if not _ok_url(u): return {"u":u,"ok":False,"live":False,"has":False,"t":"غير مُسند"}
    body=_fetch_body(u); live=bool(body)
    has=_claim_in_body(claim, body) if body else False
    t=grade(u)                                     # درجةُ النطاقِ نفسِه من قوائم TIER
    return {"u":u,"ok":bool(live and (has or t in ("صحيح","حسن"))),"live":live,"has":has,"t":t}

# ألفاظُ الحدثِ العسكريِّ الجسيم — لا نُثبّتُها «صحّ» عبر مسارِ الشائعات (للأخبارِ أنبوبُها بمصادره)
_WAR=("هجوم","هجمات","صاروخ","مسير","مسيّر","استهد","قصف","ضرب","اعتراض","غارة",
      "قتلى","قتيل","جرحى","انفجار","تفجير","قاعدة","عدوان","جاسوس","جواسيس","احتلال","سيطرة")
def _is_grave(claim): return any(w in str(claim or "") for w in _WAR)
def _looks_dateish(s): return any(m in str(s or "") for m in _AR_MON)   # فيه اسمُ شهرٍ = عنصرُ أرشيفٍ مؤرَّخ

@agent("multaqit")
def _rumor_collect(paid_ok):
    """المُلتَقِط: يجمع الادعاءات المنتشرة — مجّانًا من تنبيهات المُنبِّه، ثم بحثٌ مسقوف."""
    cands=[]; now_iso=datetime.now(timezone.utc).isoformat(timespec="minutes")
    # (أ) مجّانًا: إشاراتُ الشائعات التي رصدها المُنبِّه أصلًا
    try:
        for x in json.load(open(ALERTS)).get("list",[]):
            if "شائعة" in (x.get("kind") or ""):
                c=clean(x.get("txt") or x.get("body") or "")
                if len(c)>12: cands.append({"claim":c,"spread":"تنبيه رسميّ","u":x.get("u",""),"first_seen":now_iso})
    except Exception: pass
    # (ب) مدفوعٌ مسقوف: ما يُتداول على منصّة إكس والويب
    if paid_ok:
        P=("ارصد أبرز الادعاءات والشائعات المنتشرة حاليًا في التداول (منصّة إكس، واتساب، المنتديات) "
           "حول الكويت والخليج وإيران والمنطقة خلال ٢٤ ساعة — ما ينتشر بكثافةٍ ولم يُؤكَّد رسميًّا بعد، "
           "خاصّةً ما يمسّ الأمنَ والسلامةَ والاقتصاد.\n"
           'أخرج JSON فقط: [{"claim":"نصّ الادعاء كما يُتداول","spread":"أين ينتشر",'
           '"qail":"من أطلقَ الادعاءَ أو أبرزُ من تداوله — شخصٌ أو جهةٌ مسمّاةٌ كما وردت، وإلا فاتركه فارغًا",'
           '"u":"رابط المصدر المُدَّعى إن وُجد"}]\n'
           "٦ ادعاءات كحد أقصى. لا تُلفّقْ ادعاءً لم يُتداول فعلًا، ولا تُخمّنْ قائلًا لم يثبُت. "
           "لا تنصيص مزدوج داخل النصوص. لا شيء خارج JSON.")
        try:
            d,txt=_grok(P,max_tok=2200,max_calls=5); bill(d,"المُلتَقِط")
            for x in _json_list(txt):
                c=clean(x.get("claim",""))
                if len(c)>12: cands.append({"claim":c,"spread":clean(x.get("spread","التداول")),
                    "qail":clean(x.get("qail",""))[:60],"u":x.get("u",""),"first_seen":now_iso})
        except Exception as e: print("المُلتَقِط تخطّى البحث: "+str(e)[:80])
    # إزالةُ التكرار بالبصمة
    uniq={}
    for c in cands: uniq.setdefault(_rid(c["claim"]), c)
    out=list(uniq.values())
    print(f"🔍 المُلتَقِط: {len(out)} ادعاءً مرشَّحًا")
    return {"cands":out}

@agent("mukharrij")
def _rumor_takhrij(cands, paid_ok):
    """المُخرِّج: يبحث كلَّ ادعاءٍ ويُثبت مصدرَه ويحكم — تخريجُ الخبرِ إلى أصلِه الموثَّق."""
    now_iso=datetime.now(timezone.utc).isoformat(timespec="minutes")
    # بلا بحثٍ مدفوعٍ متاح: يبقى كلُّ ادعاءٍ «قيد التحقق» بأمانة (لم يُؤكَّد ولم يُنفَ)
    if not paid_ok:
        return {"judged":[{"claim":c["claim"],"spread":c.get("spread","التداول"),
            "qail":c.get("qail",""),
            "verdict":"قيد التحقق","why":"لا يزال قيد التحقّق — لم يُؤكَّد أو يُنفَ بمصدرٍ موثّق بعد.",
            "sources":([{"u":c["u"],"t":"المصدر المُدَّعى"}] if c.get("u") else []),
            "first_seen":c.get("first_seen",now_iso)} for c in cands]}
    numbered="\n".join("%d) %s"%(n,c["claim"]) for n,c in enumerate(cands))
    P=("لكلّ ادعاءٍ مرقَّمٍ أدناه، ابحث في المصادر الرسميّة والوكالات الموثوقة وتحقّق: هل صحّ، "
       "أم لم يصحّ، أم لا يزال مجهولًا؟ وأرفق روابط المصادر التي تؤكّد أو تنفي، "
       "وسمِّ من أطلقَ الادعاءَ أو أبرزَ من تداوله إن ثبتَ لديك — ولا تُخمّن.\n\n"
       "الادعاءات:\n"+numbered+"\n\n"
       'أخرج JSON فقط: [{"n":الرقم,"verdict":"صحّ|لم يصحّ|قيد التحقق","qail":"القائل أو فارغ",'
       '"why":"سببُ الحكم بجملة","sources":[{"u":"رابط","t":"اسم المصدر"}]}]\n'
       "احكم «صحّ» فقط بتأكيدٍ من مصدرٍ موثوقٍ برابط، و«لم يصحّ» فقط بنفيٍ موثّقٍ برابط، وإلا «قيد التحقق». "
       "لا تُصدِرْ حكمًا قاطعًا بلا رابطٍ يسنده. لا تنصيص مزدوج داخل النصوص. لا شيء خارج JSON.")
    judged=[]
    try:
        d,txt=_grok(P,max_tok=3000,max_calls=8); bill(d,"المُخرِّج")
        by_n={o.get("n"):o for o in _json_list(txt) if isinstance(o,dict)}
        for n,c in enumerate(cands):
            o=by_n.get(n) or {}
            v=o.get("verdict") if o.get("verdict") in ("صحّ","لم يصحّ","قيد التحقق") else "قيد التحقق"
            src=[s for s in (o.get("sources") or []) if isinstance(s,dict) and s.get("u")]
            if not src and c.get("u"): src=[{"u":c["u"],"t":"المصدر المُدَّعى"}]
            judged.append({"claim":c["claim"],"spread":c.get("spread","التداول"),"verdict":v,
                "qail":clean(o.get("qail",""))[:60] or c.get("qail",""),
                "why":clean(o.get("why","")) or "—","sources":src,"first_seen":c.get("first_seen",now_iso)})
    except Exception as e:
        print("المُخرِّج تخطّى: "+str(e)[:80])
        # يعودُ بحكمٍ آمنٍ («قيد التحقق») كي لا يتعطّلَ المسار، لكنّه يُبلِّغُ عن
        # فشلِ البحثِ صراحةً — تعذُّرُ التخريجِ عطلٌ يجبُ أن يراه المشغّل.
        return {"failed":1,"why":str(e)[:110],
            "judged":[{"claim":c["claim"],"spread":c.get("spread","التداول"),
            "qail":c.get("qail",""),
            "verdict":"قيد التحقق","why":"تعذّر البحثُ الآن — يبقى قيد التحقّق.",
            "sources":([{"u":c["u"],"t":"المصدر المُدَّعى"}] if c.get("u") else []),
            "first_seen":c.get("first_seen",now_iso)} for c in cands]}
    print(f"📑 المُخرِّج: حكم على {len(judged)} ادعاءً")
    return {"judged":judged}

@agent("fahis")
def _rumor_verify(judged):
    """الفاحِص (البوابة): يفتح كلَّ رابطٍ بنفسه؛ الحكمُ القاطعُ لا يمرّ بلا مصدرٍ حيٍّ محقَّق."""
    checked=0
    for it in judged:
        srcs=[]
        for s in it.get("sources",[]):
            r=_fahis_check(s.get("u"), it["claim"]); checked+=1
            srcs.append({"u":s.get("u"),"t":s.get("t") or r.get("t"),"ok":r["ok"]})
        it["sources"]=srcs
        passing=[s for s in srcs if s.get("ok")]
        it["_passing"]=len(passing)
        # 🛡️ البوابة: حكمٌ قاطعٌ (صحّ/لم يصحّ) بلا مصدرٍ حيٍّ محقَّق يُخفَّض إلى «قيد التحقق»
        if it["verdict"] in ("صحّ","لم يصحّ") and not passing:
            it["verdict"]="قيد التحقق"
            it["why"]=(it.get("why","")+" — لم يصمُدْ مصدرٌ حيٌّ عند الفحص، فأُبقيَ قيد التحقّق.").strip()
        # 🛡️ حارسُ النزاهة: لا نُثبّتُ حدثًا عسكريًّا جسيمًا كـ«صحّ» عبر مسارِ الشائعات —
        # المسارُ لتتبّعِ المتنازَعِ عليه (خاصّةً «لم يصحّ»)، لا لسردِ أحداثِ الحرب المؤكَّدة.
        if it["verdict"]=="صحّ" and _is_grave(it.get("claim","")):
            it["verdict"]="قيد التحقق"
            it["why"]=(it.get("why","")+" — حدثٌ عسكريٌّ جسيم لا يُثبَّت هنا كمؤكَّد؛ يبقى قيد التحقّق.").strip()
        it["gate"]={"multaqit":True,"mukharrij":True,"fahis":bool(passing)}
    print(f"🔗 الفاحِص: فحص {checked} رابطًا في {len(judged)} ادعاءً")
    return {"judged":judged}

@agent("munaqqih")
def _rumor_review(items, paid_ok):
    """المُنقِّح: مراجعٌ رابعٌ مستقلٌّ يمرُّ على المعروضِ كلَّ دورة — يطوي العالقَ القديمَ
    فيبقى القسمُ جاريًا، يعيدُ فحصَ مصادرِ الأحكامِ القاطعةِ مجّانًا، ويُثبتُ قائلَ
    الشائعةِ ويحاولُ حسمَ العالقِ ببحثٍ مسقوفٍ ضمن سقفِ المسار."""
    now=datetime.now(timezone.utc)
    out=[]; folded=0; rechecked=0
    for x in items:
        # (أ) طيُّ العالق: «قيد التحقق» بلا حسمٍ لأكثر من ٤٨ ساعة يُطوى من العرض
        if x.get("verdict")=="قيد التحقق" and not x.get("resolved_at"):
            try:
                if (now-datetime.fromisoformat(x["first_seen"])).total_seconds()>48*3600:
                    folded+=1; continue
            except Exception: pass
        out.append(x)
    # (ب) إعادةُ الفحصِ مجّانًا (سقف ٨ روابط بالدورة): حكمٌ قاطعٌ فقدَ كلَّ مصادرِه الحيّةِ
    # يعودُ «قيد التحقق» — فلا يبقى حكمٌ معلَّقًا على مصدرٍ ماتَ رابطُه.
    fuel=8
    for x in out:
        if fuel<=0: break
        if x.get("verdict") not in ("صحّ","لم يصحّ") or not x.get("sources"): continue
        srcs=[]; alive=0
        for s in x["sources"]:
            if fuel<=0: srcs.append(s); continue
            r=_fahis_check(s.get("u"), x.get("claim")); fuel-=1; rechecked+=1
            ok=bool(r["ok"]); alive+=ok
            srcs.append({"u":s.get("u"),"t":s.get("t"),"ok":ok})
        x["sources"]=srcs
        if not alive:
            x["verdict"]="قيد التحقق"; x["tier2"]=True; x["resolved_at"]=None
            x["why"]=(str(x.get("why",""))+" — أعادَ المُنقِّحُ الفحصَ فلم يصمُدْ مصدرٌ حيّ؛ أُعيدَ قيدَ التحقّق.").strip(" —")
    # (ج) قائلُ الشائعةِ ومحاولةُ حسمِ العالق — بحثٌ مدفوعٌ على نوبةِ المسارِ وسقفِه فقط
    need=[x for x in out if not x.get("qail") or x.get("verdict")=="قيد التحقق"][:5]
    if need and paid_ok and GROK_KEY and _rumor_spent_today()<_RUMOR_CAP and not over_budget("المُنقِّح"):
        numbered="\n".join("%d) %s"%(n,x["claim"]) for n,x in enumerate(need))
        P=("لكلّ ادعاءٍ مرقَّمٍ أدناه: (١) من أوّلُ من أطلقه أو أبرزُ من تداوله؟ سمِّ شخصًا أو "
           "جهةً محدّدةً كما وردت في التداول فعلًا — إن جُهل فاتركه فارغًا ولا تُخمّن. "
           "(٢) هل حُسم الآن بمصدرٍ موثوقٍ برابط؟\n\nالادعاءات:\n"+numbered+"\n\n"
           'أخرج JSON فقط: [{"n":الرقم,"qail":"القائل أو فارغ","verdict":"صحّ|لم يصحّ|قيد التحقق",'
           '"why":"سببُ الحكم بجملة","sources":[{"u":"رابط","t":"اسم المصدر"}]}]\n'
           "حكمٌ قاطعٌ يلزمه رابطٌ يسنده وإلا «قيد التحقق». لا تنصيص مزدوج داخل النصوص. لا شيء خارج JSON.")
        try:
            d,txt=_grok(P,max_tok=2200,max_calls=5); bill(d,"المُنقِّح")
            by_n={o.get("n"):o for o in _json_list(txt) if isinstance(o,dict)}
            for n,x in enumerate(need):
                o=by_n.get(n) or {}
                q=clean(o.get("qail",""))[:60]
                if q and not _looks_dateish(q): x["qail"]=q
                v=o.get("verdict")
                if v in ("صحّ","لم يصحّ") and x.get("verdict")=="قيد التحقق":
                    # بوّابةُ الفاحِص تسري على المُنقِّح أيضًا: لا حسمَ بلا مصدرٍ حيٍّ محقَّق،
                    # ولا «صحّ» لحدثٍ عسكريٍّ جسيمٍ عبر هذا المسار.
                    ns=[]
                    for s in (o.get("sources") or []):
                        if isinstance(s,dict) and s.get("u"):
                            r=_fahis_check(s["u"], x["claim"])
                            ns.append({"u":s["u"],"t":s.get("t") or r.get("t"),"ok":r["ok"]})
                    if any(s["ok"] for s in ns) and not (v=="صحّ" and _is_grave(x["claim"])):
                        x["verdict"]=v; x["tier2"]=False
                        x["why"]=clean(o.get("why","")) or x.get("why","—")
                        x["sources"]=(x.get("sources") or [])+ns
                        x["resolved_at"]=now.isoformat(timespec="minutes")
        except Exception as e: print("المُنقِّح تخطّى البحث: "+str(e)[:80])
    print(f"🔁 المُنقِّح: طوى {folded} عالقًا · أعاد فحص {rechecked} رابطًا · راجع {len(need)} قائلًا")
    return {"items":out,"folded":folded,"why":f"طوى {folded} · فحص {rechecked} رابطًا"}

def _rumor_backfill():
    """⛔ مُعطَّل عمدًا: كان يجلبُ «آخر ٣٠ يومًا» فيعيدُ نشرَ أحداثٍ عسكريّةٍ جسيمةٍ قديمةٍ
    كبطاقاتِ «صحّ» ويختمُها بتاريخِ اليوم — أخبارٌ قديمةٌ تظهرُ كأنها الآن، وبابٌ خلفيٌّ
    لصنفِ الادّعاءات التي عُطّلت سابقًا (grok_intel، mustaqsi). الأرشيفُ يتعمّقُ للأمام
    طبيعيًّا من الشائعاتِ الجاريةِ بدل دفعةٍ رجعيّةٍ خطِرة."""
    return []
    # ── ما يلي مُعطَّل (لا يُنفَّذ) ──
    if os.path.exists(RUMOR_BACKFILL_DONE) or not GROK_KEY: return []
    if _rumor_spent_today() >= _RUMOR_BACKFILL_CAP:
        print("🗄️ الأرشيف الرجعي: بلغ السقف — يُؤجَّل"); return []
    now_iso=datetime.now(timezone.utc).isoformat(timespec="minutes")
    got=[]
    P=("ابحث عن أبرز الشائعات والادعاءات التي انتشرت حول الكويت والخليج وإيران والمنطقة خلال آخر ٣٠ يومًا، "
       "وتبيّن لاحقًا مصيرُها بمصادرَ موثّقة: أيُّها صحّ وأيُّها لم يصحّ.\n"
       'أخرج JSON فقط: [{"claim":"نصّ الادعاء","when":"متى انتشر","verdict":"صحّ|لم يصحّ|قيد التحقق",'
       '"why":"سببُ الحكم بجملة","sources":[{"u":"رابط","t":"اسم المصدر"}]}]\n'
       "١٢ عنصرًا كحد أقصى. لكلّ حكمٍ قاطعٍ رابطٌ يسنده. لا تنصيص مزدوج. لا شيء خارج JSON.")
    try:
        d,txt=_grok(P,max_tok=4000,max_calls=12); bill(d,"المُخرِّج")
        for x in _json_list(txt):
            c=clean(x.get("claim",""))
            if len(c)<12: continue
            got.append({"claim":c,"spread":clean(x.get("when","")) or "التداول",
                "verdict":x.get("verdict") if x.get("verdict") in ("صحّ","لم يصحّ","قيد التحقق") else "قيد التحقق",
                "why":clean(x.get("why","")) or "—",
                "sources":[s for s in (x.get("sources") or []) if isinstance(s,dict) and s.get("u")],
                "first_seen":now_iso,"_backfill":True})
        open(RUMOR_BACKFILL_DONE,"w").write(now_iso)
        print(f"🗄️ الأرشيف الرجعي: التقط {len(got)} شائعةً من آخر ٣٠ يومًا")
    except Exception as e: print("الأرشيف الرجعي تعذّر: "+str(e)[:80])
    return got

def _rumor_audit(items):
    """مؤشّرُ الحِمل (>٣ قيد التحقق باليوم) وحارسُ الانجراف (ارتفاعُ «لم يصحّ» شذوذًا)."""
    today=datetime.now(_KW).date().isoformat()
    tier2_today=sum(1 for x in items if x.get("verdict")=="قيد التحقق"
                    and str(x.get("first_seen","")).startswith(today))
    dist={"صحّ":0,"لم يصحّ":0,"قيد التحقق":0}
    for x in items: dist[x.get("verdict","قيد التحقق")]=dist.get(x.get("verdict","قيد التحقق"),0)+1
    tot=sum(dist.values()) or 1
    last10=items[:10]
    recent_false=sum(1 for x in last10 if x.get("verdict")=="لم يصحّ")/(len(last10) or 1)
    base_false=dist["لم يصحّ"]/tot
    drift=bool(len(items)>=10 and recent_false>0.6 and recent_false>base_false*1.5)
    return {"tier2_today":tier2_today,"overload":tier2_today>_TIER2_ALERT,
            "dist":dist,"last10":[{"id":x["id"],"verdict":x["verdict"]} for x in last10],
            "drift_flag":drift,
            "note":("راجعْ آخر ١٠ أحكامٍ بحياد — ارتفعت نسبة «لم يصحّ»." if drift else
                    ("تجاوزتَ ٣ حالاتٍ قيد التحقق اليوم — إشارةُ إجهادٍ في الحكم." if tier2_today>_TIER2_ALERT else ""))}

def rumor_track():
    """المنسِّق: يجمع، يخرّج، يفحص، ثم يدمج وينشر ما اجتاز البوابة — مع تدقيقِ الحِمل والانجراف."""
    now=datetime.now(timezone.utc); now_iso=now.isoformat(timespec="minutes")
    try: old=json.load(open(RUMORS_F))
    except Exception: old=None
    age=(now-datetime.fromisoformat(old["updated"])).total_seconds()/3600 if old else 999
    paid_ok=bool(GROK_KEY) and (age>=8 or bool(os.environ.get("FORCE_RUMORS"))) and _rumor_spent_today()<_RUMOR_CAP and not over_budget("سند تحت المجهر")
    # ١) جمع  ٢) تخريج/حكم  ٣) فحص الروابط (البوابة)
    cands=(_rumor_collect(paid_ok) or {}).get("cands",[])
    seed=_rumor_backfill()
    judged=(_rumor_takhrij(cands, paid_ok) or {}).get("judged",[]) if cands else []
    judged+=seed
    judged=(_rumor_verify(judged) or {}).get("judged",[]) if judged else []
    # ٤) دمجٌ يحفظ «قال/صار»: أوّلُ ظهورٍ يبقى، ووقتُ الحسمِ يُثبَّت عند أوّل حكمٍ قاطع
    keep={x["id"]:x for x in (old or {}).get("items",[])}
    for it in judged:
        rid=_rid(it["claim"]); prev=keep.get(rid,{})
        # فصلُ التاريخِ عن مكانِ الانتشار: لا يُوضَعُ تاريخٌ في spread أبدًا
        sp=str(it.get("spread","التداول") or "التداول"); wn=str(it.get("when","") or prev.get("when",""))
        if _looks_dateish(sp): wn=wn or sp; sp="التداول"
        first_seen=prev.get("first_seen") or it.get("first_seen") or now_iso
        resolved_at=prev.get("resolved_at")
        if it["verdict"] in ("صحّ","لم يصحّ") and not resolved_at: resolved_at=now_iso
        q=clean(str(it.get("qail","")))[:60]
        if _looks_dateish(q): q=""
        keep[rid]={"id":rid,"claim":it["claim"],"verdict":it["verdict"],
            "qail":q or prev.get("qail",""),
            "spread":sp,"when":wn,"why":it.get("why","—"),
            "sources":it.get("sources",[]),"tier2":it["verdict"]=="قيد التحقق",
            "gate":it.get("gate",{"multaqit":True,"mukharrij":True,"fahis":bool(it.get("_passing"))}),
            "first_seen":first_seen,"resolved_at":resolved_at,"updated":now_iso}
    # 🛡️ حارسُ الطزاجةِ والنزاهة (يُطبَّقُ على الكلِّ فيُنظّفُ المتراكمَ القديمَ أيضًا):
    #   يُسقَطُ عنصرٌ مؤرَّخٌ (أرشيفٌ قديمٌ سرّب تاريخًا) أو حدثٌ عسكريٌّ جسيمٌ بحكمِ «صحّ».
    def _drop(x):
        if _looks_dateish(x.get("spread","")) or _looks_dateish(x.get("when","")): return True
        if x.get("verdict")=="صحّ" and _is_grave(x.get("claim","")): return True
        return False
    def _rank(x): return (x.get("resolved_at") or x.get("first_seen") or "")
    merged=sorted([x for x in keep.values() if not _drop(x)], key=_rank, reverse=True)[:12]
    # ٥) المُنقِّح (المراجعُ الرابع): يطوي العالقَ القديمَ ويعيدُ الفحصَ ويُثبتُ القائل
    merged=(_rumor_review(merged, paid_ok) or {}).get("items", merged)
    audit=_rumor_audit(merged)
    json.dump({"updated":now_iso,"items":merged,"audit":audit},
        open(RUMORS_F,"w"),ensure_ascii=False,indent=1)
    if audit["overload"] or audit["drift_flag"]: print("⚖️ سند تحت المجهر: "+audit["note"])
    print(f"🔬 سند تحت المجهر: {len(merged)} شائعةً · {audit['dist']} · قيد التحقق اليوم {audit['tier2_today']}")

rumor_track()

# ═══════════ المِقياس: مؤشّرُ عدم الاستقرار الإقليميّ — حسابٌ شفّافٌ صِرف ═══════════
# نظيرُ «Country Instability Index» بروحِ الإسناد: لا نموذجَ لغويًّا ولا تخمين —
# عدٌّ حتميٌّ لكثافةِ الموادِّ المُسنَدةِ التي جمعها الأنبوبُ في هذه الدورةِ نفسِها،
# والصيغةُ معلنةٌ والمكوّناتُ تُحفَظُ خامًا لكلّ دولة (إسنادُ المؤشّرِ نفسِه).
TENSION_F=f"{OUT}/tension.json"
_CTRY=[
 # (id, الاسم, EN, [مرادفات المطابقة], lat, lon)
 ("kw","الكويت","Kuwait",["الكويت","كويتي","الكويتية","الكويتي"],29.3,47.8),
 ("sa","السعودية","Saudi Arabia",["السعودية","سعودي","السعودي","الرياض","جازان","ينبع","جدة"],24.0,45.0),
 ("ae","الإمارات","UAE",["الإمارات","إماراتي","الإماراتية","أبوظبي","دبي"],24.2,54.3),
 ("qa","قطر","Qatar",["قطر","قطري","القطرية","الدوحة"],25.3,51.2),
 ("bh","البحرين","Bahrain",["البحرين","بحريني","البحرينية","المنامة"],26.0,50.5),
 ("om","عُمان","Oman",["عمان","عُمان","عماني","العمانية","مسقط"],21.0,57.0),
 ("iq","العراق","Iraq",["العراق","عراقي","العراقية","بغداد","أربيل","البصرة"],33.0,44.0),
 ("ir","إيران","Iran",["إيران","إيراني","الإيرانية","طهران","أصفهان","بوشهر","هرمز"],32.0,53.0),
 ("ye","اليمن","Yemen",["اليمن","يمني","اليمنية","صنعاء","الحوثي","الحوثيين","الحديدة"],15.5,47.5),
 ("ps","فلسطين","Palestine",["فلسطين","فلسطيني","الفلسطينية","غزة","القدس","الضفة","رفح","إسرائيل","الإسرائيلي","الاحتلال"],31.9,35.2),
]
def _tension_level(s):
    return "حرج" if s>=75 else ("متوتّر" if s>=50 else ("مترقّب" if s>=25 else "هادئ"))

@agent("miqyas")
def miqyas():
    def _load(p, key):
        try: return json.load(open(p)).get(key) or []
        except Exception: return []
    news=[]
    try:
        for _c,_l in (json.load(open(f"{OUT}/news.json")).get("cats") or {}).items():
            for it in _l: news.append({**it,"_cat":_c})
    except Exception: pass
    alerts=_load(ALERTS,"list"); rums=_load(RUMORS_F,"items"); offi=_load(OFFI,"src")
    try: prev={c["id"]:c.get("score",0) for c in json.load(open(TENSION_F)).get("countries",[])}
    except Exception: prev={}
    def _hit(txt, aliases): return any(a in str(txt or "") for a in aliases)
    out=[]
    for cid,nm,en,al,lat,lon in _CTRY:
        m=[x for x in news if _hit(x.get("head"),al)]
        n=len(m)
        u=sum(1 for x in m if x.get("_cat")=="عاجل")
        w=sum(1 for x in m if _is_grave(x.get("head")))
        a=sum(1 for x in alerts if _hit(str(x.get("txt",""))+" "+str(x.get("body","")),al))
        r=sum(1 for x in rums if x.get("verdict") in ("قيد التحقق","لم يصحّ") and _hit(x.get("claim"),al))
        o=sum(1 for x in offi if _hit(str(x.get("p",""))+" "+str(x.get("e","")),al))
        score=min(100, 4*u + 3*w + 8*a + 4*r + 2*max(0,n-u) + o)
        # عيّنةُ أحداثِ اليوم (وقودُ طبقاتِ الخريطة) — أحدثُ ٥ موادَّ مُسنَدةً بروابطها
        ev=sorted(m, key=lambda x:str(x.get("at","")), reverse=True)[:5]
        out.append({"id":cid,"name":nm,"en":en,"lat":lat,"lon":lon,
            "score":score,"level":_tension_level(score),
            "delta":score-prev.get(cid,score),
            "parts":{"n":n,"u":u,"w":w,"a":a,"r":r,"o":o},
            "events":[{"h":x.get("head",""),"g":x.get("grade",""),"u":x.get("link",""),
                       "at":x.get("at",""),"src":x.get("src","")} for x in ev]})
    out.sort(key=lambda c:-c["score"])
    json.dump({"updated":datetime.now(timezone.utc).isoformat(timespec="minutes"),
        "note":"مؤشرٌ حسابيٌّ شفّافٌ من كثافة المواد المُسنَدة وحدَها — ليس تقييمًا استخباراتيًّا رسميًّا",
        "formula":"score = min(100, 4·عاجل + 3·ألفاظ تصعيد + 8·تحذيرات + 4·شائعات + 2·أخبار أخرى + بيانات رسمية)",
        "countries":out}, open(TENSION_F,"w"),ensure_ascii=False,indent=1)
    top=out[0] if out else {}
    print(f"🌡️ المِقياس: {len(out)} دولةً · الأعلى {top.get('name','—')} {top.get('score',0)}/100 ({top.get('level','')})")
    return {"why":f"الأعلى {top.get('name','—')} {top.get('score',0)}/100"}

try: miqyas()
except Exception as e: print("المِقياس تخطّى: "+str(e)[:80])

# ═══ الشاهدُ الميدانيّ: طبقةُ الإشاراتِ المفتوحة (OSINT) — بياناتٌ منسوبةٌ لا أحكام ═══
# يُجلَبُ خادميًّا داخلَ الأنبوب (لا في المتصفّح، فلا مساسَ بـCSP)، ويُلحَقُ signals
# لكلِّ دولةٍ في tension.json دونَ مساسٍ بـscore/parts/events. المصدران الحيّان الآن
# بلا مفاتيح (USGS زلازل، OpenSky طيران)؛ المِفتاحيّةُ (FIRMS حرائق، ACLED نزاعات)
# خامدةٌ حتى يُضبَطَ سرُّها فتخطٍّ صامت. الإشاراتُ لا تدخلُ رقمَ المؤشّر — طبقةٌ
# موازيةٌ منسوبةٌ لمصدرِها ووقتِها (إسنادُ المستشعِرِ نفسِه: اسمُ المصدر + الزمن + الرابط).
_SIG_BOX=(32.0,62.0,11.0,40.0)   # (lon0,lon1,lat0,lat1) — صندوقُ المنطقة، مطابقٌ لخريطةِ الواجهة
_SIG_RADIUS=6.0                  # نصفُ قطرٍ أقصى (درجات) لنسبِ الإشارةِ لأقربِ دولةٍ وإلّا تُسقَط
_SIG_CAP=6                       # أقصى إشاراتٍ معروضةٍ لكلِّ دولة

def _sig_json(u, timeout=25):
    try:
        req=urllib.request.Request(u,headers={"User-Agent":"Mozilla/5.0 (isnad.news signals)"})
        return json.load(urllib.request.urlopen(req,timeout=timeout))
    except Exception: return None

def _sig_text(u, timeout=25):
    try:
        req=urllib.request.Request(u,headers={"User-Agent":"Mozilla/5.0 (isnad.news signals)"})
        return urllib.request.urlopen(req,timeout=timeout).read().decode("utf-8","ignore")
    except Exception: return ""

def _sig_in_box(lat,lon):
    lo0,lo1,la0,la1=_SIG_BOX
    return (lo0<=lon<=lo1) and (la0<=lat<=la1)

def _sig_country(lat,lon):
    """أقربُ مركزِ دولةٍ ضمنَ نصفِ القطرِ الأقصى، وإلّا None (إسقاطٌ شفّاف)."""
    best=None; bd=1e9
    for cid,nm,en,al,clat,clon in _CTRY:
        d=((lat-clat)**2+(lon-clon)**2)**0.5
        if d<bd: bd=d; best=cid
    return best if bd<=_SIG_RADIUS else None

def _sig_quakes():
    """USGS — زلازلُ آخرِ يومٍ (M2.5+)، مجّانيّ بلا مفتاح."""
    d=_sig_json("https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson")
    out=[]
    for f in ((d or {}).get("features") or []):
        try:
            c=(f.get("geometry") or {}).get("coordinates") or []
            lon=float(c[0]); lat=float(c[1])
            if not _sig_in_box(lat,lon): continue
            p=f.get("properties") or {}
            mag=p.get("mag"); place=p.get("place") or ""
            at=(datetime.fromtimestamp((p.get("time") or 0)/1000,timezone.utc).isoformat(timespec="minutes")
                if p.get("time") else "")
            out.append({"kind":"quake","src":"USGS","lat":lat,"lon":lon,
                "detail":(f"زلزال M{mag} — {place}" if mag is not None else f"زلزال — {place}"),
                "url":p.get("url") or "","at":at})
        except Exception: continue
    return out

def _sig_flights():
    """OpenSky — لقطةُ الطائراتِ في صندوقِ المنطقةِ الآن (مجهولٌ بلا مفتاح، نداءٌ واحد/دورة).
    يُرجِعُ قائمةَ (lat,lon) أو None عند الفشل (فلا يُعَدُّ المصدرُ حيًّا)."""
    d=_sig_json("https://opensky-network.org/api/states/all?lamin=11&lomin=32&lamax=40&lomax=62")
    if not d or not isinstance(d.get("states"),list): return None
    pts=[]
    for s in d["states"]:
        try:
            lon=s[5]; lat=s[6]
            if lon is None or lat is None or s[8]: continue   # s[8]=على الأرض
            lat=float(lat); lon=float(lon)
            if _sig_in_box(lat,lon): pts.append((lat,lon))
        except Exception: continue
    return pts

def _sig_fires():
    """NASA FIRMS — بؤرٌ حراريّةٌ (VIIRS) في صندوقِ المنطقة. مِفتاحيّ: FIRMS_MAP_KEY."""
    k=os.environ.get("FIRMS_MAP_KEY")
    if not k: return []
    lo0,lo1,la0,la1=_SIG_BOX
    # الترتيب: west,south,east,north
    body=_sig_text(f"https://firms.modaps.eosdis.nasa.gov/api/area/csv/{k}/VIIRS_SNPP_NRT/"
                   f"{lo0},{la0},{lo1},{la1}/1")
    lines=[l for l in body.splitlines() if l.strip()]
    if len(lines)<2 or "," not in lines[0]: return []
    hdr=lines[0].split(","); idx={h.strip():i for i,h in enumerate(hdr)}
    def _g(r,key):
        i=idx.get(key); return (r[i].strip() if (i is not None and i<len(r)) else "")
    out=[]
    for ln in lines[1:3000]:
        r=ln.split(",")
        try:
            lat=float(_g(r,"latitude")); lon=float(_g(r,"longitude"))
        except Exception: continue
        if not _sig_in_box(lat,lon): continue
        conf=_g(r,"confidence").lower()
        if conf in ("l","low"): continue   # نُبقي المتوسّطةَ والعالية فقط (تقليلُ ضجيجِ الشُّعَل)
        frp=_g(r,"frp"); at=(_g(r,"acq_date")+" "+_g(r,"acq_time")).strip()
        out.append({"kind":"fire","src":"NASA FIRMS","lat":lat,"lon":lon,
            "detail":"بؤرةٌ حراريّةٌ (VIIRS)"+(f" · ثقة {conf}" if conf else "")+(f" · FRP {frp}" if frp else ""),
            "url":"https://firms.modaps.eosdis.nasa.gov/map/","at":at})
    return out

def _sig_acled():
    """ACLED — أحداثُ نزاعٍ حديثةٌ (آخرَ ١٠ أيام) في صندوقِ المنطقة. مِفتاحيّ:
    ACLED_EMAIL + ACLED_PASSWORD (تدفّقُ OAuth password)."""
    email=os.environ.get("ACLED_EMAIL"); pw=os.environ.get("ACLED_PASSWORD")
    if not (email and pw): return []
    try:
        data=_up.urlencode({"username":email,"password":pw,"grant_type":"password",
                            "client_id":"acled","scope":"authenticated"}).encode()
        req=urllib.request.Request("https://acleddata.com/oauth/token",data=data,
            headers={"Content-Type":"application/x-www-form-urlencoded",
                     "User-Agent":"Mozilla/5.0 (isnad.news signals)"},method="POST")
        tok=(json.load(urllib.request.urlopen(req,timeout=25)) or {}).get("access_token")
    except Exception: return []
    if not tok: return []
    since=(datetime.now(timezone.utc)-timedelta(days=10)).strftime("%Y-%m-%d")
    q=("https://acleddata.com/api/acled/read?_format=json&limit=500"
       "&fields=event_date|event_type|latitude|longitude|country|notes"
       f"&event_date={since}&event_date_where=%3E%3D")
    try:
        req=urllib.request.Request(q,headers={"Authorization":"Bearer "+tok,
            "User-Agent":"Mozilla/5.0 (isnad.news signals)"})
        d=json.load(urllib.request.urlopen(req,timeout=30))
    except Exception: return []
    out=[]
    for r in ((d or {}).get("data") or []):
        try:
            lat=float(r.get("latitude")); lon=float(r.get("longitude"))
        except Exception: continue
        if not _sig_in_box(lat,lon): continue
        et=str(r.get("event_type") or ""); note=str(r.get("notes") or "")
        out.append({"kind":"conflict","src":"ACLED","lat":lat,"lon":lon,
            "detail":(et+((" — "+note[:90]) if note else "")).strip() or "حدثُ نزاع",
            "url":"https://acleddata.com/","at":str(r.get("event_date") or "")})
    return out

@agent("shahid")
def shahid():
    try: t=json.load(open(TENSION_F))
    except Exception: return {"skipped":1,"why":"لا مقياسَ بعد"}
    live=[]
    buckets={c[0]:[] for c in _CTRY}
    cen={c[0]:(c[4],c[5]) for c in _CTRY}
    # نقاطُ الأحداث (زلازل + حرائق + نزاعات) — كلٌّ يُنسَبُ لأقربِ دولةٍ ضمنَ نصفِ القطر
    points=[]
    q=_sig_quakes()
    if q: live.append("USGS")
    points+=q
    fire=_sig_fires()
    if fire: live.append("NASA FIRMS")
    points+=fire
    conf=_sig_acled()
    if conf: live.append("ACLED")
    points+=conf
    for s in points:
        cid=_sig_country(s["lat"],s["lon"])
        if cid: buckets[cid].append(s)
    # كثافةُ الطيران (OpenSky) — تجميعُ عددِ الطائراتِ لكلِّ دولةٍ في إشارةٍ واحدة
    fl=_sig_flights()
    if fl is not None:
        live.append("OpenSky")
        cnt={}
        for lat,lon in fl:
            cid=_sig_country(lat,lon)
            if cid: cnt[cid]=cnt.get(cid,0)+1
        nowz=datetime.now(timezone.utc).isoformat(timespec="minutes")
        for cid,n in cnt.items():
            clat,clon=cen.get(cid,(0,0))
            buckets[cid].append({"kind":"flight","src":"OpenSky","lat":clat,"lon":clon,
                "detail":f"{n} طائرةً في المجالِ الجوّيِّ الآن","url":"https://opensky-network.org/","at":nowz})
    # فرزٌ بالأحدثِ وسقفٌ لكلِّ دولة — الإشاراتُ لا تمسُّ score
    total=0
    for c in t.get("countries",[]):
        b=buckets.get(c.get("id"),[])
        b.sort(key=lambda s:str(s.get("at","")),reverse=True)
        c["signals"]=b[:_SIG_CAP]
        total+=len(c["signals"])
    src=sorted(set(live))
    t["signals_sources"]=src
    t["signals_note"]=("إشاراتٌ ميدانيّةٌ مفتوحةٌ منسوبةٌ لمصدرِها ووقتِها — "
                       "بياناتٌ لا أحكام، ولا تدخلُ رقمَ المؤشّر")
    json.dump(t, open(TENSION_F,"w"),ensure_ascii=False,indent=1)
    print(f"🛰️ الشاهد: {total} إشارةً · مصادرُ حيّةٌ: {'، '.join(src) or 'لا شيء'}")
    return {"why":f"{total} إشارةً · {', '.join(src) or 'صامت'}"}

try: shahid()
except Exception as e: print("الشاهدُ الميدانيّ تخطّى: "+str(e)[:80])

# ═══ تغذيةُ تاريخِ المؤشرِ لبوّابةِ المؤسسات (Supabase) — اختياريّةٌ وصامتة ═══
# إن توفّر SUPABASE_URL + SUPABASE_SERVICE_KEY (سرّان في Actions) دُفعت لقطةُ
# الدورة إلى sanad_tension_history عبر REST (upsert على country_id+ts). بلا
# الأسرار: تخطٍّ صامت — لا كسرَ ولا كلفة. مفتاحُ الخدمة لا يُطبَع ولا يُخزَّن.
def push_tension_history():
    su=os.environ.get("SUPABASE_URL"); sk=os.environ.get("SUPABASE_SERVICE_KEY")
    if not su or not sk: return
    try: t=json.load(open(TENSION_F))
    except Exception: return
    ts=t.get("updated"); rows=[]
    for c in t.get("countries",[]):
        rows.append({"ts":ts,"country_id":c.get("id"),"score":c.get("score"),
                     "level":c.get("level"),"parts":c.get("parts")})
    if not rows: return
    try:
        req=urllib.request.Request(
            su.rstrip("/")+"/rest/v1/sanad_tension_history",
            data=json.dumps(rows).encode(),
            headers={"apikey":sk,"Authorization":"Bearer "+sk,"Content-Type":"application/json",
                     "Prefer":"resolution=merge-duplicates,return=minimal"},
            method="POST")
        urllib.request.urlopen(req,timeout=25)
        print(f"🏛️ تاريخُ المؤشر: دُفعت {len(rows)} صفوفٍ إلى بوّابة المؤسسات")
    except Exception as e:
        print("تاريخُ المؤشر تخطّى: "+str(e)[:80])

try: push_tension_history()
except Exception as e: print("تاريخُ المؤشر تخطّى: "+str(e)[:80])

# ═══ المُستَقصي: أعداد الذخائر نقلًا عن وزارات الدفاع مباشرة ═══
MODF=f"{OUT}/mod.json"

@agent("mustaqsi")
def mustaqsi():
    """⛔ مُعطَّل عمدًا: كان يُولّد أعدادَ صواريخَ ومسيّراتٍ عبرَ Grok وينسبُها إلى
    جهاتٍ عسكريّةٍ رسميّة (رئاسة الأركان الكويتية ووزاراتِ دفاعِ الخليج) دون تحقّقٍ
    ممكن — تلفيقٌ منسوبٌ زورًا لجهاتٍ سياديّة، كحصيلةِ الحرب التي عُطّلت سابقًا.
    نُبقيه صامتًا: لا نَنشُر رقمًا عسكريًّا ما لم يُعلِنْه مصدرُه الأوّلُ صراحةً ويُتحقَّق منه."""
    j={"updated":datetime.now(timezone.utc).isoformat(timespec="minutes"),"list":[],"disabled":1}
    try: json.dump(j,open(MODF,"w"),ensure_ascii=False,indent=1)
    except Exception: pass
    return {"skipped":1,"why":"مُعطَّل — لا تُنشَر أرقامٌ عسكريّةٌ غيرُ مُتحقَّقة"}
    # ── ما يلي مُعطَّل (لا يُنفَّذ) ──
    try:
        old=json.load(open(MODF))
        age=(datetime.now(timezone.utc)-datetime.fromisoformat(old["updated"])).total_seconds()/3600
    except Exception: old,age=None,999
    if age<6 and not os.environ.get("FORCE_MOD"):
        print(f"⏱️ المُستَقصي: يعمل بعد ~{max(0,round(6-age,1))}س")
        return {"skipped":1,"why":f"يعمل بعد ~{max(0,round(6-age,1))}س"}
    if not GROK_KEY: return
    P=("ابحث في الحسابات والمواقع الرسمية لوزارات الدفاع والأركان في كل بلد أدناه، "
       "واستخرج ما أعلنته هي بنفسها عن الصواريخ والمسيّرات التي استُهدفت بها وما اعترضته دفاعاتها.\n\n"
       "الجهات الرسمية المستهدفة:\n"
       "- الكويت: رئاسة الأركان العامة للجيش الكويتي / وزارة الدفاع\n"
       "- السعودية: وزارة الدفاع السعودية / قوات الدفاع الجوي\n"
       "- الإمارات: وزارة الدفاع الإماراتية\n"
       "- قطر: وزارة الدفاع القطرية / القوات المسلحة\n"
       "- البحرين: قوة دفاع البحرين\n"
       "- عُمان: وزارة الدفاع العُمانية\n"
       "- العراق: وزارة الدفاع / خلية الإعلام الأمني\n"
       "- الولايات المتحدة: CENTCOM / البنتاغون\n"
       "- إيران: وزارة الدفاع الإيرانية / الحرس الثوري\n\n"
       'أخرج JSON فقط: [{"c":"البلد","f":"علم","mis":"عدد الصواريخ الباليستية","crz":"عدد الصواريخ الجوّالة",'
       '"drn":"عدد المسيّرات","itc":"عدد ما اعتُرض","body":"اسم الجهة الرسمية كما وردت",'
       '"h":"@حسابها الرسمي إن وُجد","u":"رابط البيان","asof":"تاريخ البيان","q":"اقتباس من البيان"}]\n\n'
       "خُذ الأرقام التراكمية منذ بداية الأزمة لا أرقام اليوم الواحد، "
       "وابحث عن البيانات المرقّمة (بيان رقم كذا) فهي التي تحمل الحصيلة التراكمية.\n"
       "قواعد صارمة: انقل الأرقام عن الجهة الرسمية نفسها فقط. "
       "إن لم تُعلن الجهة رقمًا فاكتب «لم تُعلن» ولا تنقل عن صحيفة أو ناشط. "
       "لا تنصيص مزدوج داخل النصوص. لا شيء خارج JSON.")
    body={"model":os.environ.get("GROK_MODEL_HEAVY","grok-4.3"),"input":[{"role":"user","content":P}],
        "tools":[{"type":"x_search"},{"type":"web_search"}],
        "max_output_tokens":4000,"max_tool_calls":10}
    try:
        req=urllib.request.Request("https://api.x.ai/v1/responses",data=json.dumps(body).encode(),
            headers={"Authorization":"Bearer "+GROK_KEY,"Content-Type":"application/json"})
        d=json.load(urllib.request.urlopen(req,timeout=520))
        txt="".join(c.get("text","") for o in d.get("output",[]) if o.get("type")=="message"
                    for c in o.get("content",[]))
        txt=txt.strip().removeprefix("```json").removeprefix("```").removesuffix("```").strip()
        lst=json.loads(txt[txt.find("["):txt.rfind("]")+1])
        NA={"لم تُعلن","لم تعلن","غير معلن","—",""}
        # حارس: احتفظ بما أُعلن سابقًا إن غاب الآن
        pm={x.get("c"):x for x in (old or {}).get("list",[])}
        for x in lst:
            p=pm.get(x.get("c")) or {}
            for k in ("mis","crz","drn","itc","q","u","h","body","asof"):
                if str(x.get(k,"")).strip() in NA and str(p.get(k,"")).strip() not in NA:
                    x[k]=p[k]
        good=sum(1 for x in lst if str(x.get("mis","")) not in NA or str(x.get("drn","")) not in NA)
        if old and good < len([1 for x in old.get("list",[])
                   if str(x.get("mis","")) not in NA or str(x.get("drn","")) not in NA])*0.7:
            print("🛡️ بيانات المُستَقصي أضعف — أُبقيت السابقة"); return old
        bill(d,"المُستَقصي")
        json.dump({"updated":datetime.now(timezone.utc).isoformat(timespec="minutes"),"list":lst},
            open(MODF,"w"),ensure_ascii=False,indent=1)
        print(f"🎯 المُستَقصي: {good}/{len(lst)} جهة أعلنت أرقامًا رسميًا")
        return {"list":lst}
    except Exception as e:
        print("المُستَقصي تخطّى: "+str(e)[:90])
        return old

mustaqsi()

# ═══ دمج الأرقام الرسمية في الحصيلة (تسبق المجمَّعة) ═══
def merge_mod():
    try:
        md={x["c"]:x for x in json.load(open(MODF)).get("list",[])}
        t=json.load(open(INTEL))
        NA={"لم تُعلن","لم تعلن","غير معلن","—",""}
        n=0
        for row in t.get("toll",[]):
            m=md.get(row.get("c"))
            if not m: continue
            official=[]
            for k in ("mis","crz","drn","itc"):
                v=str(m.get(k,"")).strip()
                if v and v not in NA:
                    row[k]=v; official.append(k)          # رسمي: من البيان
                else:
                    row.pop(k,None)                        # لم تُعلنه الجهة → لا يُعرض
            if official:
                row["mil_ok"]=official                     # أيُّ حقلٍ رسميٌّ بالضبط
                row["mil_src"]=m.get("body",""); row["mil_h"]=m.get("h","")
                if m.get("q"): row["mil_q"]=m["q"]; row["mil_u"]=m.get("u","")
                n+=1
            else:
                for k in ("mil_src","mil_h","mil_q","mil_u","mil_ok"): row.pop(k,None)
        json.dump(t,open(INTEL,"w"),ensure_ascii=False,indent=1)
        if n: print(f"🔗 دُمجت أرقام {n} جهة عسكرية رسمية في الحصيلة")
    except Exception as e: print("الدمج تعذّر: "+str(e)[:70])

merge_mod()

mustaqri()

# ═══ فقرة المحلل الاستراتيجي (وكيل — يُصرَّح بذلك) ═══
def _distinct_who(f,n=3):
    """قائلون متمايزون بلا تكرار، بترتيب ورودهم — كي لا تُهيمن جهةٌ واحدة على
    الزوايا (كان يظهر «ترامب، ترامب» حين يتكرّر القائل في أوّل الإشارات)."""
    seen=set(); out=[]
    for x in (f.get("signals") or []):
        w=str(x.get("who","")).strip()
        if w and w not in seen:
            seen.add(w); out.append(w)
        if len(out)>=n: break
    return out

def _analyst_fallback(f):
    """قراءةٌ محسوبةٌ من الاستقراء نفسِه — تُبنى من أرقامٍ حقيقيّةٍ لا من تلفيق،
    كي لا تجمُدَ قراءةُ المحلّل إن تعذّر التوليدُ اللغويّ."""
    scs=sorted((f.get("scenarios") or []),key=lambda x:-(x.get("p") or 0))
    if not scs: return ""
    top=scs[0]
    who=_distinct_who(f,3)
    if   len(who)>=3: lead="من ثلاث زوايا: "+"، ".join(who[:3])
    elif len(who)==2: lead="من زاويتين: "+" و".join(who)
    elif len(who)==1: lead="من زاويةٍ محوريّة: "+who[0]
    else:             lead="من المشهد الميدانيّ والسياسيّ والدبلوماسيّ"
    out=["شكرًا لك. المشهد اليوم يُقرأ "+lead+"."]
    out.append("السيناريو الأكثر ترجيحًا بنسبة %s%% هو %s."%(top.get("p"),str(top.get("s","")).strip()))
    if top.get("why"): out.append("وتدعمه السابقة: "+str(top["why"]).strip()+".")
    out.append("وتبقى هذه قراءةً احتمالية، والمؤشر الحاسم هو "
        +(str(top.get("watch")).strip() if top.get("watch") else "مدى تبدّل مواقف الأطراف في الجولات القادمة")+".")
    return " ".join(out)

@agent("murtajil")
def analyst_segment():
    """يحوّل الاستقراء إلى تحليل منطوق بأسلوب ضيف النشرات، بصوت مغاير للمذيع."""
    try: f=json.load(open(FCAST))
    except Exception: return
    try:
        a_old=json.load(open(f"{OUT}/analyst.json"))
        if a_old.get("src")==f.get("updated"):
            print("⏱️ المُحلِّل: القراءة مواكبة لآخر استقراء")
            return {"skipped":1,"why":"القراءة مواكبة"}
    except Exception: pass
    _scs=sorted((f.get("scenarios") or []),key=lambda x:-(x.get("p") or 0))
    _watch=str((_scs[0].get("watch") if _scs else "") or "").strip()
    scn="\n".join("- (%s%%) %s | السابقة: %s"%(x.get("p"),x.get("s",""),str(x.get("why",""))[:150])
                   for x in f.get("scenarios",[]))
    sig="\n".join("- %s: %s"%(x.get("who",""),str(x.get("q",""))[:120]) for x in f.get("signals",[])[:4])
    _ang=_distinct_who(f,3)
    _ang_line=("الزوايا المتمايزة (أطّر المشهد حولها ولا تكرّر أيّ قائل): "+"، ".join(_ang)) \
        if _ang else "أطّر المشهد من زواياه الميدانيّة والسياسيّة والدبلوماسيّة"
    _watch_line=("المؤشّر الحاسم المُسنَد: "+_watch) if _watch else \
        "اجعل المؤشّر الحاسم حدثًا واحدًا قابلًا للرصد ومنسوبًا لمصدرٍ رسميّ (بيانٌ أو تصريحٌ موثَّق)"
    P=("اكتب فقرة تحليل استراتيجي منطوقة، بأسلوب الضيف الخبير الرصين في النشرات الإخبارية العربية.\n\n"
       "الإشارات:\n"+sig+"\n\n"+_ang_line+"\n\nالسيناريوهات:\n"+scn+"\n"+_watch_line+"\n\n"
       "القواعد: ابدأ بـ«شكرًا لك. المشهد اليوم يُقرأ من» ثم أطّره حول الزوايا المتمايزة أعلاه "
       "بعددها الفعليّ دون تكرار أيّ قائل (زاويتان تُذكران زاويتين لا ثلاثًا). "
       "٩٠ إلى ١٢٠ كلمة. عربية فصيحة رصينة، دقيقةٌ لا تُبالغ ولا تحشو؛ انسُب كلَّ قولٍ لقائله. "
       "اذكر النسبة الأعلى صراحةً، واستشهد بسابقة تاريخية واحدة دقيقة ومتّصلة بالسيناريو. "
       "اختم بـ«وتبقى هذه قراءةً احتمالية، والمؤشر الحاسم هو» ثم اذكر مؤشّرًا واحدًا قابلًا للرصد "
       "ومُسنَدًا لمصدرٍ رسميّ لا عبارةً عامّة. "
       "أخرج النص فقط بلا عناوين ولا رموز ولا أسماء نماذج أو شركات.")
    txt=""
    if GEMINI_KEY:
        try:
            body={"contents":[{"parts":[{"text":P}]}],
                "generationConfig":{"maxOutputTokens":1400,"temperature":0.55,
                    "thinkingConfig":{"thinkingBudget":0}}}
            d=gemini_post(body, timeout=90)
            cand=(d.get("candidates") or [{}])[0]
            parts=((cand.get("content") or {}).get("parts") or [])
            txt="".join(p.get("text","") for p in parts if isinstance(p,dict)).strip()
            if not txt: print("فقرة المحلل: ردٌّ بلا نصّ (%s) — سنبني من الاستقراء"%cand.get("finishReason",""))
        except Exception as e:
            print("فقرة المحلل — تعذّر التوليد: "+str(e)[:70]+" — سنبني من الاستقراء")
    if not txt:
        txt=_analyst_fallback(f)          # لا تجمُدُ القراءةُ أبدًا: تُبنى من الاستقراء الحيّ
    if not txt: return

    mp3=f"{OUT}/analyst.mp3"
    try:
        import edge_tts, ssl as _s, asyncio as _a
        import edge_tts.communicate as _c
        _ctx=_s.create_default_context(); _ctx.check_hostname=False; _ctx.verify_mode=_s.CERT_NONE
        try: _c._SSL_CTX=_ctx
        except Exception: pass
        async def _go():
            await edge_tts.Communicate(txt,"ar-SA-HamedNeural",rate="-4%").save(mp3)
        _a.run(_go())
        ok=os.path.getsize(mp3)>4000
    except Exception as e:
        print("صوت المحلل تعذّر: "+str(e)[:70]); ok=False

    json.dump({"name":"المُستقرِئ","title":"محلل استراتيجي · مساعد ذكاء اصطناعي",
        "text":txt,"audio":"analyst.mp3" if ok else "",
        "src":f.get("updated",""),"avatar":"analyst.jpg",
        "updated":datetime.now(timezone.utc).isoformat(timespec="minutes")},
        open(f"{OUT}/analyst.json","w"),ensure_ascii=False,indent=1)
    print("🎤 فقرة المحلل: %d كلمة%s"%(len(txt.split())," + صوت" if ok else ""))

analyst_segment()

# ═══ المُدوِّن: كاتبُ عمودِ الجريدة اليوميّ — Gemini فقط، صفرُ كلفةِ Grok ═══
COLF=f"{OUT}/column.json"
COLS_DIR=f"{OUT}/columns"

def _archive_column(col):
    """يحفظ عمود كل يوم في columns/YYYY-MM-DD.json + فهرس — لا يُمحى بعمود الغد."""
    if not isinstance(col, dict) or not col.get("date") or not col.get("text"):
        return
    try:
        os.makedirs(COLS_DIR, exist_ok=True)
        date=str(col["date"])
        # لا تكتب صوت اليوم كمسار نسبي في الأرشيف إن كان ملف اليوم يُستبدل
        snap={k:col.get(k) for k in ("name","title","head","text","date","src_n",
            "head_en","text_en","sources","audio","updated") if col.get(k) is not None}
        if "sources" not in snap: snap["sources"]=col.get("sources") or []
        json.dump(snap, open(f"{COLS_DIR}/{date}.json","w"), ensure_ascii=False, indent=1)
        try: idx=json.load(open(f"{COLS_DIR}/index.json"))
        except Exception: idx={"columns":[]}
        cols=[c for c in (idx.get("columns") or []) if c.get("date")!=date]
        cols.append({"date":date,"head":snap.get("head") or "","head_en":snap.get("head_en") or "",
            "src_n":snap.get("src_n") or len(snap.get("sources") or []),
            "updated":snap.get("updated") or ""})
        cols=sorted(cols, key=lambda c:c.get("date") or "", reverse=True)[:120]
        idx={"updated":datetime.now(timezone.utc).isoformat(timespec="minutes"),
             "n":len(cols),"columns":cols}
        json.dump(idx, open(f"{COLS_DIR}/index.json","w"), ensure_ascii=False, indent=1)
    except Exception as e:
        print("أرشفة العمود تعذّرت: "+str(e)[:70])

@agent("mudawwin")
def mudawwin():
    """يكتبُ عمودَ رأيٍ يوميًّا واحدًا من أخبارِ اليومِ المُسنَدةِ وحدَها — رأيٌ يُصاغُ
    كقراءةٍ لا كحقيقة، بإفصاحٍ صريحٍ أنّ الكاتبَ مساعدُ ذكاءٍ اصطناعيّ."""
    kw_today=datetime.now(_KW).date().isoformat()
    try:
        old=json.load(open(COLF))
        if old.get("date")==kw_today and not os.environ.get("FORCE_COLUMN"):
            _archive_column(old)
            print("⏱️ المُدوِّن: عمودُ اليوم منشور")
            return {"skipped":1,"why":"عمودُ اليوم منشور"}
    except Exception: old=None
    if not GEMINI_KEY: return {"skipped":1,"why":"لا مفتاح Gemini"}
    feed=[i for i in items if i.get("grade") in ("صحيح","حسن")][:12]
    if len(feed)<4:
        print("⏱️ المُدوِّن: عناوينُ اليوم أقلُّ من أن تُبنى عليها قراءة")
        return {"skipped":1,"why":"عناوينُ غيرُ كافية"}
    heads="\n".join("- [%s] %s — نقلًا عن %s"%(i["grade"],i["head"],i.get("src") or "المصدر") for i in feed)
    scn=""
    try:
        f=json.load(open(FCAST))
        top=sorted(f.get("scenarios") or [],key=lambda x:-(x.get("p") or 0))
        if top: scn="\n\nالسيناريو الأرجح لدى فريق الاستقراء (%s%%): %s"%(top[0].get("p"),top[0].get("s",""))
    except Exception: pass
    P=("اكتب عمودَ رأيٍ صحفيًّا واحدًا لجريدة «سَنَد» بالفصحى الرصينة، ٢٥٠ إلى ٣٥٠ كلمة، "
       "بأسلوب كاتبِ عمودٍ خليجيٍّ متمرّس: مدخلٌ آسر، فكرةٌ ناظمةٌ واحدة، وخاتمةٌ تترك أثرًا.\n\n"
       "أخبارُ اليوم المُسنَدة (مادّتُك الوحيدة):\n"+heads+scn+"\n\n"
       "قواعدُ نزاهةٍ صارمة:\n"
       "- لا تذكرْ أيَّ واقعةٍ غيرِ واردةٍ في العناوين أعلاه، وانسُبْ كلَّ واقعةٍ لمصدرها (نقلًا عن …).\n"
       "- صُغِ الرأيَ كقراءةٍ واستنتاجٍ لا كحقيقةٍ مقطوعٍ بها؛ ولا تُهوّلْ ولا تُهوِّن.\n"
       "- لا مقارنةَ بوسائلَ إعلامٍ أخرى، ولا أسماءَ نماذجَ أو شركاتِ تقنية.\n"
       "- لا أرقامَ عسكريّةً أو حصائلَ إلا ما ورد حرفيًّا في العناوين.\n"
       'أخرج JSON فقط: {"title":"عنوانُ العمود (٣-٧ كلمات)","text":"نصُّ العمود فقراتٍ يفصلُها سطرٌ فارغ"}')
    try:
        j=gemini_json(P, max_tok=2400, temp=0.6)
        title=clean(j.get("title","")); text=str(j.get("text","")).strip()
        if len(text.split())<120 or not title: raise ValueError("عمودٌ ناقص")
    except Exception as e:
        # لا قالبَ مُلفَّقًا: يبقى عمودُ الأمس حتى ينجحَ توليدُ اليوم
        print("المُدوِّن — تعذّر التوليد: "+str(e)[:70]+(" — يبقى عمودُ الأمس" if old else ""))
        if old: return {"skipped":1,"why":"تعذّر التوليد — بقي عمودُ الأمس"}
        raise            # بلا عمودٍ سابقٍ الفشلُ فشلٌ — لا يُعرَض «ok» زورًا في لوحة الإدارة
    # 🌍 نسخةُ العمود الإنجليزيّة — نداءٌ مجّانيّ واحد، وغيابُها لا يعطّل شيئًا
    he_t,he_x="",""
    try:
        jt=gemini_json("Translate this Arabic opinion column to elegant journalistic English. "
            "Faithful translation, keep attributions (according to ...) intact.\n"
            'Return JSON only: {"title":"...","text":"..."}\n'
            "TITLE: "+title+"\nTEXT:\n"+text, max_tok=4000, temp=0.3)
        he_t=clean(jt.get("title","")); he_x=str(jt.get("text","")).strip()
    except Exception as e: print("ترجمة العمود تخطّت: "+str(e)[:50])
    # 🎧 «اسمع العمود» — صوتٌ مجّانيّ بنمطِ فقرةِ المحلّل نفسِه
    col_mp3=f"{OUT}/column.mp3"; aok=False
    try:
        import edge_tts, ssl as _s, asyncio as _a
        import edge_tts.communicate as _c
        _ctx=_s.create_default_context(); _ctx.check_hostname=False; _ctx.verify_mode=_s.CERT_NONE
        try: _c._SSL_CTX=_ctx
        except Exception: pass
        async def _go():
            await edge_tts.Communicate(title+". "+text,"ar-SA-HamedNeural",rate="-6%").save(col_mp3)
        _a.run(_go())
        aok=os.path.getsize(col_mp3)>4000
    except Exception as e: print("صوت العمود تعذّر: "+str(e)[:60])
    # مصادر العمود المُسنَدة — تُعرض مع النص في قسم المُدوِّن لتأكيد كل كتابة
    sources=[{
        "head":i.get("head") or "","he":i.get("he") or "",
        "src":i.get("src") or "","grade":i.get("grade") or "",
        "link":i.get("link") or "","score":i.get("score"),
        "isnad":i.get("isnad") or {},"at":i.get("at") or "",
        "cat":i.get("cat") or "",
    } for i in feed]
    col_out={"name":"المُدوِّن","title":"كاتبُ الجريدة · مساعد ذكاء اصطناعي",
        "head":title,"text":text,"date":kw_today,"src_n":len(feed),
        "head_en":he_t,"text_en":he_x,
        "sources":sources,
        "audio":"column.mp3" if aok else "",
        "updated":datetime.now(timezone.utc).isoformat(timespec="minutes")}
    json.dump(col_out, open(COLF,"w"), ensure_ascii=False, indent=1)
    _archive_column(col_out)
    print("🖋️ المُدوِّن: «%s» — %d كلمة من %d عنوانًا مُسنَدًا%s"%(title,len(text.split()),len(feed)," + 🎧" if aok else ""))

mudawwin()
# إن بقي عمود الأمس دون توليد اليوم — أرشف ما هو موجود كي لا يضيع من الأرشيف العام
try:
    _cur=json.load(open(COLF)); _archive_column(_cur)
except Exception: pass

naqid()

# ═══ الإسناد يُحسب دائمًا — حتى لو تُخطّي التدقيق ═══
_SPARSE_KEEP_CATS={"عاجل","ذكاء اصطناعي"}
def _hide_sparse_cat(cat, rows):
    return len(rows)<3 and cat not in _SPARSE_KEEP_CATS
for _k in [k for k,v in cats.items() if _hide_sparse_cat(k,v)]:
    print(f"🔇 أُخفي قسم «{_k}» ({len(cats[_k])} خبرًا فقط)"); del cats[_k]
apply_isnad()
json.dump({"updated":datetime.now(timezone.utc).isoformat(timespec="minutes"),"cats":cats},
    open(f"{OUT}/news.json","w"),ensure_ascii=False,indent=1)

if os.environ.get("NEWS_ONLY"):
    try:
        _sanitize_latest_file()
        _m=json.load(open(f"{OUT}/latest.json")); _t=datetime.now(timezone.utc).strftime("%Y-%m-%d")
        if _m.get("video_date")==_t: mark("rawi","ok","فيديو اليوم جاهز")
        elif _m.get("date")==_t:     mark("rawi","ok","نشرة اليوم صوتيًا")
        else:
            _hk=(datetime.now(timezone.utc).hour+3)%24
            mark("rawi","skip",f"النشرة ٦ مساءً (~{(18-_hk)%24}س)")
    except Exception: mark("rawi","skip","بانتظار أول نشرة")
    archive()
    _run_aux("map_week","map_week","map_week")
    _run_aux("osint_watch","osint_watch","osint_watch")
    _run_aux("viral_wave","viral_wave","viral_wave")
    _run_wave()
    _run_aux("correspondents","correspondents","correspondents")
    _run_warraq()
    _run_aux("ai_repos","ai_repos","ai_repos")
    _run_aux("intelligence_signals","intelligence_signals","intelligence_signals")
    hirasa()
    bundle()
    _run_aux("social_pack","social_pack","social_pack")
    broadcast_official(); broadcast_alerts(); broadcast_news()
    save_agents()
    print("⚡ وضع تحديث الأخبار فقط — تم"); sys.exit(0)

today=datetime.now(timezone.utc).strftime("%Y-%m-%d")

OPEN_L="السلامُ عليكم. معكم نشرةُ سَنَد."
CLOSE_L="تحقَّقْ قبلَ أن تنشُر، فالكلمةُ أمانة."
def template_script():
    news=[]
    for it in items[:3]:
        # «حسن/صحيح» صفةُ الإسنادِ لا مضمونِ الخبر — فلا يُقرأُ خبرٌ جَللٌ «خبرًا حسنًا»
        tag="خبرٌ صحيحُ الإسنادِ مؤكَّد" if it["grade"]=="صحيح" else "خبرٌ حسنُ الإسنادِ من مصدرٍ معتبَر"
        news.append(f"{tag}: {it['head']}."+(f" نقلًا عن {it['src']}." if it["src"] else ""))
    return " ".join([OPEN_L]+news+[CLOSE_L])

def gemini_script():
    if not GEMINI_KEY or not items: return None
    sel=list(items[:10])
    # مكتبُ الذكاءِ الاصطناعيّ حاضرٌ في النشرة: إن خلت العناوينُ العشرُ الأولى
    # من قسمِه أُلحقَ أوّلُ خبرٍ منه — حضورٌ مضمونٌ بلا مزاحمةِ عناوينِ الأزمة.
    if not any(i.get("cat") in ("ذكاء اصطناعي","تقنية") for i in sel):
        _ai=next((i for i in items if i.get("cat") in ("ذكاء اصطناعي","تقنية")), None)
        if _ai: sel.append(_ai)
    heads="\n".join(f"- [{it['grade']}] ({it['cat']}) {it['head']} — المصدر: {it['src'] or 'غير مذكور'}" for it in sel)
    prompt=(f"أنت رئيس تحرير نشرة «سَنَد» الإخبارية العربية. من العناوين التالية اختر أهم ثلاثة أخبار متنوعة، "
        f"واكتب نشرة إذاعية قصيرة بالفصحى الرصينة.\n\nالقواعد الصارمة:\n"
        f"1) ابدأ حرفيًا بـ: {OPEN_L}\n2) اختم حرفيًا بـ: {CLOSE_L}\n"
        f"3) صدّر كل خبر بدرجته حرفيًا: «خبرٌ صحيحُ الإسنادِ مؤكَّد:» للصحيح و«خبرٌ حسنُ الإسنادِ من مصدرٍ معتبَر:» للحسن.\n"
        f"4) اذكر المصدر بصيغة «نقلًا عن …».\n5) جمل قصيرة (يُفضَّل ≤ ٦٥ حرفًا للجملة) تناسب القراءة الصوتية.\n"
        f"6) لا تُضِف أي معلومة غير موجودة في العناوين. لا رموز، لا نجوم، لا إنجليزي.\n"
        f"7) الطول إلزامي: لا تقل النشرة عن ٣٥٠ كلمة ولا تزيد عن ٤٨٠. "
        f"غطِّ كل عنوان من العناوين الاثني عشر بجملتين على الأقل، بترتيب الأهمية، "
        f"مع جملة ربط قصيرة بين المحاور (الأزمة ثم الخليج ثم التقنية).\n\nالعناوين:\n{heads}\n\nأخرج نص النشرة فقط.")
    body={"contents":[{"parts":[{"text":prompt}]}],
          "generationConfig":{"maxOutputTokens":4096,"temperature":0.4,"thinkingConfig":{"thinkingBudget":0}}}
    try:
        d=gemini_post(body, timeout=60)
        txt=d["candidates"][0]["content"]["parts"][0]["text"].strip()
        txt=re.sub(r"[\*#`]","",txt)
        # 🛡️ حارسُ الاكتمال: نشرةٌ بلا خاتمتِها نشرةٌ مبتورةٌ (سبقَ أن نُشرت نشرةٌ
        # قُطعت في منتصفِ جملةٍ لأنّ التحقّقَ اكتفى بالافتتاحيّة) — فلا تُقبَلُ إلّا
        # ببدايتِها وخاتمتِها معًا، وإلّا عُدنا لقالبٍ مضمونِ الاكتمال.
        if OPEN_L.split(".")[0] in txt and CLOSE_L.split("،")[0] in txt and len(txt)>80:
            print("🧠 النشرة بقلم Gemini"); return txt
        print(f"Gemini↘ القالب: نصٌّ مبتورٌ بلا خاتمة ({len(txt)} حرفًا)")
    except Exception as e: print(f"Gemini↘ القالب: {str(e)[:100]}")
    return None

if os.environ.get("VIDEO_ONLY"):
    try:
        _m=json.load(open(f"{OUT}/latest.json"))
        if _m.get("video_date")==today:
            print("✅ فيديو اليوم موجود — لا حاجة"); sys.exit(0)
        full=_m["script"]; print("🎬 وضع الفيديو فقط — استئناف نشرة اليوم")
    except Exception as e:
        print(f"لا توجد نشرة لليوم بعد: {str(e)[:60]}"); sys.exit(0)
else:
    full = gemini_script() or template_script()
open(f"{OUT}/script-{today}.txt","w").write(full); print("SCRIPT:",full)
# 🛡️ لا يُذكَرُ الفيديو إلّا إن كان فيديو اليومِ نفسِه — كان latest.mp4 يُقدَّمُ
# شهرًا كاملًا على أنّه «الأحدث» بينما هو فيديو ١٩ يوليو، لأنّ المفتاحَ كان يُكتَبُ
# قبلَ أن يُبنى الفيديو أصلًا. القاعدة: المفتاحُ يظهرُ عندَ اكتمالِ فيديو اليومِ فقط.
try: _prev_meta=json.load(open(f"{OUT}/latest.json"))
except Exception: _prev_meta={}
_meta={"date":today,"script":full,"audio":f"bulletin-{today}.mp3",
    "items":[{"head":i["head"],"src":i["src"],"grade":i["grade"]} for i in items[:12]]}
if _prev_meta.get("video_date")==today and _prev_meta.get("video"):
    _meta["video"]=_prev_meta["video"]; _meta["video_date"]=today
_meta=_sanitize_latest_video_meta(_meta, OUT)
json.dump(_meta, open(f"{OUT}/latest.json","w"),ensure_ascii=False,indent=1)

# جُمل ≤٦٥ حرفًا (≈ ≤٤.٧ ثانية = تحت سقف الـ٥ث)
SEGLEN=int(os.environ.get("SEG_LEN","95"))
def split65(s):
    out=[]
    while len(s)>SEGLEN:
        cut=max(s.rfind("،",0,SEGLEN), s.rfind(" ",0,SEGLEN)); cut=cut if cut>20 else SEGLEN
        out.append(s[:cut].strip()); s=s[cut:].strip()
    if s: out.append(s)
    return out
body = full.replace(OPEN_L,"").replace(CLOSE_L,"").strip()
MAXSEG=int(os.environ.get("MAX_SEGMENTS","3"))
chunks=[c for c in split65(body)][:MAXSEG]
print(f"chunks: {len(chunks)}")

import edge_tts
async def tts(t,p): await edge_tts.Communicate(t,"ar-KW-FahedNeural",rate="-2%").save(p)

def dur(p): return float(subprocess.run(["ffprobe","-v","quiet","-show_entries","format=duration","-of","csv=p=0",p],capture_output=True,text=True).stdout.strip() or 0)

asyncio.run(tts(full,f"{OUT}/bulletin-{today}.mp3"))  # النشرة الصوتية الكاملة — تُحفظ دائمًا
if not HF_TOKEN: print("⚠️ HF_TOKEN مفقود — نص+صوت فقط"); sys.exit(0)

from gradio_client import Client, handle_file
class QuotaOut(Exception): pass
def _mk(space):
    try: return Client(space, token=HF_TOKEN)
    except TypeError: return Client(space, hf_token=HF_TOKEN)
PROMPT="A professional Gulf Arab news anchor in white ghutra and black agal speaking to camera, news studio"
_lc=_ec=None

# ═══ الاحتياطي المدفوع: RunPod (لا يعمل إلا إذا نفدت الحصة المجانية) ═══
RP_KEY=os.environ.get("RUNPOD_API_KEY","")
RP_EP=os.environ.get("RUNPOD_ENDPOINT_ID","")
RP_BUDGET=int(os.environ.get("RUNPOD_MAX_SEGMENTS","3"))   # سقف يومي يحمي محفظتك

def rp_used_today():
    try:
        b=json.load(open(f"{OUT}/rp_budget.json"))
        return b.get("n",0) if b.get("day")==today else 0
    except Exception: return 0

def rp_bump():
    json.dump({"day":today,"n":rp_used_today()+1},
        open(f"{OUT}/rp_budget.json","w"),ensure_ascii=False)

def runpod_gen(ap,vp):
    """يولّد مقطعًا عبر RunPod — يُستدعى فقط بعد فشل المسارات المجانية."""
    if not (RP_KEY and RP_EP): raise RuntimeError("RunPod غير مهيّأ")
    used=rp_used_today()
    if used>=RP_BUDGET: raise RuntimeError(f"سقف RunPod اليومي ({RP_BUDGET}) مستهلَك")
    import base64 as _b64
    payload={"input":{
        "image": _b64.b64encode(open("pipeline/anchor_face.jpg","rb").read()).decode(),
        "audio": _b64.b64encode(open(ap,"rb").read()).decode(),
        "prompt": PROMPT, "resolution": "480p", "seed": 77}}
    req=urllib.request.Request(f"https://api.runpod.ai/v2/{RP_EP}/runsync",
        data=json.dumps(payload).encode(),
        headers={"Authorization":"Bearer "+RP_KEY,"Content-Type":"application/json"})
    d=json.load(urllib.request.urlopen(req,timeout=900))
    if d.get("status")!="COMPLETED": raise RuntimeError(f"RunPod: {str(d)[:120]}")
    out=d.get("output") or {}
    b64 = out.get("video_base64") or out.get("video") or out.get("output")
    if isinstance(b64,dict): b64=b64.get("video_base64") or b64.get("data")
    if isinstance(b64,str) and b64.startswith("http"):
        urllib.request.urlretrieve(b64,vp)
    elif isinstance(b64,str):
        open(vp,"wb").write(_b64.b64decode(b64))
    else: raise RuntimeError("RunPod: مخرج غير مفهوم")
    rp_bump()
    print(f"💳 RunPod أنتج المقطع ({used+1}/{RP_BUDGET} اليوم)")

def gen(ap,vp):
    global _lc,_ec
    try:
        _lc=_lc or _mk("victor/LongCat-Video-Avatar-1.5")
        r=_lc.predict(image_path=handle_file("pipeline/anchor_face.jpg"),audio_path=handle_file(ap),
            prompt=PROMPT,resolution=os.environ.get("VID_RES","480p"),seed=77,vocal_mode="Clean speech (fast)",
            acceleration="DBCache faster",api_name="/generate")
    except Exception as e:
        print(f"LongCat↘ EchoMimic: {str(e)[:120]}")
        try:
            _ec=_ec or _mk("fffiloni/EchoMimic")
            r=_ec.predict(uploaded_img=handle_file("pipeline/anchor_face.jpg"),uploaded_audio=handle_file(ap),
                width=512,height=512,length=120,seed=77,facemask_dilation_ratio=0.1,facecrop_dilation_ratio=0.5,
                context_frames=12,context_overlap=3,cfg=2.5,steps=30,sample_rate=16000,fps=24,device="cuda",
                api_name="/generate_video")
        except Exception as e2:
            both=f"{e} || {e2}"
            out_of_quota = ("quota" in both.lower()) or ("try again in" in both.lower())
            if RP_KEY and RP_EP:
                try:
                    print("↘ تحويل للاحتياطي المدفوع")
                    runpod_gen(ap,vp); return
                except Exception as e3:
                    print(f"RunPod تعذّر: {str(e3)[:110]}")
            if out_of_quota: raise QuotaOut(both[:300])
            raise
    v=r[0] if isinstance(r,(list,tuple)) else r
    if isinstance(v,dict): v=v.get("video") or v.get("path")
    shutil.copy(v,vp)

# ═══ النسخة الأولى: صوتٌ فقط — الفيديو مؤجَّل ═══
if not os.environ.get("ENABLE_VIDEO"):
    mark("rawi","ok","نشرة صوتية")
    _run_aux("social_pack","social_pack","social_pack")
    _run_aux("map_week","map_week","map_week")
    _run_aux("osint_watch","osint_watch","osint_watch")
    _run_aux("viral_wave","viral_wave","viral_wave")
    _run_wave()
    _run_aux("correspondents","correspondents","correspondents")
    _run_warraq()
    _run_aux("ai_repos","ai_repos","ai_repos")
    _run_aux("intelligence_signals","intelligence_signals","intelligence_signals")
    hirasa()
    bundle(); broadcast_bulletin(); broadcast_official(); broadcast_alerts(); broadcast_news(); save_agents()
    print("🎙️ النشرة الصوتية جاهزة — الفيديو معطَّل في هذه النسخة")
    sys.exit(0)

# ═══ إنتاج الفيديو: قابل للاستئناف وواعٍ بالحصة ═══
SEG=f"{OUT}/seg"; os.makedirs(SEG,exist_ok=True)
GPU=f"{OUT}/gpu.json"


def gpu_state():
    try: return json.load(open(GPU))
    except Exception: return {}

def gpu_blocked():
    g=gpu_state(); nx=g.get("next")
    if not nx: return False, 0
    try:
        left=(datetime.fromisoformat(nx)-datetime.now(timezone.utc)).total_seconds()
        return left>0, max(0,round(left/60))
    except Exception: return False, 0

def gpu_note(msg):
    """يلتقط «Try again in HH:MM:SS» ويخزّن موعد الإتاحة."""
    m=re.search(r"[Tt]ry again in (\d+):(\d+):(\d+)", msg or "")
    st={"at":datetime.now(timezone.utc).isoformat(timespec="minutes"),"msg":(msg or "")[:180]}
    if m:
        secs=int(m.group(1))*3600+int(m.group(2))*60+int(m.group(3))
        nxt=datetime.now(timezone.utc).timestamp()+secs
        st["next"]=datetime.fromtimestamp(nxt,timezone.utc).isoformat(timespec="minutes")
        st["wait_min"]=round(secs/60)
    json.dump(st,open(GPU,"w"),ensure_ascii=False,indent=1)

# مقاطع اليوم — تُبنى مرةً وتُستأنف عند العودة
need=[f"{SEG}/{today}-{i}.mp4" for i in range(1,len(chunks)+1)]
have=[p for p in need if os.path.exists(p) and os.path.getsize(p)>20000]
print(f"🎞️ مقاطع اليوم: {len(have)}/{len(need)} جاهزة")

blocked,mins = gpu_blocked()
if blocked and len(have)<len(need):
    print(f"⏳ حصة GPU تعود بعد ~{mins} دقيقة — تخطٍ بلا استهلاك محاولات")
    mark("rawi","skip",f"الفيديو بعد ~{mins}د · الصوت جاهز"); save_agents(); sys.exit(0)

made=0
try:
    for i,ch in enumerate(chunks,1):
        vp=f"{SEG}/{today}-{i}.mp4"
        if os.path.exists(vp) and os.path.getsize(vp)>20000:
            continue
        ap=f"{OUT}/n{i}.mp3"; asyncio.run(tts(ch,ap))
        subprocess.run(["ffmpeg","-v","quiet","-y","-i",ap,"-af","apad=pad_dur=0.3",ap+".p.mp3"])
        gen(ap+".p.mp3",vp); made+=1
        print(f"✅ مقطع {i}/{len(chunks)}")
        for f in (ap,ap+".p.mp3"):
            try: os.remove(f)
            except Exception: pass
except QuotaOut as q:
    gpu_note(str(q))
    _b,_m = gpu_blocked()
    done=sum(1 for p in need if os.path.exists(p) and os.path.getsize(p)>20000)
    _hh=round(_m/60,1) if _m>=60 else 0
    _when=f"~{_hh}س" if _hh else f"~{_m}د"
    print(f"⏳ نفدت الحصة بعد {made} مقطعًا ({done}/{len(need)} محفوظة) — تعود بعد {_when}، وتُستأنف تلقائيًا")
    mark("rawi","ok" if done else "skip",f"{done}/{len(need)} مقطعًا · يُستأنف بعد {_when}")
    save_agents(); sys.exit(0)
except Exception as e:
    print(f"⚠️ توليد الفيديو: {str(e)[:110]}")
    mark("rawi","fail",str(e)[:70]); save_agents(); sys.exit(0)

# اكتملت كل المقاطع → اللحام
try: os.remove(GPU)
except Exception: pass
parts=(["daily/opening.mp4"] if os.path.exists("daily/opening.mp4") else [])+need
if os.path.exists("daily/outro.mp4"): parts.append("daily/outro.mp4")
lst=f"{OUT}/list.txt"
with open(lst,"w") as f:
    for p in parts: f.write(f"file '{os.path.abspath(p)}'\n")
subprocess.run(["ffmpeg","-v","quiet","-y","-f","concat","-safe","0","-i",lst,"-c:v","libx264","-crf","20",
    "-pix_fmt","yuv420p","-c:a","aac","-movflags","+faststart",f"{OUT}/bulletin-{today}.mp4"])
shutil.copy(f"{OUT}/bulletin-{today}.mp4",f"{OUT}/latest.mp4")
meta=json.load(open(f"{OUT}/latest.json")); meta["video"]="latest.mp4"; meta["video_date"]=today
json.dump(meta,open(f"{OUT}/latest.json","w"),ensure_ascii=False,indent=1)
mark("rawi","ok","فيديو اليوم مكتمل")
print(f"🎬 اكتمل الفيديو: bulletin-{today}.mp4 ({len(need)} مقطعًا)")

_run_aux("map_week","map_week","map_week")
_run_aux("osint_watch","osint_watch","osint_watch")
_run_aux("viral_wave","viral_wave","viral_wave")
_run_wave()
_run_aux("correspondents","correspondents","correspondents")
_run_warraq()
_run_aux("ai_repos","ai_repos","ai_repos")
_run_aux("intelligence_signals","intelligence_signals","intelligence_signals")
hirasa()
bundle()
_run_aux("social_pack","social_pack","social_pack")
broadcast_bulletin()
broadcast_official(); broadcast_alerts(); broadcast_news()
try: mark("rawi", _LOG.get("rawi",{}).get("status","ok"), _LOG.get("rawi",{}).get("note","نشرة اليوم")); save_agents()
except Exception: pass
