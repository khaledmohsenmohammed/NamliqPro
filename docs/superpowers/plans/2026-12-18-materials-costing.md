# الخامات وحسبة التكلفة ومخزون التغليف: خطة التنفيذ

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** خامات بسعرها واصلة، وحسبة تكلفة لكل صنف (خامات + مصاريف + تغليف) بنسبة ربح وسعر بيع قبل الحفظ، ومخزون تغليف بيتخصم مع الاستلام.

**Architecture:** كله في `Code.gs` (سيرفر Apps Script) و `Admin.html` (صفحة واحدة بـ `V.<view>()`). 3 شيتات جديدة بتتعمل لوحدها أول ما تتحتاج (زي `logSheet_`). الصفحة بتعرض الحساب بنفس معادلة السيرفر، والسيرفر بيحسب بنفسه وقت الحفظ.

**Tech Stack:** Google Apps Script (V8)، HTML/JS عادي، اختبارات `node --test` على المحاكي `apps-script/test/gas.js`.

**Spec:** `docs/superpowers/specs/2026-12-18-materials-costing-design.md`

## Global Constraints
- تكلفة وحدة الخامة = `round2_((qty × price + delivery) ÷ qty ÷ (1 − waste/100))`، والتلف من 0 لأقل من 100.
- تكلفة الصنف = `round2_(Σ qty × ucost للخامات والتغليف + Σ amount للمصاريف)`.
- السعر المقترح = `suggestPrice_(cost, margin)` الموجودة. الربح % = على التكلفة.
- سعر البيع ما يتغيرش غير من `saveCosting` أو الشاشات اللي بتغيره النهارده. تعديل خامة بيغير "سعر الشرا" بس.
- وحدة الخامة ونوعها ما يتغيروش لو الخامة داخلة في حسبة، وما تتمسحش.
- كل دالة عامة: `checkAdmin_(pin)` وكتابة جوه `withLock_`، والنصوص بـ `clean_` و `safe_`، ورسايل الخطأ بالمصري.
- الأصناف اللي ملهاش حسبة ما تتأثرش بأي حاجة من دول.

## Review Focus
1. خامة كميتها صفر أو تلفها 100 → رفض برسالة (قسمة على صفر). اختبار في Task 1.
2. حسبة فيها نفس الخامة مرتين → مسموح وبتتجمع. اختبار في Task 2.
3. استلام صنف التغليف بتاعه مش مكفي → الاستلام يتسجل والتغليف بالسالب ورسالة. اختبار في Task 3.
4. صنف ليه حسبة ووصل `receiveStock` بسعر شرا مختلف من الصفحة → السيرفر يستخدم تكلفة الحسبة. اختبار في Task 3.
5. مسح كل سطور حسبة صنف موجود → الحسبة تتمسح والتكلفة تفضل. اختبار في Task 2.

---

### Task 1: شيت الخامات وتكلفة الوحدة (سيرفر)

**Files:** Modify `apps-script/Code.gs` · Test `apps-script/test/costing.test.js`

**Interfaces (Produces):**
- `SH.MATS='الخامات'`, `SH.COSTING='التكاليف'`, `SH.PKMOVES='حركات التغليف'`، و `MAT_HEADERS` (12 عمود: الكود، الاسم، النوع، الوحدة، الكمية، سعر الوحدة، التوصيل، التلف %، تكلفة الوحدة واصلة، الرصيد، حد التنبيه، آخر تحديث) و `MTC` لأرقامها، و `COST_HEADERS` (كود الصنف، الصنف، النوع، كود الخامة، الاسم، الكمية، الوحدة، التكلفة)، و `PKM_HEADERS` (التاريخ، الكود، الاسم، النوع، الكمية، سعر الوحدة، الرصيد بعد، المرجع).
- `MAT_TYPE={RAW:'خامة',PACK:'تغليف'}`, `LINE_TYPE={RAW:'خامة',EXP:'مصروف',PACK:'تغليف'}`.
- `ensureSheet_(name, headers) → Sheet`، `matUnitCost_(qty, price, delivery, waste) → number`، `readMaterials_() → [{row, code, name, type, unit, qty, price, delivery, waste, ucost, stock, min}]`.
- `saveMaterial(pin, d) → adminData_()`: `d={code?, name, type, unit, qty, price, delivery, waste, min}`. جديد: كود `M`+3 أرقام من `nextNumber_('MAT_NO',0)`. تغليف جديد: الرصيد = qty وسطر "شروة" في حركات التغليف. تعديل تغليف: الاسم والوحدة والحد والتلف بس.
- `deleteMaterial(pin, code) → adminData_()`.

- [ ] Tests: `unit cost includes delivery and waste` (10×20+30 → 23؛ تلف 15 → 27.06)، `new raw material is stored in the materials sheet`، `zero quantity or 100% waste is refused`، `duplicate material name is refused`، `new packaging starts with its first purchase as stock and a move`.
- [ ] Run `node --test apps-script/test/costing.test.js` → FAIL
- [ ] Implement، Run → PASS، والاختبارات القديمة كلها PASS.
- [ ] Commit.

