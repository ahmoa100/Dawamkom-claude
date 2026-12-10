// Starts a private copy of the Dawamkom server with a fake company, on this machine only.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import {spawn} from 'node:child_process'; import {pathToFileURL} from 'node:url';
import {createHash, randomUUID} from 'node:crypto';
export const hash = v => createHash('sha256').update(v).digest('hex');
export const COMPANY_ID = '5e5e5e5e-0000-4000-8000-000000000001';
const OWNER = 'f'.repeat(64);

let template = null;
function prepare(codeDir) {
  if (template) return template;
  template = fs.mkdtempSync(path.join(os.tmpdir(), 'dawamkom-sim-code-'));
  for (const f of fs.readdirSync(codeDir).filter(f => f.endsWith('.mjs') || f.endsWith('.pem')))
    fs.copyFileSync(path.join(codeDir, f), path.join(template, f));
  fs.cpSync(path.join(codeDir, 'public'), path.join(template, 'public'), {recursive: true});
  if (fs.existsSync(path.join(codeDir, 'dawamkom-ios'))) fs.cpSync(path.join(codeDir, 'dawamkom-ios'), path.join(template, 'dawamkom-ios'), {recursive: true, filter: s => !s.includes('node_modules')});
  return template;
}

export async function startServer({codeDir, workspace, clock}) {
  const src = prepare(codeDir);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dawamkom-sim-run-'));
  for (const f of fs.readdirSync(src)) {
    if (fs.statSync(path.join(src, f)).isDirectory()) fs.symlinkSync(path.join(src, f), path.join(dir, f));
    else fs.copyFileSync(path.join(src, f), path.join(dir, f));
  }
  const file = path.join(dir, '.dawamkom-partners.json');
  fs.writeFileSync(file, JSON.stringify({partners: [{id: COMPANY_ID, name: workspace.company, email: 'owner@example.test',
    account: {passwordHash: 'simulator', sessionHash: hash(OWNER), sessionExpires: clock + 400 * 86400000}, workspace}],
    profile: {name: 'Simulator'}, demoCompanyStatus: 'deleted'}));
  const env = {...process.env, PORT: '0', DAWAMAK_HOST: '127.0.0.1', DAWAMAK_RUNTIME_MODE: 'live', SIM_CLOCK: String(clock)};
  for (const k of Object.keys(env)) if (/AWS|STORAGE|SES|MAIL|OAUTH|GOOGLE|VAPID|PUSH|BOOTSTRAP|SAMPLE|EXPO|GEMINI|DOCUMENT_AI|QUEUED_PUNCH/.test(k) || k === 'DAWAMAK_PORT') delete env[k];
  const child = spawn(process.execPath, ['--import', pathToFileURL(path.resolve(import.meta.dirname, 'clock.mjs')).href, 'server.mjs'],
    {cwd: dir, env, stdio: ['ignore', 'pipe', 'pipe', 'ipc']});
  let log = '';
  child.stderr.on('data', v => { log += v; });
  const port = await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(Error('Server startup timeout\n' + log)), 20000);
    child.stdout.on('data', v => { log += v; const m = String(v).match(/port (\d+)/); if (m) { clearTimeout(t); resolve(m[1]); } });
    child.on('exit', c => { clearTimeout(t); reject(Error('Server exited ' + c + '\n' + log)); });
  });
  const base = `http://127.0.0.1:${port}/company/${COMPANY_ID}`;
  let seq = 0;
  const api = {
    base, dir, get log() { return log; },
    setClock: ms => new Promise(resolve => { const s = ++seq; const on = m => { if (m?.ack === s) { child.off('message', on); resolve(); } }; child.on('message', on); child.send({clock: ms, seq: s}); }),
    async call(route, who, body, {method} = {}) {
      const headers = {'Content-Type': 'application/json'};
      if (who === 'owner') headers.Cookie = 'dawamkom_company=' + OWNER;
      else if (who) headers.Cookie = `dawamkom_employee=${who.token}; dawamkom_employee_session=${who.token}`;
      if (who?.userAgent) headers['User-Agent'] = who.userAgent;
      const r = await fetch(base + route, {method: method ?? (body ? 'POST' : 'GET'), headers, ...(body ? {body: JSON.stringify(body)} : {})});
      const text = await r.text(); let data; try { data = JSON.parse(text); } catch { data = text.slice(0, 300); }
      return {status: r.status, data};
    },
    punch(who, kind, where = {}, extra = {}) {
      return api.call('/api/employee/punch', who, {kind, latitude: where.lat, longitude: where.lng, accuracy: where.acc, ...extra});
    },
    deliver(who, kind, where, capturedAt, extra = {}) {
      return api.call('/api/employee/punch-delivery', who, {kind, latitude: where.lat, longitude: where.lng, accuracy: where.acc,
        punchId: extra.punchId ?? randomUUID(), capturedAt, queuedStaffId: who.id, companyId: COMPANY_ID, ...extra});
    },
    session: who => api.call('/api/employee/session', who),
    workspace: () => JSON.parse(fs.readFileSync(file, 'utf8')).partners[0].workspace,
    async stop() { if (child.exitCode == null) { child.kill(); await new Promise(r => child.once('close', r)); } fs.rmSync(dir, {recursive: true, force: true}); },
  };
  return api;
}
