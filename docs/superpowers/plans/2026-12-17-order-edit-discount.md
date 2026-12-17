# تعديل الأوردر + الخصم + سجل التعديلات: خطة التنفيذ

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** زرار تعديل الأوردر، خصم % محدود بربح 10% من الأوردر، رسايل تليجرام بالإجمالي قبل وبعد، وسجل تعديلات في الأدمن.

**Architecture:** كل المنطق في `apps-script/Code.gs` (Apps Script، من غير سيرفر). الصفحتين `Order.html` و `Admin.html` بيندهوا دوال السيرفر بـ `google.script.run`. الاختبار في Node بمحاكي لخدمات جوجل (شيتات في الذاكرة، تليجرام متسجل في مصفوفة) بيحمّل `Code.gs` بـ `vm`.

**Tech Stack:** Google Apps Script (V8)، HTML/JS عادي، Node 20 + `node:test` للاختبار.

**Spec:** `docs/superpowers/specs/2026-12-17-order-edit-discount-design.md`

## Global Constraints

- الحد: `const MIN_PROFIT_PCT = 10;` في أول Code.gs.
- الخصم نسبة صحيحة 0..100، على قيمة الأصناف بس، قيمته `Math.round(sub * pct / 100)`.
- الشرط: `(sum((price - cost) * qty) - discount) / (sub - discount) >= MIN_PROFIT_PCT / 100`. أي صنف `cost <= 0` → أي خصم > 0 مرفوض.
- الإجمالي = sub − discount + fee. عمود 8 قبل الخصم، عمود 10 بعده.
- أعمدة جديدة: `OC.DISC_PCT: 24`، `OC.DISC: 25`، `OC.TG_MSG: 26` بأسماء "الخصم %"، "قيمة الخصم"، "رسالة تليجرام"، بتتعمل لوحدها.
- شيت `SH.LOG = 'سجل التعديلات'` بأعمدة: التاريخ، رقم الأوردر، بواسطة، النوع، التفاصيل، الإجمالي قبل، الإجمالي بعد. بيتعمل لوحده.
- خلود واسراء مايشوفوش سعر الشرا ولا الربح أبدا (ولا في رد السيرفر لصفحة الأوردر).
- نصوص تليجرام زي ما هي في الـ spec بالظبط (الإجمالي كان / خصم X%: −Y ج / الإجمالي بقى).
- مفيش تعديل لأوردر حالته اتسلم أو اتلغى.

## Review Focus

1. أوردر قديم (قبل النسخة دي) مالوش أعمدة 24-26 ولا رقم رسالة: التعديل يشتغل والخصم يتقري صفر، والرسالة تتبعت جديدة من غير رد. → اختبار في Task 4.
2. أوردر مدفوع كامل وقل إجماليه: الباقي بالسالب، و"لازم يترجع"، والتسليم يقبل تحصيل صفر. → اختبار في Task 4 و Task 6.
3. اتنين بيعدلوا نفس الصنف في نفس الوقت والمخزون مايكفيش: التعديل يترفض برسالة المتاح (المتاح = الرصيد + اللي في الأوردر). → اختبار في Task 4.
4. خصم موجود والأصناف اتعدلت فبقى الربح أقل من 10%: التعديل يترفض. → اختبار في Task 4.
5. نسبة خصم مش رقم صحيح أو سالبة أو أكبر من 100 جاية من الصفحة: ترفض. → اختبار في Task 2.

---

### Task 1: محاكي جوجل + اختبار للسلوك الحالي

**Files:**
- Create: `apps-script/test/gas.js` (المحاكي)
- Create: `apps-script/test/baseline.test.js`
- Commit كمان: `apps-script/Code.gs`, `Order.html`, `Admin.html` (النسخة الأصلية قبل أي تعديل)

