// A street's calendar belongs to the town, independent of the time on the relay or the visitor's device.
// End dates without a time include the whole day, even when the clocks change.
const zones = new Map();
export function localTime(value, zone, endDay = false) {
  if (typeof value !== "string") return null;
  const s = value.trim().replace(" ", "T");
  const m = /^(\d{4}-\d\d-\d\d)(?:T(\d\d:\d\d(?::\d\d(?:\.\d+)?)?)(Z|[+-]\d\d:?\d\d)?)?$/.exec(s);
  if (!m) return null;
  const midnight = Date.parse(m[1]);
  if (!Number.isFinite(midnight) || new Date(midnight).toISOString().slice(0, 10) !== m[1]) return null;
  if (m[3]) {
    const t = Date.parse(s);
    return Number.isFinite(t) ? t : null;
  }
  const clock = m[2] ? Date.parse(s + "Z") : midnight + (endDay ? 86400000 : 0);
  if (!Number.isFinite(clock)) return null;
  if (!zones.has(zone)) zones.set(zone, new Intl.DateTimeFormat("en", { timeZone: zone, timeZoneName: "longOffset" }));
  const fmt = zones.get(zone);
  let t = clock;
  for (let i = 0; i < 3; i++) {
    const offset = /GMT([+-])(\d\d):(\d\d)/.exec(fmt.format(t));
    const minutes = offset ? (offset[1] === "+" ? 1 : -1) * (Number(offset[2]) * 60 + Number(offset[3])) : 0;
    const candidate = clock - minutes * 60000;
    if (t === candidate) return t;
    t = candidate;
  }
  return null;  // a local time skipped in spring
}
