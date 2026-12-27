// Trendtest mit VORAB festgelegten Regeln. Nicht nachträglich anpassen, sonst ist der Test wertlos.
const fs = require("fs");
const COINS = ["BTC", "ETH", "SOL", "BNB", "XRP", "ADA", "LTC"];
const COST = 0.0015, DAY = 864e5, START = Date.UTC(2026, 11, 28); // ab hier: echter Vorwärtstest

async function load(c) {
  let end = Date.now(), all = [];
  for (let p = 0; p < 6; p++) {
    const r = await fetch(`https://data-api.binance.vision/api/v3/klines?symbol=${c}USDT&interval=1d&limit=1000&endTime=${end}`);
    if (!r.ok) throw Error(`${c}: Binance antwortet ${r.status}`);
    const k = await r.json();
    if (!k.length) break;
    all = k.concat(all); end = k[0][0] - 1;
  }
  return new Map(all.filter(k => k[6] < Date.now()).map(k => [k[0], +k[4]]));
}

(async () => {
  const data = [];
  for (const c of COINS) data.push(await load(c));
  const days = [...data[0].keys()].sort((a, b) => a - b);
  if (days.length < 1500) throw Error("Zu wenig Kursdaten: " + days.length);
  // Regel: je Münze 1/7. Halb investiert je positivem 30- und 90-Tage-Trend, sonst Bargeld. Montags anpassen.
  const signal = (m, t) => { const c = m.get(t), a = m.get(t - 30 * DAY), b = m.get(t - 90 * DAY); return c && a && b ? ((c > a) + (c > b)) / 2 : 0; };
  const listed = (m, t) => (m.get(t) && m.get(t - 90 * DAY) ? 1 : 0);
  const back = (m, t, n) => Array.from({ length: n }, (_, k) => m.get(t - (k + 1) * DAY)).filter(Boolean);
  // Ausbruch: kaufen bei neuem 50-Tage-Hoch, raus bei neuem 20-Tage-Tief.
  const breakout = (m, t) => { for (let u = t; u >= t - 300 * DAY; u -= DAY) { const c = m.get(u); if (!c) break; if (c > Math.max(...back(m, u, 50))) return m.get(t) ? 1 : 0; if (c < Math.min(...back(m, u, 20))) return 0; } return 0; };
  const average = (m, t) => { const c = m.get(t), a = back(m, t, 100); return c && a.length === 100 && c > a.reduce((x, y) => x + y) / 100 ? 1 : 0; };
  const mix = (m, t) => (signal(m, t) + breakout(m, t) + average(m, t)) / 3; // FESTGELEGT: diese Variante zählt
  function run(rule) {
    let w = COINS.map(() => 0); const out = [];
    for (let i = 90; i < days.length - 1; i++) {
      const t = days[i]; let cost = 0;
      if (new Date(t + DAY).getUTCDay() === 1) {
        const nw = data.map((m, j) => rule(m, t, j) / COINS.length);
        cost = nw.reduce((s, v, j) => s + Math.abs(v - w[j]), 0) * COST; w = nw;
      }
      const r = data.reduce((s, m, j) => { const a = m.get(t), b = m.get(days[i + 1]); return s + (a && b ? w[j] * (b / a - 1) : 0); }, 0);
      out.push({ t: days[i + 1], r: r - cost });
    }
    return out;
  }
  function stats(a) {
    let e = 1, peak = 1, dd = 0;
    for (const x of a) { e *= 1 + x.r; peak = Math.max(peak, e); dd = Math.max(dd, 1 - e / peak); }
    const mean = a.reduce((s, x) => s + x.r, 0) / (a.length || 1);
    const sd = Math.sqrt(a.reduce((s, x) => s + (x.r - mean) ** 2, 0) / (a.length || 1)) || 1;
    return { n: a.length, total: e - 1, year: e ** (365 / (a.length || 1)) - 1, sharpe: mean / sd * Math.sqrt(365), dd };
  }
  const trend = run(mix), hold = run(listed);
  const single = { "Trend 30/90": run(signal), "Ausbruch": run(breakout), "Durchschnitt 100": run(average) };
  // KI-Auswahl: nimmt montags die Strategie, die in den 180 Tagen davor am besten lief.
  const rules = [signal, breakout, average], hist = Object.values(single);
  const sh = a => { const n = a.length || 1, q = a.reduce((x, y) => x + y.r, 0) / n; return q / (Math.sqrt(a.reduce((x, y) => x + (y.r - q) ** 2, 0) / n) || 1); };
  single["KI-Auswahl"] = run((m, t) => { const sc = hist.map(h => sh(h.filter(x => x.t <= t && x.t > t - 180 * DAY))); return rules[sc.indexOf(Math.max(...sc))](m, t); });
  const pct = v => (100 * v).toFixed(1) + " %";
  const line = (n, s) => `${n}: gesamt ${pct(s.total)}, pro Jahr ${pct(s.year)}, Sharpe ${s.sharpe.toFixed(2)}, größter Verlust ${pct(s.dd)}`;
  const out = ["Stand " + new Date().toISOString()]; let passed = true;
  const past = a => a.filter(x => x.t < START);
  for (const [title, from] of [["GANZE VERGANGENHEIT", 0], ["LETZTE 2 JAHRE", START - 730 * DAY]]) {
    const a = stats(past(trend).filter(x => x.t >= from)), b = stats(past(hold).filter(x => x.t >= from));
    const ok = a.total > 0 && a.sharpe > b.sharpe && a.dd < b.dd * 2 / 3;
    passed = passed && ok;
    out.push("", title, line("Mischung", a), line("Nur halten", b), ok ? "bestanden" : "nicht bestanden");
  }
  const f = trend.filter(x => x.t >= START), g = hold.filter(x => x.t >= START);
  out.push("", "PRÜFUNG VERGANGENHEIT: " + (passed ? "BESTANDEN" : "NICHT BESTANDEN"), "", `VORWÄRTSTEST seit 28.12.2026 (${f.length} Tage)`);
  if (f.length) out.push(line("Mischung", stats(f)), line("Nur halten", stats(g)));
  out.push("", "NUR ZUM VERGLEICH (zählt nicht für die Prüfung)");
  for (const [n, a] of Object.entries(single)) out.push(line(n, stats(past(a))), line(n + ", letzte 2 Jahre", stats(past(a).filter(x => x.t >= START - 730 * DAY))));
  const last = days[days.length - 1];
  out.push("", "Signal heute (Anteil investiert): " + COINS.map((c, j) => `${c} ${pct(mix(data[j], last))}`).join(", "));
  fs.writeFileSync("trend.txt", out.join("\n") + "\n");
  console.log(out.join("\n"));
})().catch(e => { console.error(e.message); process.exit(1); });
