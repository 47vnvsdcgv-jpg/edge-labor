// Spielt die Prüfung auf echten Kursen nach und zerlegt das Ergebnis. Ändert keinen Trainingsstand.
const fs = require("fs");
const { chromium } = require("playwright");
(async () => {
  let html = fs.readFileSync("index.html", "utf8");
  const mark = "got.push({t:e.t,r:best.r,r2:best.r-best.f[1]});base.push(e.c[Math.floor(rnd()*e.c.length)].r)}";
  const spy = "const z=e.c[Math.floor(rnd()*e.c.length)];if(e.t>=from){got.push({t:e.t,r:best.r,r2:best.r-best.f[1]});base.push(z.r)}(window.dbg=window.dbg||[]).push({x:e.t>=from,m:e.m,r:best.r,z:z.r,p:bp,k:best.f.slice(9,21).indexOf(1),d:best.f[5],c:best.f[1],n:e.c.length})}";
  const old = "if(e.t>=from){" + mark + "}";
  if (!html.includes(old)) throw Error("Stelle in index.html nicht gefunden");
  html = html.replace(old, () => spy);
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.route("http://app.local/", r => r.fulfill({ contentType: "text/html; charset=utf-8", body: html }));
  await page.goto("http://app.local/");
  await page.waitForFunction(() => window.ki && window.ki.real, null, { timeout: 120000 });
  const res = await page.evaluate(() => window.ki.real.auto());
  const all = (await page.evaluate(() => window.dbg || [])).filter(t => Number.isFinite(t.r));
  await browser.close();
  const avg = a => a.length ? (a.reduce((s, v) => s + v, 0) / a.length).toFixed(3) : "-";
  const clip = v => Math.max(-3, Math.min(5, v));
  const line = (name, a) => `${name}: n=${a.length} KI=${avg(a.map(t => t.r))} Zufall=${avg(a.map(t => t.z).filter(Number.isFinite))} gekappt=${avg(a.map(t => clip(t.r)))} Kosten=${avg(a.map(t => t.c))} Vorhersage=${avg(a.map(t => t.p))}`;
  const out = [new Date().toISOString(), JSON.stringify(res.n)];
  for (const [title, set] of [["VOR DER PRÜFUNG", all.filter(t => !t.x)], ["PRÜFUNG", all.filter(t => t.x)]]) {
    out.push("", line(title, set));
    for (const [label, key] of [["Markt", t => t.m], ["Signal", t => t.k], ["Richtung", t => t.d], ["Auswahl", t => t.n > 1 ? "mehrere" : "eins"]])
      for (const v of [...new Set(set.map(key))].sort()) out.push(line(`  ${label} ${v}`, set.filter(t => key(t) === v)));
    const s = set.map(t => t.r).sort((a, b) => a - b);
    out.push(`  Schlechteste: ${s.slice(0, 8).map(v => v.toFixed(1)).join(" ")}`, `  Beste: ${s.slice(-8).map(v => v.toFixed(1)).join(" ")}`, `  Unter -3 R: ${s.filter(v => v < -3).length}`);
  }
  fs.writeFileSync("diagnose.txt", out.join("\n") + "\n");
  console.log(out.join("\n"));
})().catch(e => { console.error(e); process.exit(1); });
