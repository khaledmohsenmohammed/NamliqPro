/**
 * نملية: نظام المخزون والأوردرات
 * بيشتغل جوه Google Sheet عن طريق Apps Script
 *
 * الصفحات بعد النشر (Deploy):
 *   رابط التطبيق               : صفحة تسجيل الأوردر
 *   رابط التطبيق?page=admin    : صفحة الأدمن
 */

const TZ = 'Africa/Cairo';

const SH = {
  PRODUCTS: 'المنتجات',
  MOVES: 'الحركات',
  ORDERS: 'الأوردرات',
  ITEMS: 'بنود الأوردرات',
  PRICES: 'سجل الأسعار',
  AREAS: 'المناطق',
  SETTINGS: 'الإعدادات',
  PAYMENTS: 'المدفوعات',
  LOG: 'سجل التعديلات'
};

const HEADERS = {
  'المنتجات': ['الكود', 'الاسم', 'الفئة', 'الوحدة', 'سعر الشرا', 'نسبة الربح %', 'سعر البيع', 'الكمية', 'حد التنبيه', 'متاح', 'آخر تحديث'],
  'الحركات': ['التاريخ', 'الكود', 'الصنف', 'النوع', 'الكمية', 'سعر الوحدة', 'الرصيد بعد', 'المرجع', 'ملاحظات', 'بواسطة', 'تاريخ الصلاحية'],
  'الأوردرات': ['رقم الأوردر', 'التاريخ', 'اسم العميلة', 'الموبايل', 'المنطقة', 'العنوان', 'الأصناف', 'قيمة الأصناف', 'التوصيل', 'الإجمالي', 'الحالة', 'ملاحظات', 'سجله', 'ميعاد التوصيل', 'وقت الاستلام', 'التأجيلات', 'التنبيهات', 'طريقة الدفع', 'المدفوع', 'الباقي', 'حالة الدفع'],
  'بنود الأوردرات': ['رقم الأوردر', 'التاريخ', 'الكود', 'الصنف', 'الكمية', 'السعر', 'الإجمالي'],
  'سجل الأسعار': ['التاريخ', 'الكود', 'الصنف', 'السعر القديم', 'السعر الجديد', 'السبب', 'بواسطة'],
  'المناطق': ['المنطقة', 'رسوم التوصيل', 'متاحة'],
  'الإعدادات': ['الفئة', 'نسبة الربح الافتراضية %'],
  'المدفوعات': ['التاريخ', 'رقم الأوردر', 'المبلغ', 'الطريقة', 'رقم العملية', 'بواسطة', 'ملاحظة']
};

// أرقام الأعمدة (بتبدأ من 1)
const PC = { CODE: 1, NAME: 2, CAT: 3, UNIT: 4, COST: 5, MARGIN: 6, PRICE: 7, QTY: 8, MIN: 9, ON: 10, UPDATED: 11 };
const OC = { NO: 1, DATE: 2, NAME: 3, PHONE: 4, AREA: 5, ADDR: 6, ITEMS: 7, SUB: 8, FEE: 9, TOTAL: 10, STATUS: 11, NOTES: 12, BY: 13, DUE: 14, DELIVERED: 15, POSTPONES: 16, REMINDED: 17, PAY_METHOD: 18, PAID: 19, BALANCE: 20, PAY_STATUS: 21, CANCEL_REASON: 22, REFUNDED: 23, DISC_PCT: 24, DISC: 25, TG_MSG: 26, REG: 27, DREG: 28 };

// الأعمدة اللي بعد 21 بتتعمل لوحدها أول مرة تتحتاج
const EXTRA_ORDER_COLS = { 22: 'سبب الإلغاء', 23: 'الفلوس اترجعت', 24: 'الخصم %', 25: 'قيمة الخصم', 26: 'رسالة تليجرام', 27: 'وقت التسجيل الفعلي', 28: 'وقت تسجيل التسليم' };
const LOG_HEADERS = ['التاريخ', 'رقم الأوردر', 'بواسطة', 'النوع', 'التفاصيل', 'الإجمالي قبل', 'الإجمالي بعد'];
const MC = { EXPIRY: 11 };

const STATUS = { NEW: 'جديد', PREP: 'بيتجهز', LATER: 'اتأجل', OUT: 'خرج', DONE: 'اتسلم', CANCEL: 'اتلغى' };

// التنبيهات: قبل الميعاد بكام دقيقة، وبعده بكام دقيقة يعتبر متأخر، والأوردر اللي من غير ميعاد يتأخر بعد كام ساعة
const REMIND_BEFORE_MIN = 60;
const LATE_AFTER_MIN = 30;
const ASAP_LATE_HOURS = 3;

// أسباب الإلغاء اللي بتظهر في صفحة الأدمن. "أخرى" لازم معاها سبب مكتوب
const CANCEL_OTHER = 'أخرى';
const CANCEL_REASONS = ['العميلة لغت', 'العميلة مش بترد', 'أوردر مكرر', 'صنف خلصان', 'التوصيل اتأخر', 'برا منطقة التوصيل', CANCEL_OTHER];

const PAY_METHODS = ['كاش', 'InstaPay', 'فودافون كاش'];

// الخصم بيترفض لو ربح الأوردر بعده قل عن النسبة دي من إجمالي الأوردر بعد الخصم (من غير التوصيل)
const MIN_PROFIT_PCT = 10;

// رد البوت لما حد يكتب في الجروب كلمة من الكلمات دي
const INSTAPAY_REPLY = 'https://ipn.eg/S/kmmmoh/instapay/0YFdcq\n\nClick the link to send money to\nkmmmoh@instapay\nPowered by InstaPay';
const INSTAPAY_WORDS = ['انستا', 'instapay', 'insta pay', 'insta', 'لينك الدفع', 'لنك الدفع', 'رابط الدفع', 'لينك دفع'];

const PAY = { NONE: 'لسه', PART: 'عربون', FULL: 'مدفوع' };

// الخامات وحسبة التكلفة ومخزون التغليف (الشيتات دي بتتعمل لوحدها أول ما تتحتاج)
const SH_MATS = 'الخامات', SH_COSTING = 'التكاليف', SH_PKMOVES = 'حركات التغليف';
const MAT_HEADERS = ['الكود', 'الاسم', 'النوع', 'الوحدة', 'الكمية', 'سعر الوحدة', 'التوصيل', 'التلف %', 'تكلفة الوحدة واصلة', 'الرصيد', 'حد التنبيه', 'آخر تحديث', 'المجموعة', 'مربوط بـ'];
const MTC = { CODE: 1, NAME: 2, TYPE: 3, UNIT: 4, QTY: 5, PRICE: 6, DELIV: 7, WASTE: 8, UCOST: 9, STOCK: 10, MIN: 11, UPDATED: 12, GROUP: 13, LINK: 14 };
const COST_HEADERS = ['كود الصنف', 'الصنف', 'النوع', 'كود الخامة', 'الاسم', 'الكمية', 'الوحدة', 'التكلفة', 'بند المصروفات'];
const PKM_HEADERS = ['التاريخ', 'الكود', 'الاسم', 'النوع', 'الكمية', 'سعر الوحدة', 'الرصيد بعد', 'المرجع', 'الإجمالي', 'المجموعة', 'مربوط بـ'];
// التغليف ممكن يبقى مربوط بصنف واحد أو "عام". عمود "تكلفة التغليف" في المنتجات (بعد آخر تحديث) بيتحسب لوحده
const PACK_GENERAL = 'عام', PC_PACK = 12, PC_PACK_TITLE = 'تكلفة التغليف';
const MAT_TYPE = { RAW: 'خامة', PACK: 'تغليف' };
const LINE_TYPE = { RAW: 'خامة', EXP: 'مصروف', PACK: 'تغليف' };

// المصروفات الثابتة (إيجار، كهربا، مرتبات) ودفعاتها. الشيتين بيتعملوا لوحدهم. الأسامي والمبالغ في الشيت بس، وما بتتبعتش على تليجرام
const SH_EXP = 'المصروفات الثابتة', SH_EXPM = 'دفعات المصروفات';
const EXP_HEADERS = ['الكود', 'الاسم', 'النوع', 'المبلغ الشهري', 'من شهر', 'لحد شهر', 'آخر تحديث'];
const EXPM_HEADERS = ['رقم الحركة', 'التاريخ', 'الشهر', 'الكود', 'الاسم', 'النوع', 'الحركة', 'المبلغ', 'الطريقة', 'ملاحظة', 'الحالة'];
// إضافات على أوردر بعد تسجيله (تقطيع، هدية، حاجة مش في المنيو). الشيت بيتعمل لوحده أول إضافة
const SH_EXTRA = 'إضافات الأوردرات';
const EXTRA_HEADERS = ['رقم الإضافة', 'التاريخ', 'رقم الأوردر', 'الوصف', 'السعر', 'الطريقة', 'بواسطة', 'الحالة', 'النوع', 'اتدفع للمندوب', 'طريقة دفع المندوب', 'دفع المندوب بواسطة'];
// إضافة نوعها توصيل: العميلة بتدفعها لنا وإحنا بندفعها للمندوب، فمش مبيعات
const EXTRA_SHIP = 'توصيل';
const EXP_TYPES = ['إيجار', 'كهربا', 'مرتبات', 'أخرى'];
const EXP_MOVE = { PAY: 'دفعة', BILL: 'فاتورة', VOID: 'اتلغت' };
// تكلفة الوحدة وقت البيع، ونصيبها من المصروفات الثابتة، في آخر شيت بنود الأوردرات
const ITEM_COST_COLS = ['تكلفة الوحدة', 'منها مصروفات ثابتة'], ITEM_COLS = 9;

const DEFAULT_MARGINS = [['العلب', 30], ['أكياس الخضار', 30], ['الأطباق', 30], ['منوعات', 30]];

// بيانات تجريبية: الاسم، الفئة، الوحدة، سعر الشرا، الكمية، حد التنبيه
const SAMPLE_PRODUCTS = [
  ['ملوخية مخروطة', 'فريش', 'كيلو', 48, 10, 5],
  ['سلق متنضف', 'فريش', 'كيلو', 30, 8, 4],
  ['كوسة محفورة', 'فريش', 'كيلو', 40, 8, 4],
  ['باذنجان متقشر', 'فريش', 'كيلو', 30, 6, 3],
  ['خضار مشكل', 'فروزن', 'كيس', 45, 20, 6],
  ['قلقاس', 'فروزن', 'كيس', 48, 12, 5],
  ['مانجا', 'فروزن', 'كيس', 68, 10, 4]
];

const SAMPLE_AREAS = ['سيجر', 'الاستاد', 'الحلو', 'البحر', 'المعرض', 'قحافة', 'الجلاء'];

// منيو نملية: الاسم، الفئة، الوحدة، سعر البيع. الكمية بتبدأ صفر لحد الجرد
const MENU_MIN = 3;
const MENU_PRODUCTS = [
  ['علبة ثوم مفروم (ربع كيلو)', 'العلب', 'علبة', 55],
  ['علبة بصل مفروم (ربع كيلو)', 'العلب', 'علبة', 25],
  ['علبة بصل جوليان (ربع كيلو)', 'العلب', 'علبة', 25],
  ['علبة سلق جاهز على الطبخ', 'العلب', 'علبة', 40],
  ['علبة تتبيلة فراخ مشوية', 'العلب', 'علبة', 50],
  ['علبة تتبيلة بانية', 'العلب', 'علبة', 50],
  ['علبة تتبيلة لحمة مشوية', 'العلب', 'علبة', 50],
  ['علبة تتبيلة سمك', 'العلب', 'علبة', 40],
  ['علبة تتبيلة باذنجان مخلل', 'العلب', 'علبة', 40],
  ['علبة كرنب (نص كيلو)', 'العلب', 'علبة', 50],
  ['علبة ورق عنب (ربع كيلو)', 'العلب', 'علبة', 40],
  ['كيس بامية (نص كيلو)', 'أكياس الخضار', 'كيس', 50],
  ['كيس قلقاس (نص كيلو)', 'أكياس الخضار', 'كيس', 40],
  ['كيس ملوخية (نص كيلو)', 'أكياس الخضار', 'كيس', 45],
  ['كيس سبانخ بالخضرة (نص كيلو)', 'أكياس الخضار', 'كيس', 45],
  ['كيس صلصة طماطم سادة (نص كيلو)', 'أكياس الخضار', 'كيس', 45],
  ['كيس صلصة طماطم طبيخ بالبصل (نص كيلو)', 'أكياس الخضار', 'كيس', 55],
  ['كيس صلصة طماطم كشري (نص كيلو)', 'أكياس الخضار', 'كيس', 55],
  ['كيس صلصة طماطم فتة (نص كيلو)', 'أكياس الخضار', 'كيس', 55],
  ['كيس صلصة طماطم محشي بالبهارات والخضرة (كيلو)', 'أكياس الخضار', 'كيس', 130],
  ['كيس شطة حمرا مع فلفل أحمر (نص كيلو)', 'أكياس الخضار', 'كيس', 75],
  ['كيس خضرة محشي متقطعة ومغسولة', 'أكياس الخضار', 'كيس', 25],
  ['طبق لحم بلدي مفروم معصج فحم (ربع كيلو)', 'الأطباق', 'طبق', 125],
  ['طبق كفتة أرز لحم بلدي (نص كيلو)', 'الأطباق', 'طبق', 170],
  ['طبق سمبوسة لحم فحم (15 قطعة)', 'الأطباق', 'طبق', 190],
  ['طبق سمبوسة فراخ رانش (15 قطعة)', 'الأطباق', 'طبق', 230],
  ['طبق جبنة ميكس (15 قطعة)', 'الأطباق', 'طبق', 130],
  ['طبق جبنة نعناع (15 قطعة)', 'الأطباق', 'طبق', 120],
  ['كيس مانجة قطع', 'منوعات', 'كيس', 90],
  ['كيس كسكسي', 'منوعات', 'كيس', 60],
  ['كيس مخروطة', 'منوعات', 'كيس', 60],
  ['فطيرة وسط بالسمن البلدي والقشطة', 'منوعات', 'فطيرة', 130],
  ['فطيرة كبيرة بالسمن البلدي والقشطة', 'منوعات', 'فطيرة', 180],
  ['كيلو عيش حبة كاملة', 'منوعات', 'كيلو', 70],
  ['علبة شوربة عدس جاهزة (كيلو إلا ربع)', 'منوعات', 'علبة', 35]
];

/* ============================== الصفحات ============================== */

function doGet(e) {
  const want = e && e.parameter && e.parameter.page;
  const page = want === 'admin' ? 'Admin' : want === 'team' ? 'Team' : 'Order';
  return HtmlService.createHtmlOutputFromFile(page)
    .setTitle({ Admin: 'نملية | الأدمن', Team: 'نملية | الإدارة', Order: 'نملية | أوردر جديد' }[page])
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, maximum-scale=1');
}

/* ============================== القايمة ============================== */

function onOpen() {
  SpreadsheetApp.getUi().createMenu('نملية')
    .addItem('1. تجهيز الشيت (أول مرة)', 'setup')
    .addItem('2. ضبط الأرقام السرية', 'setPins')
    .addItem('3. ربط تليجرام', 'connectTelegram')
    .addItem('4. رقم لكل واحد في صفحة الإدارة (اختياري)', 'setTeamPins')
    .addSeparator()
    .addItem('رسالة تجربة على تليجرام', 'testTelegram')
    .addItem('ابعت الملخص اليومي دلوقتي', 'dailySummary')
    .addItem('ابعت تذكير مراجعة الأسعار دلوقتي', 'priceReview')
    .addItem('روابط الصفحات', 'showLinks')
    .addSeparator()
    .addItem('مسح البيانات التجريبية', 'clearSampleData')
    .addToUi();
}