**Interfaces:**
- Produces: `load()` بترجع `{ g, ss, tg, props, sheet(name), rows(name) }`. `g` فيه كل دوال Code.gs. `tg` مصفوفة بكل طلبات تليجرام `{method, body}` (sendMessage بيرجع `message_id` متزايد). `props` فيها `STAFF_PIN='1111'`، `ADMIN_PIN='2222'`، `TG_TOKEN`، `TG_CHAT`. `seed(g)` بيعمل setup للشيتات ويضيف 3 أصناف: P001 سعر 100 شرا 70 كمية 10، P002 سعر 50 شرا 0 كمية 10، P003 سعر 200 شرا 150 كمية 5، ومنطقة "سيجر" رسوم 0.
- المحاكي بيغطي: `SpreadsheetApp.getActive/getUi/flush/newDataValidation`، Sheet (`getRange(r,c,nr,nc)` أو A1، `getValues/setValues/getValue/setValue/setNumberFormat/setNote/setFontWeight/...` chainable، `appendRow`, `getLastRow`, `getLastColumn`, `getMaxRows`, `getMaxColumns`, `insertColumnsAfter`, `deleteRow`, `setFrozenRows`, `setRightToLeft`, `getName`)، `PropertiesService`، `LockService`، `CacheService`، `UrlFetchApp.fetch`، `Utilities.formatDate` بتوقيت القاهرة، `ScriptApp` (triggers وهمية)، `HtmlService`.

- [ ] Step 1: اكتب `baseline.test.js`: `submitOrder` لأوردر P001×2 بيرجع `ok:true`, `orderNo:1001`, `total:200`، الكمية بقت 8، رسالة تليجرام فيها "🛒 أوردر جديد #1001".
- [ ] Step 2: اكتب `gas.js` لحد ما الاختبار ينجح: `node --test apps-script/test/`.
- [ ] Step 3: Commit.

### Task 2: حساب الخصم وحد الربح

**Files:** Modify `apps-script/Code.gs` (قسم أدوات)، Test `apps-script/test/discount.test.js`

**Interfaces:**
- Produces: `discountQuote_(lines, pct)` حيث `lines = [{code, name, qty, price, cost}]` → `{ sub, pct, discount, profit, marginPct, maxPct, missing: [names], ok, error }`. `maxPct` = أكبر صحيح 0..100 بيحقق الشرط بعد التقريب (0 لو فيه missing). `ok=false` مع `error` نصي لو pct مش صحيح/خارج 0..100، أو missing و pct>0 ("سجّل سعر الشرا للأصناف دي الأول: ..."), أو الشرط مكسور ("أقصى خصم مسموح للأوردر ده X%").
- Produces: `checkDiscount(pin, items, pct, no)` للصفحة (staff أو admin pin): بتبني lines من المنتجات (السعر الأصلي من بنود الأوردر لو `no` موجود)، وترجع `{ ok, error, maxPct, sub, discount }` من غير profit ولا cost.

- [ ] Step 1: اختبارات: (أ) 300 ج تكلفة 210، pct 15 → ok, discount 45; pct 25 → ok=false, error فيه "22%"، maxPct 22. (ب) صنف cost 0 و pct 5 → ok=false فيه اسمه؛ pct 0 → ok. (ج) pct 10.5 / -1 / 101 / 'x' → ok=false. (د) checkDiscount مع staff pin مفيهوش مفاتيح profit/cost.
- [ ] Step 2: نفذ لحد ما تنجح. Commit.

### Task 3: الأعمدة الجديدة وشيت السجل وتسجيل العمليات الموجودة

**Files:** Modify `apps-script/Code.gs`، Test `apps-script/test/history.test.js`

**Interfaces:**
- Produces: `ensureOrderCols_(s)` (بيعمل 22..26 بعناوينها)، `logSheet_()`، `logChange_(no, by, type, details, before, after)`. `readOrders_` بيقرا لحد 26 ويرجع كمان `sub, discountPct, discount, tgMsg`. `orderView_` بيرجع كمان `sub, discountPct, discount`.
- الأنواع: 'أوردر جديد'، 'تعديل أصناف'، 'خصم'، 'تغيير حالة'، 'دفعة'، 'تأجيل'، 'إلغاء'، 'الفلوس اترجعت'، 'اتسلم'.
- Consumes: الدوال الموجودة `submitOrder`, `staffUpdateOrder`, `addPayment`, `setOrderStatus`, `markRefunded`, `handleEdit` (إلغاء من الشيت) بتنده `logChange_`.

