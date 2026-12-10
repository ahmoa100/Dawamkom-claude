// A whole month for 30 fake staff on mixed shifts, with random real-life behaviour.
// Every day each person gets one behaviour; the simulator plays all punches in time
// order (people punching in the same minute are sent together) and then checks rules
// that must always hold, whatever happened.
import {randomUUID} from 'node:crypto';
import {at, near, PERIODS} from './lib/company.mjs';

const BEHAVIOURS = [
  ['normal', 55, 'يوم عادي'], ['late', 8, 'تأخير 10–50 دقيقة'], ['veryLate', 3, 'تأخير أكثر من ساعة'],
  ['forgotIn', 3, 'نسي بصمة الدخول'], ['forgotOut', 5, 'نسي بصمة الخروج'], ['doubleTap', 6, 'ضغط الزر مرتين'],
  ['weakGps', 6, 'GPS ضعيف (دقة 60–150 متر)'], ['edge', 4, 'واقف على حافة النطاق'], ['far', 2, 'يحاول يبصم من بعيد'],
  ['offline', 5, 'بدون نت، البصمة تتأخر 5–90 دقيقة'], ['retry', 3, 'الرد ضاع وأعاد الإرسال'], ['earlyLeave', 3, 'خروج مبكر'],
];
const LABEL = Object.fromEntries(BEHAVIOURS.map(([k, , l]) => [k, l]));
function rng(seed) { return () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; }; }