### Task 2: حسبة الصنف وتحديث التكلفة (سيرفر)

**Interfaces:**
- Consumes: Task 1.
- Produces: `readCosting_() → {[productCode]: [{type, mat, name, qty, unit, amount}]}`، `costOf_(lines, mats) → {cost, lines}` (بيرفض خامة مش موجودة أو نوع غلط أو كمية ≤ 0 أو مصروف سالب)، `saveCosting(pin, d) → adminData_()` حيث `d={code? , new?:{name,cat,unit,min}, lines, margin, price}`، `recost_(matCodes) → [{name, old, cost, price, sug}]`. `adminData_` بيرجع `materials` و `costing`.
- `saveMaterial` و `deleteMaterial`: رفض تغيير الوحدة أو النوع أو المسح لو الخامة في حسبة (بأسامي الأصناف). تعديل خامة بسعر جديد → `recost_` ورسالة "🥕".

- [ ] Tests: `costing saves lines, cost, margin and price for an existing product` (جزر 0.25×23 + مصروف 6 + برطمان 1×6 → 17.75، ربح 100، بيع 40)، `new product is created from the costing with qty 0`، `same material twice adds up`، `unknown material or bad numbers are refused and nothing is written`، `removing all lines deletes the costing and keeps the last cost`، `material price change updates product cost but not sale price and sends Telegram`، `material used in a costing cannot change unit/type or be deleted`، `products without costing keep their cost`.
- [ ] FAIL → Implement → PASS → Commit.

### Task 3: مخزون التغليف والخصم مع الاستلام (سيرفر)

**Interfaces:**
- Produces: `buyPackaging(pin, {code, qty, price, delivery})`، `countPackaging(pin, {code, actual})` → `adminData_()`. كلهم بيكتبوا سطر في حركات التغليف (شروة / جرد / استهلاك / حذف).
- `receiveStock`: لو الصنف ليه حسبة، السعر = تكلفة الحسبة (يتجاهل `d.cost`)، ولكل سطر تغليف يخصم `qty × line.qty` ويسجل "استهلاك" بمرجع اسم الصنف، ويزود الرسالة بـ "🫙 اتخصم …" و "⚠️ … بالسالب، سجّل شروة" أو "قرب يخلص".
- `updateProduct`: يتجاهل `d.cost` لو الصنف ليه حسبة.

- [ ] Tests: `buying packaging adds stock, updates unit cost and recosts products`، `count records the difference`، `receiving a costed product deducts packaging and logs consumption`، `short packaging goes negative with a warning but receiving is recorded`، `receiving a costed product uses the costing cost`.
- [ ] FAIL → Implement → PASS → Commit.

### Task 4: شاشات الخامات والتغليف (Admin.html)

- أزرار في الشبكة: `mat` "🥕 الخامات"، `pack` "🫙 التغليف"، `cost` "🧮 التكاليف".
- `V.mat()`: قايمة الخامات (النوع خامة) بتكلفة الوحدة، ➕ خامة جديدة، والضغط يفتح فورم التعديل. الفورم بيعرض "الوحدة واصلة: X ج" وانت بتكتب (نفس `matUnitCost`)، ولو مستخدمة "هتغير تكلفة: …". زرار حذف.
- `V.pack()`: صفوف التغليف بالرصيد والحد (أحمر تحت الحد) وسعر الواحدة، وأزرار شروة / جرد / تعديل / حذف بفورم صغير تحت الصف.
- [ ] تجربة بالمتصفح على `serve.js` (إضافة، شروة، جرد، حذف مرفوض لمستخدمة). Commit.

### Task 5: الحسبة في الأدمن (Admin.html)

- `V.cost()`: قايمة الأصناف (✓ ليها حسبة + تكلفتها)، الضغط → `V.calc(code)`.
- `V.calc(code|null)`: لو null فوق خانات الاسم والفئة والوحدة والحد. سطور خامات (select + كمية) ومصاريف (اسم + مبلغ) وتغليف (select + كمية) بزرار ➕ و ✖، الإجمالي لحظي، نسبة الربح، المقترح، سعر البيع (صنف موجود: السعر الحالي + زرار "استخدم المقترح"؛ جديد: المقترح لحد ما يتكتب فيه)، والربح بالجنيه والنسبة. صنف جديد من غير سطور → خانة سعر شرا بإيدك.
- `V.add` = `V.calc(null)`. `V.items`: زرار "🧮 التكلفة". `V.edit`: سعر الشرا للقراية بس لو ليه حسبة. `V.rec`: سعر الشرا من الحسبة ومقفول. `V.pr`: "تكلفة X · المقترح Y".
- [ ] تجربة بالمتصفح: مثال مخلل الجزر يطلع 17.75 و 40، والحفظ يغير الشيت، وتعديل خامة يغير التكلفة. Commit.

### Task 6: التوثيق
- [ ] `google-system/نظام جوجل - المخزون والأوردرات.md`: قسم جديد للخامات والتكاليف والتغليف، الخطوة 13 تتحدث، والشيتات الجديدة في جدول الشيتات. Commit.
