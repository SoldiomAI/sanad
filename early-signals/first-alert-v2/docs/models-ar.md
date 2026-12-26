# إسناد | تدقيق النماذج والإصدارات

**٢٦ ديسمبر ٢٠٢٦** · راجعنا [الفرع الرئيسي عند db59471](https://github.com/SoldiomAI/sanad/tree/db5947148ec091c2bbafe59cbc601e76aa26bb91) و[فرع الرصد المبكر عند 71b8ae4](https://github.com/SoldiomAI/sanad/tree/71b8ae461bc4188f7139cd69edeff6b8cead0483/early-signals).

**وجدنا ثلاثة معرّفات افتراضية من عائلتين** في مسارات التحليل اليومي والتحقق. يمكن تغييرها عند التشغيل. [سجل اليوم](https://github.com/SoldiomAI/sanad/blob/db5947148ec091c2bbafe59cbc601e76aa26bb91/daily/cost.json#L1-L13) يوثّق استخدام Gemini وتكاليف ثلاث مهام مرتبطة بـ Grok. لا يسجّل إصدار النموذج لكل طلب، فلا يثبت تشغيل الثلاثة معاً.

| المعرّف الافتراضي | الاستخدام في الكود | ما يثبته السجل |
|---|---|---|
| [`gemini-flash-latest`](https://github.com/SoldiomAI/sanad/blob/db5947148ec091c2bbafe59cbc601e76aa26bb91/pipeline/daily_anchor.py#L1368-L1412) | ترجمة العناوين والتحليل | يسجّل رموز Gemini من دون تحديد الإصدار الفعلي. |
| [`grok-4.3`](https://github.com/SoldiomAI/sanad/blob/db5947148ec091c2bbafe59cbc601e76aa26bb91/pipeline/daily_anchor.py#L2213-L2245) | البحث في الويب وX ورصد التحذيرات | تظهر مهام [المستقرئ](https://github.com/SoldiomAI/sanad/blob/db5947148ec091c2bbafe59cbc601e76aa26bb91/pipeline/daily_anchor.py#L1946-L1982) و[المنبع](https://github.com/SoldiomAI/sanad/blob/db5947148ec091c2bbafe59cbc601e76aa26bb91/pipeline/daily_anchor.py#L2016-L2055) والمنبّه. قد تستخدم المهام الثلاث النموذج نفسه. |
| [`grok-4-1-fast-non-reasoning`](https://github.com/SoldiomAI/sanad/blob/db5947148ec091c2bbafe59cbc601e76aa26bb91/api/verify.js#L590-L595) | التحقق عند تحقق [شروط الطلب والميزانية](https://github.com/SoldiomAI/sanad/blob/db5947148ec091c2bbafe59cbc601e76aa26bb91/api/verify.js#L985-L1011) | لم نجد إثباتاً لتشغيل هذا المعرّف في السجل اليومي. |

## كيف تختلف النسخ؟

- **[التطبيق العام](https://www.isnad.news/esnad)** يعرض [شارة Gemini](https://github.com/SoldiomAI/sanad/blob/db5947148ec091c2bbafe59cbc601e76aa26bb91/esnad.html#L1309)، لكن [مسار الترجمة](https://github.com/SoldiomAI/sanad/blob/db5947148ec091c2bbafe59cbc601e76aa26bb91/api/translate.js#L19-L41) يستخدم Google Translate ويصوغ الإحاطة بقالب. الشارة وحدها لا تحدد من أنتج كل إحاطة.
- **[معاينة First Alert V2](https://github.com/SoldiomAI/sanad/blob/71b8ae461bc4188f7139cd69edeff6b8cead0483/early-signals/first-alert-v2/esnad-ui/signals.js#L7-L37)** ترشّح العناوين بقواعد محلية. [محرك فرع الرصد](https://github.com/SoldiomAI/sanad/blob/71b8ae461bc4188f7139cd69edeff6b8cead0483/early-signals/preview/app/engine.mjs#L70-L150) يجمع العناوين المتقاربة من دون انتظار استجابة نموذج لغوي.
- **[معاينة Railway](https://esnad-signals-preview.up.railway.app/sanad-v2/api/status)** أفادت بالإصدار `4.0` عند الفحص. هذا رقم إصدار الخدمة. يلزم سجلّ لكل طلب يربط المعرّف الفعلي بالنتيجة وزمن الاستجابة لإثبات أي النماذج عمل ومتى.