export const monthScenario = {id: 'M01', group: 'محاكاة شهر كامل', title: 'شهر كامل: 30 موظف، 5 أنواع دوام، تصرفات عشوائية واقعية',
  expect: 'ولا خطأ خادم، ولا بصمة مكررة، والساعات الشهرية منطقية', shifts: ['morning', 'evening', 'night', ['splitA', 'splitB'], 'flexible'],
  async run(t, {days = 31, seed = 7} = {}) {
    const M = '2026-12-01'; const atM = (h, d) => at(h, d, M);
    const rand = rng(seed), pick = () => { let x = rand() * 100; for (const [k, w] of BEHAVIOURS) { if ((x -= w) < 0) return k; } return 'normal'; };
    const events = []; const plan = {};
    t.staff.forEach((who, i) => {
      const shift = [['morning'], ['evening'], ['night'], ['splitA', 'splitB'], ['flexible']][i % 5];
      for (let d = 0; d < days; d++) {
        const b = pick(); (plan[b] ??= 0); plan[b]++;
        for (const pid of shift) {
          const p = PERIODS[pid]; const start = atM(p.start, d); let end = atM(p.end, d); if (end <= start) end += 86400000;
          const jitter = () => Math.round((rand() * 14 - 10) * 60000);
          let inAt = start + jitter(), outAt = end + Math.round(rand() * 15 * 60000);
          if (p.kind === 'flexible') { inAt = atM('09:00', d) + Math.round(rand() * 120) * 60000; outAt = inAt + (6 + rand() * 3) * 3600000; }
          if (b === 'late') inAt = start + (10 + rand() * 40) * 60000;
          if (b === 'veryLate') inAt = start + (61 + rand() * 60) * 60000;
          if (b === 'earlyLeave') outAt = end - (70 + rand() * 90) * 60000;
          let where = near(rand() * 40 - 20, rand() * 40 - 20, 5 + rand() * 20);
          if (b === 'weakGps') where = near(rand() * 60 - 30, rand() * 60 - 30, 60 + rand() * 90);
          if (b === 'edge') where = near(85 + rand() * 20, 0, 3 + rand() * 10);
          if (b === 'far') where = near(500 + rand() * 4000, 0, 10);
          const ev = (kind, time) => ({who, kind, time, where, b, day: d});
          if (b !== 'forgotIn') events.push(ev('in', inAt));
          if (b !== 'forgotOut') events.push(ev('out', outAt));
        }
      }
    });
    events.sort((a, b) => a.time - b.time);
    const outcome = {}; const add = (b, o) => { outcome[b] ??= {}; outcome[b][o] = (outcome[b][o] ?? 0) + 1; };
    let sent = 0, slow = 0;
    const send = async e => {
      sent++; const t0 = Date.now(); let r;
      if (e.b === 'offline' && e.kind === 'in') {
        // captured now, delivered later: send it after the clock moves on
        r = await t.api.deliver(e.who, e.kind, e.where, e.time);
      } else if (e.b === 'retry') {
        const id = randomUUID(); await t.api.punch(e.who, e.kind, e.where, {attemptId: id}); r = await t.api.punch(e.who, e.kind, e.where, {attemptId: id});
      } else if (e.b === 'doubleTap') {
        [r] = await Promise.all([t.api.punch(e.who, e.kind, e.where), t.api.punch(e.who, e.kind, e.where)]);
      } else r = await t.api.punch(e.who, e.kind, e.where);
      slow = Math.max(slow, Date.now() - t0);
      const o = r.status >= 500 ? 'خطأ خادم' : r.data?.receipt ? (r.data.receipt.status === 'accepted' ? 'قُبلت' : 'رُفضت: ' + r.data.receipt.error)
        : r.data?.outsideTimeWindow ? 'حُفظت للمراجعة (خارج الوقت)' : r.data?.saved ? 'قُبلت' : 'رُفضت: ' + (r.data?.error ?? r.status);
      add(e.b, o); if (r.status >= 500) t.check(false, 'خطأ خادم: ' + JSON.stringify(r.data).slice(0, 200));
    };
    // group by minute and send each group together (crowd at shift change)
    for (let i = 0; i < events.length;) {
      const minute = Math.floor(events[i].time / 60000); const group = [];
      while (i < events.length && Math.floor(events[i].time / 60000) === minute) group.push(events[i++]);
      const offline = group.filter(e => e.b === 'offline' && e.kind === 'in'), online = group.filter(e => !offline.includes(e));
      await t.clock(minute * 60000);
      await Promise.all(online.map(send));
      if (offline.length) { await t.clock(minute * 60000 + (5 + rand() * 85) * 60000); await Promise.all(offline.map(send)); await t.clock(minute * 60000); }
    }
    // ── rules that must always hold
    const w = t.api.workspace();
    const dup = new Map();
    for (const p of w.punches) { const k = [p.staffId, p.kind, p.shiftStart ?? p.date + p.time].join('|'); dup.set(k, (dup.get(k) ?? 0) + 1); }
    const dups = [...dup].filter(([, n]) => n > 1);
    t.check(dups.length === 0, `في ${dups.length} حالة بصمتين من نفس النوع لنفس الوردية: ${dups.slice(0, 3).map(([k]) => k).join(' ، ')}`);
    t.check(w.punches.every(p => p.site), 'بصمة محفوظة بدون موقع عمل.');
    const minutes = [], byShift = {}; const shiftName = i => ['صباحي 8 ساعات', 'مسائي 8 ساعات', 'ليلي 8 ساعات', 'فترتين 8 ساعات', 'مرن'][i % 5];
    for (const [i, who] of t.staff.entries()) { const m = await t.worked(who); minutes.push(m); (byShift[shiftName(i)] ??= []).push(m);
      t.check(m >= 0 && m <= days * 16 * 60, `${who.name}: ساعات شهرية غير منطقية (${(m / 60).toFixed(1)} ساعة)`); }
    t.note(`أُرسلت ${sent} بصمة خلال ${days} يوم. انحفظت ${w.punches.length} بصمة، و${(w.rejectedPunchAttempts ?? []).length} محاولة مرفوضة ظاهرة للمدير. أبطأ رد ${slow} ملي ثانية.`);
    t.hours = Object.fromEntries(Object.entries(byShift).map(([k, v]) => [k, +(v.reduce((a, b) => a + b, 0) / v.length / 60).toFixed(1)]));
    t.note('متوسط ساعات الموظف بالشهر: ' + (minutes.reduce((a, b) => a + b, 0) / minutes.length / 60).toFixed(1) + ' ساعة');
    t.stats = Object.entries(outcome).map(([b, o]) => ({behaviour: LABEL[b], count: plan[b], outcomes: o}));
  }};
