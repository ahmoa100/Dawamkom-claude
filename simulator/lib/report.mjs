// Writes report.html (Arabic, right-to-left, opens in any browser) from the results.
import fs from 'node:fs'; import path from 'node:path';
const FIX = {
  L03: 'قبول البصمة إذا كان الموظف داخل النطاق وكانت دقة الجوال معقولة (مثلاً أقل من 100 متر)، بدل اشتراط أن يكون (المسافة + هامش الخطأ) داخل النطاق. أو أن يطلب التطبيق قراءة موقع ثانية تلقائياً قبل الرفض.',
  L04: 'نفس حل L03. وإضافة رسالة أوضح للموظف: "إشارة الموقع ضعيفة، اطلع قرب نافذة أو باب وحاول مرة ثانية".',
  L13: 'تحذير المدير عند ضبط نطاق أقل من 50 متر: "النطاق الصغير قد يمنع الموظفين من البصمة".',
  O02: 'إذا أعاد الموظف نفس البصمة خلال دقائق، يرد التطبيق بـ "بصمتك مسجلة الساعة 07:55" بلون أخضر بدل رسالة الخطأ.',
  O06: 'عند وصول بصمة دخول مخزّنة متأخرة، تُقبل إذا كان وقتها يسبق الخروج المسجل لنفس الوردية.',
  O07: 'السماح بفرق دقائق قليلة بين ساعة الجوال والخادم (مثلاً 5 دقائق) واعتماد وقت الخادم إذا كان وقت الجوال في المستقبل.',
  O08: 'إذا كان الفرق بين وقت البصمة ووقت وصولها أكثر من 15 دقيقة، تُعلَّم البصمة "وصلت متأخرة" وتظهر للمدير.',
  A03: 'حصر قبول الوقت القادم من الجوال على البصمات اللي فعلاً انحفظت بدون نت، وتعليم أي بصمة وصلت متأخرة للمدير (نفس حل O08).',
};
const esc = s => String(s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
const AR = {pass: 'سليم', risk: 'خطر محتمل', problem: 'مشكلة'};
const MSG = [[/Location accuracy is too low.*/, 'دقة الموقع ضعيفة'], [/You are outside the approved workplace area\./, 'خارج نطاق العمل'],
  [/Use an attendance correction for this punch\./, 'استخدم طلب تصحيح'], [/You have already clocked in\./, 'سجلت دخولك مسبقاً'], [/You have already clocked out\./, 'سجلت خروجك مسبقاً']];
const ar = s => MSG.reduce((x, [re, to]) => x.replace(re, to), String(s));

export function writeReport(results, outDir, {code} = {}) {
  const count = s => results.filter(r => r.status === s).length;
  const findings = results.filter(r => r.status !== 'pass');
  const month = results.find(r => r.stats);
  const groups = [...new Set(results.map(r => r.group))];
  const html = `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>تقرير محاكاة البصمة — دوامكم</title><style>
:root{--bg:#f6f5f1;--card:#fff;--ink:#1f2a24;--mute:#66736b;--line:#e4e1d8;--ok:#2f7d4f;--warn:#b7791f;--bad:#b83a3a}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.7 system-ui,"Segoe UI",Tahoma,sans-serif}
main{max-width:980px;margin:0 auto;padding:32px 20px 60px}h1{font-size:28px;margin:0 0 4px}h2{font-size:20px;margin:36px 0 12px}
.sub{color:var(--mute);margin:0 0 24px}.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px}
.stat{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:16px}.stat b{display:block;font-size:30px}
.f{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:16px 18px;margin:0 0 12px;border-inline-start:5px solid var(--warn)}
.f.problem{border-inline-start-color:var(--bad)}.f h3{margin:0 0 6px;font-size:17px}.f p{margin:6px 0}.fix{background:#f1f7f2;border-radius:10px;padding:8px 12px}
.tag{display:inline-block;white-space:nowrap;font-size:13px;padding:1px 10px;border-radius:99px;background:#eee;margin-inline-start:6px}.tag.pass{background:#e3f2e8;color:var(--ok)}.tag.risk{background:#fbf0dc;color:var(--warn)}.tag.problem{background:#f8e1e1;color:var(--bad)}
table{width:100%;border-collapse:collapse;background:var(--card);border:1px solid var(--line);border-radius:14px;overflow:hidden;font-size:15px}
th,td{padding:9px 12px;border-bottom:1px solid var(--line);text-align:right;vertical-align:top}th{background:#efede6;font-weight:600}.id{color:var(--mute);font-family:ui-monospace,monospace;font-size:13px}
small{color:var(--mute)}</style></head><body><main>
<h1>تقرير محاكاة البصمة</h1>
<p class="sub">شركة وهمية فيها مدير و30 موظف بأسماء وهمية وخمسة أنواع دوام. التجارب تمت على نسخة خاصة من كود دوامكم، بدون أي اتصال بالموقع الحقيقي أو بياناته. تاريخ التشغيل: ${new Date().toISOString().slice(0, 10)}${code ? ` · نسخة الكود: <span class="id">${esc(path.basename(code))}</span>` : ''}</p>
<div class="cards"><div class="stat"><small>حالات مُختبرة</small><b>${results.length}</b></div>
<div class="stat"><small>سليمة</small><b style="color:var(--ok)">${count('pass')}</b></div>
<div class="stat"><small>خطر محتمل</small><b style="color:var(--warn)">${count('risk')}</b></div>
<div class="stat"><small>مشاكل</small><b style="color:var(--bad)">${count('problem')}</b></div>
${month ? `<div class="stat"><small>بصمات في محاكاة الشهر</small><b>${esc((month.notes[0].match(/\d+/) ?? [''])[0])}</b></div>` : ''}</div>
<p><small><b>مشكلة</b> = التطبيق يتصرف غلط. <b>خطر محتمل</b> = التطبيق يشتغل مثل ما انكتب، لكن في الواقع ممكن يزعج الموظفين أو يفتح باب تلاعب.</small></p>
<h2>أهم ما وجدناه</h2>
${findings.length ? findings.map(r => `<div class="f ${r.status}"><h3>${esc(r.title)} <span class="tag ${r.status}">${AR[r.status]}</span> <span class="id">${r.id}</span></h3>
<p><b>المتوقع:</b> ${esc(r.expect)}</p>${r.failed.map(m => `<p><b>اللي صار:</b> ${esc(ar(m))}</p>`).join('')}
${FIX[r.id] ? `<p class="fix"><b>الحل المقترح:</b> ${esc(FIX[r.id])}</p>` : ''}</div>`).join('') : '<p>ما فيه مشاكل.</p>'}
${month ? `<h2>محاكاة شهر كامل</h2><p>${month.notes.map(esc).join('<br>')}</p>
${month.hours ? `<table><tr><th>نوع الدوام</th><th>متوسط الساعات المسجلة بالشهر</th></tr>${Object.entries(month.hours).map(([k, v]) => `<tr><td>${esc(k)}</td><td>${v} ساعة <small>(المجدول تقريباً 248)</small></td></tr>`).join('')}</table><p><small>الفرق عن 248 ساعة سببه الأيام اللي فيها نسيان أو تأخير أو GPS ضعيف في المحاكاة، وهذا متوقع.</small></p>` : ''}
<table><tr><th>التصرف</th><th>عدد الأيام</th><th>وش صار للبصمات</th></tr>
${month.stats.map(s => `<tr><td>${esc(s.behaviour)}</td><td>${s.count}</td><td>${Object.entries(s.outcomes).map(([o, n]) => `${esc(ar(o))}: <b>${n}</b>`).join('<br>')}</td></tr>`).join('')}</table>` : ''}
<h2>كل الحالات</h2>
${groups.map(g => `<h3>${esc(g)}</h3><table><tr><th style="width:60px">رقم</th><th>الحالة</th><th>المتوقع</th><th style="width:110px">النتيجة</th></tr>
${results.filter(r => r.group === g).map(r => `<tr><td class="id">${r.id}</td><td>${esc(r.title)}${r.notes.length && !r.stats ? `<br><small>${r.notes.map(n => esc(ar(n))).join('<br>')}</small>` : ''}</td><td>${esc(r.expect)}</td><td><span class="tag ${r.status}">${AR[r.status]}</span></td></tr>`).join('')}</table>`).join('')}
</main></body></html>`;
  fs.writeFileSync(path.join(outDir, 'report.html'), html);
}
