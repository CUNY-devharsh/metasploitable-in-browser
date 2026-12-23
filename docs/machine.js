/* The page of the Metasploitable 2 machine: starts the emulator from the saved
   moment, shows the terminal, joins the lab network of the tabs and says what
   goes on.

   ?cold   start the machine from its disk, without the saved moment (about two minutes)
   ?build  the same, with a short lease, for the tool that makes the saved moment */

import { takeNumber, otherMachines, connect } from "./lab-net.js";
import { terminalOn, agentLink } from "./serial.js";

const KIND = "Metasploitable 2";
const $ = (id) => document.getElementById(id);
const query = new URLSearchParams(location.search);
const BUILD = query.has("build"), COLD = BUILD || query.has("cold");

const status = (text, kind = "") => { $("status-text").textContent = text; $("status-dot").className = "vm-dot" + (kind ? " " + kind : ""); };
const megabytes = (bytes) => Math.round(bytes / 1048576);
const fail = (text) => { status(text, "failed"); $("progress").hidden = true; };

/** The text on the screen of the emulated PC, a line for each row. */
const screenText = () => { const box = $("screen_container").firstElementChild; return box ? [...box.children].map((row) => row.textContent).join("\n") : ""; };

/* ---------- the terminal ---------- */
let term = null, fit = null;
function makeTerminal() {
    term = new window.Terminal({
        fontFamily: 'ui-monospace, "SF Mono", Menlo, Consolas, "DejaVu Sans Mono", monospace',
        fontSize: 15, lineHeight: 1.15, cursorBlink: true, scrollback: 5000,
        theme: { background: "#0d1424", foreground: "#e6ebf5", cursor: "#7fb0ff", selectionBackground: "#2f62e8aa" },
    });
    fit = new window.FitAddon.FitAddon();
    term.loadAddon(fit);
    term.open($("terminal"));
    fit.fit();
    /* Ctrl+C copies when text is selected and interrupts otherwise. Ctrl+V pastes. */
    term.attachCustomKeyEventHandler((e) => {
        if (e.type !== "keydown" || !e.ctrlKey || e.shiftKey || e.altKey || e.metaKey) return true;
        if (e.key === "c" && term.hasSelection()) {
            if (navigator.clipboard) navigator.clipboard.writeText(term.getSelection()).catch(() => {});
            term.clearSelection();
            return false;
        }
        if (e.key === "v") return false;
        return true;
    });
}
/** The text in the terminal, with what has scrolled away. */
const terminalText = () => { const b = term.buffer.active, lines = []; for (let i = 0; i < b.length; i++) { const l = b.getLine(i); if (l) lines.push(l.translateToString(true)); } return lines.join("\n").trimEnd(); };

