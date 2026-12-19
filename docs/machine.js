/* The page of the Metasploitable 2 machine: starts the emulator from the saved
   moment, joins the lab network of the tabs and says what goes on.

   ?cold   start the machine from its disk, without the saved moment (about four minutes)
   ?build  the same, with a short lease, for the tool that makes the saved moment */

import { takeNumber, otherMachines, connect } from "./lab-net.js";

const KIND = "Metasploitable 2";
const $ = (id) => document.getElementById(id);
const query = new URLSearchParams(location.search);
const BUILD = query.has("build"), COLD = BUILD || query.has("cold");

const status = (text, kind = "") => { $("status-text").textContent = text; $("status-dot").className = "vm-dot" + (kind ? " " + kind : ""); };
const note = (html) => { $("note").innerHTML = html; };
const megabytes = (bytes) => Math.round(bytes / 1048576);
const fail = (text) => { status(text, "failed"); $("progress").hidden = true; };

/** The text on the screen of the machine, a line for each row. */
const screenText = () => { const box = $("screen_container").firstElementChild; return box && box.style.display !== "none" ? box.innerText : ""; };

async function main() {
    if (!window.WebAssembly || !window.V86) { fail("This browser cannot run the machine. Use a current Chrome, Edge, Firefox or Safari."); return; }
    let info;
    try { info = await (await fetch("image/info.json", { cache: "no-store" })).json(); }
    catch (e) { fail("The machine image is not on this site yet."); return; }
    $("built").textContent = `Image: ${info.source.name} from SourceForge, ${Math.round(info.source.bytes / 1e6)} MB, SHA-256 ${info.source.sha256}. Built ${info.built}.`;

    const n = await takeNumber(KIND);
    const fromState = !COLD && !!info.state;
    status(fromState ? "Getting the machine." : "Starting the machine from its disk. This takes about four minutes.");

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
        acpi: false,
        autostart: true,
    });

    let net = null, running = false, ready = false;
    const describe = async () => {
        if (!n) { $("net").textContent = "Network: all 20 machine numbers of this browser are taken, or this browser has no Web Locks. This machine runs without a network."; return; }
        const s = net ? net.state() : { bound: false };
        const others = await otherMachines(n);
        const list = others.map((o) => `machine ${o.n}${o.kind ? " (" + o.kind + ")" : ""} at 10.0.0.${o.n}`).join(", ");
        const mine = s.bound ? `This is machine ${n}. Its address is 10.0.0.${n}.` : `This is machine ${n}. It is getting its address, 10.0.0.${n}.`;
        $("net").textContent = `Network: ${mine} ` + (others.length ? `Also open in this browser: ${list}. From there, try: ping 10.0.0.${n}` : "Open a Kali or Parrot machine in this browser and try there: ping 10.0.0." + n);
        $("fact-try").innerHTML = `Open a Kali or Parrot tab and use the address of this machine there, for example <code>ping 10.0.0.${n}</code> or <code>nmap 10.0.0.${n}</code>.`;
        if (ready) status(s.bound ? `The machine is running. It is machine ${n} at 10.0.0.${n}.` : "The machine is running. It is getting its address.", "running");
    };

    emulator.add_listener("download-progress", (e) => {
        if (running || !e.total) return;
        $("progress").hidden = false;
        $("progress-bar").style.width = Math.min(100, Math.round(100 * e.loaded / e.total)) + "%";
        status(`Getting the machine: ${megabytes(e.loaded)} of ${megabytes(e.total)} MB.`);
    });
    emulator.add_listener("emulator-ready", () => {
        if (n) net = connect(emulator, n, { lease: BUILD ? 10 : 3600, onChange: () => { describe(); } });
    });
    emulator.add_listener("emulator-started", () => {
        running = true;
        $("progress").hidden = true;
        $("btn-full").disabled = false; $("btn-reset").disabled = false;
        if (fromState) { ready = true; describe(); }
        else status("The machine is starting from its disk. This takes about four minutes.");
    });
    /* a machine that starts from its disk is ready when it asks for the user name */
    if (!fromState) {
        const watch = setInterval(() => { if (/login:\s*$/.test(screenText().trimEnd().split("\n").pop() || "")) { clearInterval(watch); ready = true; describe(); } }, 2000);
    }
    setInterval(describe, 5000);

    $("btn-full").addEventListener("click", () => { const on = document.body.classList.toggle("full"); $("btn-full").textContent = on ? "Leave full screen" : "Full screen"; });
    $("btn-reset").addEventListener("click", () => { location.reload(); });
    $("btn-kali").addEventListener("click", () => { window.open("/cyber-labs/kali-browser/", "_blank", "noopener"); });

    /* for the tests and for the tool that makes the saved moment */
    window.labMachine = {
        kind: KIND,
        emulator,
        isRunning: () => running && ready,
        screenText,
        network: () => (net ? { machine: n, address: `10.0.0.${n}`, state: net.state().bound ? "ready" : "waiting", ...net.state() } : { machine: n, state: "none" }),
        type: (text) => emulator.keyboard_send_text(text),
        /** The saved moment, as a file download named state.bin (the build tool takes it from there). */
        async saveState() {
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
