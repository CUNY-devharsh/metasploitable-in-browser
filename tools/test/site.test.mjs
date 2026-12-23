/* Tests of the built site in a real browser.

   The site is served at one local address together with the published CTF Terminal and
   the published 32-bit Kali of the same account, because the lab machines of one web
   address share a network.

   1. The CTF Terminal takes machine number 1. The Metasploitable page then starts from
      its saved moment as machine 2 and must change to the address 10.0.0.2.
   2. The CTF Terminal pings it. Someone signs in at its terminal. The terminal fits its box, keeps
      earlier lines, fills the screen on request, and the cyberchef command works in the machine.
   3. A 32-bit Kali tab reaches it: ping, open services, the start page of its web server.
   4. Start over.

   Run: node tools/test/site.test.mjs SITE_FOLDER
   or:  node tools/test/site.test.mjs https://cuny-devharsh.github.io/metasploitable-in-browser/
   BROWSER=firefox|webkit|msedge runs it in another browser. NO_KALI=1 leaves part 3 out.
   LAB_LOCAL_CTF=FOLDER takes the CTF Terminal from a folder of this computer, for a change that is not published yet. */
import { serve, launch } from "../serve.mjs";

const site = process.argv[2];
if (!site) { console.error("usage: node tools/test/site.test.mjs SITE_FOLDER, or the web address of the published site"); process.exit(2); }
/* a web address in place of the folder tests the published site, beside the other published sites */
const { origin, base, close } = /^https?:/.test(site) ? { origin: new URL(site).origin, base: site.endsWith("/") ? site : site + "/", close() {} } : await serve(site);
const browser = await launch();
const context = await browser.newContext({ viewport: { width: 1366, height: 768 } });
const t0 = Date.now(), at = () => `${String(Math.round((Date.now() - t0) / 1000)).padStart(4)} s`;
let passed = 0, failed = 0;
const check = (name, ok, detail = "") => { console.log(`${at()}  ${ok ? "ok  " : "FAIL"} ${name}${!ok && detail ? "\n        " + String(detail).replace(/\s+/g, " ").slice(0, 400) : ""}`); if (ok) passed++; else failed++; };
const problems = [];

/* 1 */
const ctf = await context.newPage();
await ctf.goto(origin + "/ctf-terminal/");
await ctf.waitForFunction(() => window.ctf && window.ctf.ready, null, { timeout: 120000 });
const run = (line) => ctf.evaluate((s) => window.ctf.run(s, ""), line);
let r = await run("ip -br a | tail -1");
check("the CTF Terminal has machine number 1", /10\.0\.0\.1\/24/.test(r.out), r.out + r.err);

const msf = await context.newPage();
msf.on("pageerror", (e) => problems.push(String(e).slice(0, 200)));
const opened = Date.now();
await msf.goto(base);
await msf.waitForFunction(() => window.labMachine && window.labMachine.isRunning(), null, { timeout: 240000, polling: 250 });
const ranAfter = Date.now() - opened;
await msf.waitForFunction(() => window.labMachine.network().state === "ready", null, { timeout: 120000, polling: 250 }).catch(() => {});
let net = await msf.evaluate(() => window.labMachine.network());
console.log(`${at()}  the machine ran ${ranAfter} ms after the page was opened and had its address after ${Date.now() - opened} ms`);
check("from its saved moment the machine is machine 2 with the address 10.0.0.2", net.machine === 2 && net.state === "ready", JSON.stringify(net));
check("it got a no for the address it had when the moment was saved, and asked again", net.dhcp.some((d) => d.startsWith("nak")) && net.dhcp.includes("discover") && net.dhcp[net.dhcp.length - 1] === "ack", JSON.stringify(net.dhcp));
const term = () => msf.evaluate(() => (window.labMachine ? window.labMachine.terminalText() : "")).catch(() => "");
const termHas = (re, ms) => msf.waitForFunction((source) => new RegExp(source, "m").test(window.labMachine.terminalText().trimEnd()), re.source, { timeout: ms, polling: 300 }).then(() => true, () => false);
check("its terminal shows the login prompt, and so does the screen of the emulated PC", await termHas(/metasploitable login:\s*$/, 30000) && /metasploitable login:/.test(await msf.evaluate(() => window.labMachine.screenText())), await term());
check("the page says which machine it is", /The machine is running\. It is machine 2 at 10\.0\.0\.2\./.test(await msf.textContent("#status-text")) && /machine 1 \(CTF Terminal\) at 10\.0\.0\.1/.test(await msf.textContent("#net")), await msf.textContent("#net"));

