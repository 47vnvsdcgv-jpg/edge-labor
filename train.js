// Lädt die App unsichtbar, lässt sie trainieren und speichert den Stand.
const fs = require("fs");
const { chromium } = require("playwright");
const FILE = "training/stand.json";

(async () => {
  let old = {};
  if (fs.existsSync(FILE)) old = JSON.parse(fs.readFileSync(FILE, "utf8")); // kaputte Datei: abbrechen, nicht überschreiben
  const browser = await chromium.launch();
  let state = old.state, candles = old.candles, error = null;
  try {
    const page = await browser.newPage();
    await page.route("http://app.local/", r => r.fulfill({ contentType: "text/html; charset=utf-8", body: fs.readFileSync("index.html", "utf8") }));
    if (state) await page.addInitScript(s => localStorage.setItem("el_real_v1", s), JSON.stringify(state));
    await page.goto("http://app.local/");
    await page.waitForFunction(() => window.ki && window.ki.real, null, { timeout: 120000 });
    const res = await page.evaluate(() => window.ki.real.auto());
    const short = Object.entries(res.n).filter(([, n]) => n < 600);
    if (short.length || !res.R.frozen) throw Error("Zu wenig Kursdaten: " + JSON.stringify(res.n));
    state = res.R; candles = res.n;
  } catch (e) { error = String(e.message || e).slice(0, 300); }
  await browser.close();
  fs.mkdirSync("training", { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify({ at: new Date().toISOString(), error, candles, state }));
  console.log(error || "Training erfolgreich");
  for (const [name, j] of [["Prüfung", state && state.exam], ["Vorwärtstest", state && state.fwd]])
    if (j) console.log(`${name}: ${j.n} Trades, Schnitt ${j.m.toFixed(3)} R, vorsichtig ${j.low.toFixed(3)} R`);
  if (error) process.exitCode = 1;
})();
