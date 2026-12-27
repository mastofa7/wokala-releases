// المواعيد على هيئة ملف تقويم (ICS): تصدّر مواعيدك لتقويم الموبايل، وتشوف تقويم متصدّر من برّه.
const esc = (s) => String(s).replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');
const unescape = (s) => String(s).replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1');
const stamp = (ms) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
// السطر في الملف أقصاه 75 بايت، والباقي بيكمّل بمسافة في أوله.
const fold = (line) => {
  const out = [''];
  for (const ch of line) {
    if (Buffer.byteLength(out.at(-1) + ch) > 73) out.push(' ');
    out[out.length - 1] += ch;
  }
  return out.join('\r\n');
};

export function toIcs(schedules) {
  const rule = (s) => (s.kind === 'daily' ? 'FREQ=DAILY' : s.kind === 'weekly' ? 'FREQ=WEEKLY' : `FREQ=MINUTELY;INTERVAL=${s.minutes}`) + (s.runs_left ? `;COUNT=${s.runs_left}` : '');
  const events = schedules.filter((s) => s.enabled).flatMap((s) => ['BEGIN:VEVENT', `UID:wokala-${s.id}@local`, `DTSTAMP:${stamp(Date.now())}`,
    `DTSTART:${stamp(s.next_at)}`, 'DURATION:PT15M', `RRULE:${rule(s)}`, `SUMMARY:${esc(s.prompt.slice(0, 200))}`, 'END:VEVENT']);
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Wokala Mostafa//AR', ...events, 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n';
}

export function parseIcs(text) {
  const lines = String(text).replace(/\r?\n[ \t]/g, '').split(/\r?\n/);
  const events = []; let current = null;
  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') current = {};
    else if (line === 'END:VEVENT') { if (current?.start) events.push(current); current = null; }
    else if (current) {
      const m = line.match(/^([A-Z-]+)(?:;[^:]*)?:(.*)$/);
      if (!m) continue;
      if (m[1] === 'SUMMARY') current.title = unescape(m[2]).slice(0, 300);
      if (m[1] === 'LOCATION') current.place = unescape(m[2]).slice(0, 200);
      if (m[1] === 'RRULE') current.repeats = true;
      if (m[1] === 'DTSTART') {
        const d = m[2].match(/^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d))?/);
        if (d) current.start = `${d[1]}-${d[2]}-${d[3]}${d[4] ? ` ${d[4]}:${d[5]}${m[2].endsWith('Z') ? ' UTC' : ''}` : ''}`;
      }
    }
  }
  return events.sort((a, b) => a.start.localeCompare(b.start)).slice(0, 500);
}
