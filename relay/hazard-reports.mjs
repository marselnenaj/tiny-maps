// Release points from Norway's landslide database. "Registrert" alone
// means reported. Take only checked records with known positional accuracy.
const register = "https://kart.nve.no/enterprise/rest/services/Skredhendelser1/FeatureServer/1/query?";
const kinds = {
  111: "Steinsprang", 112: "Steinskred", 113: "Fjellskred",
  141: "Kvikkleireskred", 142: "Flomskred", 143: "Leirskred", 144: "Jordskred", 145: "Jordskred",
};
const accuracy = ["Eksakt", "10 m", "50 m", "100 m"];
const checked = ["Godkjent kvalitet A", "Godkjent kvalitet B"];
const query = new URLSearchParams({
  where: "skredtidspunkt IS NOT NULL AND skredtype IN (" + Object.keys(kinds).join(",") +
    ") AND regstatus IN ('" + checked.join("','") + "') AND noyposisjon IN ('" + accuracy.join("','") + "')",
  outFields: "skredtype,skredtidspunkt,skredid,regstatus,noyposisjon,skrednavn",
  orderByFields: "skredtidspunkt DESC", resultRecordCount: 100, outSR: 4326, f: "geojson",
});

export const slides = {
  id: "landslide-nve", name: "NVE · Nasjonal skredhendelsesdatabase",
  href: "https://gis3.nve.no/metadata/tema/Skredhendelse.html", credit: "Norges vassdrags- og energidirektorat (NVE)",
  license: "NLOD", licenseUrl: "https://data.norge.no/nlod", hosts: ["kart.nve.no"], ttl: 21600,
  async load(get, now) {
    const data = JSON.parse(await get(register + query));
    if (data?.type !== "FeatureCollection" || !Array.isArray(data.features)) throw new Error("invalid NVE events");
    const rows = new Map();
    for (const f of data.features) {
      const p = f?.properties, g = f?.geometry;
      if (!Number.isInteger(p?.skredtype) || !Object.hasOwn(kinds, p.skredtype) || !checked.includes(p.regstatus) ||
          !accuracy.includes(p.noyposisjon) || typeof p.skrednavn !== "string" || !p.skrednavn.trim()) continue;
      const start = p.skredtidspunkt, end = start + 90 * 86400000;
      if (!Number.isFinite(start) || start > now || end <= now || g?.type !== "Point" || !Array.isArray(g.coordinates)) continue;
      const [x, y] = g.coordinates;
      if (!Number.isFinite(x) || !Number.isFinite(y) || x < -10 || x > 40 || y < 57 || y > 82) continue;
      const id = /^\{([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})\}$/i.exec(p.skredid)?.[1];
      if (!id) continue;
      rows.set(id, { id, title: p.skrednavn.trim(), area: kinds[p.skredtype], at: [x, y], status: "event", level: 1,
        detail: p.regstatus + " · " + p.noyposisjon, start, end });
    }
    return [...rows.values()];
  },
};

// The Observatory's active summary gives a territory-wide status. No local
// point, no duration inferred from the next refresh. Both codes share one GET.
const summary = "https://data.weather.gov.hk/weatherAPI/opendata/weather.php?dataType=warnsum&lang=en";
const stamp = t => typeof t === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\+08:00$/.test(t) ? Date.parse(t) : NaN;
function hk(id, code, name) {
  return {
    id, name: "Hong Kong Observatory", hosts: ["data.weather.gov.hk"], ttl: 120,
    href: "https://www.hko.gov.hk/en/wxinfo/dailywx/wxwarntoday.htm",
    credit: "© Government of the Hong Kong SAR · Hong Kong Observatory · DATA.GOV.HK",
    license: "DATA.GOV.HK", licenseUrl: "https://data.gov.hk/en/terms-and-conditions",
    async load(get, now) {
      const data = JSON.parse(await get(summary, this.ttl));
      if (!data || typeof data !== "object" || Array.isArray(data) || data.error) throw new Error("invalid HKO summary");
      const w = data[code];
      if (!w || w.actionCode === "CANCEL") return [];
      const start = stamp(w.issueTime), updated = stamp(w.updateTime);
      const end = w.expireTime == null ? now + this.ttl * 1000 : stamp(w.expireTime);
      if (w.code !== code || w.name !== name || w.actionCode !== "ISSUE" || !(start <= updated && updated <= now && end > now)) return [];
      return [{ id: code + start, title: name, area: "Hong Kong", status: "warning", level: 3,
        start, end, openEnded: w.expireTime == null, url: this.href }];
    },
  };
}

export const hkSlide = hk("landslide-hk", "WL", "Landslip Warning");
export const hkTsunami = hk("tsunami-hk", "WTMW", "Tsunami Warning");