/* 2 */
await msf.waitForTimeout(1500);
r = await run("ping -c 3 -i 0.5 10.0.0.2");
check("the CTF Terminal pings it", /3 packets transmitted, 3 received/.test(r.out), r.out + r.err);
r = await run("ip neigh | grep '10.0.0.2 '");
check("on the network it has the hardware address of machine 2", /52:54:00:4c:41:02/.test(r.out), r.out);
r = await run("ping -c 1 -W 2 10.0.0.254");
check("the DHCP server of the page is not on the network", /100% packet loss/.test(r.out), r.out);
await msf.click("#terminal");
const type = (text) => msf.evaluate((t) => window.labMachine.type(t), text);
await type("msfadmin\r");
await termHas(/Password:\s*$/, 90000);
await type("msfadmin\r");
const signedIn = await termHas(/msfadmin@metasploitable:~\$\s*$/, 120000);
/* one command in the machine: what it printed, without the command line */
let mark = 0;
const shell = async (line, seconds = 120) => {
    const tag = "E" + (++mark) + "ND";
    await type(`${line}; echo ${tag.slice(0, 1)}''${tag.slice(1)}\r`);
    await termHas(new RegExp("^" + tag + "\\s*$"), seconds * 1000);
    const all = (await term()).split("\n").map((l) => l.trimEnd()), to = all.lastIndexOf(tag);
    let from = to; while (from > 0 && !all[from - 1].includes("msfadmin@metasploitable")) from--;
    return to < 0 ? "(no answer)" : all.slice(from, to).join("\n").trim();
};
let o = await shell("ifconfig eth0 | grep 'inet addr'");
check("someone can sign in at its terminal, and the machine itself has 10.0.0.2", signedIn && /inet addr:10\.0\.0\.2\s+Bcast:10\.0\.0\.255\s+Mask:255\.255\.255\.0/.test(o), o);
const size = await msf.evaluate(() => ({ rows: window.labMachine.terminal().rows, cols: window.labMachine.terminal().cols }));
o = await shell("stty size; tty");
check("the machine knows how many rows and columns the terminal has", o.includes(`${size.rows} ${size.cols}`) && /ttyS0/.test(o), `${JSON.stringify(size)} ${o}`);
const box = await msf.evaluate(() => { const s = document.getElementById("screen").getBoundingClientRect(), x = document.querySelector("#terminal .xterm-screen").getBoundingClientRect(); return { box: Math.round(s.height), text: Math.round(x.height), under: Math.round(s.bottom - x.bottom) }; });
check("the terminal fills its box: less than two lines of empty space under it", box.under < 40, JSON.stringify(box));
await shell("for i in $(seq 1 150); do echo line $i; done");
const kept = await msf.evaluate(() => { const b = window.labMachine.terminal().buffer.active; return { above: b.baseY, text: window.labMachine.terminalText().includes("line 1\n") }; });
check("lines that left the top of the terminal are kept", kept.above > 100 && kept.text, JSON.stringify(kept));
await msf.mouse.move(500, 380); await msf.mouse.wheel(0, -500); await msf.waitForTimeout(500);
const wheel = await msf.evaluate(() => { const b = window.labMachine.terminal().buffer.active; return { shown: b.viewportY, end: b.baseY }; });
check("the mouse wheel scrolls back to them", wheel.shown < wheel.end, JSON.stringify(wheel));
await msf.evaluate(() => window.labMachine.terminal().scrollToBottom());
if (await msf.evaluate(() => document.fullscreenEnabled === true)) {
    await msf.click("#btn-full"); await msf.waitForTimeout(1500);
    const full = await msf.evaluate(() => { const s = document.getElementById("screen").getBoundingClientRect(), x = document.querySelector("#terminal .xterm-screen").getBoundingClientRect(), t = window.labMachine.terminal(); return { element: document.fullscreenElement && document.fullscreenElement.id, box: [Math.round(s.width), Math.round(s.height)], window: [innerWidth, innerHeight], under: Math.round(s.bottom - x.bottom), rows: t.rows, cols: t.cols }; });
    o = await shell("stty size");
    check("Full screen gives the whole screen to the terminal, and the machine learns the new size", full.element === "screen" && full.box[0] >= full.window[0] - 2 && full.box[1] >= full.window[1] - 2 && full.under < 40 && full.rows > size.rows && o.includes(`${full.rows} ${full.cols}`), `${JSON.stringify(full)} ${o}`);
    await msf.evaluate(() => document.exitFullscreen()); await msf.waitForTimeout(1200);
    o = await shell("stty size");
    check("after full screen the terminal has its first size again", o.includes(`${size.rows} ${size.cols}`), o);
} else console.log(`${at()}  this browser has no full screen for pages here: the two checks of Full screen are left out`);
const bridge = await msf.waitForFunction(() => !!window.labCyberchef, null, { timeout: 20000, polling: 500 }).then(() => true, () => false);
o = bridge ? await shell("echo hello | cyberchef to-base64; echo; to-hex -s hi; echo; cyberchef md5 -s hello; echo", 180) : "the CTF Terminal of this web address does not serve this machine yet (its lab/lab-machine.js has no folderLink)";
check("the cyberchef command works in the machine, by its name and by the name of an operation", /aGVsbG8K/.test(o) && /68 69/.test(o) && /5d41402abc4b2a76b9719d911017c592/.test(o), o);
o = bridge ? await shell("head -c 200000 /dev/urandom > /tmp/r.bin; md5sum < /tmp/r.bin | cut -c1-32; cyberchef to-hex -d None < /tmp/r.bin | cyberchef from-hex | md5sum | cut -c1-32", 300) : "";
{ const sums = o.match(/\b[0-9a-f]{32}\b/g) || []; check("200 KB of random bytes come back unchanged from two calls in a pipe", sums.length === 2 && sums[0] === sums[1], o); }

