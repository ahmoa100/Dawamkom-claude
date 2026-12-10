// Fake company used by every scenario. All names are made up ("موظف 01" ...).
import {hash} from './server.mjs';
export const DAY = '2026-12-14';               // a Monday, Riyadh time
export const SITE = {lat: 24.7136, lng: 46.6753}; // fake office point
export const at = (hhmm, dayOffset = 0, day = DAY) =>
  Date.parse(day + 'T' + hhmm + ':00+03:00') + dayOffset * 86400000;
// A point `north` metres north and `east` metres east of the office.
export const near = (north = 0, east = 0, acc = 10) => ({
  lat: SITE.lat + north / 111320,
  lng: SITE.lng + east / (111320 * Math.cos(SITE.lat * Math.PI / 180)), acc});

export const PERIODS = {
  morning: {id: 'morning', name: 'صباحي', kind: 'fixed', start: '08:00', end: '16:00'},
  evening: {id: 'evening', name: 'مسائي', kind: 'fixed', start: '16:00', end: '00:00'},
  night: {id: 'night', name: 'ليلي', kind: 'fixed', start: '22:00', end: '06:00'},
  splitA: {id: 'splitA', name: 'فترة أولى', kind: 'fixed', start: '08:00', end: '12:00'},
  splitB: {id: 'splitB', name: 'فترة ثانية', kind: 'fixed', start: '16:00', end: '20:00'},
  flexible: {id: 'flexible', name: 'مرن', kind: 'flexible', start: '07:00', end: '19:00'},
};

export function makeCompany({staffCount = 30, shifts = ['morning'], radius = 100, mutate} = {}) {
  const expires = Date.parse('2027-12-31T00:00:00Z');
  const person = (id, name, role, periodIds, extra = {}) => {
    const token = hash('sim-' + id).slice(0, 64);
    return {record: {id, name, role, status: 'Active', branchId: 'hq', periodIds, managerId: role === 'Manager' ? undefined : 'mgr',
      email: id + '@example.test',
      account: {passwordHash: 'simulator', sessionHash: hash(token), sessionExpires: expires, browser: hash(token),
        employeeSessionExpires: expires, managerSessions: role === 'Manager' ? [hash(token)] : undefined}, ...extra},
      who: {id, token, name}};
  };
  const people = [person('mgr', 'مدير تجريبي', 'Manager', ['morning'])];
  for (let i = 1; i <= staffCount; i++) {
    const id = 'emp' + String(i).padStart(2, '0');
    people.push(person(id, 'موظف ' + String(i).padStart(2, '0'), 'Employee', [shifts[(i - 1) % shifts.length]].flat()));
  }
  const workspace = {
    company: 'شركة تجريبية للمحاكاة', staffRoles: ['Employee', 'Manager'], jobTitles: [],
    staff: people.map(p => p.record),
    locations: [{id: 'hq', name: 'المكتب الرئيسي', latitude: SITE.lat, longitude: SITE.lng, radius}],
    requests: [], punches: [], workSchedule: {days: [0, 1, 2, 3, 4, 5, 6]},
    workPeriods: Object.values(PERIODS), workAssignments: [], leaveTypes: [], punchFromAnywhere: false,
  };
  mutate?.(workspace);
  return {workspace, manager: people[0].who, staff: people.slice(1).map(p => p.who)};
}
