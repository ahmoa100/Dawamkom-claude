// Punch scenarios. Each one describes, in plain Arabic, what a real person would
// expect, then checks what the app actually does on a private copy of the server.
// severity: 'problem' = the app does something wrong; 'risk' = it works as written
// but is likely to hurt staff or managers in real life.
import {randomUUID} from 'node:crypto';
import {at, near, DAY} from './lib/company.mjs';

const ok = r => r.status === 200 && r.data?.saved === true && !r.data?.outsideTimeWindow;
const heldForReview = r => r.status === 200 && r.data?.outsideTimeWindow === true;
const refused = r => r.status >= 400 && r.status < 500;
const err = r => typeof r.data === 'object' ? (r.data.error ?? r.data.receipt?.error ?? '') : String(r.data);
const show = r => `${r.status} ${JSON.stringify(r.data).slice(0, 160)}`;
const punchesOf = (t, who) => t.api.workspace().punches.filter(p => p.staffId === who.id);
const center = near(0, 0, 10);

export const scenarios = [
  // ───────────── الموقع ─────────────
  {id: 'L01', group: 'الموقع', title: 'بصمة من داخل المكتب بدقة GPS ممتازة', expect: 'تُقبل',
    async run(t) { await t.clock(at('07:55')); const r = await t.api.punch(t.s(0), 'in', center); t.check(ok(r), 'رُفضت بصمة صحيحة من داخل المكتب: ' + show(r)); }},
  {id: 'L02', group: 'الموقع', title: 'موظف على بعد 60 متر من مركز المكتب، دقة الجوال 20 متر', expect: 'تُقبل (داخل النطاق 100 متر)',
    async run(t) { await t.clock(at('07:55')); const r = await t.api.punch(t.s(0), 'in', near(60, 0, 20)); t.check(ok(r), 'رُفضت: ' + show(r)); }},
  {id: 'L03', group: 'الموقع', title: 'موظف داخل المبنى على بعد 60 متر، والجوال يعطي دقة 50 متر (شائع داخل المباني)', expect: 'الموظف داخل النطاق فعلاً، فالمتوقع أن تُقبل',
    async run(t) { await t.clock(at('07:55')); const r = await t.api.punch(t.s(0), 'in', near(60, 0, 50));
      t.check(ok(r), `رُفضت برسالة "${err(r)}". التطبيق يشترط (المسافة + هامش الخطأ) ≤ نصف القطر، يعني مع دقة 50 متر لازم الموظف يكون على بعد 50 متر أو أقل من المركز، حتى لو هو داخل المبنى.`, 'risk'); }},
  {id: 'L04', group: 'الموقع', title: 'موظف داخل المبنى على بعد 40 متر، والجوال يعطي دقة 80 متر', expect: 'تُقبل (النقطة داخل النطاق والدقة مقبولة)',
    async run(t) { await t.clock(at('07:55')); const r = await t.api.punch(t.s(0), 'in', near(40, 0, 80));
      t.check(ok(r), `رُفضت برسالة "${err(r)}" مع إن الموظف داخل النطاق.`, 'risk'); }},
  {id: 'L04b', group: 'الموقع', title: 'موظف في وسط المكتب لكن الجوال يعطي دقة 150 متر (إشارة سيئة جداً)', expect: 'يُطلب منه يعيد المحاولة برسالة واضحة، وتظهر المحاولة للمدير',
    async run(t) { await t.clock(at('07:55')); const r = await t.api.punch(t.s(0), 'in', near(0, 0, 150));
      t.check(refused(r) && /accuracy/i.test(err(r)), 'النتيجة: ' + show(r), 'risk');
      t.check(r.data?.attemptRecorded === true, 'المحاولة ما تسجلت للمدير.', 'problem'); }},
  {id: 'L05', group: 'الموقع', title: 'موظف على حافة النطاق: 95 متر، دقة 3 متر', expect: 'تُقبل',
    async run(t) { await t.clock(at('07:55')); const r = await t.api.punch(t.s(0), 'in', near(95, 0, 3)); t.check(ok(r), 'رُفضت: ' + show(r)); }},
  {id: 'L06', group: 'الموقع', title: 'موظف خارج النطاق بمتر واحد: 101 متر', expect: 'تُرفض برسالة "خارج النطاق" وتُسجّل المحاولة',
    async run(t) { await t.clock(at('07:55')); const r = await t.api.punch(t.s(0), 'in', near(101, 0, 3));
      t.check(refused(r) && /outside the approved/i.test(err(r)), 'النتيجة غير متوقعة: ' + show(r));
      t.check(r.data?.attemptRecorded === true, 'المحاولة المرفوضة ما تسجلت للمدير.', 'problem'); }},
  {id: 'L07', group: 'الموقع', title: 'موظف في البيت على بعد 5 كم يحاول يبصم', expect: 'تُرفض',
    async run(t) { await t.clock(at('07:55')); const r = await t.api.punch(t.s(0), 'in', near(5000, 0, 10)); t.check(refused(r), 'قُبلت بصمة من البيت! ' + show(r)); }},
  {id: 'L08', group: 'الموقع', title: 'الجوال ما أعطى موقع أصلاً (رفض إذن الموقع)', expect: 'رسالة واضحة، بدون خطأ في الخادم',
    async run(t) { await t.clock(at('07:55')); const r = await t.api.punch(t.s(0), 'in', {});
      t.check(refused(r) && /valid location/i.test(err(r)), 'الرد غير واضح: ' + show(r)); }},
  {id: 'L09', group: 'الموقع', title: 'بيانات موقع تالفة (نص بدل رقم، دقة سالبة)', expect: 'تُرفض بهدوء بدون انهيار',
    async run(t) { await t.clock(at('07:55'));
      for (const bad of [{lat: '24.7', lng: 46.6, acc: 5}, {lat: 24.7136, lng: 46.6753, acc: -1}, {lat: 999, lng: 46, acc: 5}, {lat: 24.7136, lng: 46.6753, acc: null}]) {
        const r = await t.api.punch(t.s(0), 'in', bad); t.check(refused(r), 'رد غير متوقع لبيانات تالفة ' + JSON.stringify(bad) + ': ' + show(r), r.status >= 500 ? 'problem' : 'risk'); }
      t.check(punchesOf(t, t.s(0)).length === 0, 'انحفظت بصمة ببيانات موقع تالفة.', 'problem'); }},
  {id: 'L10', group: 'الموقع', title: 'جوال يبدّل خط الطول والعرض (خلل في جهاز قديم)', expect: 'تُرفض كخارج النطاق',
    async run(t) { await t.clock(at('07:55')); const r = await t.api.punch(t.s(0), 'in', {lat: 46.6753, lng: 24.7136, acc: 5}); t.check(refused(r), 'قُبلت! ' + show(r)); }},
  {id: 'L11', group: 'الموقع', title: '"البصمة من أي مكان" مفعّلة، والموظف في البيت', expect: 'تُقبل',
    setup: w => { w.punchFromAnywhere = true; },
    async run(t) { await t.clock(at('07:55')); const r = await t.api.punch(t.s(0), 'in', near(5000, 0, 10)); t.check(ok(r), 'رُفضت رغم تفعيل البصمة من أي مكان: ' + show(r)); }},
  {id: 'L12', group: 'الموقع', title: 'بصمة دخول من المكتب، ثم خروج من مكان بعيد (نسي يبصم قبل يطلع)', expect: 'الخروج يُرفض، وتبقى المحاولة ظاهرة للمدير',
    async run(t) { await t.clock(at('07:55')); await t.api.punch(t.s(0), 'in', center); await t.clock(at('16:20'));
      const r = await t.api.punch(t.s(0), 'out', near(3000, 0, 10));
      t.check(refused(r), 'قُبل الخروج من مكان بعيد: ' + show(r), 'problem');
      const s = await t.api.session(t.s(0)); t.check(s.data?.nextPunch === 'out', 'حالة الموظف بعد الرفض غير صحيحة: ' + JSON.stringify(s.data?.nextPunch)); }},
  {id: 'L13', group: 'الموقع', title: 'نطاق المكتب صغير جداً (30 متر) ودقة الجوال العادية 35 متر', expect: 'في الواقع أغلب الموظفين ما راح يقدرون يبصمون',
    setup: w => { w.locations[0].radius = 30; },
    async run(t) { await t.clock(at('07:55')); const r = await t.api.punch(t.s(0), 'in', near(0, 0, 35));
      t.check(ok(r), 'ما يقدر يبصم ولو كان واقف في المركز. لما يكون النطاق أصغر من دقة الجوال المعتادة، البصمة مستحيلة. يُنصح بتحذير المدير عند ضبط نطاق أقل من 50 متر.', 'risk'); }},

  // ───────────── أوقات الدوام ─────────────
  {id: 'T01', group: 'أوقات الدوام', title: 'دخول قبل الدوام بساعة بالضبط (07:00 لدوام 08:00)', expect: 'تُقبل',
    async run(t) { await t.clock(at('07:00')); const r = await t.api.punch(t.s(0), 'in', center); t.check(ok(r), 'رُفضت: ' + show(r)); }},
  {id: 'T02', group: 'أوقات الدوام', title: 'دخول مبكر جداً (06:59)', expect: 'تُحفظ كبصمة خارج الوقت تنتظر مراجعة',
    async run(t) { await t.clock(at('06:59')); const r = await t.api.punch(t.s(0), 'in', center); t.check(heldForReview(r), 'النتيجة: ' + show(r)); }},
  {id: 'T03', group: 'أوقات الدوام', title: 'دخول متأخر 45 دقيقة', expect: 'تُقبل وتُعلَّم متأخر',
    async run(t) { await t.clock(at('08:45')); const r = await t.api.punch(t.s(0), 'in', center); t.check(ok(r), 'رُفضت: ' + show(r)); }},
  {id: 'T04', group: 'أوقات الدوام', title: 'دخول متأخر ساعة ودقيقة (09:01)', expect: 'تُحفظ وتنتظر مراجعة المدير، والموظف يعرف إنها ما اعتُمدت',
    async run(t) { await t.clock(at('09:01')); const r = await t.api.punch(t.s(0), 'in', center);
      t.check(heldForReview(r), 'النتيجة: ' + show(r));
      const s = await t.api.session(t.s(0));
      t.check(s.data?.nextPunch === 'in', `بعد بصمة الدخول المعلّقة، التطبيق يطلب منه "${s.data?.nextPunch === 'in' ? 'دخول' : 'خروج'}" مرة ثانية. الموظف ممكن يظن إن بصمته ما انحفظت ويحاول مرة ثانية.`, 'risk'); }},
  {id: 'T05', group: 'أوقات الدوام', title: 'دوام كامل: دخول 07:55 وخروج 16:05', expect: 'تُقبل الثنتين',
    async run(t) { await t.clock(at('07:55')); const a = await t.api.punch(t.s(0), 'in', center); await t.clock(at('16:05')); const b = await t.api.punch(t.s(0), 'out', center);
      t.check(ok(a) && ok(b), 'الدخول: ' + show(a) + ' | الخروج: ' + show(b)); }},
  {id: 'T06', group: 'أوقات الدوام', title: 'خروج مبكر (14:30) لظرف طارئ', expect: 'تُحفظ كخروج يحتاج مراجعة، وما يضيع',
    async run(t) { await t.clock(at('07:55')); await t.api.punch(t.s(0), 'in', center); await t.clock(at('14:30')); const r = await t.api.punch(t.s(0), 'out', center);
      t.check(r.status === 200 && r.data?.saved, 'الخروج المبكر ضاع: ' + show(r)); }},
  {id: 'T07', group: 'أوقات الدوام', title: 'نسي يبصم خروج، وتذكّر 17:30 (بعد نافذة الخروج)', expect: 'تُحفظ للمراجعة أو يُوجَّه لطلب تصحيح',
    async run(t) { await t.clock(at('07:55')); await t.api.punch(t.s(0), 'in', center); await t.clock(at('17:30')); const r = await t.api.punch(t.s(0), 'out', center);
      t.check(r.status === 200 && r.data?.saved, 'البصمة ضاعت: ' + show(r)); }},
  {id: 'T08', group: 'أوقات الدوام', title: 'ضغط زر الدخول مرتين بسرعة', expect: 'بصمة وحدة فقط',
    async run(t) { await t.clock(at('07:55')); const [a, b] = await Promise.all([t.api.punch(t.s(0), 'in', center), t.api.punch(t.s(0), 'in', center)]);
      const n = punchesOf(t, t.s(0)).length; t.check(n === 1, `انحفظت ${n} بصمات بدل وحدة.`, 'problem');
      t.check(ok(a) || ok(b), 'ولا وحدة من الضغطتين انقبلت.', 'problem'); }},
  {id: 'T09', group: 'أوقات الدوام', title: 'بصم دخول، وبعد 10 ثواني ضغط دخول مرة ثانية', expect: 'رسالة "سجلت دخولك مسبقاً"',
    async run(t) { await t.clock(at('07:55')); await t.api.punch(t.s(0), 'in', center); await t.clock(at('07:55') + 10000);
      const r = await t.api.punch(t.s(0), 'in', center); t.check(refused(r) && /already clocked in/i.test(err(r)), show(r)); }},
  {id: 'T10', group: 'أوقات الدوام', title: 'بصم دخول، وبعد دقيقتين بالغلط ضغط خروج', expect: 'ما ينحسب خروج بالغلط',
    async run(t) { await t.clock(at('07:55')); await t.api.punch(t.s(0), 'in', center); await t.clock(at('07:57'));
      const r = await t.api.punch(t.s(0), 'out', center);
      const outs = punchesOf(t, t.s(0)).filter(p => p.kind === 'out').length;
      t.check(outs === 0, 'انحفظ خروج بعد دقيقتين من الدخول: ' + show(r), 'risk'); }},
  {id: 'T11', group: 'أوقات الدوام', title: 'نسي الخروج أمس، ويبصم دخول اليوم عادي', expect: 'دخول اليوم يُقبل',
    async run(t) { await t.clock(at('07:55', -1)); await t.api.punch(t.s(0), 'in', center); await t.clock(at('07:50'));
      const r = await t.api.punch(t.s(0), 'in', center); t.check(ok(r), 'ما قدر يبصم اليوم بسبب نسيان أمس: ' + show(r), 'problem'); }},
  {id: 'T12', group: 'أوقات الدوام', title: 'يوم بدون جدول: موظف ما عنده فترة دوام', expect: 'يقدر يبصم في أي وقت',
    setup: w => { w.staff.find(p => p.id === 'emp01').periodIds = []; },
    async run(t) { await t.clock(at('03:00')); const r = await t.api.punch(t.s(0), 'in', center); t.check(ok(r), show(r)); }},
  {id: 'T13', group: 'أوقات الدوام', title: 'يوم إجازة أسبوعية (الجمعة ليست يوم عمل) والموظف جاء يبصم', expect: 'تُحفظ للمراجعة أو ترفض برسالة واضحة',
    setup: w => { w.workSchedule.days = [0, 1, 2, 3, 4]; },
    async run(t) { const fri = '2026-12-18'; await t.clock(at('07:55', 0, fri)); const r = await t.api.punch(t.s(0), 'in', center);
      t.note('النتيجة يوم الجمعة: ' + show(r));
      t.check(r.status < 500, 'خطأ خادم: ' + show(r), 'problem'); }},

  // ───────────── دوام ليلي ومسائي ومرن ─────────────
  {id: 'N01', group: 'ليلي ومسائي ومرن', title: 'دوام ليلي 22:00–06:00: دخول 21:50 وخروج 06:05 اليوم الثاني', expect: 'الثنتين تُقبل وتنحسب نفس الوردية',
    shifts: ['night'],
    async run(t) { await t.clock(at('21:50')); const a = await t.api.punch(t.s(0), 'in', center); await t.clock(at('06:05', 1)); const b = await t.api.punch(t.s(0), 'out', center);
      t.check(ok(a) && ok(b), 'الدخول: ' + show(a) + ' | الخروج: ' + show(b), 'problem');
      const p = punchesOf(t, t.s(0)); t.check(p.length === 2 && p[0].shiftStart === p[1].shiftStart, 'الدخول والخروج انحسبوا على ورديتين مختلفتين.', 'problem'); }},
  {id: 'N02', group: 'ليلي ومسائي ومرن', title: 'دوام ليلي: الموظف تعب وطلع 00:30 بعد منتصف الليل', expect: 'يُحفظ الخروج (ولو للمراجعة)',
    shifts: ['night'],
    async run(t) { await t.clock(at('21:50')); await t.api.punch(t.s(0), 'in', center); await t.clock(at('00:30', 1)); const r = await t.api.punch(t.s(0), 'out', center);
      t.check(r.status === 200 && r.data?.saved, 'خروج بعد منتصف الليل ضاع: ' + show(r), 'problem'); }},
  {id: 'N03', group: 'ليلي ومسائي ومرن', title: 'دوام مسائي 16:00–00:00: خروج 00:10 بعد منتصف الليل', expect: 'يُقبل',
    shifts: ['evening'],
    async run(t) { await t.clock(at('15:50')); await t.api.punch(t.s(0), 'in', center); await t.clock(at('00:10', 1)); const r = await t.api.punch(t.s(0), 'out', center);
      t.check(ok(r), show(r), 'problem'); }},
  {id: 'N04', group: 'ليلي ومسائي ومرن', title: 'فترتين باليوم (08–12 و16–20): أربع بصمات', expect: 'الأربع تُقبل',
    shifts: [['splitA', 'splitB']],
    async run(t) { const res = []; for (const [h, k] of [['07:55', 'in'], ['12:05', 'out'], ['15:55', 'in'], ['20:05', 'out']]) { await t.clock(at(h)); res.push(await t.api.punch(t.s(0), k, center)); }
      res.forEach((r, i) => t.check(ok(r), `البصمة رقم ${i + 1}: ` + show(r), 'problem')); }},
  {id: 'N05', group: 'ليلي ومسائي ومرن', title: 'فترتين: نسي خروج الفترة الأولى، ورجع يبصم دخول الفترة الثانية', expect: 'دخول الفترة الثانية يُقبل',
    shifts: [['splitA', 'splitB']],
    async run(t) { await t.clock(at('07:55')); await t.api.punch(t.s(0), 'in', center); await t.clock(at('15:55')); const r = await t.api.punch(t.s(0), 'in', center);
      t.check(ok(r), `ما قدر يبصم دخول الفترة الثانية: "${err(r)}"`, 'problem'); }},
  {id: 'N06', group: 'ليلي ومسائي ومرن', title: 'دوام مرن: دخول 10:00 وخروج 13:00 ثم دخول 14:00 وخروج 18:00', expect: 'كلها تُقبل',
    shifts: ['flexible'],
    async run(t) { const res = []; for (const [h, k] of [['10:00', 'in'], ['13:00', 'out'], ['14:00', 'in'], ['18:00', 'out']]) { await t.clock(at(h)); res.push(await t.api.punch(t.s(0), k, center)); }
      res.forEach((r, i) => t.check(ok(r), `البصمة رقم ${i + 1}: ` + show(r), 'risk')); }},
  {id: 'N07', group: 'ليلي ومسائي ومرن', title: 'دوام مرن: نسي الخروج وبصم بعد نهاية اليوم (19:30)', expect: 'تُحفظ أو يُوجَّه لتصحيح',
    shifts: ['flexible'],
    async run(t) { await t.clock(at('10:00')); await t.api.punch(t.s(0), 'in', center); await t.clock(at('19:30')); const r = await t.api.punch(t.s(0), 'out', center);
      t.note('النتيجة: ' + show(r)); t.check(r.status < 500, show(r), 'problem'); }},

  // ───────────── انقطاع الإنترنت ─────────────
  {id: 'O01', group: 'انقطاع الإنترنت', title: 'البصمة وصلت للخادم لكن الرد ضاع، والجوال أعاد الإرسال بنفس الرقم', expect: 'بصمة وحدة، والرد الثاني يقول "انحفظت"',
    async run(t) { await t.clock(at('07:55')); const id = randomUUID();
      const a = await t.api.punch(t.s(0), 'in', center, {attemptId: id}); const b = await t.api.punch(t.s(0), 'in', center, {attemptId: id});
      t.check(punchesOf(t, t.s(0)).length === 1, 'تكررت البصمة.', 'problem'); t.check(ok(a) && ok(b), 'الإرسال الثاني رجع رسالة خطأ رغم إن البصمة محفوظة: ' + show(b), 'problem'); }},
  {id: 'O02', group: 'انقطاع الإنترنت', title: 'نفس الحالة لكن من نسخة الموقع القديمة (بدون رقم للمحاولة)', expect: 'الموظف ما يشوف رسالة خطأ مخيفة',
    async run(t) { await t.clock(at('07:55')); await t.api.punch(t.s(0), 'in', center); const b = await t.api.punch(t.s(0), 'in', center);
      t.check(punchesOf(t, t.s(0)).length === 1, 'تكررت البصمة.', 'problem');
      t.check(ok(b), `الإعادة رجعت "${err(b)}". الموظف يشوف خطأ مع إن بصمته الأولى انحفظت. مقبول إذا كانت الرسالة واضحة.`, 'risk'); }},
  {id: 'O03', group: 'انقطاع الإنترنت', title: 'تطبيق الجوال حفظ البصمة بدون نت 07:55، ووصلت للخادم 09:30', expect: 'تُقبل بوقت 07:55',
    async run(t) { await t.clock(at('09:30')); const r = await t.api.deliver(t.s(0), 'in', center, at('07:55'));
      const p = punchesOf(t, t.s(0))[0];
      t.check(r.data?.receipt?.status === 'accepted', 'انرفضت: ' + show(r), 'problem');
      t.check(p && Date.parse(p.time) === at('07:55'), 'وقت البصمة المحفوظ غلط: ' + (p?.time ?? 'لا يوجد'), 'problem'); }},
  {id: 'O04', group: 'انقطاع الإنترنت', title: 'نفس البصمة المخزّنة وصلت مرتين (النت رجع وانقطع)', expect: 'بصمة وحدة',
    async run(t) { await t.clock(at('09:30')); const punchId = randomUUID();
      await t.api.deliver(t.s(0), 'in', center, at('07:55'), {punchId}); const r = await t.api.deliver(t.s(0), 'in', center, at('07:55'), {punchId});
      t.check(punchesOf(t, t.s(0)).length === 1, 'تكررت.', 'problem'); t.check(r.data?.receipt?.status === 'accepted', 'الإرسال الثاني: ' + show(r)); }},
  {id: 'O05', group: 'انقطاع الإنترنت', title: 'الجوال بدون نت يوم كامل، والبصمة وصلت بعد 25 ساعة', expect: 'تُرفض ويُطلب تصحيح، والموظف يعرف السبب',
    async run(t) { await t.clock(at('08:55', 1)); const r = await t.api.deliver(t.s(0), 'in', center, at('07:55'));
      t.check(r.data?.receipt?.status === 'rejected', 'انقبلت بعد 25 ساعة: ' + show(r)); }},
  {id: 'O06', group: 'انقطاع الإنترنت', title: 'دخول وخروج مخزّنين بدون نت، وفشل إرسال الدخول مرة فوصل الخروج قبله (نادر)', expect: 'الثنتين يُقبلون',
    async run(t) { await t.clock(at('16:30'));
      const out = await t.api.deliver(t.s(0), 'out', center, at('16:05')); const inn = await t.api.deliver(t.s(0), 'in', center, at('07:55'));
      t.check(out.data?.receipt?.status === 'accepted' && inn.data?.receipt?.status === 'accepted',
        `لما يوصل الخروج أول، الدخول يُرفض ("${err(inn)}"). الموظف يطلع غائب عن الدخول ويحتاج تصحيح، مع إنه بصم في وقته.`, 'risk'); }},
  {id: 'O07', group: 'انقطاع الإنترنت', title: 'ساعة الجوال متقدمة 30 ثانية فقط، وبصمة مخزّنة', expect: 'تُقبل (الفرق بسيط)',
    async run(t) { await t.clock(at('07:55')); const r = await t.api.deliver(t.s(0), 'in', center, at('07:55') + 30000);
      t.check(r.data?.receipt?.status === 'accepted', `انرفضت ("${err(r)}"). الخادم يرفض أي بصمة وقتها بعد وقته هو بأكثر من 5 ثواني. لو ساعة الجوال متقدمة، البصمة المخزّنة تضيع.`, 'risk'); 
      const p = punchesOf(t, t.s(0))[0]; if (p) t.check(Date.parse(p.time) <= at('07:55') + 2000, 'انحفظت البصمة بوقت في المستقبل: ' + p.time, 'problem'); }},
  {id: 'O08', group: 'انقطاع الإنترنت', title: 'ساعة الجوال متأخرة 3 ساعات وبصمة مخزّنة "08:00" وصلت فوراً', expect: 'الخادم ينتبه للوقت الغريب',
    async run(t) { await t.clock(at('11:00')); const r = await t.api.deliver(t.s(0), 'in', center, at('08:00'));
      const p = punchesOf(t, t.s(0))[0];
      t.check(!p, `انقبلت بوقت 08:00 مع إنها وصلت 11:00. أي موظف يقدر يرجّع ساعة جواله ويبصم متأخر كأنه حاضر من بدري، بشرط يكون في الموقع. الخادم يحفظ وقت الوصول (receivedAt) فالمدير يقدر يكتشفه، لكن ما فيه تنبيه.`, 'risk'); }},
  {id: 'O09', group: 'انقطاع الإنترنت', title: 'نفس رقم البصمة المخزّنة استُخدم لبصمة مختلفة (خلل في التطبيق)', expect: 'يُرفض',
    async run(t) { await t.clock(at('09:30')); const punchId = randomUUID();
      await t.api.deliver(t.s(0), 'in', center, at('07:55'), {punchId}); const r = await t.api.deliver(t.s(0), 'out', center, at('07:56'), {punchId});
      t.check(r.status === 409, show(r)); t.check(punchesOf(t, t.s(0)).length === 1, 'انحفظت بصمة ثانية.', 'problem'); }},
  {id: 'O10', group: 'انقطاع الإنترنت', title: 'بصمة مخزّنة من خارج الموقع (الموظف بصم وهو بعيد بدون نت)', expect: 'تُرفض عند الوصول',
    async run(t) { await t.clock(at('09:30')); const r = await t.api.deliver(t.s(0), 'in', near(2000, 0, 10), at('07:55'));
      t.check(r.data?.receipt?.status === 'rejected', 'انقبلت: ' + show(r), 'problem'); }},
  {id: 'O11', group: 'انقطاع الإنترنت', title: 'موظف يرسل بصمة مخزّنة باسم موظف ثاني', expect: 'تُرفض',
    async run(t) { await t.clock(at('09:30')); const r = await t.api.deliver(t.s(0), 'in', center, at('07:55'), {queuedStaffId: t.s(1).id});
      t.check(r.status === 403, show(r), 'problem'); t.check(t.api.workspace().punches.length === 0, 'انحفظت بصمة لموظف ثاني!', 'problem'); }},

  // ───────────── ضغط وزحمة ─────────────
  {id: 'C01', group: 'الزحمة', title: '30 موظف يبصمون دخول في نفس الثانية', expect: 'كل الـ30 بصمة تنحفظ',
    async run(t) { await t.clock(at('07:58')); const rs = await Promise.all(t.staff.map(s => t.api.punch(s, 'in', near(Math.random() * 40, Math.random() * 40, 8))));
      const saved = t.api.workspace().punches.length; t.check(saved === t.staff.length && rs.every(ok), `انحفظت ${saved} من ${t.staff.length}.`, 'problem');
      t.note(`أبطأ رد: ${t.lastSlowest()} ملي ثانية`); }},
  {id: 'C02', group: 'الزحمة', title: '30 موظف يبصمون خروج بنفس اللحظة، و10 منهم ضغطوا الزر مرتين', expect: '30 خروج بالضبط',
    async run(t) { await t.clock(at('07:58')); await Promise.all(t.staff.map(s => t.api.punch(s, 'in', center))); await t.clock(at('16:02'));
      await Promise.all([...t.staff, ...t.staff.slice(0, 10)].map(s => t.api.punch(s, 'out', center)));
      const outs = t.api.workspace().punches.filter(p => p.kind === 'out').length; t.check(outs === t.staff.length, `انحفظ ${outs} خروج بدل ${t.staff.length}.`, 'problem'); }},
  {id: 'C03', group: 'الزحمة', title: 'موظفين يبصمون والمدير يعتمد طلبات بنفس الوقت', expect: 'ولا شي يضيع',
    async run(t) { await t.clock(at('07:58'));
      const reqs = await Promise.all(t.staff.slice(0, 5).map(s => t.api.call('/api/employee/requests', s, {type: 'Missed punch', date: '2026-12-13', correctionReason: 'Forgot to punch', note: 'نسيت', proposedIn: '08:00', proposedOut: '16:00'})));
      t.check(reqs.every(r => r.status === 200), 'فشل تقديم طلب: ' + reqs.map(show).join(' | '));
      const ids = t.api.workspace().requests.map(r => r.id);
      await Promise.all([...t.staff.slice(5).map(s => t.api.punch(s, 'in', center)), ...ids.map(id => t.api.call('/api/decision', t.manager, {id, status: 'Approved'}))]);
      const w = t.api.workspace();
      t.check(w.punches.filter(p => p.date === DAY).length === t.staff.length - 5, 'بصمات ضاعت أثناء الاعتماد.', 'problem');
      t.check(w.requests.every(r => r.status === 'Approved'), 'طلبات ما اعتُمدت: ' + w.requests.map(r => r.status).join(','), 'problem'); }},
  {id: 'C04', group: 'الزحمة', title: 'موظف واحد فاتح التطبيق على جوالين ويبصم من الثنين بنفس اللحظة', expect: 'بصمة وحدة',
    async run(t) { await t.clock(at('07:55')); await Promise.all([t.api.punch(t.s(0), 'in', center), t.api.punch(t.s(0), 'in', near(5, 5, 10)), t.api.deliver(t.s(0), 'in', center, at('07:55'))]);
      const n = punchesOf(t, t.s(0)).length; t.check(n === 1, `انحفظت ${n} بصمات.`, 'problem'); }},

  // ───────────── طلبات التصحيح والمدير ─────────────
  {id: 'R01', group: 'التصحيح والمدير', title: 'نسي بصمة الدخول، قدّم طلب تصحيح، والمدير اعتمده', expect: 'الساعات تنحسب كاملة (8 ساعات)',
    async run(t) { await t.clock(at('16:05')); await t.api.punch(t.s(0), 'out', center);
      const q = await t.api.call('/api/employee/requests', t.s(0), {type: 'Missed punch', date: DAY, correctionReason: 'Forgot to punch', note: 'نسيت', proposedIn: '08:00'});
      t.check(q.status === 200, 'ما قدر يقدّم الطلب: ' + show(q), 'problem');
      const id = t.api.workspace().requests[0]?.id; const d = await t.api.call('/api/decision', t.manager, {id, status: 'Approved'});
      t.check(d.status === 200, 'المدير ما قدر يعتمد: ' + show(d), 'problem');
      const mins = await t.worked(t.s(0)); t.check(mins >= 480, `الدقائق المحسوبة ${mins} بدل 480 أو أكثر.`, 'problem'); }},
  {id: 'R02', group: 'التصحيح والمدير', title: 'المدير رفض طلب التصحيح', expect: 'ما تتغير البصمات',
    async run(t) { await t.clock(at('16:05')); await t.api.punch(t.s(0), 'out', center); const before = punchesOf(t, t.s(0)).length;
      await t.api.call('/api/employee/requests', t.s(0), {type: 'Missed punch', date: DAY, correctionReason: 'Forgot to punch', note: 'نسيت', proposedIn: '08:00'});
      const id = t.api.workspace().requests[0]?.id; const d = await t.api.call('/api/decision', t.manager, {id, status: 'Declined', rejectionNote: 'لا'});
      t.check(d.status === 200, show(d)); t.check(punchesOf(t, t.s(0)).length === before, 'تغيّرت البصمات رغم الرفض.', 'problem'); }},
  {id: 'R03', group: 'التصحيح والمدير', title: 'طلب تصحيح ليوم في المستقبل', expect: 'يُرفض',
    async run(t) { await t.clock(at('10:00')); const q = await t.api.call('/api/employee/requests', t.s(0), {type: 'Missed punch', date: '2026-12-20', correctionReason: 'Other', note: 'x', proposedIn: '08:00'});
      t.check(refused(q), 'انقبل طلب تصحيح لتاريخ مستقبلي: ' + show(q), 'problem'); }},
  {id: 'R04', group: 'التصحيح والمدير', title: 'طلبين تصحيح لنفس اليوم', expect: 'الثاني يُرفض أو يُنبَّه عليه',
    async run(t) { await t.clock(at('16:05', 1));
      const a = await t.api.call('/api/employee/requests', t.s(0), {type: 'Missed punch', date: DAY, correctionReason: 'Other', note: 'x', proposedIn: '08:00', proposedOut: '16:00'});
      const b = await t.api.call('/api/employee/requests', t.s(0), {type: 'Missed punch', date: DAY, correctionReason: 'Other', note: 'x', proposedIn: '07:00', proposedOut: '17:00'});
      t.check(a.status === 200, show(a)); t.check(refused(b), 'انقبل طلب تصحيح ثاني لنفس اليوم بأوقات مختلفة. لو المدير اعتمد الثنين، وش يصير؟', 'risk'); }},
  {id: 'R05', group: 'التصحيح والمدير', title: 'المدير يعتمد نفس الطلب مرتين بسرعة (ضغطتين)', expect: 'يُعتمد مرة وحدة بدون تكرار بصمات',
    async run(t) { await t.clock(at('16:05')); await t.api.punch(t.s(0), 'out', center);
      await t.api.call('/api/employee/requests', t.s(0), {type: 'Missed punch', date: DAY, correctionReason: 'Forgot to punch', note: 'نسيت', proposedIn: '08:00'});
      const id = t.api.workspace().requests[0]?.id;
      await Promise.all([t.api.call('/api/decision', t.manager, {id, status: 'Approved'}), t.api.call('/api/decision', t.manager, {id, status: 'Approved'})]);
      const ins = punchesOf(t, t.s(0)).filter(p => p.kind === 'in').length; t.check(ins === 1, `صار عنده ${ins} بصمات دخول.`, 'problem'); }},
  {id: 'R06', group: 'التصحيح والمدير', title: 'موظف عادي يحاول يعتمد طلبه بنفسه', expect: 'يُمنع',
    async run(t) { await t.clock(at('16:05')); await t.api.call('/api/employee/requests', t.s(0), {type: 'Missed punch', date: DAY, correctionReason: 'Other', note: 'x', proposedIn: '08:00'});
      const id = t.api.workspace().requests[0]?.id; const d = await t.api.call('/api/decision', t.s(0), {id, status: 'Approved'});
      t.check(d.status >= 400, 'الموظف اعتمد طلبه بنفسه! ' + show(d), 'problem'); t.check(t.api.workspace().requests[0]?.status !== 'Approved', 'الطلب صار معتمد.', 'problem'); }},

  // ───────────── الحساب والأمان ─────────────
  {id: 'A01', group: 'الحساب', title: 'موظف موقوف (غير نشط) يحاول يبصم', expect: 'يُرفض',
    setup: w => { w.staff.find(p => p.id === 'emp01').status = 'Inactive'; },
    async run(t) { await t.clock(at('07:55')); const r = await t.api.punch(t.s(0), 'in', center); t.check(r.status >= 400 && r.status < 500, show(r), 'problem'); t.check(punchesOf(t, t.s(0)).length === 0, 'انحفظت بصمة لموظف موقوف!', 'problem'); }},
  {id: 'A02', group: 'الحساب', title: 'جلسة الموظف منتهية', expect: 'يُطلب تسجيل الدخول، بدون خطأ خادم',
    async run(t) { await t.clock(at('07:55')); const r = await t.api.punch({id: 'x', token: '0'.repeat(64)}, 'in', center); t.check(r.status === 401 || r.status === 403, show(r)); }},
  {id: 'A03', group: 'الحساب', title: 'موظف يبصم من المتصفح الساعة 10:00 ويرسل معها وقت قديم 07:55 (تلاعب متعمد)', expect: 'الخادم يعتمد وقته هو، مو الوقت اللي أرسله الجوال',
    async run(t) { await t.clock(at('10:00')); const r = await t.api.punch(t.s(0), 'in', center, {punchId: randomUUID(), capturedAt: at('07:55')});
      const p = punchesOf(t, t.s(0))[0]; t.check(!p || Date.parse(p.time) !== at('07:55'), 'انحفظت البصمة بوقت 07:55 مع إنها وصلت 10:00. ميزة "البصمة المخزّنة" تقبل الوقت من الجوال (حتى 24 ساعة للخلف)، فموظف يعرف يستخدم أدوات المتصفح يقدر يسجل حضور مبكر. ملاحظة: في الكود إعداد اسمه DAWAMAK_QUEUED_PUNCH_TEST_EMAIL يحصر الميزة على حساب تجريبي واحد؛ إذا كان مضبوط على الموقع الحقيقي فالخطر محصور فيه.', 'risk'); t.note('النتيجة: ' + show(r)); }},
];