/* 3 */
if (!process.env.NO_KALI) {
    const kali = await context.newPage();
    await kali.goto(origin + "/cyber-labs/kali-browser/");
    await kali.waitForFunction(() => window.labMachine && window.labMachine.isRunning(), null, { timeout: 400000, polling: 500 });
    await kali.waitForFunction(() => ["ready", "failed", "none"].includes(window.labMachine.network().state), null, { timeout: 120000, polling: 500 }).catch(() => {});
    const kn = await kali.evaluate(() => window.labMachine.network());
    check("a 32-bit Kali tab is machine 3 and on the network", kn.machine === 3 && kn.state === "ready", JSON.stringify(kn));
    const root = async (command, seconds = 90) => { try { const got = await kali.evaluate(([c, s]) => window.labMachine.control(c, s), [command, seconds]); return got.out.replace(/LABDONE\d+Z=\d+\s*/g, "").replace(/\x1b\[[0-9;]*m/g, "").trim().replace(/\s*\n\s*/g, " | ").slice(0, 600); } catch (e) { return "no answer: " + e.message.slice(0, 80); } };
    check("the Kali page names it", /machine 2 \(Metasploitable 2\) at 10\.0\.0\.2/.test(await kali.textContent("#net")), await kali.textContent("#net"));
    let p = await root("ping -c 3 -i 0.5 10.0.0.2 2>&1 | tail -3", 40);
    check("Kali pings it", /3 packets transmitted, 3 received/.test(p), p);
    p = await root("nmap -Pn -n -p 21,22,23,80 --max-retries 2 10.0.0.2 2>&1 | grep '/tcp' | tr '\\n' ' '", 180);
    check("Kali finds its services open", (p.match(/open/g) || []).length === 4, p);
    p = await root("curl -s -m 60 http://10.0.0.2/ | head -c 200 | tr '\\n' ' '", 90);
    check("Kali loads the start page of its web server", /Metasploitable2/.test(p), p);
    /* Tomcat was still starting at the saved moment of the first builds: port 8009 opened a minute late, and its start page was "not found" at first */
    p = await root("nmap -Pn -n -p 8009,8180 --max-retries 2 10.0.0.2 2>&1 | grep '/tcp' | tr '\\n' ' '", 180);
    check("Tomcat has both of its ports open from the start", (p.match(/open/g) || []).length === 2, p);
    p = await root("curl -s -m 60 -o /dev/null -w '%{http_code} %{time_total}' http://10.0.0.2:8180/", 90);
    check("and gives its start page at the first request, in a few seconds", /^200 /.test(p) && Number(p.split(" ")[1]) < 15, p);
    await kali.close();
}

/* 4 */
/* Start over loads the page again. The mark tells the old page from the new one: without it the wait below can be over before the old page is gone. */
await msf.evaluate(() => { window.pageBeforeStartOver = true; });
await msf.click("#btn-reset");
await msf.waitForFunction(() => !window.pageBeforeStartOver && window.labMachine && window.labMachine.isRunning() && window.labMachine.network().state === "ready", null, { timeout: 240000, polling: 250 }).catch(() => {});
net = await msf.evaluate(() => window.labMachine.network()).catch(() => ({}));
check("Start over puts the machine back at its saved moment, with the same number", net.machine === 2 && net.state === "ready" && await termHas(/metasploitable login:\s*$/, 30000) && !/msfadmin@metasploitable/.test(await term()), JSON.stringify(net) + " " + (await term()).slice(-200));
check("no script errors on the page", problems.length === 0, problems.join(" ; "));

console.log(`\n${passed} passed, ${failed} failed`);
await browser.close();
close();
process.exit(failed ? 1 : 0);