- [ ] Step 1: اختبارات: شيت أوردرات فيه 21 عمود بس → بعد أول عملية الأعمدة 24-26 بعناوينها؛ submit ثم setOrderStatus 'بيتجهز' ثم addPayment → 3 سطور في السجل بالترتيب ورقم الأوردر والنوع؛ `readOrders_` لأوردر قديم → discount 0.
- [ ] Step 2: نفذ. Commit.

### Task 4: الخصم في الأوردر الجديد + تعديل الأوردر

**Files:** Modify `apps-script/Code.gs`، Test `apps-script/test/edit.test.js`

**Interfaces:**
- `submitOrder(o)` بياخد `o.discount` (pct). بيتشيك بـ `discountQuote_` (السعر الحالي). بيكتب 24-26 (26 = message_id). رسالة الأوردر فيها "🧾 قيمة الأصناف" و"🏷️ خصم X%: −Y ج" قبل "💰 الإجمالي" لو فيه خصم. العربون بيتشيك على الإجمالي بعد الخصم.
- `sendTelegramMsg_(text, replyTo)` → message_id أو 0. `sendTelegram_` بيفضل زي ما هو (بيرجع bool).
- `getOrderForEdit(pin, no)` (staff أو admin) → `{ no, area, fee, status, discountPct, paid, total, items: [{code, name, unit, qty, price}], products: publicProducts_ }`.
- `editOrder(pin, d)` (staff أو admin; by = d.staff أو 'الأدمن') حيث `d = { no, items: [{code, qty}], discount, staff }` → للـ staff `openOrders_()`، للأدمن `adminData_()`. القواعد في الـ spec: السعر الأصلي للقديم، الحالي للجديد، المتاح = الرصيد + qty القديمة، حركة 'تعديل أوردر' للفرق، بنود الأوردر تتكتب من جديد بنفس التاريخ، الأعمدة 7/8/10/20/21/24/25 تتحدث، سطر سجل ('تعديل أصناف' و/أو 'خصم' في سطر واحد بنوع 'تعديل أصناف' لو الاتنين)، مفيش تغيير → خطأ "مفيش تغيير".
- تليجرام: نص زي الـ spec بالظبط (`editText_(before, after, by)`)؛ لو tgMsg موجود: `editMessageText` على الأصلية بنص `orderText_(row)` + سطر "✏️ اتعدّل"، والرسالة الجديدة رد عليها.
- `openOrders_`/`balanceOf_`: الباقي ممكن يبقى سالب؛ `staffUpdateOrder` delivered بيستخدم `Math.max(0, bal)`.

- [ ] Step 1: اختبارات: خصم 10% على P001×3 (300، تكلفة 210) → total 270، col8 300، col25 30، الرسالة فيها السطور؛ خصم 25% → خطأ؛ تعديل P001 3→2 + إضافة P003×1 → المخزون P001 +1، P003 −1، حركتين 'تعديل أوردر'، بنود 2 بأسعار 100 و200، رسالة فيها "💰 الإجمالي كان: 270 ج" و"الإجمالي بقى"؛ تعديل أوردر اتسلم → خطأ؛ كمية أكبر من المتاح → خطأ فيه المتاح؛ أوردر مدفوع كامل قل → balance سالب والرسالة فيها "لازم يترجع"؛ أوردر قديم من غير 24-26 → تعديل شغال ورسالة من غير reply؛ خصم قديم بقى يكسر الشرط بعد التعديل → خطأ؛ editMessageText اتبعت لأوردر جديد.
- [ ] Step 2: نفذ. Commit.

### Task 5: السجل في الأدمن (سيرفر)

**Files:** Modify `apps-script/Code.gs`، Test `apps-script/test/admin-history.test.js`

**Interfaces:**
- `orderHistory(pin, no)` (admin) → `[{ time: 'dd/MM HH:mm' بالقاهرة, by, type, details, before, after }]` الأقدم أولا.
- `adminData_()` بيرجع كمان `history`: سطور آخر 7 أيام، الأحدث أولا، `[{no, time, by, type, details, before, after}]`، أقصى 200. `orderView_` فيه `edited: true` لو الأوردر له سطر 'تعديل أصناف' أو 'خصم'.
- `adminRange` بيرجع كمان `history` للفترة (حسب تاريخ السطر)، أقصى 300.
- الأدمن بس: `orderView_` للأدمن فيه `profit` (للأوردرات اللي كل أصنافها ليها سعر شرا) — مش بيتبعت لصفحة الأوردر.