async function main() {
    if (!window.WebAssembly || !window.V86 || !window.Terminal) { fail("This browser cannot run the machine. Use a current Chrome, Edge, Firefox or Safari."); return; }
    let info;
    try { info = await (await fetch("image/info.json", { cache: "no-store" })).json(); }
    catch (e) { fail("The machine image is not on this site yet."); return; }
    $("built").textContent = `Image: ${info.source.name} from SourceForge, ${Math.round(info.source.bytes / 1e6)} MB, SHA-256 ${info.source.sha256}. Built ${info.built}.`;

    makeTerminal();
    const n = await takeNumber(KIND);
    const fromState = !COLD && !!info.state;
    status(fromState ? "Getting the machine." : "Starting the machine from its disk. This takes about two minutes.");
    if (!fromState) $("vga").open = true;

    const emulator = new window.V86({
        wasm_path: "v86/v86.wasm",
        bios: { url: "v86/seabios.bin" },
        vga_bios: { url: "v86/vgabios.bin" },
        memory_size: info.memory,
        vga_memory_size: 8 * 1024 * 1024,
        screen_container: $("screen_container"),
        hda: { url: info.disk.url, size: info.disk.size, async: true, fixed_chunk_size: info.disk.piece, use_parts: true },
        initial_state: fromState ? { url: info.state.url } : undefined,
        /* the card keeps the hardware address the machine saw when it started; lab-net.js gives it the address of the tab on the network */
        preserve_mac_from_state_image: true,
        net_device: { type: "ne2k" },
        uart1: true,                    /* the second serial port: the link to lab-agent */
        disable_keyboard: true,         /* typing goes to the terminal, not to the screen of the PC */
        acpi: false,
        autostart: true,
    });
    const line = terminalOn(emulator, term), agent = agentLink(emulator);

    let net = null, running = false, ready = false;
    const describe = async () => {
        if (!n) { $("net").textContent = "Network: all 20 machine numbers of this browser are taken, or this browser has no Web Locks. This machine runs without a network."; return; }
        const s = net ? net.state() : { bound: false };
        const others = await otherMachines(n);
        const list = others.map((o) => `machine ${o.n}${o.kind ? " (" + o.kind + ")" : ""} at 10.0.0.${o.n}`).join(", ");
        const mine = s.bound ? `This is machine ${n}. Its address is 10.0.0.${n}.` : `This is machine ${n}. It is getting its address, 10.0.0.${n}.`;
        $("net").textContent = `Network: ${mine} ` + (others.length ? `Also open in this browser: ${list}. From there, try: ping 10.0.0.${n}` : "Open a Kali or Parrot machine in this browser and try there: ping 10.0.0." + n);
        $("fact-try").innerHTML = `Open a Kali or Parrot tab and use the address of this machine there, for example <code>ping 10.0.0.${n}</code> or <code>nmap 10.0.0.${n}</code>.`;
        $("web-link").href = `/ctf-terminal/web/#10.0.0.${n}/`;      /* the lab browser opens the start page of this machine at once */
        if (ready) status(!s.bound ? "The machine is running. It is getting its address." : resting ? `The machine rests, to save your processor. It is machine ${n} at 10.0.0.${n} and wakes when something calls it or you type.` : `The machine is running. It is machine ${n} at 10.0.0.${n}.`, "running");
    };

    /* The size of the terminal goes to the machine through the agent, which also says when it is there. */
    let sizeSent = "";
    const sendSize = () => { if (!agent.alive()) return; const size = `${term.rows}x${term.cols}`; if (size !== sizeSent) { sizeSent = size; agent.resize(term.rows, term.cols); } };
    let pending = 0;
    const refit = () => { clearTimeout(pending); pending = setTimeout(() => { try { fit.fit(); } catch (e) { /* hidden */ } sendSize(); }, 80); };
    window.addEventListener("resize", refit);
    document.addEventListener("fullscreenchange", refit);
    if (window.ResizeObserver) new ResizeObserver(refit).observe($("screen"));
    const greet = setInterval(() => { if (!running) return; if (agent.alive()) { sendSize(); return; } agent.hello(); }, 1500);

    emulator.add_listener("download-progress", (e) => {
        if (running || !e.total) return;
        $("progress").hidden = false;
        $("progress-bar").style.width = Math.min(100, Math.round(100 * e.loaded / e.total)) + "%";
        status(`Getting the machine: ${megabytes(e.loaded)} of ${megabytes(e.total)} MB.`);
    });
    /* A machine that nobody uses rests (nap.js): 45 seconds without a key, without output and without a frame that is meant
       for it. It wakes for the next key or frame. Work that the machine does by itself does not keep it awake: it is a target,
       and its services tick all the time. In the first half minute it does not rest. (Its services are all up in the saved
       moment the page starts from: the image build waits for them.) ?awake keeps it running. */
    let nap = null, resting = false;
    const touch = () => { if (nap) nap.touch(); };
    emulator.add_listener("emulator-ready", () => {
        if (n) net = connect(emulator, n, { lease: BUILD ? 10 : 3600, onChange: () => { describe(); }, onTraffic: touch });
    });
    term.onData(touch);
    emulator.add_listener("serial0-output-byte", touch);
    emulator.add_listener("serial1-output-byte", touch);
    /* The emulator turns the machine code that runs often into WebAssembly, by default up to three pages of
       memory in one block. Chrome and Edge run a new block slowly until they have optimized it, and a big
       block takes them long. With one page for a block, new work in the machine got going sooner there, and
       nothing was slower in Firefox or WebKit (measured on the 32-bit Kali machine of cyber-labs, the same
       emulator). ?blocks=3 in the address gives the old size, for a comparison. */
    const smallBlocks = () => {
        try { emulator.v86.cpu.wm.exports.set_jit_config(1, Number(query.get("blocks")) || 1); } catch (e) { /* an emulator without this setting stays as it is */ }
    };
    emulator.add_listener("emulator-started", () => {
        if (running) return;                    /* a resting machine starts and stops many times: only the first start counts here */
        running = true;
        smallBlocks();
        if (!BUILD && !query.has("awake") && window.labNap) nap = window.labNap(emulator, { idleMs: Number(query.get("rest")) * 1000 || 45000, graceMs: query.has("rest") ? 0 : 30000, busyPerSecond: Infinity, onChange: (now) => { resting = now; describe(); } });
        $("progress").hidden = true;
        $("btn-full").disabled = false; $("btn-reset").disabled = false;
        if (fromState) {
            ready = true; describe();
            /* the login prompt was printed before the moment was saved: Enter makes the machine print it again */
            term.write("\x1b[2mSign in with msfadmin and the password msfadmin.\x1b[0m\r\n");
            setTimeout(() => line.send("\r"), 300);
            term.focus();
        } else status("The machine is starting from its disk. This takes about two minutes. Its screen is under the terminal.");
    });
    /* a machine that starts from its disk is ready when it asks for the user name, on its screen and in the terminal */
    if (!fromState) {
        const watch = setInterval(() => {
            if (!/login:\s*$/.test(screenText().trimEnd().split("\n").pop() || "") || !/login:\s*$/.test(terminalText())) return;
            clearInterval(watch); ready = true; describe();
        }, 2000);
    }
    setInterval(describe, 5000);

    $("btn-full").addEventListener("click", () => {
        const screen = $("screen");
        if (document.fullscreenElement) document.exitFullscreen(); else if (screen.requestFullscreen) screen.requestFullscreen();
        term.focus();
    });
    $("btn-reset").addEventListener("click", () => { location.reload(); });
    $("btn-kali").addEventListener("click", () => { window.open("/cyber-labs/kali-browser/", "_blank", "noopener"); });

    /* for the tests, for the tool that makes the saved moment, and for the cyberchef command (docs/lab/lab-machine.js of ctf-terminal) */
    window.labMachine = {
        kind: KIND,
        emulator,
        isRunning: () => running && ready,
        terminal: () => term,
        terminalText,
        screenText,
        network: () => (net ? { machine: n, address: `10.0.0.${n}`, state: net.state().bound ? "ready" : "waiting", ...net.state() } : { machine: n, state: "none" }),
        agent: () => agent.state(),
        nap: () => (nap ? nap.state() : null),
        /** The folder of the cyberchef calls, which lab-agent mirrors over the second serial port. */
        folderLink: agent.link,
        /** Type into the terminal. */
        type: (text) => line.send(text),
        /** The saved moment, as a file download named state.bin (the build tool takes it from there). */
        async saveState() {
            clearInterval(greet);
            const state = await emulator.save_state();
            const a = document.createElement("a");
            a.href = URL.createObjectURL(new Blob([state], { type: "application/octet-stream" }));
            a.download = "state.bin"; document.body.appendChild(a); a.click(); a.remove();
            return state.byteLength;
        },
    };
    if (!n) describe();
}

main().catch((e) => fail("The machine could not start: " + (e && e.message ? e.message : e)));