function setup() {
  const ss = SpreadsheetApp.getActive();
  ss.setSpreadsheetTimeZone(TZ);

  Object.keys(HEADERS).forEach(name => {
    let s = ss.getSheetByName(name);
    if (!s) s = ss.insertSheet(name);
    s.setRightToLeft(true);
    const h = HEADERS[name];
    s.getRange(1, 1, 1, h.length).setValues([h])
      .setFontWeight('bold').setBackground('#F7E1DE').setFontColor('#4A2335');
    s.setFrozenRows(1);
  });

  // شيلنا الورقة الفاضية الافتراضية
  ['Sheet1', 'ورقة1', 'الورقة1'].forEach(n => {
    const s = ss.getSheetByName(n);
    if (s && s.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(s);
  });

  // تنسيقات: الأكواد والموبايل نص عشان الصفر اللي على الشمال ما يضيعش
  sh_(SH.PRODUCTS).getRange('A:A').setNumberFormat('@');
  sh_(SH.PRODUCTS).getRange(1, PC.QTY).setNote('ما تعدّلش الكمية هنا بإيدك. استخدم الاستلام أو الجرد أو الهالك من صفحة الأدمن عشان كل حركة تتسجل.');
  sh_(SH.MOVES).getRange('B:B').setNumberFormat('@');
  sh_(SH.ITEMS).getRange('C:C').setNumberFormat('@');
  const o = sh_(SH.ORDERS);
  o.getRange('D:D').setNumberFormat('@');
  o.getRange('N:O').setNumberFormat('dd/MM/yyyy hh:mm AM/PM');
  o.getRange(2, OC.STATUS, o.getMaxRows() - 1, 1).setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList(Object.values(STATUS), true).setAllowInvalid(false).build());

  // نسب الربح الافتراضية
  const st = sh_(SH.SETTINGS);
  if (st.getLastRow() < 2) st.getRange(2, 1, DEFAULT_MARGINS.length, 2).setValues(DEFAULT_MARGINS);

  // المناطق
  const ar = sh_(SH.AREAS);
  if (ar.getLastRow() < 2) {
    ar.getRange(2, 1, SAMPLE_AREAS.length, 2).setValues(SAMPLE_AREAS.map(a => [a, 0]));
    ar.getRange(2, 3, SAMPLE_AREAS.length, 1).insertCheckboxes().setValue(true);
  }

  // أصناف تجريبية
  if (readProducts_().length === 0) {
    const margins = getMargins_();
    SAMPLE_PRODUCTS.forEach((r, i) => {
      const code = 'P' + String(i + 1).padStart(3, '0');
      const margin = margins[r[1]] || 0;
      const price = suggestPrice_(r[3], margin);
      appendProduct_([code, r[0], r[1], r[2], r[3], margin, price, r[4], r[5], true, new Date()]);
      const p = { code, name: r[0], qty: r[4] };
      addMove_(p, 'رصيد افتتاحي', r[4], r[3], '', 'بيانات تجريبية', 'الإعداد', '');
      logPrice_(p, '', price, 'صنف جديد', 'الإعداد');
    });
    props_().setProperty('PRODUCT_NO', String(SAMPLE_PRODUCTS.length));
  }
  if (!props_().getProperty('ORDER_NO')) props_().setProperty('ORDER_NO', '1000');

  // المشغلات: الملخص اليومي الساعة 9 الصبح، ومتابعة إلغاء الأوردر من الشيت
  ScriptApp.getProjectTriggers().forEach(t => {
    if (['dailySummary', 'handleEdit', 'checkReminders', 'priceReview', 'pollTelegram'].indexOf(t.getHandlerFunction()) > -1) ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('dailySummary').timeBased().atHour(9).everyDays(1).inTimezone(TZ).create();
  ScriptApp.newTrigger('checkReminders').timeBased().everyMinutes(15).create();
  ScriptApp.newTrigger('priceReview').timeBased().atHour(10).nearMinute(0).everyDays(1).inTimezone(TZ).create();
  ScriptApp.newTrigger('pollTelegram').timeBased().everyMinutes(1).create();
  ScriptApp.newTrigger('handleEdit').forSpreadsheet(ss).onEdit().create();

  ss.setActiveSheet(sh_(SH.PRODUCTS));
  SpreadsheetApp.getUi().alert('الشيت جاهز ✅\n\nالخطوة الجاية: من قايمة نملية اختار "2. ضبط الأرقام السرية".');
}

function setPins() {
  const ui = SpreadsheetApp.getUi();
  const a = ui.prompt('رقم الأدمن السري', 'اكتب رقم سري للأدمن (4 أرقام أو أكتر). ده ليك إنت بس:', ui.ButtonSet.OK_CANCEL);
  if (a.getSelectedButton() !== ui.Button.OK) return;
  const admin = a.getResponseText().trim();
  if (!/^\d{4,}$/.test(admin)) return ui.alert('لازم 4 أرقام أو أكتر.');

  const s = ui.prompt('رقم صفحة الأوردر', 'اكتب رقم سري لصفحة الأوردر (4 أرقام أو أكتر). ده للي بياخد الأوردرات، ولازم يكون مختلف عن رقم الأدمن:', ui.ButtonSet.OK_CANCEL);
  if (s.getSelectedButton() !== ui.Button.OK) return;
  const staff = s.getResponseText().trim();
  if (!/^\d{4,}$/.test(staff)) return ui.alert('لازم 4 أرقام أو أكتر.');
  if (staff === admin) return ui.alert('رقم صفحة الأوردر لازم يكون مختلف عن رقم الأدمن.');
  if (pinTaken_(admin) || pinTaken_(staff)) return ui.alert('فيه رقم منهم مستخدم في صفحة الإدارة. اختار رقم تاني.');

  props_().setProperties({ ADMIN_PIN: admin, STAFF_PIN: staff });
  ui.alert('اتحفظوا ✅\n\nالخطوة الجاية: "3. ربط تليجرام".');
}

// صفحة الإدارة بتفتح برقم الأدمن. ولو اتعمل رقم لكل واحد (اختياري)، التسجيل بيبقى باسمه بدل "الأدمن"
const TEAM = [{ name: 'خالد', key: 'PIN_KHALED' }, { name: 'اسراء', key: 'PIN_ESRAA' }];

function setTeamPins() {
  const ui = SpreadsheetApp.getUi();
  for (let i = 0; i < TEAM.length; i++) {
    const t = TEAM[i], has = !!props_().getProperty(t.key);
    const r = ui.prompt('رقم ' + t.name + ' لصفحة الإدارة', 'اكتب رقم سري لـ' + t.name + ' (6 أرقام أو أكتر، ومختلف عن أي رقم تاني). بيفتح كل حاجة: الأوردرات والأسعار والمرتبات والمكسب.\n\n' +
      (has ? 'فيه رقم متسجل. سيبه فاضي لو مش هتغيره، واكتب 0 لو عاوز تقفل الدخول.' : 'لسه مفيش رقم متسجل.'), ui.ButtonSet.OK_CANCEL);
    if (r.getSelectedButton() !== ui.Button.OK) return;
    try { saveTeamPin_(t.key, r.getResponseText()); } catch (e) { return ui.alert(e.message); }
  }
  ui.alert('تمام ✅\n\nمسجل دلوقتي: ' + (TEAM.filter(t => props_().getProperty(t.key)).map(t => t.name).join(' و ') || 'ولا حد') + '\n\nرابط الصفحة من "روابط الصفحات".');
}

// فاضي = ما يتغيرش، 0 = يقفل دخول الشخص ده
function saveTeamPin_(key, text) {
  const v = String(text || '').trim();
  if (!v) return;
  if (v === '0') { props_().setProperty(key, ''); return; }
  if (!/^\d{6,}$/.test(v)) throw new Error('لازم 6 أرقام أو أكتر.');
  const p = props_();
  if (pinTaken_(v, key) || v === String(p.getProperty('ADMIN_PIN')) || v === String(p.getProperty('STAFF_PIN'))) throw new Error('الرقم ده مستخدم قبل كده. لازم يكون مختلف.');
  p.setProperty(key, v);
}

function pinTaken_(pin, exceptKey) { return TEAM.some(t => t.key !== exceptKey && props_().getProperty(t.key) === String(pin)); }

// اسم صاحب الرقم (أو "الأدمن")، أو فاضي
function teamOf_(pin) {
  const p = String(pin == null ? '' : pin);
  const t = p && TEAM.find(x => props_().getProperty(x.key) === p);
  return t ? t.name : p && p === String(props_().getProperty('ADMIN_PIN') || '') ? 'الأدمن' : '';
}

// بيرجع الصفحتين بعد الرقم السري بس، علشان الرابط لوحده ما يفتحش حاجة
function teamLogin(pin) {
  checkAdmin_(pin);
  const html = f => HtmlService.createHtmlOutputFromFile(f).getContent();
  return { name: ACTOR, pages: { order: html('Order'), admin: html('Admin') } };
}

// صاحب الرقم في الطلب الحالي. بيتحدد من الرقم نفسه في guardPin_، مش من اللي الصفحة بتبعته
let ACTOR = '';
function actor_() { return ACTOR || 'الأدمن'; }
function staffName_(d) { return ACTOR || clean_(d.staff, 40) || 'غير معروف'; }
function byOf_(role, d) { return role === 'admin' ? actor_() : staffName_(d); }
// رقم الإدارة بيفتح الصفحتين: تاب الأوردر بيبعت page: 'order' وبيرسم الأوردرات المفتوحة، وتاب الأدمن بيرسم بيانات الأدمن
function viewFor_(role, d) { return role === 'admin' && !(d && d.page === 'order') ? adminData_() : openOrders_(); }

function connectTelegram() {
  const ui = SpreadsheetApp.getUi();
  const r = ui.prompt('ربط تليجرام', 'الصق التوكن اللي BotFather اداهولك:', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  const token = r.getResponseText().trim();
  if (!/^\d+:[\w-]+$/.test(token)) return ui.alert('التوكن شكله مش مظبوط. انسخه تاني من BotFather.');
  props_().setProperty('TG_TOKEN', token);

  ui.alert('دلوقتي:\n1. ضيف البوت لجروب نملية على تليجرام\n2. ابعت في الجروب: /start\n3. ارجع هنا ودوس OK');
  const res = UrlFetchApp.fetch('https://api.telegram.org/bot' + token + '/getUpdates', { muteHttpExceptions: true });
  let data;
  try { data = JSON.parse(res.getContentText()); } catch (e) { return ui.alert('تليجرام ما ردش. جرب تاني.'); }
  if (!data.ok) return ui.alert('تليجرام رفض التوكن: ' + (data.description || ''));

  const chats = data.result
    .map(u => (u.message || u.channel_post || u.my_chat_member || {}).chat)
    .filter(Boolean);
  const seen = props_().getProperty('TG_SEEN_CHAT');
  if (!chats.length && seen) chats.push(JSON.parse(seen));
  if (!chats.length) return ui.alert('مالقيتش رسايل. اتأكد إنك ضفت البوت وبعت /start في الجروب، وجرب تاني.');
  const groups = chats.filter(c => c.type === 'group' || c.type === 'supergroup');
  const chat = (groups.length ? groups : chats).pop();
  props_().setProperty('TG_CHAT', String(chat.id));

  const ok = sendTelegram_('✅ نملية اتربطت بالجروب ده. هتوصلكم هنا الأوردرات وتنبيهات المخزون.');
  ui.alert(ok ? 'تمام ✅ اتربط بـ: ' + (chat.title || chat.first_name || chat.id) : 'اتحفظ، بس الرسالة التجريبية ما وصلتش. اتأكد إن البوت لسه في الجروب.');
}

function testTelegram() {
  const ok = sendTelegram_('🔔 رسالة تجربة من نملية');
  SpreadsheetApp.getUi().alert(ok ? 'الرسالة وصلت ✅' : 'ما وصلتش. شغّل "3. ربط تليجرام" تاني.');
}

function showLinks() {
  const url = ScriptApp.getService().getUrl();
  const ui = SpreadsheetApp.getUi();
  if (!url) return ui.alert('لسه ما عملتش نشر. من محرر السكريبت: Deploy ثم New deployment ثم Web app.');
  ui.alert('صفحة الأوردر:\n' + url + '\n\nصفحة الأدمن:\n' + url + '?page=admin\n\nصفحة الإدارة (خالد واسراء):\n' + url + '?page=team\n\nلو الرابط آخره /dev انسخ الرابط اللي آخره /exec من شاشة Deploy.');
}

function clearSampleData() {
  const ui = SpreadsheetApp.getUi();
  const ans = ui.alert('مسح البيانات التجريبية',
    'هيتمسح كل اللي في: المنتجات، الحركات، الأوردرات، بنود الأوردرات، سجل الأسعار، المدفوعات.\nالمناطق والإعدادات مش هيتمسحوا.\n\nمتأكد؟', ui.ButtonSet.YES_NO);
  if (ans !== ui.Button.YES) return;
  clearData_();
  ui.alert('اتمسحت ✅ ضيف أصنافك الحقيقية من صفحة الأدمن (صنف جديد، وبعدين استلام).');
}

function clearData_() {
  [SH.PRODUCTS, SH.MOVES, SH.ORDERS, SH.ITEMS, SH.PRICES, SH.PAYMENTS].forEach(n => {
    const s = sh_(n);
    if (s.getLastRow() > 1) s.getRange(2, 1, s.getLastRow() - 1, s.getLastColumn()).clearContent().clearDataValidations();
  });
  // أرقام الأوردرات بتبدأ من الأول، فالإضافات القديمة ما ينفعش تفضل
  const ex = SpreadsheetApp.getActive().getSheetByName(SH_EXTRA);
  if (ex && ex.getLastRow() > 1) ex.getRange(2, 1, ex.getLastRow() - 1, ex.getLastColumn()).clearContent();
  const o = sh_(SH.ORDERS);
  o.getRange(2, OC.STATUS, o.getMaxRows() - 1, 1).setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList(Object.values(STATUS), true).setAllowInvalid(false).build());
  props_().setProperties({ ORDER_NO: '1000', PRODUCT_NO: '0' });
}

// مرة واحدة: يمسح التجريبي ويضيف أصناف المنيو بأسعارها والكمية صفر
function importMenu() {
  if (readProducts_().some(p => MENU_PRODUCTS.some(m => m[0] === p.name))) throw new Error('أصناف المنيو متضافة قبل كده');
  withLock_(() => {
    clearData_();
    const st = sh_(SH.SETTINGS);
    if (st.getLastRow() > 1) st.getRange(2, 1, st.getLastRow() - 1, 2).clearContent();
    st.getRange(2, 1, DEFAULT_MARGINS.length, 2).setValues(DEFAULT_MARGINS);
    const margins = getMargins_(), now = new Date();
    const rows = MENU_PRODUCTS.map((m, i) => ['P' + String(i + 1).padStart(3, '0'), m[0], m[1], m[2], '', margins[m[1]] || 0, m[3], 0, MENU_MIN, true, now]);
    const s = sh_(SH.PRODUCTS);
    s.getRange(2, 1, rows.length, rows[0].length).setValues(rows);
    s.getRange(2, PC.ON, rows.length, 1).insertCheckboxes().setValue(true);
    sh_(SH.PRICES).getRange(2, 1, rows.length, 7).setValues(rows.map(r => [now, r[0], r[1], '', r[6], 'منيو نملية', 'الإعداد']));
    props_().setProperty('PRODUCT_NO', String(rows.length));
  });
  sendTelegram_('📋 اتضاف منيو نملية: ' + MENU_PRODUCTS.length + ' صنف بأسعارهم.\nالكميات صفر لحد ما خلود أو اسراء يعملوا الجرد من تاب "📦 الجرد" في صفحة الأوردر.');
}

/* ============================ صفحة الأوردر ============================ */

function getOrderData(pin) {
  checkStaff_(pin);
  return { products: publicProducts_(readProducts_()), areas: readAreas_() };
}

function submitOrder(o) {
  o = o || {};
  checkStaff_(o.pin);
  const staff = staffName_(o);
  const phone = String(o.phone || '').replace(/\D/g, '');
  if (phone.length < 7 || phone.length > 11) throw new Error('رقم التليفون لازم يكون من 7 لـ 11 رقم (موبايل أو أرضي)');
  const area = pickArea_(o.area);
  let due = '';
  if (o.due) {
    due = new Date(Number(o.due));
    if (isNaN(due.getTime())) throw new Error('ميعاد التوصيل مش مظبوط');
    if (due.getTime() < Date.now() - 10 * 60000) throw new Error('ميعاد التوصيل لازم يكون بعد دلوقتي');
    if (due.getTime() > Date.now() + 60 * 86400000) throw new Error('ميعاد التوصيل بعيد أوي');
  }
  if (o.orderDate) orderWhen_(o.orderDate, new Date());
  const pay = o.pay || {};
  const payType = ['cod', 'full', 'deposit'].indexOf(pay.type) > -1 ? pay.type : 'cod';
  const payMethod = payType === 'cod' ? 'كاش عند الاستلام' : String(pay.method || '');
  if (payType !== 'cod' && PAY_METHODS.indexOf(payMethod) < 0) throw new Error('اختار طريقة الدفع');
  const payRef = clean_(pay.ref, 40);

  const want = {};
  (o.items || []).forEach(it => {
    const q = Number(it.qty);
    if (!(q > 0)) return;
    const code = String(it.code);
    want[code] = { qty: (want[code] ? want[code].qty : 0) + q, price: Number(it.price) };
  });
  const codes = Object.keys(want);
  if (!codes.length) throw new Error('اختار صنف واحد على الأقل');
  codes.forEach(c => {
    if (!Number.isInteger(want[c].qty) || want[c].qty > 1000) throw new Error('كمية غير صحيحة');
  });

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  let no, sub = 0, total, paid = 0, lines = [], lows = [], disc = 0, pct = 0, orderRow = 0, orderedAt, regAt;
  try {
    const all = readProducts_();
    const byCode = {};
    all.forEach(p => { byCode[p.code] = p; });

    const short = [], changed = [];
    codes.forEach(c => {
      const p = byCode[c], w = want[c];
      if (!p || !p.on) { short.push({ name: p ? p.name : c, available: 0 }); return; }
      if (w.qty > p.qty) short.push({ name: p.name, available: p.qty });
      if (w.price !== p.price) changed.push({ code: c, name: p.name, old: w.price, now: p.price });
    });
    if (short.length) return { ok: false, type: 'stock', short, products: publicProducts_(all) };
    if (changed.length) {
      const s = codes.reduce((t, c) => t + want[c].qty * byCode[c].price, 0);
      return { ok: false, type: 'price', changed, subtotal: s, fee: area.fee, total: s + area.fee, products: publicProducts_(all) };
    }

    const quote = discountQuote_(codes.map(c => ({ code: c, name: byCode[c].name, qty: want[c].qty, price: byCode[c].price, cost: byCode[c].cost })), o.discount);
    if (!quote.ok) throw new Error(quote.error);
    disc = quote.discount; pct = quote.pct;
    const preTotal = quote.sub - disc + area.fee;
    paid = payType === 'full' ? preTotal : payType === 'deposit' ? round2_(Number(pay.amount) || 0) : 0;
    if (payType === 'deposit' && !(paid > 0 && paid < preTotal)) throw new Error('العربون لازم يكون أكبر من صفر وأقل من الإجمالي (' + preTotal + ' ج)');

    ensureOrderCols_(sh_(SH.ORDERS));
    no = nextNumber_('ORDER_NO', 1000);
    const now = new Date();
    orderedAt = o.orderDate ? orderWhen_(o.orderDate, now) : now; regAt = now;
    const itemRows = [];
    const costing = readCosting_();
    codes.forEach(c => {
      const p = byCode[c], q = want[c].qty, before = p.qty;
      setQty_(p, before - q);
      addMove_(p, 'بيع', -q, p.price, 'أوردر #' + no, '', staff, '');
      if (before > p.min && p.qty <= p.min) lows.push(p);
      sub += q * p.price;
      lines.push(p.name + ' × ' + q);
      itemRows.push([no, orderedAt, p.code, p.name, q, p.price, q * p.price].concat(costStamp_(p, costing)));
    });
    total = sub - disc + area.fee;

    sh_(SH.ORDERS).appendRow([no, orderedAt, safe_(clean_(o.name, 60)), phone, safe_(area.name), safe_(clean_(o.address, 200)),
      lines.join('، '), sub, area.fee, total, STATUS.NEW, safe_(clean_(o.notes, 200)), safe_(staff), due, '', '', '', payMethod, paid, round2_(total - paid), payStatus_(paid, total), '', '', pct || '', disc || '', '', regAt, '']);
    orderRow = sh_(SH.ORDERS).getLastRow();
    if (paid > 0) sh_(SH.PAYMENTS).appendRow([now, no, paid, payMethod, safe_(payRef), safe_(staff), payType === 'full' ? 'دفع كامل مع الأوردر' : 'عربون']);
    ensureItemCols_();
    appendRows_(sh_(SH.ITEMS), itemRows);
    logChange_(no, staff, 'أوردر جديد', lines.join('، ') + (pct ? ' · خصم ' + pct + '%' : '') + (otherDay_(orderedAt, regAt) ? ' · تاريخه ' + fmtDue_(orderedAt) : ''), '', total);
    SpreadsheetApp.flush();
    var fresh = publicProducts_(all);
  } finally {
    lock.releaseLock();
  }

  const mid = sendTelegramMsg_(orderText_({ no, staff, date: orderedAt, reg: regAt, area: area.name, phone, due, name: clean_(o.name, 60), address: clean_(o.address, 200),
    lines, sub, pct, discount: disc, fee: area.fee, total, payMethod, paid, payRef, notes: clean_(o.notes, 200) }));
  if (mid) sh_(SH.ORDERS).getRange(orderRow, OC.TG_MSG).setValue(mid);
  if (lows.length) sendTelegram_(lowText_(lows));

  return { ok: true, orderNo: no, total, products: fresh };
}

/* ===================== متابعة التوصيل (خلود واسراء) ===================== */

function getOpenOrders(pin) {
  checkStaff_(pin);
  return openOrders_();
}

function staffUpdateOrder(pin, d) {
  checkStaff_(pin);
  d = d || {};
  const staff = staffName_(d);
  let text = '';
  withLock_(() => {
    const r = findOrderRow_(d.no);
    const s = sh_(SH.ORDERS);
    const cur = s.getRange(r, 1, 1, OC.PAY_STATUS).getValues()[0];
    const st = String(cur[OC.STATUS - 1]);
    if (st === STATUS.CANCEL) throw new Error('الأوردر ده اتلغى');
    if (st === STATUS.DONE) throw new Error('الأوردر ده اتسلم خلاص');
    const head = 'أوردر #' + d.no + ' · ' + cur[OC.AREA - 1];
    if (d.action === 'out') {
      s.getRange(r, OC.STATUS).setValue(STATUS.OUT);
      logChange_(d.no, staff, 'تغيير حالة', st + ' ← ' + STATUS.OUT, cur[OC.TOTAL - 1], cur[OC.TOTAL - 1]);
      text = '🛵 ' + head + ' خرج للتوصيل\n✍️ سجّلته: ' + staff;
    } else if (d.action === 'delivered') {
      const now = new Date();
      const when = d.deliveredAt ? deliveredWhen_(d.deliveredAt, cur[OC.DATE - 1]) : now;
      const bal = Math.max(0, balanceOf_(cur));
      const got = round2_(Number(d.collected) || 0);
      if (got < 0 || got > bal) throw new Error('المبلغ المحصّل لازم يكون بين 0 و ' + bal + ' ج');
      let payNote = '';
      const m = PAY_METHODS.indexOf(d.method) > -1 ? d.method : 'كاش';
      if (got > 0) {
        recordPayment_(r, cur, got, m, clean_(d.ref, 40), staff, 'تحصيل عند الاستلام');
        payNote = '\n💵 اتحصّل ' + got + ' ج (' + m + ')';
      }
      // العميلة دافعة أكتر من الإجمالي بعد تعديل
      const extra = round2_(-balanceOf_(cur));
      if (extra > 0) {
        if (d.giveBack) { recordPayment_(r, cur, -extra, m, '', staff, 'رجوع فلوس زيادة'); payNote += '\n💸 اترجع للعميلة ' + extra + ' ج (' + m + ')'; }
        else payNote += '\n💸 لسه لازم يترجع للعميلة ' + extra + ' ج';
      }
      const left = round2_(bal - got);
      s.getRange(r, OC.STATUS).setValue(STATUS.DONE);
      setDelivered_(s, r, when);
      logChange_(d.no, staff, 'اتسلم', (got > 0 ? 'اتحصّل ' + got + ' ج (' + m + ')' : 'من غير تحصيل') + (left > 0 ? ' · لسه باقي ' + left + ' ج' : '') +
        (extra > 0 ? (d.giveBack ? ' · اترجع للعميلة ' + extra + ' ج (' + m + ')' : ' · لسه لازم يترجع للعميلة ' + extra + ' ج') : '') + (otherDay_(when, now) ? ' · تاريخ التسليم ' + fmtDue_(when) : ''), cur[OC.TOTAL - 1], cur[OC.TOTAL - 1]);
      text = '✅ ' + head + ' اتسلم\n✍️ سجّلته: ' + staff + '\n🕒 ' + fmtDue_(when) + (otherDay_(when, now) ? '\n🕵️ التسليم اتسجل متأخر: ' + fmtDue_(now) : '') + payNote + (left > 0 ? '\n⚠️ لسه باقي على العميلة ' + left + ' ج' : extra > 0 && !d.giveBack ? '' : '\n💳 الحساب خالص');
    } else if (d.action === 'postpone') {
      const due = new Date(Number(d.due));
      if (isNaN(due.getTime()) || due.getTime() < Date.now() - 10 * 60000) throw new Error('اختار ميعاد جديد بعد دلوقتي');
      const reason = clean_(d.reason, 100) || 'من غير سبب';
      const old = cur[OC.DUE - 1] instanceof Date ? fmtDue_(cur[OC.DUE - 1]) : 'في أقرب وقت';
      const log = String(cur[OC.POSTPONES - 1] || '');
      const entry = fmtDue_(new Date()) + ': من ' + old + ' لـ ' + fmtDue_(due) + ' (' + reason + ') ' + staff;
      s.getRange(r, OC.STATUS).setValue(STATUS.LATER);
      s.getRange(r, OC.DUE).setValue(due);
      s.getRange(r, OC.POSTPONES).setValue(safe_(log ? log + '\n' + entry : entry));
      s.getRange(r, OC.REMINDED).setValue('');
      logChange_(d.no, staff, 'تأجيل', 'من ' + old + ' لـ ' + fmtDue_(due) + ' (' + reason + ')', cur[OC.TOTAL - 1], cur[OC.TOTAL - 1]);
      text = '⏰ ' + head + ' اتأجل\n✍️ سجّلته: ' + staff + '\nالميعاد الجديد: ' + fmtDue_(due) + '\nالسبب: ' + reason;
    } else {
      throw new Error('عملية غير معروفة');
    }
  });
  sendTelegram_(text);
  return openOrders_();
}

// الجرد من صفحة الأوردر: خلود أو اسراء يكتبوا العدد الموجود فعلا
function staffCount(pin, d) {
  checkStaff_(pin);
  d = d || {};
  const staff = staffName_(d);
  const list = Array.isArray(d.items) ? d.items.slice(0, 500) : [];
  const lines = [];
  withLock_(() => {
    const all = readProducts_();
    list.forEach(x => {
      const p = all.find(q => q.code === String(x.code));
      const actual = Number(x.actual);
      if (!p || x.actual === '' || x.actual == null || !(actual >= 0) || actual > 100000) return;
      const diff = round2_(actual - p.qty);
      if (diff === 0) return;
      lines.push('• ' + p.name + ': ' + p.qty + ' ← ' + round2_(actual));
      setQty_(p, actual);
      addMove_(p, 'جرد', diff, p.cost, '', 'جرد من صفحة الأوردر', staff, '');
    });
  });
  if (lines.length) sendTelegram_('📦 جرد · ' + lines.length + ' صنف\n✍️ سجّلته: ' + staff + '\n\n' + lines.join('\n'));
  return { changed: lines.length, products: publicProducts_(readProducts_()) };
}

/* ======================= تعديل الأوردر والخصم ======================= */

// نص رسالة الأوردر في الجروب (الجديد، وكمان لما الرسالة الأصلية تتحدث بعد تعديل)
function orderText_(x) {
  const msg = ['🛒 أوردر جديد #' + x.no, '✍️ سجّلته: ' + x.staff, '📍 ' + x.area, '📞 ' + x.phone];
  msg.push(x.due ? '⏰ الميعاد: ' + fmtDue_(x.due) : '⚡ في أقرب وقت');
  if (otherDay_(x.date, x.reg)) msg.push('🕵️ اتسجل متأخر: تاريخه ' + fmtDue_(x.date) + '، واتسجل ' + fmtDue_(x.reg));
  if (x.name) msg.push('👤 ' + x.name);
  if (x.address) msg.push('🏠 ' + x.address);
  msg.push('');
  x.lines.forEach(l => msg.push('• ' + l));
  (x.extras || []).forEach(e => msg.push((e.ship ? '🛵 ' : '➕ ') + e.desc + ': ' + e.price + ' ج'));
  msg.push('');
  if (x.discount > 0) msg.push('🧾 قيمة الأصناف: ' + x.sub + ' ج', '🏷️ خصم ' + x.pct + '%: −' + x.discount + ' ج');
  msg.push('💰 الإجمالي: ' + x.total + ' ج' + (x.fee ? ' (منها توصيل ' + x.fee + ')' : ''));
  msg.push(payLine_(x.payMethod, x.paid, x.total) + (x.payRef ? ' · رقم العملية ' + x.payRef : ''));
  if (x.paid > x.total) msg.push('💸 لازم يترجع للعميلة ' + round2_(x.paid - x.total) + ' ج');
  if (x.notes) msg.push('📝 ' + x.notes);
  return msg.join('\n');
}

function balanceLine_(paid, total) {
  if (paid > total) return '💸 لازم يترجع للعميلة ' + round2_(paid - total) + ' ج';
  if (paid >= total) return '💳 مدفوع كامل';
  if (paid > 0) return '💵 يتحصّل ' + round2_(total - paid) + ' ج (مدفوع ' + paid + ' ج)';
  return '💵 يتحصّل ' + total + ' ج';
}

// b و a: {pct, discount, total}. changes: سطور الأصناف اللي اتغيرت
function editText_(no, area, by, changes, b, a, paid) {
  const out = ['✏️ أوردر #' + no + ' اتعدّل · ' + area, '✍️ عدّلته: ' + by];
  changes.forEach(c => out.push('• ' + c));
  out.push('💰 الإجمالي كان: ' + b.total + ' ج');
  if (a.pct && b.pct && a.pct !== b.pct) out.push('🏷️ الخصم اتغير من ' + b.pct + '% لـ ' + a.pct + '%: −' + a.discount + ' ج');
  else if (a.pct) out.push('🏷️ خصم ' + a.pct + '%: −' + a.discount + ' ج');
  else if (b.pct) out.push('🏷️ الخصم اتشال (كان ' + b.pct + '%)');
  out.push('💰 الإجمالي بقى: ' + a.total + ' ج');
  out.push(balanceLine_(paid, a.total));
  return out.join('\n');
}

function editableRow_(no) {
  const s = sh_(SH.ORDERS);
  ensureOrderCols_(s);
  const r = findOrderRow_(no);
  const o = readOrders_().find(x => x.row === r);
  if (o.status === STATUS.CANCEL) throw new Error('الأوردر ده اتلغى');
  if (o.status === STATUS.DONE) throw new Error('الأوردر ده اتسلم خلاص');
  return o;
}

// البنود متجمعة بالكود: [{code, name, qty, price}]
function orderLinesOf_(no) {
  const out = [];
  orderItems_(no).forEach(x => {
    const f = out.find(y => y.code === x.code);
    if (f) f.qty += x.qty; else out.push({ code: x.code, name: x.name, qty: x.qty, price: x.price, date: x.date, cost: x.cost, fixed: x.fixed });
  });
  return out;
}

function getOrderForEdit(pin, no) {
  pinRole_(pin);
  const o = editableRow_(no);
  const all = readProducts_();
  return {
    no: o.no, area: o.area, fee: o.fee, status: o.status, sub: o.sub, discountPct: o.discountPct, discount: o.discount, paid: o.paid, total: o.total, extra: o.extra,
    items: orderLinesOf_(no).map(x => { const p = all.find(q => q.code === x.code); return { code: x.code, name: x.name, unit: p ? p.unit : '', qty: x.qty, price: x.price }; }),
    products: publicProducts_(all)
  };
}

// d: {no, items: [{code, qty}], discount, staff}
function editOrder(pin, d) {
  const role = pinRole_(pin);
  d = d || {};
  const by = byOf_(role, d);
  let text = '', tgMsg = 0, full = '', lows = [];
  withLock_(() => {
    const o = editableRow_(d.no);
    const old = orderLinesOf_(o.no);
    const all = readProducts_();
    const lines = buildLines_(d.items, o.no, all);
    if (!lines.length) throw new Error('لازم صنف واحد على الأقل. لو العميلة مش عايزة حاجة الغي الأوردر');
    const short = [];
    lines.forEach(l => {
      const was = old.find(x => x.code === l.code);
      if (!was && !l.p.on) short.push(l.name + ' مش متاح');
      const avail = round2_(l.p.qty + (was ? was.qty : 0));
      if (l.qty > avail) short.push(l.name + ' المتاح ' + avail);
      if (!Number.isInteger(l.qty) || l.qty > 1000) throw new Error('كمية غير صحيحة');
    });
    if (short.length) throw new Error('الكمية مش كفاية: ' + short.join('، '));
    const q = discountQuote_(lines, d.discount);
    if (!q.ok) throw new Error(q.error);

    const changes = [];
    lines.forEach(l => {
      const was = old.find(x => x.code === l.code);
      if (!was) changes.push('➕ ' + l.name + ' × ' + l.qty);
      else if (was.qty !== l.qty) changes.push(l.name + ': ' + was.qty + ' ← ' + l.qty);
    });
    const removed = old.filter(x => !lines.some(l => l.code === x.code));
    removed.forEach(x => changes.push('➖ ' + x.name));
    if (!changes.length && q.pct === o.discountPct) throw new Error('مفيش تغيير');

    // المخزون: الفرق بس
    lines.concat(removed.map(x => ({ code: x.code, qty: 0, price: x.price, p: all.find(p => p.code === x.code) }))).forEach(l => {
      const was = old.find(x => x.code === l.code);
      const diff = round2_(l.qty - (was ? was.qty : 0));
      if (!diff || !l.p) return;
      const before = l.p.qty;
      setQty_(l.p, l.p.qty - diff);
      addMove_(l.p, 'تعديل أوردر', -diff, l.price, 'أوردر #' + o.no, '', by, '');
      if (before > l.p.min && l.p.qty <= l.p.min) lows.push(l.p);
    });

    // البنود: بتتكتب على صفوف الأوردر نفسها بنفس التاريخ، والزيادة تحت، والناقص بيتمسح
    const is = sh_(SH.ITEMS);
    const at = orderItems_(o.no).map(x => x.row).sort((a, b) => a - b);
    const date = old.length && old[0].date instanceof Date ? old[0].date : o.date;
    // الصنف اللي كان في الأوردر بيفضل بتكلفته وقت البيع، والجديد بتكلفته دلوقتي
    ensureItemCols_();
    const costing = readCosting_();
    const rows = lines.map(l => {
      const was = old.find(x => x.code === l.code);
      return [o.no, date, l.code, l.name, l.qty, l.price, round2_(l.qty * l.price)].concat(was && was.cost > 0 ? [was.cost, was.fixed] : costStamp_(l.p, costing));
    });
    rows.slice(0, at.length).forEach((r, i) => is.getRange(at[i], 1, 1, ITEM_COLS).setValues([r]));
    appendRows_(is, rows.slice(at.length));
    at.slice(rows.length).sort((a, b) => b - a).forEach(r => is.deleteRow(r));

    const total = round2_(q.sub - q.discount + o.fee + o.extra);
    const s = sh_(SH.ORDERS);
    const itemsText = lines.map(l => l.name + ' × ' + l.qty).join('، ');
    s.getRange(o.row, OC.ITEMS, 1, 2).setValues([[itemsText, q.sub]]);
    s.getRange(o.row, OC.TOTAL).setValue(total);
    s.getRange(o.row, OC.BALANCE, 1, 2).setValues([[round2_(total - o.paid), payStatus_(o.paid, total)]]);
    s.getRange(o.row, OC.DISC_PCT, 1, 2).setValues([[q.pct || '', q.discount || '']]);

    const b = { pct: o.discountPct, discount: o.discount, total: o.total }, a = { pct: q.pct, discount: q.discount, total };
    const discNote = a.pct !== b.pct ? (a.pct ? 'خصم ' + (b.pct ? b.pct + '% ← ' : '') + a.pct + '%' : 'الخصم اتشال (كان ' + b.pct + '%)') : '';
    logChange_(o.no, by, changes.length ? 'تعديل أصناف' : 'خصم', changes.concat(discNote ? [discNote] : []).join('، '), o.total, total);
    text = editText_(o.no, o.area, by, changes, b, a, o.paid);
    tgMsg = o.tgMsg;
    if (tgMsg) {
      full = orderText_({ no: o.no, staff: o.by, date: o.date, reg: o.reg, area: o.area, phone: o.phone, due: o.due, name: o.name, address: o.address,
        lines: lines.map(l => l.name + ' × ' + l.qty), extras: o.extras, sub: q.sub, pct: q.pct, discount: q.discount, fee: o.fee, total,
        payMethod: o.payMethod, paid: o.paid, payRef: '', notes: o.notes }) + '\n\n✏️ اتعدّل ' + fmtDue_(new Date()) + ' · ' + by;
    }
  });
  if (tgMsg) editTelegram_(tgMsg, full);
  sendTelegramMsg_(text, tgMsg);
  if (lows.length) sendTelegram_(lowText_(lows));
  return viewFor_(role, d);
}

/* ========================= إضافة على الأوردر ========================= */

// {رقم الأوردر: [{id, desc, price, method, row, ship, out, outMethod}]} من غير الملغية. out = اللي المندوب خده، null لو لسه
function readExtras_() {
  const s = SpreadsheetApp.getActive().getSheetByName(SH_EXTRA), n = s ? s.getLastRow() - 1 : 0, out = {};
  if (n < 1) return out;
  s.getRange(2, 1, n, Math.min(EXTRA_HEADERS.length, s.getMaxColumns())).getValues().forEach((r, i) => {
    const no = Number(r[2]), paid = r[9] !== undefined && r[9] !== '';
    if (!no || String(r[7]).trim()) return;
    (out[no] = out[no] || []).push({ id: String(r[0]), desc: String(r[3]), price: Number(r[4]) || 0, method: String(r[5]), row: i + 2, ship: r[8] === EXTRA_SHIP, out: paid ? Number(r[9]) || 0 : null, outMethod: paid ? String(r[10]) : '' });
  });
  return out;
}

// الأوردر اللي ينفع يتضاف عليه أو يتلغي منه: مش ملغي، واللي اتسلم للأدمن بس
// okCancelled: المندوب ممكن يكون راح والعميلة رفضت، فالأدمن يقدر يسجل فلوسه
function extraOrder_(no, role, okCancelled) {
  const r = findOrderRow_(no), o = readOrders_().find(x => x.row === r);
  if (o.status === STATUS.CANCEL && !(okCancelled && role === 'admin')) throw new Error('الأوردر ده اتلغى');
  if (o.status === STATUS.DONE && role !== 'admin') throw new Error('الأوردر ده اتسلم خلاص. الأدمن بس يقدر يعدّل إضافاته');
  return o;
}

// الإجمالي والباقي وحالة الدفع بعد إضافة أو إلغاء
function setOrderTotal_(o, total) {
  const s = sh_(SH.ORDERS);
  s.getRange(o.row, OC.TOTAL).setValue(total);
  s.getRange(o.row, OC.BALANCE, 1, 2).setValues([[round2_(total - o.paid), payStatus_(o.paid, total)]]);
}

// d: {no, desc, price, method, ship, staff}. ship = توصيل هندفعه للمندوب. method فاضي = تتحصّل مع الأوردر، غير كده = اتدفعت دلوقتي
function addExtra(pin, d) {
  const role = pinRole_(pin);
  d = d || {};
  const by = byOf_(role, d);
  const ship = !!d.ship, desc = clean_(d.desc, 100) || (ship ? EXTRA_SHIP : ''), price = round2_(Number(d.price)), method = String(d.method || '');
  if (!desc) throw new Error('اكتب وصف الإضافة');
  if (d.price === '' || d.price == null || !isFinite(price) || price < 0 || price > 100000) throw new Error('اكتب سعر الإضافة صح');
  if (method && PAY_METHODS.indexOf(method) < 0) throw new Error('اختار طريقة الدفع');
  let text, tgMsg;
  withLock_(() => {
    const o = extraOrder_(d.no, role), total = round2_(o.total + price), paidNow = method && price > 0;
    appendRows_(ensureSheet_(SH_EXTRA, EXTRA_HEADERS), [['A' + String(nextNumber_('EXTRA_NO', 0)).padStart(4, '0'), new Date(), o.no, safe_(desc), price, paidNow ? method : '', safe_(by), '', ship ? EXTRA_SHIP : '', '', '', '']]);
    setOrderTotal_(o, total);
    let paid = o.paid;
    if (paidNow) {
      recordPayment_(o.row, sh_(SH.ORDERS).getRange(o.row, 1, 1, OC.PAY_STATUS).getValues()[0], price, method, '', by, 'إضافة');
      paid = round2_(paid + price);
    }
    logChange_(o.no, by, 'إضافة', desc + ': ' + price + ' ج' + (paidNow ? ' (اتدفعت ' + method + ')' : ''), o.total, total);
    text = (ship ? '🛵 توصيل للمندوب' : '➕ إضافة') + ' على أوردر #' + o.no + ' · ' + o.area + '\n✍️ سجّلها: ' + by + '\n\n• ' + desc + ': ' + price + ' ج' + (paidNow ? ' (اتدفعت ' + method + ')' : '') +
      '\n\n💰 الإجمالي كان ' + o.total + ' ج، وبقى ' + total + ' ج\n' + balanceLine_(paid, total);
    tgMsg = o.tgMsg;
  });
  sendTelegramMsg_(text, tgMsg);
  return viewFor_(role, d);
}

// d: {no, id, staff}. لو الإضافة كانت مدفوعة، الزيادة بتظهر "لازم يترجع للعميلة"
function cancelExtra(pin, d) {
  const role = pinRole_(pin);
  d = d || {};
  const by = byOf_(role, d);
  let text, tgMsg;
  withLock_(() => {
    const o = extraOrder_(d.no, role), x = o.extras.find(e => e.id === String(d.id));
    if (!x) throw new Error('الإضافة مش موجودة');
    if (x.out !== null) throw new Error('المندوب خد فلوس التوصيل ده. اعمل تراجع عن دفع المندوب الأول');
    const total = round2_(o.total - x.price);
    sh_(SH_EXTRA).getRange(x.row, 8).setValue(EXP_MOVE.VOID + ' ' + fmtDue_(new Date()) + ' · ' + by);
    setOrderTotal_(o, total);
    logChange_(o.no, by, 'إلغاء إضافة', x.desc + ': ' + x.price + ' ج', o.total, total);
    text = '➖ إضافة اتلغت من أوردر #' + o.no + ' · ' + o.area + '\n✍️ لغاها: ' + by + '\n\n• ' + x.desc + ': ' + x.price + ' ج\n\n💰 الإجمالي كان ' + o.total + ' ج، وبقى ' + total + ' ج\n' + balanceLine_(o.paid, total);
    tgMsg = o.tgMsg;
  });
  sendTelegramMsg_(text, tgMsg);
  return viewFor_(role, d);
}

// بيجهز التوصيل اللي هيتسجل عليه دفع أو تراجع، وبعد fn يسجل التغيير ويبلّغ الجروب
function courierMove_(pin, d, fn) {
  const role = pinRole_(pin);
  d = d || {};
  const by = byOf_(role, d);
  let text, tgMsg;
  withLock_(() => {
    const o = extraOrder_(d.no, role, true), x = o.extras.find(e => e.id === String(d.id));
    if (!x) throw new Error('الإضافة مش موجودة');
    if (!x.ship) throw new Error('الإضافة دي مش توصيل للمندوب');
    const r = fn(x, by);
    ensureSheet_(SH_EXTRA, EXTRA_HEADERS).getRange(x.row, 10, 1, 3).setValues([r.cells]);
    logChange_(o.no, by, r.type, x.desc + ': ' + r.note, o.total, o.total);
    text = r.head + ' · أوردر #' + o.no + ' · ' + o.area + '\n✍️ سجّلها: ' + by + '\n\n• ' + x.desc + ': ' + r.note;
    tgMsg = o.tgMsg;
  });
  sendTelegramMsg_(text, tgMsg);
  return viewFor_(role, d);
}

// d: {no, id, amount, method, staff}. مش بيدخل شيت المدفوعات لأنه فلوس العميلات بس
function payCourier(pin, d) {
  return courierMove_(pin, d, (x, by) => {
    const amount = round2_(Number(d.amount)), method = String(d.method || '');
    if (x.out !== null) throw new Error('دفع المندوب متسجل قبل كده (' + x.out + ' ج)');
    if (!(amount > 0) || amount > 100000) throw new Error('اكتب المبلغ اللي المندوب خده');
    if (PAY_METHODS.indexOf(method) < 0) throw new Error('اختار طريقة الدفع');
    const diff = round2_(amount - x.price);
    return { cells: [amount, method, safe_(by + ' · ' + fmtDue_(new Date()))], type: 'دفع مندوب', head: '🛵 اتدفع للمندوب',
      note: amount + ' ج (' + method + ')' + (diff > 0 ? '، أكتر من اللي على العميلة بـ ' + diff + ' ج' : diff < 0 ? '، أقل من اللي على العميلة بـ ' + (-diff) + ' ج' : '') };
  });
}

// d: {no, id, staff}
function undoCourier(pin, d) {
  return courierMove_(pin, d, x => {
    if (x.out === null) throw new Error('دفع المندوب مش متسجل');
    return { cells: ['', '', ''], type: 'تراجع عن دفع مندوب', head: '↩️ اتلغى تسجيل دفع المندوب', note: x.out + ' ج (' + x.outMethod + ')' };
  });
}

// اللي على العميلات للمندوب، واللي اتدفع له، واللي لسه
function shipOf_(o) {
  const r = { price: 0, paid: 0, due: 0, diff: 0 };
  o.extras.forEach(x => {
    if (!x.ship) return;
    r.price += x.price;
    if (x.out === null) r.due += x.price; else { r.paid += x.out; r.diff += x.price - x.out; }
  });
  return r;
}

function checkReminders() {
  const msgs = [];
  withLock_(() => {
    const now = Date.now();
    const s = sh_(SH.ORDERS);
    readOrders_().forEach(o => {
      if (o.status === STATUS.DONE || o.status === STATUS.CANCEL) return;
      const flags = o.reminded ? o.reminded.split(',') : [];
      const add = [];
      const head = 'أوردر #' + o.no + ' · ' + o.area + ' · 📞 ' + o.phone;
      if (o.due) {
        const t = o.due.getTime();
        if (flags.indexOf('pre') < 0 && now >= t - REMIND_BEFORE_MIN * 60000 && now < t) {
          add.push('pre');
          msgs.push('🔔 تذكير: ' + head + '\nميعاده ' + fmtDue_(o.due) + ' (فاضل ' + Math.max(1, Math.round((t - now) / 60000)) + ' دقيقة)\n• ' + o.items + (o.balance > 0 ? '\n💵 يتحصّل ' + o.balance + ' ج' : '\n💳 مدفوع'));
        }
        if (flags.indexOf('late') < 0 && now >= t + LATE_AFTER_MIN * 60000) {
          add.push('late');
          msgs.push('⚠️ متأخر: ' + head + '\nكان ميعاده ' + fmtDue_(o.due) + ' ولسه ما اتسلمش. لو اتأجل سجّلوا التأجيل من صفحة الأوردر.');
        }
      } else if (o.date instanceof Date && flags.indexOf('late') < 0 && now >= o.date.getTime() + ASAP_LATE_HOURS * 3600000) {
        add.push('late');
        msgs.push('⚠️ متأخر: ' + head + '\nتاريخه ' + fmtDue_(o.date) + ' ولسه ما اتسلمش.');
      }
      if (add.length) s.getRange(o.row, OC.REMINDED).setValue(flags.concat(add).join(','));
    });
  });
  msgs.forEach(t => sendTelegram_(t));
}

function findOrderRow_(no) {
  const s = sh_(SH.ORDERS);
  const n = s.getLastRow() - 1;
  if (n < 1) throw new Error('الأوردر مش موجود');
  const i = s.getRange(2, OC.NO, n, 1).getValues().findIndex(r => Number(r[0]) === Number(no));
  if (i < 0) throw new Error('الأوردر مش موجود');
  return i + 2;
}

function readOrders_() {
  const s = sh_(SH.ORDERS);
  const n = s.getLastRow() - 1;
  if (n < 1) return [];
  const ex = readExtras_();
  return s.getRange(2, 1, n, Math.min(OC.DREG, s.getMaxColumns())).getValues().map((r, i) => ({
    row: i + 2,
    no: Number(r[OC.NO - 1]),
    date: r[OC.DATE - 1],
    name: String(r[OC.NAME - 1]),
    phone: String(r[OC.PHONE - 1]),
    area: String(r[OC.AREA - 1]),
    address: String(r[OC.ADDR - 1]),
    items: String(r[OC.ITEMS - 1]),
    total: Number(r[OC.TOTAL - 1]) || 0,
    status: String(r[OC.STATUS - 1]),
    notes: String(r[OC.NOTES - 1]),
    by: String(r[OC.BY - 1]),
    due: r[OC.DUE - 1] instanceof Date ? r[OC.DUE - 1] : null,
    delivered: r[OC.DELIVERED - 1] instanceof Date ? r[OC.DELIVERED - 1] : null,
    postpones: String(r[OC.POSTPONES - 1] || ''),
    reminded: String(r[OC.REMINDED - 1] || ''),
    payMethod: String(r[OC.PAY_METHOD - 1] || ''),
    paid: Number(r[OC.PAID - 1]) || 0,
    balance: balanceOf_(r),
    payStatus: String(r[OC.PAY_STATUS - 1] || ''),
    cancelReason: String(r[OC.CANCEL_REASON - 1] || ''),
    refunded: String(r[OC.REFUNDED - 1] || ''),
    sub: Number(r[OC.SUB - 1]) || 0,
    fee: Number(r[OC.FEE - 1]) || 0,
    discountPct: Number(r[OC.DISC_PCT - 1]) || 0,
    discount: Number(r[OC.DISC - 1]) || 0,
    tgMsg: Number(r[OC.TG_MSG - 1]) || 0,
    // الأوردرات اللي قبل العمودين دول: التاريخ نفسه كان وقت التسجيل
    reg: [r[OC.REG - 1], r[OC.DATE - 1]].find(x => x instanceof Date) || null,
    dreg: [r[OC.DREG - 1], r[OC.DELIVERED - 1]].find(x => x instanceof Date) || null,
    extras: ex[Number(r[OC.NO - 1])] || [],
    extra: round2_((ex[Number(r[OC.NO - 1])] || []).reduce((t, x) => t + x.price, 0))
  })).filter(o => o.no);
}

function sortKey_(o) { return o.due ? o.due.getTime() : (o.date instanceof Date ? o.date.getTime() : 0); }

function orderView_(o) {
  const target = o.due ? o.due.getTime() : (o.date instanceof Date ? o.date.getTime() + ASAP_LATE_HOURS * 3600000 : 0);
  return {
    no: o.no, name: o.name, phone: o.phone, area: o.area, address: o.address, items: o.items, total: o.total,
    status: o.status, notes: o.notes, by: o.by,
    time: o.date instanceof Date ? Utilities.formatDate(o.date, TZ, 'dd/MM HH:mm') : '',
    date: o.date instanceof Date ? o.date.getTime() : 0, dateText: o.date instanceof Date ? fmtDue_(o.date) : '',
    reg: o.reg ? o.reg.getTime() : 0, regText: o.reg ? fmtDue_(o.reg) : '', lateReg: otherDay_(o.reg, o.date),
    delivered: o.delivered ? o.delivered.getTime() : 0, dregText: o.dreg ? fmtDue_(o.dreg) : '', lateDreg: otherDay_(o.dreg, o.delivered),
    due: o.due ? o.due.getTime() : 0,
    dueText: o.due ? fmtDue_(o.due) : 'في أقرب وقت',
    deliveredText: o.delivered ? fmtDue_(o.delivered) : '',
    postpones: o.postpones,
    payMethod: o.payMethod, paid: o.paid, balance: o.balance, payStatus: o.payStatus,
    cancelReason: o.cancelReason, refunded: o.refunded,
    sub: o.sub, fee: o.fee, discountPct: o.discountPct, discount: o.discount, extras: o.extras, extra: o.extra,
    late: !!target && Date.now() > target && o.status !== STATUS.DONE && o.status !== STATUS.CANCEL
  };
}

function openOrders_() {
  return readOrders_()
    .filter(o => o.status !== STATUS.DONE && o.status !== STATUS.CANCEL)
    .sort((a, b) => sortKey_(a) - sortKey_(b))
    .map(orderView_);
}

/* ============================ صفحة الأدمن ============================ */

function addPayment(pin, no, amount, method) {
  checkAdmin_(pin);
  amount = round2_(Number(amount) || 0);
  if (PAY_METHODS.indexOf(method) < 0) throw new Error('اختار طريقة الدفع');
  let left;
  withLock_(() => {
    const r = findOrderRow_(no);
    const cur = sh_(SH.ORDERS).getRange(r, 1, 1, OC.PAY_STATUS).getValues()[0];
    if (String(cur[OC.STATUS - 1]) === STATUS.CANCEL) throw new Error('الأوردر ده اتلغى');
    const bal = balanceOf_(cur);
    if (!(amount > 0) || amount > bal) throw new Error('المبلغ لازم يكون أكبر من صفر ومش أكتر من الباقي (' + bal + ' ج)');
    left = recordPayment_(r, cur, amount, method, '', actor_(), 'دفعة');
    logChange_(no, actor_(), 'دفعة', amount + ' ج (' + method + ')' + (left > 0 ? ' · الباقي ' + left + ' ج' : ' · الحساب خالص'), cur[OC.TOTAL - 1], cur[OC.TOTAL - 1]);
  });
  sendTelegram_('💰 دفعة على أوردر #' + no + ': ' + amount + ' ج (' + method + ')' + (left > 0 ? '\nالباقي: ' + left + ' ج' : '\n💳 الحساب خالص'));
  return adminData_();
}

// الأدمن بيسجل إن الفلوس الزيادة (بعد تعديل الأوردر) اترجعت للعميلة. بتتسجل دفعة بالسالب
function giveBackExtra(pin, no, method) {
  checkAdmin_(pin);
  if (PAY_METHODS.indexOf(method) < 0) throw new Error('اختار الفلوس رجعت إزاي');
  let extra = 0;
  withLock_(() => {
    const r = findOrderRow_(no);
    const cur = sh_(SH.ORDERS).getRange(r, 1, 1, OC.PAY_STATUS).getValues()[0];
    if (String(cur[OC.STATUS - 1]) === STATUS.CANCEL) throw new Error('الأوردر ده اتلغى. استخدم "رجّعت الفلوس" في تاب الملغية');
    extra = round2_(-balanceOf_(cur));
    if (!(extra > 0)) throw new Error('مفيش فلوس زيادة على الأوردر ده');
    recordPayment_(r, cur, -extra, method, '', actor_(), 'رجوع فلوس زيادة');
    logChange_(no, actor_(), 'الفلوس اترجعت', 'اترجع للعميلة ' + extra + ' ج (' + method + ')', cur[OC.TOTAL - 1], cur[OC.TOTAL - 1]);
  });
  sendTelegram_('💸 اترجع للعميلة ' + extra + ' ج (' + method + ') · أوردر #' + no + '\n✍️ سجّلها: الأدمن');
  return adminData_();
}

function adminData(pin) {
  checkAdmin_(pin);
  return adminData_();
}

// هل الأوردر ده نتيجة للبحث؟ أرقام: رقم الأوردر بالظبط أو جزء من التليفون (4 أرقام على الأقل). #1001: رقم الأوردر بس. غير كده: اسم العميلة
// نفس الدالة موجودة في Order.html (orderHit)
function orderHit_(o, q) {
  const lat = v => String(v == null ? '' : v).replace(/[٠-٩]/g, x => '٠١٢٣٤٥٦٧٨٩'.indexOf(x)).trim();
  const t = lat(q), d = t.replace(/[\s\-+().\/#]/g, '');
  if (!d) return false;
  if (/^\d+$/.test(d)) {
    if (Number(d) === o.no) return true;
    if (t[0] === '#' || d.length < 4) return false;
    const key = v => v.replace(/^0*20(?=1\d{9}$)/, '').replace(/^0+/, '');
    const k = key(d), tel = key(lat(o.phone).replace(/\D/g, ''));
    return ('0' + tel).includes(d) || (k.length >= 7 && tel.includes(k));
  }
  const name = areaKey_(lat(o.name)), flat = name.replace(/ /g, ''), words = areaKey_(t).split(' ');
  return areaKey_(t).length >= 2 && words.every(w => name.includes(w) || flat.includes(w));
}

// بحث الأدمن في كل الأوردرات من الأول، بأي حالة. الأحدث الأول، ورقم الأوردر المطابق قبلهم
function searchOrders(pin, q) {
  checkAdmin_(pin);
  q = clean_(q, 60);
  if (q.replace(/[\s\-+().\/#]/g, '').length < (/[\d٠-٩]/.test(q) ? 1 : 2)) throw new Error('اكتب رقم التليفون أو رقم الأوردر أو اسم العميلة');
  const hits = readOrders_().filter(o => orderHit_(o, q)).reverse();
  const top = hits.slice(0, 100), i = hits.findIndex(o => orderHit_({ no: o.no, name: '', phone: '' }, q));
  if (i > 0) { if (i < 100) top.splice(i, 1); else top.pop(); top.unshift(hits[i]); }
  const ctx = adminCtx_(readLog_());
  return { q, orders: top.map(o => adminView_(o, ctx)), total: hits.length };
}

// الأوردرات والملغية والحسابات في فترة يختارها الأدمن (حسب يوم تسجيل الأوردر)
function adminRange(pin, from, to) {
  checkAdmin_(pin);
  const ok = s => /^\d{4}-\d{2}-\d{2}$/.test(s);
  from = String(from || '').trim(); to = String(to || '').trim() || from;
  if (!ok(from) || !ok(to)) throw new Error('اختار التاريخ صح');
  if (from > to) { const x = from; from = to; to = x; }
  const all = readOrders_(), orders = [], cancelled = [];
  const log = readLog_(), ctx = adminCtx_(log);
  all.forEach(o => {
    const k = dayKey_(o.date);
    if (!k || k < from || k > to) return;
    (o.status === STATUS.CANCEL ? cancelled : orders).push(adminView_(o, ctx));
  });
  orders.reverse(); cancelled.reverse();
  const history = log.filter(x => { const k = dayKey_(x.date); return k && k >= from && k <= to; }).reverse().slice(0, 300).map(logView_);
  return {
    from, to,
    orders: orders.slice(0, 300), cancelled: cancelled.slice(0, 300),
    totalOrders: orders.length, totalCancelled: cancelled.length,
    summary: summary_(all, [from, to]).range,
    history
  };
}

function addProduct(pin, d) {
  checkAdmin_(pin);
  d = d || {};
  const name = clean_(d.name, 60);
  if (!name) throw new Error('اكتب اسم الصنف');
  const margins = getMargins_();
  if (!(d.cat in margins)) throw new Error('اختار الفئة');
  const unit = clean_(d.unit, 20) || 'كيلو';
  const cost = Number(d.cost), price = Number(d.price);
  const margin = Number(d.margin) >= 0 ? Number(d.margin) : margins[d.cat];
  const min = Number(d.min) >= 0 ? Number(d.min) : 0;
  if (!(cost > 0)) throw new Error('اكتب سعر الشرا');
  if (!(price > 0)) throw new Error('اكتب سعر البيع');

  withLock_(() => {
    const all = readProducts_();
    if (all.some(p => p.name === name)) throw new Error('فيه صنف بنفس الاسم');
    let code;
    do { code = 'P' + String(nextNumber_('PRODUCT_NO', 0)).padStart(3, '0'); } while (all.some(p => p.code === code));
    appendProduct_([code, safe_(name), d.cat, safe_(unit), cost, margin, price, 0, min, true, new Date()]);
    logPrice_({ code, name }, '', price, 'صنف جديد', actor_());
  });
  return adminData_();
}

function receiveStock(pin, d) {
  checkAdmin_(pin);
  d = d || {};
  const qty = Number(d.qty);
  let cost = Number(d.cost);
  if (!(qty > 0) || qty > 100000) throw new Error('اكتب الكمية');
  const expiry = parseDate_(d.expiry);
  const msg = [], alert = [];
  withLock_(() => {
    const p = findProduct_(d.code);
    const lines = readCosting_()[p.code] || [];
    if (lines.length) cost = p.cost; // الصنف ليه حسبة: سعر الشرا من الحسبة
    if (!(cost > 0)) throw new Error('اكتب سعر الشرا');
    setQty_(p, p.qty + qty);
    if (cost !== p.cost) {
      sh_(SH.PRODUCTS).getRange(p.row, PC.COST).setValue(cost);
      p.cost = cost;
    }
    addMove_(p, 'استلام', qty, cost, '', '', actor_(), expiry || '');
    msg.push('📦 استلام: ' + qty + ' ' + p.unit + ' ' + p.name + ' بسعر شرا ' + cost + ' ج', 'الرصيد بقى: ' + p.qty);
    const np = Number(d.newPrice);
    if (np > 0 && np !== p.price) {
      changePrice_(p, np, 'استلام بسعر شرا جديد');
      msg.push('🏷️ سعر البيع بقى ' + np + ' ج');
    }
    if (lines.length) msg.push(...usePackaging_(p, qty, lines, alert));
  });
  sendTelegram_(msg.join('\n'));
  sendPkAlerts_(alert);
  return adminData_();
}

function updatePrices(pin, list) {
  checkAdmin_(pin);
  const changes = [];
  withLock_(() => {
    const all = readProducts_();
    (list || []).forEach(x => {
      const p = all.find(q => q.code === String(x.code));
      const np = Number(x.price);
      if (!p || !(np > 0) || np === p.price) return;
      changes.push(p.name + ': ' + p.price + ' ← ' + np);
      changePrice_(p, np, 'تعديل يدوي');
    });
  });
  if (changes.length) sendTelegram_('🏷️ تعديل أسعار\n' + changes.map(c => '• ' + c).join('\n'));
  return adminData_();
}

function updateProduct(pin, d) {
  checkAdmin_(pin);
  d = d || {};
  const name = clean_(d.name, 60);
  if (!name) throw new Error('اكتب اسم الصنف');
  const margins = getMargins_();
  if (!(d.cat in margins)) throw new Error('اختار الفئة');
  withLock_(() => {
    const p = findProduct_(d.code);
    if (readProducts_().some(q => q.name === name && q.code !== p.code)) throw new Error('فيه صنف تاني بنفس الاسم');
    const s = sh_(SH.PRODUCTS);
    s.getRange(p.row, PC.NAME, 1, 3).setValues([[safe_(name), d.cat, safe_(clean_(d.unit, 20) || p.unit)]]);
    if (Number(d.margin) >= 0) s.getRange(p.row, PC.MARGIN).setValue(Number(d.margin));
    if (Number(d.min) >= 0) s.getRange(p.row, PC.MIN).setValue(Number(d.min));
    if (Number(d.cost) > 0 && !(readCosting_()[p.code] || []).length) s.getRange(p.row, PC.COST).setValue(Number(d.cost));
    s.getRange(p.row, PC.UPDATED).setValue(new Date());
  });
  return adminData_();
}

function toggleProduct(pin, code) {
  checkAdmin_(pin);
  withLock_(() => {
    const p = findProduct_(code);
    sh_(SH.PRODUCTS).getRange(p.row, PC.ON).setValue(!p.on);
  });
  return adminData_();
}

function recordWaste(pin, d) {
  checkAdmin_(pin);
  d = d || {};
  const qty = Number(d.qty);
  const reason = clean_(d.reason, 60) || 'هالك';
  if (!(qty > 0)) throw new Error('اكتب الكمية');
  let text, low;
  withLock_(() => {
    const p = findProduct_(d.code);
    if (qty > p.qty) throw new Error('الكمية أكبر من الرصيد (' + p.qty + ')');
    const before = p.qty;
    setQty_(p, p.qty - qty);
    addMove_(p, 'هالك', -qty, p.cost, '', reason, actor_(), '');
    text = '🗑️ هالك: ' + qty + ' ' + p.unit + ' ' + p.name + ' (' + reason + ')\nالخسارة: ' + round2_(qty * p.cost) + ' ج · الرصيد: ' + p.qty;
    if (before > p.min && p.qty <= p.min) low = p;
  });
  sendTelegram_(text);
  if (low) sendTelegram_(lowText_([low]));
  return adminData_();
}

function recordCount(pin, d) {
  checkAdmin_(pin);
  d = d || {};
  const actual = Number(d.actual);
  if (d.actual === '' || d.actual == null || !(actual >= 0)) throw new Error('اكتب الكمية الموجودة فعلًا');
  let text = '';
  withLock_(() => {
    const p = findProduct_(d.code);
    const diff = round2_(actual - p.qty);
    if (diff === 0) return;
    setQty_(p, actual);
    addMove_(p, 'جرد', diff, p.cost, '', 'فرق جرد', actor_(), '');
    text = '📋 جرد ' + p.name + ': الفرق ' + (diff > 0 ? '+' : '') + diff + ' ' + p.unit + ' · الرصيد: ' + actual;
  });
  if (text) sendTelegram_(text);
  return adminData_();
}

function setOrderStatus(pin, no, status, reason, note) {
  checkAdmin_(pin);
  if (Object.values(STATUS).indexOf(status) < 0) throw new Error('حالة غير معروفة');
  let why = '';
  if (status === STATUS.CANCEL) {
    reason = clean_(reason, 60); note = clean_(note, 150);
    if (CANCEL_REASONS.indexOf(reason) < 0) throw new Error('اختار سبب الإلغاء');
    if (reason === CANCEL_OTHER && !note) throw new Error('اكتب سبب الإلغاء');
    why = reason + (note ? ': ' + note : '');
  }
  let cancelled = false, refund = 0;
  withLock_(() => {
    const s = sh_(SH.ORDERS);
    const n = s.getLastRow() - 1;
    if (n < 1) throw new Error('الأوردر مش موجود');
    const nos = s.getRange(2, OC.NO, n, 1).getValues();
    const i = nos.findIndex(r => Number(r[0]) === Number(no));
    if (i < 0) throw new Error('الأوردر مش موجود');
    const cell = s.getRange(i + 2, OC.STATUS);
    const old = String(cell.getValue());
    if (old === status) return;
    if (old === STATUS.CANCEL) throw new Error('الأوردر ده اتلغى ومينفعش يرجع. اعمل أوردر جديد.');
    if (status === STATUS.CANCEL) { cancelOrderStock_(no, actor_()); cancelled = true; refund = Number(s.getRange(i + 2, OC.PAID).getValue()) || 0; ensureCancelCol_(s); s.getRange(i + 2, OC.CANCEL_REASON).setValue(safe_(why + ' · ' + fmtDue_(new Date()))); }
    cell.setValue(status);
    if (status === STATUS.DONE) setDelivered_(s, i + 2, new Date());
    const tot = s.getRange(i + 2, OC.TOTAL).getValue();
    if (status === STATUS.CANCEL) logChange_(no, actor_(), 'إلغاء', why + (refund ? ' · كانت دافعة ' + refund + ' ج' : ''), tot, tot);
    else logChange_(no, actor_(), 'تغيير حالة', old + ' ← ' + status, tot, tot);
  });
  if (cancelled) sendTelegram_('❌ أوردر #' + no + ' اتلغى والكميات رجعت المخزون' + '\n📝 السبب: ' + why + (refund ? '\n💸 العميلة كانت دافعة ' + refund + ' ج، لازم يترجعولها' : ''));
  return adminData_();
}

/* ======================== إلغاء من الشيت نفسه ======================== */

// لما الفلوس اللي العميلة دفعتها في أوردر ملغي ترجعلها. بتتسجل في عمود 23 "الفلوس اترجعت"
function markRefunded(pin, no, method) {
  checkAdmin_(pin);
  method = clean_(method, 30);
  if (PAY_METHODS.indexOf(method) < 0) throw new Error('اختار الفلوس رجعت إزاي');
  let paid = 0;
  withLock_(() => {
    const s = sh_(SH.ORDERS);
    const n = s.getLastRow() - 1;
    if (n < 1) throw new Error('الأوردر مش موجود');
    const i = s.getRange(2, OC.NO, n, 1).getValues().findIndex(r => Number(r[0]) === Number(no));
    if (i < 0) throw new Error('الأوردر مش موجود');
    if (String(s.getRange(i + 2, OC.STATUS).getValue()) !== STATUS.CANCEL) throw new Error('الأوردر ده مش ملغي');
    paid = Number(s.getRange(i + 2, OC.PAID).getValue()) || 0;
    if (paid <= 0) throw new Error('العميلة مكانتش دافعة حاجة في الأوردر ده');
    ensureRefundCol_(s);
    const c = s.getRange(i + 2, OC.REFUNDED);
    if (String(c.getValue()).trim()) throw new Error('الفلوس دي متسجل إنها اترجعت قبل كده');
    c.setValue(paid + ' ج · ' + method + ' · ' + Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm'));
    const tot = s.getRange(i + 2, OC.TOTAL).getValue();
    logChange_(no, actor_(), 'الفلوس اترجعت', paid + ' ج (' + method + ')', tot, tot);
  });
  sendTelegram_('💸 فلوس أوردر #' + no + ' الملغي اترجعت للعميلة: ' + paid + ' ج (' + method + ')');
  return adminData_();
}

function handleEdit(e) {
  if (!e || !e.range) return;
  const r = e.range, s = r.getSheet();
  if (s.getName() !== SH.ORDERS || r.getColumn() !== OC.STATUS || r.getRow() < 2) return;
  if (r.getNumRows() !== 1 || r.getNumColumns() !== 1) return;
  const oldV = e.oldValue, newV = e.value;
  if (newV === STATUS.DONE && oldV !== STATUS.DONE) setDelivered_(s, r.getRow(), new Date());
  if (oldV === STATUS.CANCEL && newV !== STATUS.CANCEL) {
    r.setValue(STATUS.CANCEL);
    SpreadsheetApp.getActive().toast('الأوردر الملغي ما ينفعش يرجع. اعمل أوردر جديد.');
    return;
  }
  const tot = s.getRange(r.getRow(), OC.TOTAL).getValue();
  if (newV === STATUS.CANCEL && oldV !== STATUS.CANCEL) {
    const no = s.getRange(r.getRow(), OC.NO).getValue();
    withLock_(() => cancelOrderStock_(no, 'من الشيت'));
    const why = cancelReasonFromSheet_(s, r.getRow());
    logChange_(no, 'من الشيت', 'إلغاء', why, tot, tot);
    sendTelegram_('❌ أوردر #' + no + ' اتلغى والكميات رجعت المخزون' + '\n📝 السبب: ' + why);
    SpreadsheetApp.getActive().toast('اتلغى أوردر #' + no + ' والكميات رجعت');
  } else if (newV !== oldV && Object.values(STATUS).indexOf(newV) > -1) {
    logChange_(s.getRange(r.getRow(), OC.NO).getValue(), 'من الشيت', 'تغيير حالة', (oldV || '') + ' ← ' + newV, tot, tot);
  }
}

/* ============================ الملخص اليومي ============================ */

function dailySummary() {
  const products = readProducts_().filter(p => p.on);
  const low = products.filter(p => p.qty <= p.min);
  const tz = d => Utilities.formatDate(d, TZ, 'yyyy-MM-dd');
  const todayK = tz(new Date());
  const yK = tz(new Date(Date.now() - 86400000));
  const in2K = tz(new Date(Date.now() + 2 * 86400000));

  let count = 0, sales = 0;
  const o = sh_(SH.ORDERS), on = o.getLastRow() - 1;
  if (on > 0) o.getRange(2, 1, on, OC.STATUS).getValues().forEach(r => {
    if (dayKey_(r[OC.DATE - 1]) === yK && r[OC.STATUS - 1] !== STATUS.CANCEL) { count++; sales += Number(r[OC.TOTAL - 1]) || 0; }
  });

  const inStock = {};
  products.forEach(p => { if (p.qty > 0) inStock[p.code] = p; });
  const exp = {};
  const m = sh_(SH.MOVES), mn = m.getLastRow() - 1;
  if (mn > 0) m.getRange(2, 1, mn, MC.EXPIRY).getValues().forEach(r => {
    const k = dayKey_(r[MC.EXPIRY - 1]);
    if (r[3] === 'استلام' && k && k <= in2K && inStock[String(r[1])]) {
      const prev = exp[r[1]];
      if (!prev || k < prev) exp[r[1]] = k;
    }
  });

  const out = ['☀️ ملخص نملية · ' + todayK, '', '📊 امبارح: ' + count + ' أوردر · ' + sales + ' ج'];
  out.push('', low.length ? '⚠️ أصناف قربت تخلص:' : '✅ مفيش أصناف قربت تخلص');
  low.forEach(p => out.push('• ' + p.name + ': ' + p.qty + ' ' + p.unit + ' (الحد ' + p.min + ')'));
  const ek = Object.keys(exp);
  if (ek.length) {
    out.push('', '⏳ صلاحية قربت تخلص:');
    ek.forEach(c => out.push('• ' + inStock[c].name + ': ' + exp[c] + (exp[c] < todayK ? ' (خلصت!)' : '')));
  }
  const allOrders = readOrders_().filter(o => o.status !== STATUS.DONE && o.status !== STATUS.CANCEL);
  const todays = allOrders.filter(o => o.due && dayKey_(o.due) === todayK).sort((a, b) => sortKey_(a) - sortKey_(b));
  if (todays.length) {
    out.push('', '📅 حجوزات النهارده:');
    todays.forEach(o => out.push('• ' + fmtTime_(o.due) + ' · #' + o.no + ' · ' + o.area + ' · ' + o.items));
  }
  const pending = allOrders.filter(o => (o.due ? dayKey_(o.due) : dayKey_(o.date)) < todayK);
  if (pending.length) {
    out.push('', '❗ أوردرات قديمة لسه ما اتسلمتش:');
    pending.forEach(o => out.push('• #' + o.no + ' · ' + o.area + ' · ' + (o.due ? fmtDue_(o.due) : 'تاريخه ' + dayKey_(o.date))));
  }
  const byM = {};
  const pay = sh_(SH.PAYMENTS), pn = pay.getLastRow() - 1;
  if (pn > 0) pay.getRange(2, 1, pn, 4).getValues().forEach(r => {
    if (dayKey_(r[0]) === yK) byM[r[3]] = round2_((byM[r[3]] || 0) + (Number(r[2]) || 0));
  });
  const mk = Object.keys(byM);
  out.push('', mk.length ? '💰 تحصيل امبارح: ' + mk.map(k => k + ' ' + byM[k] + ' ج').join(' · ') : '💰 مفيش تحصيل امبارح');
  // الفلوس اللي اترجعت امبارح من أوردرات ملغية بتتطرح من التحصيل
  const rf = refundsOn_(yK);
  if (rf.length) {
    const got = round2_(mk.reduce((t, k) => t + byM[k], 0)), back = round2_(rf.reduce((t, x) => t + x.amount, 0));
    out.push('↩️ اترجع امبارح من أوردرات ملغية: ' + rf.map(x => '#' + x.no + ' ' + x.amount + ' ج (' + x.method + ')').join(' · '));
    out.push('💵 صافي التحصيل امبارح: ' + round2_(got - back) + ' ج');
  }
  const debts = readOrders_().filter(o => o.status === STATUS.DONE && o.balance > 0);
  if (debts.length) out.push('🧾 فلوس لسه على عملاء: ' + round2_(debts.reduce((t, o) => t + o.balance, 0)) + ' ج (' + debts.length + ' أوردر)');
  sendTelegram_(out.join('\n'));
}

/* ========================= تذكير مراجعة الأسعار ========================= */

function priceReview() {
  const list = readProducts_().filter(p => p.on);
  if (!list.length) return;
  const out = ['🏷️ مراجعة الأسعار · ' + fmtDue_(new Date()).split(' ').slice(0, 2).join(' '),
    'راجعوا أسعار السوق النهارده. لو سعر شرا أو بيع اتغير، عدّلوه من صفحة الأدمن (الأسعار أو الاستلام).', ''];
  const low = [];
  list.forEach(p => {
    const s = suggestPrice_(p.cost, p.margin);
    out.push('• ' + p.name + ': بيع ' + p.price + ' ج' + (p.cost > 0 ? ' · شرا ' + p.cost + ' ج' : ''));
    if (p.cost > 0 && p.price < s) low.push('• ' + p.name + ': ' + p.price + ' ج، والمقترح ' + s + ' ج (ربح ' + p.margin + '%)');
  });
  if (low.length) out.push('', '⚠️ أسعار أقل من نسبة الربح:', ...low);
  sendTelegram_(out.join('\n'));
}

/* ====================== رد البوت على لينك InstaPay ====================== */

function pollTelegram() {
  const token = props_().getProperty('TG_TOKEN');
  if (!token) return;
  let chat = props_().getProperty('TG_CHAT');
  const offset = Number(props_().getProperty('TG_OFFSET')) || 0;
  let data;
  try {
    const res = UrlFetchApp.fetch('https://api.telegram.org/bot' + token + '/getUpdates?timeout=0' + (offset ? '&offset=' + offset : ''), { muteHttpExceptions: true });
    data = JSON.parse(res.getContentText());
  } catch (e) { return; }
  if (!data.ok || !data.result.length) return;
  let next = offset;
  data.result.forEach(u => {
    next = Math.max(next, u.update_id + 1);
    const m = u.message;
    if (!m || !m.chat) return;
    // الجروب بيتحول لـ supergroup لما حد يتعمل أدمن، والـ id بيتغير
    if (m.migrate_to_chat_id && String(m.chat.id) === String(chat)) chat = String(m.migrate_to_chat_id);
    if (m.migrate_from_chat_id && String(m.migrate_from_chat_id) === String(chat)) chat = String(m.chat.id);
    if (chat !== props_().getProperty('TG_CHAT')) props_().setProperty('TG_CHAT', chat);
    // لو الجروب اتحول supergroup والرقم القديم لسه متسجل، خد الرقم الجديد
    if (m.chat.type === 'supergroup' && !String(chat).startsWith('-100') && String(m.chat.id) !== String(chat)) {
      chat = String(m.chat.id);
      props_().setProperty('TG_CHAT', chat);
    }
    if (m.chat.type === 'group' || m.chat.type === 'supergroup') {
      props_().setProperty('TG_SEEN_CHAT', JSON.stringify({ id: m.chat.id, type: m.chat.type, title: m.chat.title || '' }));
    }
    if (!m.text || (m.from && m.from.is_bot)) return;
    const allowed = ['private', 'group', 'supergroup'].indexOf(m.chat.type) > -1;
    if (allowed && isInstaAsk_(m.text)) sendTelegramTo_(m.chat.id, INSTAPAY_REPLY, m.message_id);
  });
  props_().setProperty('TG_OFFSET', String(next));
}

function isInstaAsk_(text) {
  const t = String(text).toLowerCase().replace(/[أإآ]/g, 'ا');
  if (/جرام|gram/.test(t)) return false;
  return INSTAPAY_WORDS.some(w => t.indexOf(w) > -1);
}

function sendTelegramTo_(chatId, text, replyTo) {
  const token = props_().getProperty('TG_TOKEN');
  if (!token) return false;
  const body = { chat_id: chatId, text: text };
  if (replyTo) body.reply_to_message_id = replyTo;
  try {
    const res = UrlFetchApp.fetch('https://api.telegram.org/bot' + token + '/sendMessage', {
      method: 'post', contentType: 'application/json', payload: JSON.stringify(body), muteHttpExceptions: true
    });
    return res.getResponseCode() === 200;
  } catch (e) {
    return false;
  }
}

/* ============================== أدوات ============================== */

function props_() { return PropertiesService.getScriptProperties(); }

function sh_(name) {
  const s = SpreadsheetApp.getActive().getSheetByName(name);
  if (!s) throw new Error('شيت "' + name + '" مش موجود. شغّل "تجهيز الشيت" من قايمة نملية.');
  return s;
}

function safe_(v) { return (typeof v === 'string' && /^[=+\-@]/.test(v)) ? "'" + v : v; }
function clean_(v, max) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max || 100); }
function today_() { return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'); }
function dayKey_(d) { return d instanceof Date ? Utilities.formatDate(d, TZ, 'yyyy-MM-dd') : ''; }
function round2_(n) { return Math.round(n * 100) / 100; }
function suggestPrice_(cost, margin) { return Math.ceil(cost * (1 + margin / 100) / 5) * 5; }

function fmtTime_(d) {
  const h = Number(Utilities.formatDate(d, TZ, 'H'));
  return ((h % 12) || 12) + ':' + Utilities.formatDate(d, TZ, 'mm') + (h < 12 ? ' ص' : ' م');
}

function fmtDue_(d) {
  const days = ['الاتنين', 'التلات', 'الأربع', 'الخميس', 'الجمعة', 'السبت', 'الحد'];
  return days[Number(Utilities.formatDate(d, TZ, 'u')) - 1] + ' ' + Utilities.formatDate(d, TZ, 'dd/MM') + ' ' + fmtTime_(d);
}

function payStatus_(paid, total) { return paid >= total ? PAY.FULL : paid > 0 ? PAY.PART : PAY.NONE; }

function balanceOf_(r) {
  const total = Number(r[OC.TOTAL - 1]) || 0;
  const b = r[OC.BALANCE - 1];
  return b === '' || b == null ? round2_(total - (Number(r[OC.PAID - 1]) || 0)) : Number(b) || 0;
}

function payLine_(method, paid, total) {
  if (paid >= total) return '💳 مدفوع كامل (' + method + ')';
  if (paid > 0) return '💳 عربون ' + paid + ' ج (' + method + ') · الباقي ' + round2_(total - paid) + ' ج يتحصّل عند الاستلام';
  return '💵 كاش عند الاستلام · يتحصّل ' + total + ' ج';
}

function recordPayment_(row, cur, amount, method, ref, by, note) {
  const total = Number(cur[OC.TOTAL - 1]) || 0;
  const paid = round2_((Number(cur[OC.PAID - 1]) || 0) + amount);
  const old = String(cur[OC.PAY_METHOD - 1] || '');
  const methods = old && old !== 'كاش عند الاستلام' ? old.split(' + ') : [];
  if (methods.indexOf(method) < 0) methods.push(method);
  sh_(SH.ORDERS).getRange(row, OC.PAY_METHOD, 1, 4).setValues([[methods.join(' + '), paid, round2_(total - paid), payStatus_(paid, total)]]);
  sh_(SH.PAYMENTS).appendRow([new Date(), Number(cur[OC.NO - 1]), amount, method, safe_(ref || ''), safe_(by || ''), note || '']);
  return round2_(total - paid);
}

function parseDate_(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12) : null;
}

function withLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return fn(); } finally { lock.releaseLock(); }
}

function nextNumber_(key, start) {
  const p = props_();
  const n = (Number(p.getProperty(key)) || start) + 1;
  p.setProperty(key, String(n));
  return n;
}

function checkStaff_(pin) {
  const want = props_().getProperty('STAFF_PIN');
  if (!want) throw new Error('NO_PIN: لسه الرقم السري ما اتضبطش. من الشيت: قايمة نملية ثم ضبط الأرقام السرية');
  guardPin_('staff', pin, want);
}

function checkAdmin_(pin) {
  const want = props_().getProperty('ADMIN_PIN');
  if (!want) throw new Error('NO_PIN: لسه الرقم السري ما اتضبطش. من الشيت: قايمة نملية ثم ضبط الأرقام السرية');
  guardPin_('admin', pin, want);
}

function guardPin_(kind, pin, want) {
  const cache = CacheService.getScriptCache();
  const fails = k => Number(cache.get('fail_' + k)) || 0;
  ACTOR = '';
  const own = !!want && String(pin || '') === String(want);
  // رقم الأدمن بيفتح كل الصفحات، فأي محاولة غلط في أي صفحة بتتحسب على قفله، والقفل بيرد نفس الرد على الصح والغلط
  if (fails(kind) >= 5 || (!own && fails('admin') >= 5)) throw new Error('LOCKED');
  const who = teamOf_(pin);
  if (!who && !own) {
    (kind === 'admin' ? ['admin'] : [kind, 'admin']).forEach(k => cache.put('fail_' + k, String(fails(k) + 1), 600));
    throw new Error('BAD_PIN');
  }
  ACTOR = who;
}

function readProducts_() {
  const s = sh_(SH.PRODUCTS);
  const n = s.getLastRow() - 1;
  if (n < 1) return [];
  return s.getRange(2, 1, n, HEADERS[SH.PRODUCTS].length).getValues().map((r, i) => ({
    row: i + 2,
    code: String(r[0]).trim(),
    name: String(r[1]),
    cat: String(r[2]),
    unit: String(r[3]),
    cost: Number(r[4]) || 0,
    margin: Number(r[5]) || 0,
    price: Number(r[6]) || 0,
    qty: Number(r[7]) || 0,
    min: Number(r[8]) || 0,
    on: r[9] === true
  })).filter(p => p.code);
}

function publicProducts_(all) {
  return all.filter(p => p.on).map(p => ({ code: p.code, name: p.name, cat: p.cat, unit: p.unit, price: p.price, qty: p.qty }));
}

function findProduct_(code) {
  const p = readProducts_().find(x => x.code === String(code));
  if (!p) throw new Error('الصنف مش موجود');
  return p;
}

function appendProduct_(row) {
  const s = sh_(SH.PRODUCTS);
  const r = s.getLastRow() + 1;
  s.getRange(r, 1, 1, row.length).setValues([row]);
  s.getRange(r, PC.ON).insertCheckboxes().setValue(row[PC.ON - 1] === true);
}

function setQty_(p, qty) {
  qty = round2_(qty);
  const s = sh_(SH.PRODUCTS);
  s.getRange(p.row, PC.QTY).setValue(qty);
  s.getRange(p.row, PC.UPDATED).setValue(new Date());
  p.qty = qty;
}

function changePrice_(p, price, reason) {
  const s = sh_(SH.PRODUCTS);
  s.getRange(p.row, PC.PRICE).setValue(price);
  s.getRange(p.row, PC.UPDATED).setValue(new Date());
  logPrice_(p, p.price, price, reason, actor_());
  p.price = price;
}

function addMove_(p, type, qty, unitPrice, ref, note, by, expiry) {
  sh_(SH.MOVES).appendRow([new Date(), p.code, p.name, type, qty, unitPrice, p.qty,
    safe_(ref || ''), safe_(note || ''), safe_(by || ''), expiry || '']);
}

function logPrice_(p, oldP, newP, reason, by) {
  sh_(SH.PRICES).appendRow([new Date(), p.code, p.name, oldP, newP, reason, by || '']);
}

// عمود "سبب الإلغاء" (رقم 22) بيتعمل أول مرة يتلغى فيها أوردر
function ensureCancelCol_(s) {
  if (s.getMaxColumns() < OC.CANCEL_REASON) s.insertColumnsAfter(s.getMaxColumns(), OC.CANCEL_REASON - s.getMaxColumns());
  const h = s.getRange(1, OC.CANCEL_REASON);
  if (!String(h.getValue()).trim()) h.setValue('سبب الإلغاء').setFontWeight('bold').setBackground('#F7E1DE').setFontColor('#4A2335');
}

// الأعمدة من 22 لـ 26 في شيت الأوردرات بعناوينها
function ensureOrderCols_(s) {
  if (s.getMaxColumns() < OC.DREG) s.insertColumnsAfter(s.getMaxColumns(), OC.DREG - s.getMaxColumns());
  Object.keys(EXTRA_ORDER_COLS).forEach(c => {
    const h = s.getRange(1, Number(c));
    if (!String(h.getValue()).trim()) h.setValue(EXTRA_ORDER_COLS[c]).setFontWeight('bold').setBackground('#F7E1DE').setFontColor('#4A2335');
    else return;
    if (Number(c) >= OC.REG && s.getMaxRows() > 1) s.getRange(2, Number(c), s.getMaxRows() - 1, 1).setNumberFormat('dd/MM/yyyy hh:mm AM/PM');
  });
}

/* ---------- تاريخ الأوردر وتاريخ التسليم ----------
   التاريخين دول بيتعدلوا. وقت التسجيل الفعلي (REG و DREG) السيرفر بس اللي بيكتبه، علشان يبان لو أوردر اتسجل متأخر */
const MAX_BACK_DAYS = 60;
function minute_(x) { return Math.floor(Number(x) / 60000) * 60000; }
function otherDay_(a, b) { return !!a && !!b && dayKey_(a) !== dayKey_(b); }

function orderWhen_(v, reg) {
  const t = Number(v);
  if (!(t > 0)) throw new Error('تاريخ الأوردر مش مظبوط');
  if (t > reg.getTime()) throw new Error('تاريخ الأوردر ما ينفعش يكون بعد وقت تسجيله (' + fmtDue_(reg) + ')');
  if (t < reg.getTime() - MAX_BACK_DAYS * 86400000) throw new Error('تاريخ الأوردر قديم أوي. راجعه');
  return new Date(t);
}

function deliveredWhen_(v, date) {
  const t = Number(v);
  if (!(t > 0)) throw new Error('تاريخ التسليم مش مظبوط');
  if (t > Date.now()) throw new Error('تاريخ التسليم ما ينفعش يكون بعد دلوقتي');
  if (date instanceof Date && t < minute_(date.getTime())) throw new Error('تاريخ التسليم ما ينفعش يكون قبل تاريخ الأوردر (' + fmtDue_(date) + ')');
  return new Date(t);
}

function setDelivered_(s, row, when) {
  ensureOrderCols_(s);
  s.getRange(row, OC.DELIVERED).setValue(when);
  s.getRange(row, OC.DREG).setValue(new Date());
}

// d: {no, date, delivered, staff}. اللي مش مبعوت أو ما اتغيرش بيفضل زي ما هو
function editDates(pin, d) {
  const role = pinRole_(pin);
  d = d || {};
  const by = byOf_(role, d);
  withLock_(() => {
    const o = readOrders_().find(x => x.no === Number(d.no));
    if (!o) throw new Error('الأوردر مش موجود');
    if (o.status === STATUS.CANCEL) throw new Error('الأوردر ده اتلغى');
    const done = o.status === STATUS.DONE;
    if (done && role !== 'admin') throw new Error('الأوردر ده اتسلم خلاص. الأدمن بس يقدر يعدّل تواريخه');
    const old = o.date instanceof Date ? o.date : null, reg = o.reg || new Date();
    const changed = (v, was) => v != null && v !== '' && !(was && minute_(v) === minute_(was.getTime()));
    const newDate = changed(d.date, old) ? orderWhen_(d.date, reg) : null;
    if (d.delivered && !done) throw new Error('الأوردر لسه ما اتسلمش');
    const date = newDate || old;
    const newDel = changed(d.delivered, o.delivered) ? deliveredWhen_(d.delivered, date) : null;
    if (!newDate && !newDel) throw new Error('مفيش تغيير');
    if (newDate && !newDel && done && o.delivered) deliveredWhen_(o.delivered.getTime(), newDate);

    const s = sh_(SH.ORDERS), notes = [];
    ensureOrderCols_(s);
    if (newDate) {
      s.getRange(o.row, OC.REG).setValue(reg);
      s.getRange(o.row, OC.DATE).setValue(newDate);
      const is = sh_(SH.ITEMS);
      orderItems_(o.no).forEach(x => is.getRange(x.row, 2).setValue(newDate));
      // اتنقل لوقت أحدث: تنبيه التأخير يتحسب من الأول
      if (!o.due && old && newDate > old) s.getRange(o.row, OC.REMINDED).setValue('');
      notes.push('تاريخ الأوردر من ' + (old ? fmtDue_(old) : 'مش متسجل') + ' لـ ' + fmtDue_(newDate));
    }
    if (newDel) {
      s.getRange(o.row, OC.DREG).setValue(o.dreg || new Date());
      s.getRange(o.row, OC.DELIVERED).setValue(newDel);
      notes.push('تاريخ التسليم من ' + (o.delivered ? fmtDue_(o.delivered) : 'مش متسجل') + ' لـ ' + fmtDue_(newDel));
    }
    logChange_(o.no, by, 'تعديل تاريخ', notes.join('، '), o.total, o.total);
  });
  return viewFor_(role, d);
}

// شيت "سجل التعديلات": سطر لكل تغيير في أي أوردر
function logSheet_() {
  const ss = SpreadsheetApp.getActive();
  let s = ss.getSheetByName(SH.LOG);
  if (!s) {
    s = ss.insertSheet(SH.LOG);
    s.setRightToLeft(true);
    s.getRange(1, 1, 1, LOG_HEADERS.length).setValues([LOG_HEADERS]).setFontWeight('bold').setBackground('#F7E1DE').setFontColor('#4A2335');
    s.setFrozenRows(1);
  }
  return s;
}

function logChange_(no, by, type, details, before, after) {
  logSheet_().appendRow([new Date(), Number(no), safe_(by || ''), type, safe_(details || ''), before === '' || before == null ? '' : before, after === '' || after == null ? '' : after]);
}

// الفلوس اللي اترجعت في يوم معين (من عمود 23). المبلغ من عمود المدفوع، والطريقة والتاريخ من نص العمود
function refundsOn_(day) {
  const s = sh_(SH.ORDERS), n = s.getLastRow() - 1;
  if (n < 1 || s.getMaxColumns() < OC.REFUNDED) return [];
  const out = [];
  s.getRange(2, 1, n, OC.REFUNDED).getValues().forEach(r => {
    const v = String(r[OC.REFUNDED - 1] || ''), d = v.match(/(\d{4}-\d{2}-\d{2})/);
    if (!d || d[1] !== day) return;
    out.push({ no: Number(r[OC.NO - 1]), amount: Number(r[OC.PAID - 1]) || 0, method: (v.split(' · ')[1] || '').trim() });
  });
  return out;
}

// عمود "الفلوس اترجعت" (رقم 23) بيتعمل أول مرة تتسجل فيها فلوس راجعة
function ensureRefundCol_(s) {
  ensureCancelCol_(s);
  if (s.getMaxColumns() < OC.REFUNDED) s.insertColumnsAfter(s.getMaxColumns(), OC.REFUNDED - s.getMaxColumns());
  const h = s.getRange(1, OC.REFUNDED);
  if (!String(h.getValue()).trim()) h.setValue('الفلوس اترجعت').setFontWeight('bold').setBackground('#F7E1DE').setFontColor('#4A2335');
}

// لو الأوردر اتلغى من الشيت: ياخد السبب لو مكتوب في العمود، ولو مش مكتوب يسجل إنه من غير سبب
function cancelReasonFromSheet_(s, row) {
  ensureCancelCol_(s);
  const c = s.getRange(row, OC.CANCEL_REASON);
  let v = String(c.getValue() || '').trim();
  if (!v) { v = 'اتلغى من الشيت من غير سبب'; c.setValue(v + ' · ' + fmtDue_(new Date())); }
  return v;
}

function cancelOrderStock_(no, by) {
  const s = sh_(SH.ITEMS);
  const n = s.getLastRow() - 1;
  if (n < 1) return;
  const rows = s.getRange(2, 1, n, 7).getValues().filter(r => Number(r[0]) === Number(no));
  const all = readProducts_();
  rows.forEach(r => {
    const p = all.find(x => x.code === String(r[2]));
    if (!p) return;
    const q = Number(r[4]) || 0;
    setQty_(p, p.qty + q);
    addMove_(p, 'إلغاء أوردر', q, Number(r[5]) || 0, 'أوردر #' + no, '', by, '');
  });
}

function getMargins_() {
  const s = sh_(SH.SETTINGS);
  const n = s.getLastRow() - 1;
  const out = {};
  if (n > 0) s.getRange(2, 1, n, 2).getValues().forEach(r => {
    if (String(r[0]).trim()) out[String(r[0]).trim()] = Number(r[1]) || 0;
  });
  if (!Object.keys(out).length) DEFAULT_MARGINS.forEach(m => { out[m[0]] = m[1]; });
  return out;
}

// نفس المنطقة لو اتكتبت بهمزة أو من غيرها، أو ه بدل ة، أو ي بدل ى
function areaKey_(v) { return clean_(v, 60).replace(/[\u064B-\u0652\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').toLowerCase(); }

// المنطقة بتتكتب عادي. لو موجودة في شيت المناطق بتاخد اسمها ورسومها من هناك، ولو جديدة رسومها صفر
function pickArea_(text) {
  const name = clean_(text, 60), k = areaKey_(name);
  if (!/[^\d\s.,\-]/.test(name)) throw new Error('اكتب المنطقة');
  const a = readAreas_().find(x => areaKey_(x.name) === k);
  if (a) return a;
  const s = sh_(SH.AREAS), n = s.getLastRow() - 1;
  if (n > 0 && s.getRange(2, 1, n, 1).getValues().some(r => areaKey_(r[0]) === k)) throw new Error('المنطقة دي مقفولة للتوصيل دلوقتي');
  return { name, fee: 0 };
}

function readAreas_() {
  const s = sh_(SH.AREAS);
  const n = s.getLastRow() - 1;
  if (n < 1) return [];
  return s.getRange(2, 1, n, 3).getValues()
    .filter(r => String(r[0]).trim() && r[2] !== false)
    .map(r => ({ name: String(r[0]).trim(), fee: Number(r[1]) || 0 }));
}

// ملخص الأوردرات والفلوس لكل فترة، حسب يوم تسجيل الأوردر. الملغي مش داخل في الإجمالي ولا المحصّل
function summary_(all, range) {
  const t = today_();
  const ago = k => Utilities.formatDate(new Date(Date.now() - k * 86400000), TZ, 'yyyy-MM-dd');
  const y = ago(1), w = ago(6), m = t.slice(0, 7);
  const periods = range ? { range: k => !!k && k >= range[0] && k <= range[1] } : { today: k => k === t, yesterday: k => k === y, week: k => k >= w && k <= t, month: k => k.slice(0, 7) === m, all: () => true };
  const byOrder = {};
  const pay = sh_(SH.PAYMENTS), pn = pay.getLastRow() - 1;
  if (pn > 0) pay.getRange(2, 1, pn, 4).getValues().forEach(r => {
    const no = Number(r[1]), a = Number(r[2]) || 0, mt = String(r[3] || '').trim() || 'مش محدد';
    if (!no || !a) return;
    const o = byOrder[no] = byOrder[no] || {};
    o[mt] = (o[mt] || 0) + a;
  });
  const out = {};
  Object.keys(periods).forEach(p => {
    const s = { count: 0, value: 0, open: 0, openValue: 0, done: 0, doneValue: 0, cancelled: 0, cancelledValue: 0, collected: 0, due: 0, dueOpen: 0, dueDone: 0, refund: 0, refunded: 0, methods: {}, ship: 0, shipPaid: 0, shipDue: 0, shipMethods: {} };
    all.forEach(o => {
      if (!periods[p](dayKey_(o.date))) return;
      // التوصيل اللي رايح للمندوب مش مبيعات
      const ship = shipOf_(o), value = o.total - ship.price;
      s.shipPaid += ship.paid;
      o.extras.forEach(x => { if (x.ship && x.out) s.shipMethods[x.outMethod] = (s.shipMethods[x.outMethod] || 0) + x.out; });
      if (o.status === STATUS.CANCEL) { s.cancelled++; s.cancelledValue += value; if (o.refunded) s.refunded += o.paid; else s.refund += o.paid; return; }
      const bal = Math.max(0, o.balance);
      s.ship += ship.price; s.shipDue += ship.due;
      s.count++; s.value += value; s.collected += o.paid; s.due += bal;
      if (o.status === STATUS.DONE) { s.done++; s.doneValue += value; s.dueDone += bal; }
      else { s.open++; s.openValue += value; s.dueOpen += bal; }
      const pm = byOrder[o.no] || {};
      let known = 0;
      Object.keys(pm).forEach(k => { s.methods[k] = (s.methods[k] || 0) + pm[k]; known += pm[k]; });
      if (o.paid - known > 0.009) s.methods['مش محدد'] = (s.methods['مش محدد'] || 0) + (o.paid - known);
    });
    Object.keys(s).forEach(k => { if (typeof s[k] === 'number') s[k] = round2_(s[k]); });
    [s.methods, s.shipMethods].forEach(m => Object.keys(m).forEach(k => { m[k] = round2_(m[k]); }));
    out[p] = s;
  });
  return out;
}

/* ========================= سجل التعديلات (الأدمن) ========================= */

function readLog_() {
  const s = SpreadsheetApp.getActive().getSheetByName(SH.LOG);
  if (!s || s.getLastRow() < 2) return [];
  return s.getRange(2, 1, s.getLastRow() - 1, LOG_HEADERS.length).getValues()
    .map(r => ({ date: r[0], no: Number(r[1]), by: String(r[2] || ''), type: String(r[3] || ''), details: String(r[4] || ''), before: r[5], after: r[6] }))
    .filter(x => x.no);
}

function logView_(x) {
  return { no: x.no, time: x.date instanceof Date ? fmtDue_(x.date) : '', by: x.by, type: x.type, details: x.details, before: x.before === '' ? '' : Number(x.before), after: x.after === '' ? '' : Number(x.after) };
}

function orderHistory(pin, no) {
  checkAdmin_(pin);
  return readLog_().filter(x => x.no === Number(no)).map(logView_);
}

// بيتحسب مرة واحدة لكل طلب من الأدمن: الأوردرات اللي اتعدلت، والبنود، وأسعار الشرا
function adminCtx_(log) {
  const edited = {}, items = {}, cost = {};
  log.forEach(x => { if (x.type === 'تعديل أصناف' || x.type === 'خصم') edited[x.no] = true; });
  const s = sh_(SH.ITEMS), n = s.getLastRow() - 1;
  if (n > 0) s.getRange(2, 1, n, 7).getValues().forEach(r => { const k = Number(r[0]); (items[k] = items[k] || []).push({ code: String(r[2]), qty: Number(r[4]) || 0, price: Number(r[5]) || 0 }); });
  readProducts_().forEach(p => { cost[p.code] = p.cost; });
  return { edited, items, cost };
}

// الأوردر في الأدمن: زي orderView_ وكمان اتعدّل ولا لأ، والربح بعد الخصم (null لو فيه صنف من غير سعر شرا)
function adminView_(o, ctx) {
  const v = orderView_(o);
  v.edited = !!ctx.edited[o.no];
  const its = ctx.items[o.no] || [];
  v.profit = its.length && its.every(x => ctx.cost[x.code] > 0) ? round2_(its.reduce((t, x) => t + x.qty * (x.price - ctx.cost[x.code]), 0) - o.discount) : null;
  return v;
}

function adminData_() {
  const products = readProducts_();
  const t = today_();
  let todayCount = 0, todaySales = 0;
  const orders = [], cancelled = [];
  const all = readOrders_();
  const log = readLog_(), ctx = adminCtx_(log);
  all.forEach(o => {
    const isToday = dayKey_(o.date) === t;
    if (o.status === STATUS.CANCEL) { cancelled.push(adminView_(o, ctx)); return; }
    if (isToday && o.status !== STATUS.CANCEL) { todayCount++; todaySales = round2_(todaySales + o.total - shipOf_(o).price); }
    if (isToday || dayKey_(o.reg) === t || dayKey_(o.dreg) === t || (o.status !== STATUS.DONE && o.status !== STATUS.CANCEL) || (o.due && dayKey_(o.due) === t) || (o.status === STATUS.DONE && (o.balance !== 0 || o.extras.some(x => x.ship && x.out === null)))) orders.push(adminView_(o, ctx));
  });
  const weekAgo = Utilities.formatDate(new Date(Date.now() - 6 * 86400000), TZ, 'yyyy-MM-dd');
  orders.reverse(); cancelled.reverse();
  return {
    products: products.map(p => ({ code: p.code, name: p.name, cat: p.cat, unit: p.unit, cost: p.cost, margin: p.margin, price: p.price, qty: p.qty, min: p.min, on: p.on })),
    margins: getMargins_(),
    materials: readMaterials_().map(m => ({ code: m.code, name: m.name, type: m.type, unit: m.unit, qty: m.qty, price: m.price, delivery: m.delivery, waste: m.waste, ucost: m.ucost, stock: m.stock, min: m.min, group: m.group, link: m.link })),
    costing: readCosting_(),
    statuses: Object.values(STATUS),
    expTypes: EXP_TYPES,
    stats: { todayCount, todaySales, low: products.filter(p => p.on && p.qty <= p.min).length },
    orders: orders.slice(0, 60),
    cancelled: cancelled.slice(0, 60),
    cancelReasons: CANCEL_REASONS,
    summary: summary_(all),
    history: log.filter(x => dayKey_(x.date) >= weekAgo).reverse().slice(0, 200).map(logView_)
  };
}

/* ===================== الخامات وحسبة التكلفة والتغليف ===================== */

function ensureSheet_(name, headers) {
  const ss = SpreadsheetApp.getActive();
  let s = ss.getSheetByName(name);
  if (!s) {
    s = ss.insertSheet(name);
    s.setRightToLeft(true);
    s.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold').setBackground('#F7E1DE').setFontColor('#4A2335');
    s.setFrozenRows(1);
    s.getRange('A:A').setNumberFormat('@');
  }
  addHeaders_(s, headers);
  return s;
}

// الشيتات القديمة: العناوين اللي اتزودت بعد ما الشيت اتعمل بتتكتب في آخرها
function addHeaders_(s, headers) {
  if (s.getMaxColumns() < headers.length) s.insertColumnsAfter(s.getMaxColumns(), headers.length - s.getMaxColumns());
  const have = s.getRange(1, 1, 1, headers.length).getValues()[0];
  headers.forEach((h, i) => {
    if (!String(have[i]).trim()) s.getRange(1, i + 1).setValue(h).setFontWeight('bold').setBackground('#F7E1DE').setFontColor('#4A2335');
  });
}

// تكلفة الوحدة واصلة: (الكمية × السعر + التوصيل) ÷ الكمية، وبعدين ÷ (1 − التلف)
function matUnitCost_(qty, price, delivery, waste) {
  return round2_((qty * price + (Number(delivery) || 0)) / qty / (1 - (Number(waste) || 0) / 100));
}

function readMaterials_() {
  const s = SpreadsheetApp.getActive().getSheetByName(SH_MATS);
  if (!s) return [];
  const n = s.getLastRow() - 1;
  if (n < 1) return [];
  if (s.getMaxColumns() < MAT_HEADERS.length) s.insertColumnsAfter(s.getMaxColumns(), MAT_HEADERS.length - s.getMaxColumns());
  return s.getRange(2, 1, n, MAT_HEADERS.length).getValues().map((r, i) => ({
    row: i + 2,
    code: String(r[0]).trim(),
    name: String(r[1]),
    type: String(r[2]),
    unit: String(r[3]),
    qty: Number(r[4]) || 0,
    price: Number(r[5]) || 0,
    delivery: Number(r[6]) || 0,
    waste: Number(r[7]) || 0,
    ucost: Number(r[8]) || 0,
    stock: Number(r[9]) || 0,
    min: Number(r[10]) || 0,
    group: String(r[12]).trim(),
    link: String(r[2]) === MAT_TYPE.PACK ? (String(r[13]).trim() || PACK_GENERAL) : ''
  })).filter(m => m.code);
}

// {كود الصنف: [{type, mat, name, qty, unit, amount}]}. amount = تكلفة السطر وقت آخر حساب، وللمصروف هو المبلغ
function readCosting_() {
  const s = SpreadsheetApp.getActive().getSheetByName(SH_COSTING);
  const out = {};
  if (!s) return out;
  const n = s.getLastRow() - 1;
  if (n < 1) return out;
  s.getRange(2, 1, n, Math.min(COST_HEADERS.length, s.getMaxColumns())).getValues().forEach(r => {
    const code = String(r[0]).trim();
    if (!code) return;
    (out[code] = out[code] || []).push({ type: String(r[2]), mat: String(r[3]).trim(), name: String(r[4]), qty: Number(r[5]) || 0, unit: String(r[6]), amount: Number(r[7]) || 0, fixed: String(r[8] || '').trim() });
  });
  return out;
}

// بيتحقق من السطور ويحسب التكلفة من أسعار الخامات الحالية
function costOf_(lines, mats) {
  const byCode = {};
  mats.forEach(m => { byCode[m.code] = m; });
  let total = 0;
  const out = (lines || []).map(l => {
    const type = String(l.type || '');
    if (type === LINE_TYPE.EXP) {
      const name = clean_(l.name, 60), amount = Number(l.amount);
      if (!name) throw new Error('اكتب اسم المصروف');
      if (!(amount >= 0) || !isFinite(amount)) throw new Error('مبلغ المصروف "' + name + '" لازم يكون رقم موجب');
      const fixed = String(l.fixed || '').trim();
      if (fixed && EXP_TYPES.indexOf(fixed) < 0) throw new Error('نوع المصروف "' + name + '" مش معروف');
      total += amount;
      return { type, mat: '', name, qty: '', unit: '', amount: round2_(amount), fixed };
    }
    if (type !== LINE_TYPE.RAW && type !== LINE_TYPE.PACK) throw new Error('نوع السطر مش معروف');
    const m = byCode[String(l.mat || '')];
    if (!m) throw new Error('الخامة مش موجودة');
    if (m.type !== type) throw new Error('"' + m.name + '" ' + (type === LINE_TYPE.RAW ? 'مش خامة' : 'مش تغليف'));
    const qty = Number(l.qty);
    if (!(qty > 0) || !isFinite(qty)) throw new Error('اكتب الكمية لـ "' + m.name + '"');
    total += qty * m.ucost;
    return { type, mat: m.code, name: m.name, qty, unit: m.unit, amount: round2_(qty * m.ucost) };
  });
  return { cost: round2_(total), lines: out };
}

// بيكتب سطور صنف واحد مكان القديمة (سطور فاضية = الصنف ملوش حسبة)
function writeCosting_(code, pname, lines) {
  const s = ensureSheet_(SH_COSTING, COST_HEADERS);
  const n = s.getLastRow() - 1;
  const keep = n > 0 ? s.getRange(2, 1, n, COST_HEADERS.length).getValues().filter(r => String(r[0]).trim() && String(r[0]).trim() !== code) : [];
  const rows = keep.concat(lines.map(l => [code, safe_(pname), l.type, l.mat, safe_(l.name), l.qty, l.unit, l.amount, l.fixed || '']));
  if (n > 0) s.getRange(2, 1, n, COST_HEADERS.length).clearContent();
  if (rows.length) s.getRange(2, 1, rows.length, COST_HEADERS.length).setValues(rows);
}

// أسامي الأصناف اللي فيها الخامة دي
function usedBy_(matCode, costing, products) {
  costing = costing || readCosting_();
  products = products || readProducts_();
  return Object.keys(costing).filter(c => costing[c].some(l => l.mat === matCode))
    .map(c => (products.find(p => p.code === c) || { name: c }).name);
}

// بيعيد حساب تكلفة الأصناف اللي فيها الخامات دي ويكتبها في سعر الشرا. سعر البيع ما بيتغيرش
function recost_(matCodes) {
  const costing = readCosting_(), mats = readMaterials_(), products = readProducts_();
  const out = [];
  Object.keys(costing).forEach(code => {
    if (!costing[code].some(l => matCodes.indexOf(l.mat) > -1)) return;
    const p = products.find(x => x.code === code);
    if (!p) return;
    const c = costOf_(costing[code], mats);
    writeCosting_(code, p.name, c.lines);
    if (c.cost !== p.cost) {
      const s = sh_(SH.PRODUCTS);
      s.getRange(p.row, PC.COST).setValue(c.cost);
      s.getRange(p.row, PC.UPDATED).setValue(new Date());
    }
    out.push({ name: p.name, old: p.cost, cost: c.cost, price: p.price, sug: suggestPrice_(c.cost, p.margin) });
  });
  return out;
}

function recostLines_(list) {
  return list.filter(x => x.cost !== x.old).map(x => '• ' + x.name + ': تكلفة ' + x.cost + ' ج (كانت ' + x.old + ') · بيع ' + x.price + ' ج' + (x.price < x.sug ? ' ⚠️ أقل من المقترح ' + x.sug + ' ج' : ''));
}

const theUnit_ = u => (String(u).indexOf('ال') === 0 ? u : 'ال' + u);

// total: المدفوع في الشروة (الكمية × السعر + التوصيل). باقي الحركات: الكمية × تكلفة الواحدة
function pkMove_(m, type, qty, ref, total) {
  const link = m.link && m.link !== PACK_GENERAL ? (readProducts_().find(p => p.code === m.link) || { name: m.link }).name : PACK_GENERAL;
  ensureSheet_(SH_PKMOVES, PKM_HEADERS).appendRow([new Date(), m.code, safe_(m.name), type, round2_(qty), m.ucost, m.stock, safe_(ref || ''),
    round2_(total == null ? qty * m.ucost : total), safe_(m.group || ''), safe_(link)]);
}

// تنبيه التغليف: مرة واحدة لما الرصيد يوصل للحد أو أقل، وبيرجع يشتغل لما الرصيد يعلى فوق الحد.
// الأكواد اللي اتبعت لها تنبيه في Script Properties (PK_ALERTED). بيرجع سطور الرسالة
function pkAlerts_(list) {
  const p = props_();
  let sent;
  try { sent = JSON.parse(p.getProperty('PK_ALERTED') || '[]'); } catch (e) { sent = []; }
  const before = sent.join(','), out = [];
  list.forEach(m => {
    const i = sent.indexOf(m.code);
    const low = m.type === MAT_TYPE.PACK && m.min > 0 && m.stock <= m.min;
    if (low && i < 0) {
      sent.push(m.code);
      out.push('• ' + m.name + ': فاضل ' + m.stock + ' ' + m.unit + ' (الحد ' + m.min + ')' + (m.stock < 0 ? ' ⚠️ بالسالب' : ''));
    } else if (!low && i > -1) sent.splice(i, 1);
  });
  if (sent.join(',') !== before) p.setProperty('PK_ALERTED', JSON.stringify(sent));
  return out;
}

function sendPkAlerts_(lines) {
  if (lines.length) sendTelegram_('🔔 تغليف قرب يخلص\n' + lines.join('\n') + '\nسجّل شروة من 🫙 التغليف في صفحة الأدمن');
}

// عمود "تكلفة التغليف" في المنتجات: التغليف اللي في حسبة الصنف بكميته، زائد التغليف المربوط بيه ومش في حسبته (واحدة).
// للعرض بس: التغليف اللي في الحسبة داخل أصلًا في سعر الشرا، والمربوط بس مش داخل
function refreshPackCost_() {
  const s = sh_(SH.PRODUCTS), products = readProducts_();
  if (!products.length) return;
  if (s.getMaxColumns() < PC_PACK) s.insertColumnsAfter(s.getMaxColumns(), PC_PACK - s.getMaxColumns());
  const h = s.getRange(1, PC_PACK);
  if (String(h.getValue()).trim() !== PC_PACK_TITLE) h.setValue(PC_PACK_TITLE).setFontWeight('bold').setBackground('#F7E1DE').setFontColor('#4A2335');
  const costing = readCosting_(), mats = readMaterials_().filter(m => m.type === MAT_TYPE.PACK);
  const byCode = {};
  mats.forEach(m => { byCode[m.code] = m; });
  const val = {};
  products.forEach(p => {
    const inCost = {};
    let t = 0, any = false;
    (costing[p.code] || []).filter(l => l.type === LINE_TYPE.PACK && byCode[l.mat]).forEach(l => { t += l.qty * byCode[l.mat].ucost; inCost[l.mat] = 1; any = true; });
    mats.filter(m => m.link === p.code && !inCost[m.code]).forEach(m => { t += m.ucost; any = true; });
    val[p.row] = any ? round2_(t) : '';
  });
  const last = Math.max.apply(null, products.map(p => p.row));
  const col = s.getRange(2, PC_PACK, last - 1, 1).getValues().map((r, i) => [(i + 2) in val ? val[i + 2] : r[0]]);
  s.getRange(2, PC_PACK, last - 1, 1).setValues(col);
}

function packLink_(v) {
  const link = clean_(v, 20);
  if (!link || link === PACK_GENERAL) return PACK_GENERAL;
  if (!readProducts_().some(p => p.code === link)) throw new Error('الصنف المربوط مش موجود');
  return link;
}

function setMatStock_(m, stock) {
  m.stock = round2_(stock);
  const s = sh_(SH_MATS);
  s.getRange(m.row, MTC.STOCK).setValue(m.stock);
  s.getRange(m.row, MTC.UPDATED).setValue(new Date());
}

function findMat_(code) {
  const m = readMaterials_().find(x => x.code === String(code));
  if (!m) throw new Error('الخامة مش موجودة');
  return m;
}

// d: {code?, name, type, unit, qty, price, delivery, waste, min}
// خامة: الكمية والسعر والتوصيل والتلف بيحسبوا تكلفة الوحدة، وتعديلها = شروة جديدة.
// تغليف: أول مرة الكمية بتبقى الرصيد. التعديل بعد كده للاسم والوحدة والحد بس (الشروة من buyPackaging)
function saveMaterial(pin, d) {
  checkAdmin_(pin);
  d = d || {};
  const name = clean_(d.name, 60), unit = clean_(d.unit, 20) || 'كيلو';
  if (!name) throw new Error('اكتب اسم الخامة');
  if (d.type !== MAT_TYPE.RAW && d.type !== MAT_TYPE.PACK) throw new Error('اختار النوع: خامة ولا تغليف');
  const min = Number(d.min) >= 0 ? Number(d.min) : 0;
  const group = d.type === MAT_TYPE.PACK ? clean_(d.group, 40) : '';
  const link = d.type === MAT_TYPE.PACK ? packLink_(d.link) : '';
  const msg = [];
  let alert = [];
  withLock_(() => {
    const s = ensureSheet_(SH_MATS, MAT_HEADERS);
    const all = readMaterials_();
    const old = d.code ? all.find(m => m.code === String(d.code)) : null;
    if (d.code && !old) throw new Error('الخامة مش موجودة');
    if (all.some(m => m.name === name && (!old || m.code !== old.code))) throw new Error('فيه خامة بنفس الاسم');
    if (old && (old.unit !== unit || old.type !== d.type)) {
      const used = usedBy_(old.code);
      if (used.length) throw new Error('ما ينفعش تغير الوحدة أو النوع، الخامة داخلة في: ' + used.join('، '));
    }
    const editPack = old && d.type === MAT_TYPE.PACK;
    let qty = old ? old.qty : 0, price = old ? old.price : 0, delivery = old ? old.delivery : 0, waste = 0;
    if (!editPack) {
      qty = Number(d.qty); price = Number(d.price); delivery = Number(d.delivery) || 0; waste = d.type === MAT_TYPE.RAW ? Number(d.waste) || 0 : 0;
      if (!(qty > 0) || !isFinite(qty)) throw new Error('اكتب الكمية');
      if (!(price >= 0) || !isFinite(price)) throw new Error('اكتب السعر');
      if (delivery < 0 || !isFinite(delivery)) throw new Error('التوصيل لازم يكون رقم موجب');
      if (waste < 0 || waste >= 100) throw new Error('التلف لازم يكون من 0 لأقل من 100%');
    }
    const ucost = editPack ? old.ucost : matUnitCost_(qty, price, delivery, waste);
    const stock = old ? old.stock : (d.type === MAT_TYPE.PACK ? qty : 0);
    const row = [old ? old.code : '', safe_(name), d.type, safe_(unit), qty, price, delivery, waste, ucost, stock, d.type === MAT_TYPE.PACK ? min : '', new Date(), safe_(group), link];
    if (old) {
      s.getRange(old.row, 1, 1, row.length).setValues([row]);
      if (old.ucost !== ucost) {
        msg.push((d.type === MAT_TYPE.PACK ? '🫙 ' : '🥕 ') + name + ': ' + theUnit_(unit) + ' بقى ' + ucost + ' ج (كان ' + old.ucost + ')');
      }
      const lines = recostLines_(recost_([old.code]));
      if (lines.length) msg.push('الأصناف اللي اتأثرت:', ...lines);
    } else {
      let code;
      do { code = 'M' + String(nextNumber_('MAT_NO', 0)).padStart(3, '0'); } while (all.some(m => m.code === code));
      row[0] = code;
      s.appendRow(row);
      if (d.type === MAT_TYPE.PACK) pkMove_(findMat_(code), 'شروة', qty, 'أول شروة', qty * price + delivery);
    }
    if (d.type === MAT_TYPE.PACK) alert = pkAlerts_([findMat_(old ? old.code : row[0])]);
    refreshPackCost_();
  });
  if (msg.length) sendTelegram_(msg.join('\n'));
  sendPkAlerts_(alert);
  return adminData_();
}

function deleteMaterial(pin, code) {
  checkAdmin_(pin);
  withLock_(() => {
    const m = findMat_(code);
    const used = usedBy_(m.code);
    if (used.length) throw new Error('ما ينفعش تتمسح، داخلة في: ' + used.join('، '));
    if (m.type === MAT_TYPE.PACK && m.stock) { const st = m.stock; m.stock = 0; pkMove_(m, 'حذف', -st, ''); }
    sh_(SH_MATS).deleteRow(m.row);
    pkAlerts_([Object.assign({}, m, { min: 0 })]);
    refreshPackCost_();
  });
  return adminData_();
}

// شروة تغليف: الرصيد بيزيد، وتكلفة الواحدة بتبقى تكلفة الشروة دي
function buyPackaging(pin, d) {
  checkAdmin_(pin);
  d = d || {};
  const qty = Number(d.qty), price = Number(d.price), delivery = Number(d.delivery) || 0;
  if (!(qty > 0) || !isFinite(qty)) throw new Error('اكتب الكمية');
  if (!(price >= 0) || !isFinite(price)) throw new Error('اكتب السعر');
  if (delivery < 0 || !isFinite(delivery)) throw new Error('التوصيل لازم يكون رقم موجب');
  const msg = [];
  let alert = [];
  withLock_(() => {
    const m = findMat_(d.code);
    if (m.type !== MAT_TYPE.PACK) throw new Error('"' + m.name + '" مش تغليف');
    const ucost = matUnitCost_(qty, price, delivery, 0), oldU = m.ucost;
    sh_(SH_MATS).getRange(m.row, MTC.QTY, 1, 5).setValues([[qty, price, delivery, 0, ucost]]);
    m.ucost = ucost;
    setMatStock_(m, m.stock + qty);
    pkMove_(m, 'شروة', qty, '', qty * price + delivery);
    msg.push('🫙 شروة ' + m.name + ': ' + qty + ' ' + m.unit + ' · ' + theUnit_(m.unit) + ' ' + ucost + ' ج' + (oldU !== ucost ? ' (كان ' + oldU + ')' : '') + ' · الرصيد ' + m.stock);
    const lines = recostLines_(recost_([m.code]));
    if (lines.length) msg.push('الأصناف اللي اتأثرت:', ...lines);
    alert = pkAlerts_([m]);
    refreshPackCost_();
  });
  sendTelegram_(msg.join('\n'));
  sendPkAlerts_(alert);
  return adminData_();
}

function countPackaging(pin, d) {
  checkAdmin_(pin);
  d = d || {};
  const actual = Number(d.actual);
  if (!(actual >= 0) || !isFinite(actual) || String(d.actual) === '') throw new Error('اكتب العدد الموجود فعلًا');
  let alert = [];
  withLock_(() => {
    const m = findMat_(d.code);
    if (m.type !== MAT_TYPE.PACK) throw new Error('"' + m.name + '" مش تغليف');
    const diff = round2_(actual - m.stock);
    setMatStock_(m, actual);
    pkMove_(m, 'جرد', diff, '');
    alert = pkAlerts_([m]);
  });
  sendPkAlerts_(alert);
  return adminData_();
}

// بيخصم تغليف الصنف مع الاستلام ويرجع سطور للرسالة. alert بيتملى بسطور تنبيه "قرب يخلص" (مرة واحدة لكل تغليف)
function usePackaging_(p, qty, lines, alert) {
  const need = {};
  lines.filter(l => l.type === LINE_TYPE.PACK).forEach(l => { need[l.mat] = (need[l.mat] || 0) + l.qty * qty; });
  const mats = readMaterials_(), msg = [], used = [];
  Object.keys(need).forEach(code => {
    const m = mats.find(x => x.code === code);
    if (!m) return;
    setMatStock_(m, m.stock - need[code]);
    pkMove_(m, 'استهلاك', -need[code], p.name);
    msg.push('🫙 اتخصم ' + round2_(need[code]) + ' ' + m.unit + ' ' + m.name + ' (فاضل ' + m.stock + ')');
    if (m.stock < 0) msg.push('⚠️ ' + m.name + ' بالسالب (' + m.stock + ')، سجّل شروة');
    used.push(m);
  });
  if (alert) alert.push(...pkAlerts_(used));
  return msg;
}

// d: {code | new:{name, cat, unit, min}, lines:[{type, mat, name, qty, amount}], margin, price, cost?}
// cost بيتاخد بس لصنف جديد من غير سطور. صنف موجود من غير سطور: الحسبة بتتمسح والتكلفة بتفضل
function saveCosting(pin, d) {
  checkAdmin_(pin);
  d = d || {};
  const margin = Number(d.margin), price = Number(d.price);
  if (!(margin >= 0) || !isFinite(margin)) throw new Error('اكتب نسبة الربح');
  if (!(price > 0) || !isFinite(price)) throw new Error('اكتب سعر البيع');
  const msg = [];
  withLock_(() => {
    const c = costOf_(d.lines, readMaterials_());
    let p;
    if (d.new) {
      const name = clean_(d.new.name, 60);
      if (!name) throw new Error('اكتب اسم الصنف');
      if (!(d.new.cat in getMargins_())) throw new Error('اختار الفئة');
      const all = readProducts_();
      if (all.some(x => x.name === name)) throw new Error('فيه صنف بنفس الاسم');
      const cost = c.lines.length ? c.cost : Number(d.cost);
      if (!(cost > 0)) throw new Error('ضيف خامة أو اكتب سعر الشرا');
      let code;
      do { code = 'P' + String(nextNumber_('PRODUCT_NO', 0)).padStart(3, '0'); } while (all.some(x => x.code === code));
      const min = Number(d.new.min) >= 0 ? Number(d.new.min) : 0;
      appendProduct_([code, safe_(name), d.new.cat, safe_(clean_(d.new.unit, 20) || 'كيلو'), cost, margin, price, 0, min, true, new Date()]);
      logPrice_({ code, name }, '', price, 'صنف جديد', actor_());
      p = findProduct_(code);
      msg.push('🧮 صنف جديد ' + name + ': تكلفة ' + cost + ' ج · ربح ' + margin + '% · بيع ' + price + ' ج');
    } else {
      p = findProduct_(d.code);
      const s = sh_(SH.PRODUCTS);
      if (c.lines.length) s.getRange(p.row, PC.COST).setValue(c.cost);
      s.getRange(p.row, PC.MARGIN).setValue(margin);
      s.getRange(p.row, PC.UPDATED).setValue(new Date());
      const oldPrice = p.price;
      if (price !== p.price) changePrice_(p, price, 'حسبة التكلفة');
      msg.push(c.lines.length
        ? '🧮 حسبة ' + p.name + ': تكلفة ' + c.cost + ' ج · ربح ' + margin + '% · بيع ' + price + ' ج' + (oldPrice !== price ? ' (كان ' + oldPrice + ')' : '')
        : '🧮 اتشالت حسبة ' + p.name + '، وسعر الشرا فضل ' + p.cost + ' ج');
    }
    writeCosting_(p.code, p.name, c.lines);
    refreshPackCost_();
  });
  sendTelegram_(msg.join('\n'));
  return adminData_();
}

/* ================= المصروفات الثابتة ونتيجة الشهر (الأدمن) ================= */

// نصيب الوحدة من كل نوع مصروفات حسب الحسبة: {مرتبات: 5, كهربا: 2}
function fixedOf_(lines) {
  const out = {};
  (lines || []).forEach(l => { if (l.type === LINE_TYPE.EXP && l.fixed && l.amount) out[l.fixed] = round2_((out[l.fixed] || 0) + l.amount); });
  return out;
}
const fixedText_ = f => Object.keys(f).map(k => k + ':' + f[k]).join('، ');
function parseFixed_(s) {
  const out = {};
  String(s || '').split('،').forEach(x => { const [k, v] = x.split(':'); if (Number(v)) out[k.trim()] = Number(v); });
  return out;
}

// [تكلفة الوحدة, منها مصروفات ثابتة] بتتحفظ مع بند الأوردر
function costStamp_(p, costing) {
  return p.cost > 0 ? [p.cost, fixedText_(fixedOf_(costing[p.code]))] : ['', ''];
}

function ensureItemCols_() { addHeaders_(sh_(SH.ITEMS), HEADERS[SH.ITEMS].concat(ITEM_COST_COLS)); }

function checkMonth_(m) {
  m = String(m || '').trim();
  if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(m)) throw new Error('اختار الشهر صح');
  return m;
}
function addMonth_(m, k) {
  const t = Number(m.slice(0, 4)) * 12 + Number(m.slice(5)) - 1 + k;
  return Math.floor(t / 12) + '-' + String(t % 12 + 1).padStart(2, '0');
}
// الشيت ممكن يحول "2027-01" لتاريخ
const monthCell_ = v => (v instanceof Date ? dayKey_(v).slice(0, 7) : String(v || '').trim());

function expAmount_(v, what) {
  const n = round2_(Number(v));
  if (v === '' || v == null || !isFinite(n) || !(n > 0) || n > 10000000) throw new Error(what || 'اكتب المبلغ صح');
  return n;
}

// سطر لكل فترة: لما المبلغ يتعدل القديم بيتقفل ويتفتح سطر جديد بنفس الكود
function readExpenses_() {
  const s = SpreadsheetApp.getActive().getSheetByName(SH_EXP), n = s ? s.getLastRow() - 1 : 0;
  if (n < 1) return [];
  return s.getRange(2, 1, n, EXP_HEADERS.length).getValues().map((r, i) => ({
    row: i + 2, code: String(r[0]).trim(), name: String(r[1]), type: String(r[2]),
    varies: String(r[3]).trim() === '', amount: Number(r[3]) || 0, from: monthCell_(r[4]), to: monthCell_(r[5])
  })).filter(x => x.code);
}

function readExpMoves_() {
  const s = SpreadsheetApp.getActive().getSheetByName(SH_EXPM), n = s ? s.getLastRow() - 1 : 0;
  if (n < 1) return [];
  return s.getRange(2, 1, n, EXPM_HEADERS.length).getValues().map((r, i) => ({
    row: i + 2, id: String(r[0]).trim(), date: dayKey_(r[1]), month: monthCell_(r[2]), code: String(r[3]).trim(),
    kind: String(r[6]), amount: Number(r[7]) || 0, method: String(r[8]), note: String(r[9]), off: !!String(r[10]).trim()
  })).filter(x => x.id && !x.off);
}

function appendText_(name, headers, row) {
  const s = ensureSheet_(name, headers);
  const r = s.getLastRow() + 1;
  if (r > s.getMaxRows()) s.insertRowsAfter(s.getMaxRows(), 1);
  // الشهر والكود نص علشان الشيت ما يحولهمش لتاريخ
  headers.forEach((h, i) => { if (/شهر|الكود|رقم/.test(h) && h !== 'المبلغ الشهري') s.getRange(r, i + 1).setNumberFormat('@'); });
  s.getRange(r, 1, 1, row.length).setValues([row]);
}

// بنود الشهر: المطلوب والمدفوع والباقي لكل بند
function monthItems_(month) {
  const moves = readExpMoves_().filter(x => x.month === month), all = readExpenses_();
  return all.filter(x => x.from <= month && (!x.to || x.to >= month)).map(x => {
    const mine = moves.filter(v => v.code === x.code), bill = mine.filter(v => v.kind === EXP_MOVE.BILL).pop();
    const pays = mine.filter(v => v.kind === EXP_MOVE.PAY);
    const missing = x.varies && !bill, due = x.varies ? (bill ? bill.amount : 0) : x.amount;
    const paid = round2_(pays.reduce((t, v) => t + v.amount, 0));
    return { code: x.code, name: x.name, type: x.type, varies: x.varies, missing, due, paid, left: round2_(due - paid),
      last: all.some(v => v.code === x.code && v.from > x.from) ? '' : x.to, // آخر شهر ليه لو اتوقف
      pays: pays.map(v => ({ id: v.id, date: v.date, amount: v.amount, method: v.method, note: v.note })) };
  });
}

function monthItem_(month, code) {
  const it = monthItems_(month).find(x => x.code === String(code));
  if (!it) throw new Error('البند ده مش موجود في الشهر ده');
  return it;
}

function expensesView_(month) {
  const items = monthItems_(month);
  const sum = k => round2_(items.reduce((t, x) => t + x[k], 0));
  return { month, thisMonth: today_().slice(0, 7), types: EXP_TYPES, methods: PAY_METHODS, items,
    totals: { due: sum('due'), paid: sum('paid'), left: sum('left') }, result: monthResult_(month, items) };
}

// نتيجة الشهر: الأوردرات اللي اتسلمت حسب يوم تسجيلها، من غير التوصيل، والخصم متوزع على البنود
function monthResult_(month, items) {
  const costing = readCosting_(), prods = {}, done = {}, got = {}, noCost = {};
  readProducts_().forEach(p => { prods[p.code] = { cost: p.cost, fixed: fixedOf_(costing[p.code]) }; });
  const r = { orders: 0, openOrders: 0, units: 0, sales: 0, itemsProfit: 0, uncosted: 0, waste: 0, extras: 0, shipDiff: 0, shipDue: 0 };
  readOrders_().forEach(o => {
    if (dayKey_(o.date).slice(0, 7) !== month) return;
    const ship = shipOf_(o);
    // ملغي والمندوب خد فلوسه: خسارة كاملة
    if (o.status === STATUS.CANCEL) { r.shipDiff -= ship.paid; return; }
    if (o.status !== STATUS.DONE) { r.openOrders++; return; }
    r.orders++; r.extras += o.extra - ship.price; r.shipDiff += ship.diff; r.shipDue += ship.due;
    done[o.no] = o.sub > 0 ? 1 - o.discount / o.sub : 1;
  });
  readItems_().forEach(x => {
    if (!(x.no in done)) return;
    const net = x.qty * x.price * done[x.no], now = prods[x.code] || { cost: 0, fixed: {} };
    r.units += x.qty; r.sales += net;
    const cost = x.cost || now.cost, fixed = x.cost ? parseFixed_(x.fixed) : now.fixed;
    if (!(cost > 0)) { r.uncosted += net; noCost[x.name] = true; return; }
    r.itemsProfit += net - x.qty * cost;
    Object.keys(fixed).forEach(k => { got[k] = (got[k] || 0) + x.qty * fixed[k]; });
  });
  const m = sh_(SH.MOVES), mn = m.getLastRow() - 1;
  if (mn > 0) m.getRange(2, 1, mn, 6).getValues().forEach(v => {
    if (v[3] !== 'هالك' || dayKey_(v[0]).slice(0, 7) !== month) return;
    // نصيب المصروفات جوه تكلفة الهالك بيتشال، لأنه بيتخصم مع المصروفات نفسها
    const f = (prods[String(v[1])] || { fixed: {} }).fixed, share = Object.keys(f).reduce((t, k) => t + f[k], 0);
    r.waste += Math.abs(Number(v[4]) || 0) * Math.max(0, (Number(v[5]) || 0) - share);
  });
  r.types = EXP_TYPES.map(type => {
    const mine = items.filter(x => x.type === type), missing = mine.some(x => x.missing);
    const collected = round2_(got[type] || 0), actual = round2_(mine.reduce((t, x) => t + x.due, 0));
    // نوع مش متسجل أو فاتورته ناقصة: اللي اتجمع له مش مكسب زيادة
    const left = round2_(actual - collected);
    return { type, collected, actual, left: !mine.length || missing ? Math.max(0, left) : left, missing };
  }).filter(x => x.collected || x.actual || x.missing);
  ['units', 'sales', 'itemsProfit', 'uncosted', 'waste', 'extras', 'shipDiff', 'shipDue'].forEach(k => { r[k] = round2_(r[k]); });
  r.uncovered = round2_(r.types.reduce((t, x) => t + x.left, 0));
  r.net = round2_(r.itemsProfit - r.waste - r.uncovered + r.shipDiff);
  r.uncostedNames = Object.keys(noCost);
  r.complete = !r.uncostedNames.length && !r.types.some(x => x.missing);
  return r;
}

function getExpenses(pin, month) {
  checkAdmin_(pin);
  return expensesView_(checkMonth_(month));
}

// d: {code?, name, type, amount, varies}. الجديد بيبدأ من الشهر المعروض. تعديل المبلغ بيبدأ من الشهر الحالي
function saveExpense(pin, month, d) {
  checkAdmin_(pin);
  month = checkMonth_(month); d = d || {};
  const name = clean_(d.name, 60);
  if (!name) throw new Error('اكتب الاسم');
  withLock_(() => {
    const all = readExpenses_();
    const cur = all.filter(x => x.code === String(d.code || '')).sort((a, b) => (a.from < b.from ? -1 : 1)).pop();
    if (d.code && !cur) throw new Error('البند ده مش موجود');
    const type = cur ? cur.type : String(d.type || '');
    if (EXP_TYPES.indexOf(type) < 0) throw new Error('اختار النوع');
    const start = cur ? cur.from : month;
    if (all.some(x => x.code !== String(d.code || '') && x.name === name && x.type === type && (!x.to || (x.to >= x.from && x.to >= start)))) throw new Error('فيه بند تاني بنفس الاسم');
    const now = new Date();
    if (!cur) {
      const amount = d.varies ? '' : expAmount_(d.amount);
      appendText_(SH_EXP, EXP_HEADERS, ['E' + String(nextNumber_('EXPENSE_NO', 0)).padStart(3, '0'), safe_(name), type, amount, month, '', now]);
      return;
    }
    const s = sh_(SH_EXP), amount = cur.varies ? '' : expAmount_(d.amount);
    const eff = cur.from > today_().slice(0, 7) ? cur.from : today_().slice(0, 7);
    if (!cur.varies && amount !== cur.amount) {
      if (cur.to && cur.to < eff) throw new Error('البند ده متوقف');
      const paid = readExpMoves_().filter(x => x.code === cur.code && x.month >= eff && x.kind === EXP_MOVE.PAY);
      const by = {};
      paid.forEach(x => { by[x.month] = (by[x.month] || 0) + x.amount; });
      const most = Math.max(0, ...Object.values(by));
      if (amount < most) throw new Error('المبلغ أقل من اللي اتدفع (' + round2_(most) + ' ج)');
      if (cur.from === eff) s.getRange(cur.row, 4).setValue(amount);
      else {
        s.getRange(cur.row, 6).setNumberFormat('@').setValue(addMonth_(eff, -1));
        appendText_(SH_EXP, EXP_HEADERS, [cur.code, safe_(name), type, amount, eff, cur.to, now]);
      }
    }
    all.filter(x => x.code === cur.code).forEach(x => { s.getRange(x.row, 2).setValue(safe_(name)); s.getRange(x.row, 7).setValue(now); });
  });
  return expensesView_(month);
}

// last: آخر شهر البند يتحسب فيه (الشهر الحالي أو اللي قبله)
function stopExpense(pin, month, code, last) {
  checkAdmin_(pin);
  month = checkMonth_(month); last = checkMonth_(last);
  withLock_(() => {
    const cur = readExpenses_().filter(x => x.code === String(code)).sort((a, b) => (a.from < b.from ? -1 : 1)).pop();
    if (!cur) throw new Error('البند ده مش موجود');
    if (last < addMonth_(today_().slice(0, 7), -1)) throw new Error('الشهر ده فات، الإيقاف من الشهر الحالي');
    if (readExpMoves_().some(x => x.code === cur.code && x.month > last)) throw new Error('فيه دفعات أو فاتورة متسجلة بعد الشهر ده. الغيها الأول');
    sh_(SH_EXP).getRange(cur.row, 6).setNumberFormat('@').setValue(last);
  });
  return expensesView_(month);
}

function addExpMove_(month, it, kind, amount, method, note, date) {
  appendText_(SH_EXPM, EXPM_HEADERS, ['V' + String(nextNumber_('EXP_MOVE_NO', 0)).padStart(4, '0'), date || new Date(), month, it.code, safe_(it.name), it.type, kind, amount, method, safe_(clean_(note, 100)), '']);
}

function payExpenseRow_(month, it, d) {
  const amount = expAmount_(d.amount);
  if (PAY_METHODS.indexOf(d.method) < 0) throw new Error('اختار طريقة الدفع');
  const date = d.date ? parseDate_(d.date) : new Date();
  if (!date || (d.date && dayKey_(date) !== String(d.date)) || dayKey_(date) > today_()) throw new Error('اختار التاريخ صح');
  if (amount > it.left) throw new Error('المبلغ أكبر من الباقي (' + it.left + ' ج)');
  return () => addExpMove_(month, it, EXP_MOVE.PAY, amount, d.method, d.note, date);
}

// d: {code, amount, method, note, date}
function payExpense(pin, month, d) {
  checkAdmin_(pin);
  month = checkMonth_(month); d = d || {};
  withLock_(() => {
    const it = monthItem_(month, d.code);
    if (it.missing) throw new Error('اكتب الفاتورة الأول');
    payExpenseRow_(month, it, d)();
  });
  return expensesView_(month);
}

// فاتورة البند اللي مبلغه بيتغير. آخر فاتورة هي اللي بتتحسب. paid: اتدفعت كلها كمان
function setExpenseBill(pin, month, d) {
  checkAdmin_(pin);
  month = checkMonth_(month); d = d || {};
  withLock_(() => {
    const it = monthItem_(month, d.code);
    if (!it.varies) throw new Error('البند ده مبلغه ثابت');
    const amount = expAmount_(d.amount);
    if (amount < it.paid) throw new Error('الفاتورة أقل من اللي اتدفع (' + it.paid + ' ج)');
    const left = round2_(amount - it.paid);
    const pay = d.paid && left > 0 ? payExpenseRow_(month, Object.assign({}, it, { left }), Object.assign({}, d, { amount: left })) : null;
    addExpMove_(month, it, EXP_MOVE.BILL, amount, '', d.note);
    if (pay) pay();
  });
  return expensesView_(month);
}

// الدفعة الغلط: بيتعلم عليها "اتلغت" وما بتتمسحش من الشيت
function cancelExpenseMove(pin, month, id) {
  checkAdmin_(pin);
  month = checkMonth_(month);
  withLock_(() => {
    const x = readExpMoves_().find(v => v.id === String(id) && v.month === month && v.kind === EXP_MOVE.PAY);
    if (!x) throw new Error('الدفعة مش موجودة');
    sh_(SH_EXPM).getRange(x.row, 11).setValue(EXP_MOVE.VOID + ' ' + fmtDue_(new Date()));
  });
  return expensesView_(month);
}

/* ============================== الخصم ============================== */

// lines: [{code, name, qty, price, cost}]. الخصم على قيمة الأصناف بس ومقرب لأقرب جنيه
function discountQuote_(lines, pct) {
  const sub = round2_(lines.reduce((t, l) => t + l.qty * l.price, 0));
  const gross = round2_(lines.reduce((t, l) => t + l.qty * (l.price - (Number(l.cost) || 0)), 0));
  const missing = lines.filter(l => !(Number(l.cost) > 0)).map(l => l.name);
  const discOf = p => Math.round(sub * p / 100);
  const fits = p => { const d = discOf(p), net = sub - d; return net > 0 && (gross - d) / net >= MIN_PROFIT_PCT / 100 - 1e-9; };
  let maxPct = 0;
  if (!missing.length) for (let i = 1000; i > 0; i--) if (fits(i / 10)) { maxPct = i / 10; break; }
  const q = { sub, pct: 0, discount: 0, profit: gross, marginPct: sub ? round2_(gross / sub * 100) : 0, maxPct, missing, ok: true, error: '' };
  const n = pct === '' || pct == null ? 0 : Number(pct);
  if (!(n >= 0 && n <= 100) || Math.abs(n * 100 - Math.round(n * 100)) > 1e-6) return Object.assign(q, { ok: false, error: 'نسبة الخصم لازم تكون من 0 لـ 100، وممكن بكسر زي 7.5 (رقمين بالكتير بعد العلامة)' });
  if (!n) return q;
  q.pct = round2_(n);
  if (missing.length) return Object.assign(q, { ok: false, error: 'سجّل سعر الشرا للأصناف دي الأول: ' + missing.join('، ') });
  if (!fits(n)) return Object.assign(q, { ok: false, error: 'أقصى خصم مسموح للأوردر ده ' + maxPct + '%' });
  q.discount = discOf(n);
  q.profit = round2_(gross - q.discount);
  q.marginPct = round2_(q.profit / (sub - q.discount) * 100);
  return q;
}

// بيكتب صفوف تحت آخر صف، وبيزود صفوف في الشيت لو مفيش مكان
function appendRows_(s, rows) {
  if (!rows.length) return;
  const start = s.getLastRow() + 1, need = start + rows.length - 1 - s.getMaxRows();
  if (need > 0) s.insertRowsAfter(s.getMaxRows(), need);
  s.getRange(start, 1, rows.length, rows[0].length).setValues(rows);
}

// كل بنود الأوردرات. cost = 0 لو التكلفة ما اتحفظتش وقت البيع
function readItems_() {
  const s = sh_(SH.ITEMS), n = s.getLastRow() - 1;
  if (n < 1) return [];
  return s.getRange(2, 1, n, Math.min(ITEM_COLS, s.getMaxColumns())).getValues().map((r, i) => ({ row: i + 2, no: Number(r[0]), date: r[1], code: String(r[2]), name: String(r[3]), qty: Number(r[4]) || 0, price: Number(r[5]) || 0, cost: Number(r[7]) || 0, fixed: String(r[8] || '') }));
}

// بنود أوردر من شيت "بنود الأوردرات"
function orderItems_(no) {
  return readItems_().filter(x => x.no === Number(no));
}

// items: [{code, qty}]. السعر الأصلي للأصناف اللي كانت في الأوردر، والسعر الحالي للجديد
function buildLines_(items, no, all) {
  all = all || readProducts_();
  const old = {};
  if (no) orderItems_(no).forEach(x => { old[x.code] = x.price; });
  const want = {}, order = [];
  (items || []).forEach(it => {
    const code = String(it.code), q = Number(it.qty);
    if (!(q > 0)) return;
    if (!(code in want)) { want[code] = 0; order.push(code); }
    want[code] += q;
  });
  return order.map(code => {
    const p = all.find(x => x.code === code);
    if (!p) throw new Error('الصنف مش موجود');
    return { code, name: p.name, unit: p.unit, qty: want[code], price: code in old ? old[code] : p.price, cost: p.cost, p };
  });
}

// admin (الأدمن أو صفحة الإدارة) أو staff (صفحة الأوردر)
function pinRole_(pin) {
  const admin = props_().getProperty('ADMIN_PIN'), staff = props_().getProperty('STAFF_PIN');
  const p = String(pin || '');
  if (teamOf_(p)) { checkAdmin_(pin); return 'admin'; }
  if (!admin && !staff) checkStaff_(pin);
  // رقم غلط بيتحسب على الأدمن وصفحة الأوردر مع بعض (guardPin_)
  guardPin_('staff', pin, staff);
  return 'staff';
}

// للصفحة وهي بتكتب الخصم: من غير الربح ولا سعر الشرا
function checkDiscount(pin, items, pct, no) {
  pinRole_(pin);
  const q = discountQuote_(buildLines_(items, no), pct);
  return { ok: q.ok, error: q.error, maxPct: q.maxPct, sub: q.sub, pct: q.pct, discount: q.ok ? q.discount : 0 };
}

function lowText_(list) {
  return '⚠️ تنبيه مخزون\n' + list.map(p =>
    '• ' + p.name + ': ' + (p.qty <= 0 ? 'خلص خالص' : 'فاضل ' + p.qty + ' ' + p.unit) + ' (الحد ' + p.min + ')').join('\n');
}

function sendTelegram_(text) { return !!sendTelegramMsg_(text); }

// بيبعت للجروب ويرجع رقم الرسالة (أو 0). replyTo: رد على رسالة معينة
function sendTelegramMsg_(text, replyTo) {
  const j = tgCall_('sendMessage', { text: text, disable_web_page_preview: true, reply_to_message_id: replyTo || undefined, allow_sending_without_reply: true });
  return j && j.result && j.result.message_id ? Number(j.result.message_id) : 0;
}

// بيعدّل رسالة البوت القديمة في الجروب
function editTelegram_(messageId, text) {
  return !!tgCall_('editMessageText', { message_id: Number(messageId), text: text, disable_web_page_preview: true });
}

function tgCall_(method, body, retried) {
  const token = props_().getProperty('TG_TOKEN');
  const chat = props_().getProperty('TG_CHAT');
  if (!token || !chat || !body.text) return null;
  try {
    const res = UrlFetchApp.fetch('https://api.telegram.org/bot' + token + '/' + method, {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify(Object.assign({ chat_id: chat }, body)),
      muteHttpExceptions: true
    });
    let j = {};
    try { j = JSON.parse(res.getContentText()); } catch (e) {}
    if (res.getResponseCode() === 400 && !retried) {
      const to = j.parameters && j.parameters.migrate_to_chat_id;
      if (to) {
        props_().setProperty('TG_CHAT', String(to));
        return tgCall_(method, body, true);
      }
    }
    return res.getResponseCode() === 200 ? j : null;
  } catch (e) {
    console.error('Telegram: ' + e);
    return null;
  }
}

