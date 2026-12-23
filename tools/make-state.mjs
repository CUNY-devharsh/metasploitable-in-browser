/* Makes the saved moment that the page starts from: docs/image/state.bin.zst.

   The page is opened in Chrome with ?build. The machine starts from its disk, which takes
   a few minutes. When it asks for the user name, has its address, its web servers have
   given their first pages (lab-warm in the machine does that, and lab-agent says when it
   is done), and it has left its disk alone for a while, the emulator writes its state.
   Nobody signs in and nothing is typed.

   usage: node tools/make-state.mjs SITE_FOLDER      needs zstd */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { serve, launch } from "./serve.mjs";

const site = path.resolve(process.argv[2] || "docs");
const QUIET = 20000, AFTER_PROMPT = 60000, LIMIT = 30 * 60000;
const infoFile = path.join(site, "image/info.json"), info = JSON.parse(fs.readFileSync(infoFile, "utf8"));
info.state = null;
fs.writeFileSync(infoFile, JSON.stringify(info, null, 2) + "\n");

const { base, close } = await serve(site);
const browser = await launch();
const context = await browser.newContext({ viewport: { width: 1000, height: 800 }, acceptDownloads: true });
const page = await context.newPage();
const t0 = Date.now(), at = () => `${String(Math.round((Date.now() - t0) / 1000)).padStart(4)} s`;
page.on("pageerror", (e) => console.log(`${at()}  page error: ${String(e).slice(0, 200)}`));
/* the pieces of the disk that are on their way, and when the last one arrived */
let onTheWay = 0, lastPiece = Date.now();
const piece = (request) => request.url().includes("/image/d/disk-");
page.on("request", (r) => { if (piece(r)) onTheWay++; });
page.on("requestfinished", (r) => { if (piece(r)) { onTheWay--; lastPiece = Date.now(); } });
page.on("requestfailed", (r) => { if (piece(r)) { onTheWay--; lastPiece = Date.now(); console.log(`${at()}  a piece of the disk did not load: ${r.url().slice(-40)}`); } });

await page.goto(base + "?build");
await page.waitForFunction(() => window.labMachine, null, { timeout: 120000 });
let promptAt = 0, warmAt = 0, last = "";
for (;;) {
    await page.waitForTimeout(5000);
    if (Date.now() - t0 > LIMIT) { console.log("the machine did not get ready in half an hour"); await browser.close(); close(); process.exit(1); }
    const s = await page.evaluate(() => ({ ready: window.labMachine.isRunning(), net: window.labMachine.network(), agent: window.labMachine.agent().alive, warm: window.labMachine.agent().warm, tail: window.labMachine.screenText().trimEnd().split("\n").pop().trim().slice(0, 70) }));
    if (s.tail !== last) { console.log(`${at()}  ${s.tail}`); last = s.tail; }
    if (s.ready && !promptAt) { promptAt = Date.now(); console.log(`${at()}  the machine asks for the user name on its screen and in the terminal. Address: ${s.net.state === "ready" ? s.net.address : "none yet"}. The agent ${s.agent ? "answers" : "does not answer yet"}.`); }
    if (s.warm && !warmAt) { warmAt = Date.now(); console.log(`${at()}  the web servers of the machine have given their first pages`); }
    if (promptAt && s.agent && s.warm && s.net.state === "ready" && Date.now() - promptAt > AFTER_PROMPT && onTheWay === 0 && Date.now() - lastPiece > QUIET) break;
}
const raw = path.join(site, "image/state.bin");
const [download] = await Promise.all([page.waitForEvent("download", { timeout: 300000 }), page.evaluate(() => window.labMachine.saveState())]);
await download.saveAs(raw);
const network = await page.evaluate(() => window.labMachine.network());
await browser.close();
close();
execFileSync("zstd", ["-q", "-19", "-T0", "-f", "--rm", raw, "-o", raw + ".zst"]);
info.state = { url: "image/state.bin.zst", bytes: fs.statSync(raw + ".zst").size, machine: network.machine };
fs.writeFileSync(infoFile, JSON.stringify(info, null, 2) + "\n");
console.log(`${at()}  state written: ${info.state.bytes} bytes, made as machine ${network.machine}`);