- [ ] Step 1: اختبارات: بعد submit + edit → orderHistory فيه سطرين بالترتيب؛ adminRange لليوم فيه history؛ adminData.orders[0].edited = true؛ getOpenOrders (staff) مفيهوش profit.
- [ ] Step 2: نفذ. Commit.

### Task 6: صفحة الأوردر

**Files:** Modify `apps-script/Order.html`، Test: يدوي محليا بـ `apps-script/test/serve.js` (سيرفر Node بيقدم الصفحة ويحاكي `google.script.run` بالمحاكي من Task 1)

**Interfaces:** Consumes `checkDiscount`, `submitOrder` (o.discount), `getOrderForEdit`, `editOrder`.

- [ ] Step 1: `serve.js`: بيحقن سكريبت `google.script.run` بينده `/rpc/<fn>` على سيرفر بيشغل Code.gs على المحاكي المزروع.
- [ ] Step 2: الأوردر الجديد: خانة "خصم %" (number, 0..100, step 1) في بيانات العميلة قبل الدفع؛ لما تتغير (debounce 500ms) أو السلة تتغير → `checkDiscount` → تحت الخانة "أقصى خصم مسموح X%" أو رسالة الخطأ بالأحمر. الشريط: سطر صغير "قبل الخصم S · خصم P% (−D)" فوق الإجمالي، والإجمالي بعد الخصم. الإرسال بيبعت `discount`. done/مسح بيرجّع الخانة فاضية.
- [ ] Step 3: تاب المفتوحة: زرار "✏️ عدّل" على كل كارت → modal: الأصناف بـ + و − (الحد = الرصيد + القديم)، بحث، إضافة صنف من القايمة، خانة الخصم بنفس الفحص، "كان X ج · بقى Y ج"، "حفظ التعديل" و"رجوع". الكارت بيعرض سطر الخصم لو موجود، و"💸 لازم يترجع X ج" لو الباقي سالب.
- [ ] Step 4: تجربة في المتصفح المحلي: أوردر بخصم مقبول ومرفوض، تعديل أوردر، الرسالة في `tg`. Commit.

### Task 7: صفحة الأدمن

**Files:** Modify `apps-script/Admin.html`، Test: يدوي بـ `serve.js?page=admin`

**Interfaces:** Consumes `getOrderForEdit`, `editOrder`, `checkDiscount`, `orderHistory`, `adminData().history`, `adminRange().history`, `orderView.edited/discount/discountPct/sub/profit`.

- [ ] Step 1: كارت الأوردر: سطر "قبل الخصم S · خصم P% (−D) · ربح R ج" لو فيه خصم، علامة "✏️ اتعدّل"، "💸 لازم يترجع X ج" لو الباقي سالب، زرارين "✏️ عدّل" (نفس شاشة التعديل، مكتوبة في Admin.html) و"📜 السجل" (بيفتح تحت الكارت).
- [ ] Step 2: chip رابع "📜 السجل (n)": سطور الفترة أو آخر 7 أيام، الأحدث فوق: "#no · الوقت · by · النوع · التفاصيل · before ← after".
- [ ] Step 3: تجربة محلية. Commit.

### Task 8: الرفع على Apps Script

- [ ] Step 1: كل الاختبارات: `node --test apps-script/test/` كلها PASS.
- [ ] Step 2: من Chrome: استبدال محتوى التلات ملفات في المحرر، Ctrl+S، Deploy → Manage deployments → Edit → New version → Deploy (بموافقة خالد قبل النشر).
- [ ] Step 3: فتح صفحة الأوردر والأدمن الحقيقيين والتأكد إن الخانة والزراير ظاهرة، من غير تعديل أوردر حقيقي.
- [ ] Step 4: تحديث `google-system/نظام جوجل - المخزون والأوردرات.md` (طلب 19، الأعمدة 24-26، شيت السجل، القاعدة، الاختبار). Commit.
