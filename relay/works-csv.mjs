// Caltrans and the Scottish register publish one record per line, with doubled quotes inside quoted fields.
// Skip a malformed row rather than shifting a location or time into the wrong column.
export function* csv(input) {
  const lines = typeof input === "string" ? input.split(/\r?\n/) : input;
  let fields;
  for (const line of lines) {
    if (!line) continue;
    if (!fields) { fields = line.split(","); continue; }
    const columns = [];
    let complete = false;
    for (const m of line.matchAll(/("(?:[^"]|"")*"|[^",]*)(,|$)/gy)) {
      columns.push(m[1]);
      if (!m[2]) { complete = true; break; }
      if (columns.length >= fields.length) break;
    }
    if (complete && columns.length === fields.length) {
      yield (k) => columns[fields.indexOf(k)]?.replace(/^"|"$/g, "").replaceAll('""', '"');
    }
  }
}
