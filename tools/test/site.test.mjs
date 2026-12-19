/* Tests of the built site in a real browser.

   The site is served at one local address together with the published CTF Terminal and
   the published 32-bit Kali of the same account, because the lab machines of one web
   address share a network.

   1. The CTF Terminal takes machine number 1. The Metasploitable page then starts from
      its saved moment as machine 2 and must change to the address 10.0.0.2.
   2. The CTF Terminal pings it. Someone signs in at its own screen.
   3. A 32-bit Kali tab reaches it: ping, open services, the start page of its web server.
   4. Start over.

   Run: node tools/test/site.test.mjs SITE_FOLDER
   or:  node tools/test/site.test.mjs https://cuny-devharsh.github.io/metasploitable-in-browser/
   BROWSER=firefox|webkit|msedge runs it in another browser. NO_KALI=1 leaves part 3 out. */
import { serve, launch } from "../serve.mjs";

const site = process.argv[2];
if (!site) { console.error("usage: node tools/test/site.test.mjs SITE_FOLDER, or the web address of the published site"); process.exit(2); }
/* a web address in place of the folder tests the published site, beside the other published sites */
const { origin, base, close } = /^https?:/.test(site) ? { origin: new URL(site).origin, base: site.endsWith("/") ? site : site + "/", close() {} } : await serve(site);
const browser = await launch();
const context = await browser.newContext({ viewport: { width: 1100, height: 900 } });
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
check("its screen shows the login prompt", /metasploitable login:/.test(await msf.evaluate(() => window.labMachine.screenText())));
check("the page says which machine it is", /The machine is running\. It is machine 2 at 10\.0\.0\.2\./.test(await msf.textContent("#status-text")) && /machine 1 \(CTF Terminal\) at 10\.0\.0\.1/.test(await msf.textContent("#net")), await msf.textContent("#net"));

/* 2 */
await msf.waitForTimeout(1500);
r = await run("ping -c 3 -i 0.5 10.0.0.2");
check("the CTF Terminal pings it", /3 packets transmitted, 3 received/.test(r.out), r.out + r.err);
r = await run("ip neigh | grep '10.0.0.2 '");
check("on the network it has the hardware address of machine 2", /52:54:00:4c:41:02/.test(r.out), r.out);
r = await run("ping -c 1 -W 2 10.0.0.254");
check("the DHCP server of the page is not on the network", /100% packet loss/.test(r.out), r.out);
await msf.click("#screen_container");
const screenHas = (re, ms) => msf.waitForFunction((source) => new RegExp(source).test(window.labMachine.screenText().trimEnd()), re.source, { timeout: ms, polling: 500 }).then(() => true, () => false);
await msf.evaluate(() => window.labMachine.type("msfadmin\n"));
await screenHas(/Password:\s*$/, 90000);
await msf.evaluate(() => window.labMachine.type("msfadmin\n"));
const signedIn = await screenHas(/msfadmin@metasploitable:~\$\s*$/, 120000);
await msf.evaluate(() => window.labMachine.type("ifconfig eth0 | grep 'inet addr'\n"));
check("someone can sign in at its screen, and the machine itself has 10.0.0.2", signedIn && await screenHas(/inet addr:10\.0\.0\.2\s+Bcast:10\.0\.0\.255\s+Mask:255\.255\.255\.0/, 60000), (await msf.evaluate(() => window.labMachine.screenText())).trimEnd().split("\n").slice(-4).join(" | "));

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
    await kali.close();
}

/* 4 */
await msf.click("#btn-reset");
await msf.waitForFunction(() => window.labMachine && window.labMachine.isRunning() && window.labMachine.network().state === "ready", null, { timeout: 240000, polling: 250 }).catch(() => {});
net = await msf.evaluate(() => window.labMachine.network()).catch(() => ({}));
check("Start over puts the machine back at its saved moment, with the same number", net.machine === 2 && net.state === "ready" && /metasploitable login:\s*$/.test((await msf.evaluate(() => window.labMachine.screenText())).trimEnd()), JSON.stringify(net));
check("no script errors on the page", problems.length === 0, problems.join(" ; "));

console.log(`\n${passed} passed, ${failed} failed`);
await browser.close();
close();
process.exit(failed ? 1 : 0);
