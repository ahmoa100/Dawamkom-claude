// Runs every scenario on a fresh private copy of the server and writes a report.
// Usage: node run.mjs <path-to-dawamkom-code> [output-folder] [scenario-id ...]
import fs from 'node:fs'; import path from 'node:path'; import {pathToFileURL} from 'node:url';
import {startServer} from './lib/server.mjs';
import {makeCompany} from './lib/company.mjs';
import {scenarios as base} from './scenarios.mjs';
import {monthScenario} from './month.mjs';
const scenarios = [...base, monthScenario];
import {writeReport} from './lib/report.mjs';

const [codeDir, outDir = 'sim-output', ...only] = process.argv.slice(2);
if (!codeDir) { console.error('Usage: node run.mjs <code-folder> [output-folder] [ids...]'); process.exit(2); }
const code = path.resolve(codeDir);
const {monthlyEmployeeSummary} = await import(pathToFileURL(path.join(code, 'monthly-employee-mail.mjs')).href);
const list = only.length ? scenarios.filter(s => only.includes(s.id)) : scenarios;
const results = [];
for (const sc of list) {
  const company = makeCompany({shifts: sc.shifts ?? ['morning'], mutate: sc.setup});
  const checks = [], notes = []; let slowest = 0; let api; var stats, hours;
  const started = Date.now();
  try {
    api = await startServer({codeDir: code, workspace: company.workspace, clock: Date.parse('2026-12-14T06:00:00+03:00')});
    const call = api.call.bind(api);
    api.call = async (...a) => { const t0 = Date.now(); const r = await call(...a); slowest = Math.max(slowest, Date.now() - t0);
      if (r.status >= 500) checks.push({ok: false, severity: 'problem', msg: `خطأ في الخادم (${r.status}) على ${a[0]}: ${JSON.stringify(r.data).slice(0, 200)}`}); return r; };
    const t = {api, staff: company.staff, manager: company.manager, s: i => company.staff[i],
      clock: ms => api.setClock(ms),
      check: (cond, msg, severity = 'problem') => checks.push({ok: Boolean(cond), severity, msg}),
      note: msg => notes.push(msg), lastSlowest: () => slowest,
      worked: async who => { const w = api.workspace(); const p = w.staff.find(x => x.id === who.id);
        return monthlyEmployeeSummary(w, p, '2026-12', Date.parse('2026-12-31T12:00:00+03:00')).workedMinutes; }};
    await sc.run(t);
    var stats = t.stats, hours = t.hours;
  } catch (e) { checks.push({ok: false, severity: 'problem', msg: 'السيناريو توقف بخطأ: ' + (e.stack ?? e).toString().slice(0, 400)}); }
  finally { await api?.stop(); }
  const failed = checks.filter(c => !c.ok);
  const status = failed.some(c => c.severity === 'problem') ? 'problem' : failed.length ? 'risk' : 'pass';
  results.push({id: sc.id, group: sc.group, title: sc.title, expect: sc.expect, status, failed: failed.map(c => c.msg), notes, stats, hours, ms: Date.now() - started, slowest});
  console.log(`${status.padEnd(7)} ${sc.id} ${sc.title}`); for (const f of failed) console.log('        - ' + f.msg);
}
fs.mkdirSync(outDir, {recursive: true});
fs.writeFileSync(path.join(outDir, 'results.json'), JSON.stringify(results, null, 2));
writeReport(results, outDir, {code});
const c = s => results.filter(r => r.status === s).length;
console.log(`\n${results.length} scenarios: ${c('pass')} pass, ${c('risk')} risk, ${c('problem')} problem`);
