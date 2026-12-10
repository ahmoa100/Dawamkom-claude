// Loaded into the test server with --import. Replaces the server's clock with a
// simulated one that the simulator moves through IPC. Time keeps flowing from the
// value set, so timers inside the server still behave normally.
const RealDate = Date;
let base = Number(process.env.SIM_CLOCK) || RealDate.now(), realAt = RealDate.now();
const now = () => base + (RealDate.now() - realAt);
globalThis.Date = class extends RealDate {
  constructor(...a) { super(...(a.length ? a : [now()])); }
  static now() { return now(); }
};
process.on('message', m => {
  if (m?.clock == null) return;
  base = m.clock; realAt = RealDate.now();
  process.send({ack: m.seq});
});
process.channel?.unref?.();
