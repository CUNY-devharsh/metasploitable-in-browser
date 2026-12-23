/* The two serial ports of the machine, as the page uses them.

   The first port (ttyS0 in the machine) carries a terminal: the machine runs a
   login prompt there, and the page shows it in xterm.js. A terminal of the page
   can scroll back, copy and paste and change its size. The screen of the
   emulated PC can do none of that.

   The second port (ttyS1) carries messages between the page and the program
   lab-agent in the machine (image-files/usr/local/sbin/lab-agent):

       \001L TYPE NAME LENGTH\n BYTES
       F  a file of the folder, whole          D  the file is gone
       W  the window: NAME is ROWSxCOLS        H  hello: answer with H
       S  the state of the machine, from the agent: NAME is "warm" once its web servers have given their first pages
       A  from the agent: it has taken NAME more bytes

   The page sends no more than WINDOW bytes that the agent has not taken yet.
   The serial port has no flow control of its own, and the old kernel of the
   machine drops what arrives while 64 KB are waiting to be read.

   The folder is the one where the cyberchef command of the machine leaves its
   calls. This machine has no folder that it shares with its page, so the agent
   sends every file of that folder here, and writes the files that come from
   here. agentLink().link is that folder for docs/lab/bridge.js of ctf-terminal:
   list, read, write, remove. */

const enc = (text) => new TextEncoder().encode(text);

/** Show the first serial port in an xterm.js terminal and send what is typed there. */
export function terminalOn(emulator, term) {
    let waiting = [], scheduled = false;
    const flush = () => { scheduled = false; const bytes = Uint8Array.from(waiting); waiting = []; term.write(bytes); };
    emulator.add_listener("serial0-output-byte", (byte) => { waiting.push(byte); if (!scheduled) { scheduled = true; setTimeout(flush, 4); } });
    const send = (text) => emulator.serial_send_bytes(0, enc(text));
    term.onData(send);
    return { send };
}

/** The link to lab-agent on a serial port. */
export function agentLink(emulator, port = 1) {
    const files = new Map();
    let alive = false, warm = false, head = [], need = -1, current = null, body = null, at = 0, seen = 0;
    const done = () => {
        const { type, name } = current;
        if (type === "H") {
            /* the agent is there, or it started again: nothing of the old count holds */
            alive = true; inFlight = 0;
            if (out.length && out[0].part) out.shift();
        }
        else if (type === "A") inFlight = Math.max(0, inFlight - Number(name));
        else if (type === "S") warm = name === "warm";
        else if (type === "F") files.set(name, body);
        else if (type === "D") files.delete(name);
        need = -1; current = null; body = null; seen++;
        if (type === "H" || type === "A") pump();
    };
    emulator.add_listener(`serial${port}-output-byte`, (byte) => {
        if (need >= 0) { body[at++] = byte; if (at === need) done(); return; }
        if (!head.length && byte !== 1) return;                 /* between messages */
        if (byte !== 10) { head.push(byte); if (head.length > 400) head = []; return; }
        const m = /^\x01L ([A-Z]) (\S+) (\d+)$/.exec(String.fromCharCode(...head));
        head = [];
        if (!m) return;
        current = { type: m[1], name: m[2] }; need = Number(m[3]); body = new Uint8Array(need); at = 0;
        if (need === 0) done();
    });
    const send = (type, name, bytes = new Uint8Array(0)) => {
        const first = enc(`\x01L ${type} ${name} ${bytes.length}\n`), all = new Uint8Array(first.length + bytes.length);
        all.set(first); all.set(bytes, first.length);
        /* a hello does not wait for the window: it is how a stuck link starts again */
        if (type === "H") out.splice(out.length && out[0].part ? 1 : 0, 0, { bytes: all, urgent: true });
        else out.push({ bytes: all });
        pump();
    };
    const WINDOW = 16384, PIECE = 4096;
    const out = [];
    let inFlight = 0;
    function pump() {
        while (out.length && (out[0].urgent || inFlight < WINDOW)) {
            const head = out[0], room = head.urgent ? head.bytes.length : Math.min(PIECE, WINDOW - inFlight);
            let piece = head.bytes;
            if (piece.length > room) { head.bytes = piece.subarray(room); head.part = true; piece = piece.subarray(0, room); }
            else out.shift();
            inFlight += piece.length;
            emulator.serial_send_bytes(port, piece);
        }
    }
    return {
        /** Ask the agent whether it is there. alive() is true once it has answered. */
        hello: () => send("H", "page"),
        alive: () => alive,
        /** The size of the terminal on the first port. */
        resize: (rows, cols) => send("W", `${rows}x${cols}`),
        state: () => ({ alive, warm, files: files.size, messages: seen, waiting: out.length, inFlight }),
        link: {
            list: () => (alive ? [...files.keys()] : null),
            read: (name) => files.get(name) || null,
            write: (name, bytes) => { files.set(name, bytes); send("F", name, bytes); },
            remove: (name) => { files.delete(name); send("D", name); },
        },
    };
}
