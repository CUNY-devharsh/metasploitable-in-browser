/* Joins a v86 machine to the lab network of the tabs.

   The lab machines of cyber-labs and parrot-in-browser, and the CTF Terminal,
   send their Ethernet frames to each other on a BroadcastChannel. Every tab
   holds a machine number (a Web Lock), and number N has the address 10.0.0.N
   and the hardware address 52:54:00:4c:41:NN.

   This machine is an image that nobody changed for the tab network. It asks for
   its address with DHCP, as on any network. So this file is three things:

   1. A DHCP server for this one machine. It lives in the page, hands out
      10.0.0.N, and none of its frames leave the tab.
   2. A translator of the hardware address: the card of the machine keeps the
      address it was started with, and on the network it has 52:54:00:4c:41:NN.
   3. The link to the other tabs.

   onTraffic is called for each frame that the machine sends to the other tabs and for each
   frame that is meant for it. The page uses it to wake a resting machine (nap.js).

   A machine that starts from a saved state has an address from the moment the
   state was made. Its next request to renew that address gets the answer "no"
   (DHCPNAK), and it then asks again from the start. That is all that tells the
   machine which number its tab has. */

const WIRE = "v86-inbrowser-0", PEERS = "cyber-labs-machines", LOCK = "cyber-labs-machine-", MOST = 20;
const BROADCAST = [255, 255, 255, 255, 255, 255];
const same = (a, at, b) => { for (let i = 0; i < b.length; i++) if (a[at + i] !== b[i]) return false; return true; };
const sum16 = (b, from, to) => { let s = 0; for (let i = from; i < to; i += 2) s += (b[i] << 8) | (i + 1 < to ? b[i + 1] : 0); while (s >> 16) s = (s & 0xffff) + (s >> 16); return (~s) & 0xffff; };

/** The lowest free machine number, held until the tab closes. 0 when all are taken or the browser has no locks. */
export function takeNumber(kind) {
    return new Promise((resolve) => {
        if (!navigator.locks || !navigator.locks.request) { resolve(0); return; }
        const attempt = (k) => {
            if (k > MOST) { resolve(0); return; }
            navigator.locks.request(LOCK + k, { ifAvailable: true }, (lock) => {
                if (!lock) { attempt(k + 1); return undefined; }
                /* a second lock tells the other pages what kind of machine has this number */
                try { navigator.locks.request(`${LOCK}${k} ${kind}`, { mode: "shared" }, () => new Promise(() => {})).catch(() => {}); } catch (e) { /* listed without its kind */ }
                resolve(k);
                return new Promise(() => {});
            }).catch(() => resolve(0));
        };
        attempt(1);
    });
}

/** The other machines that are open in this browser: [{ n, kind }]. */
export async function otherMachines(mine) {
    if (!navigator.locks || !navigator.locks.query) return [];
    const state = await navigator.locks.query(), kinds = {}, found = [];
    for (const lock of state.held || []) {
        if (!lock.name.startsWith(LOCK)) continue;
        const rest = lock.name.slice(LOCK.length), at = rest.indexOf(" "), n = Number(at === -1 ? rest : rest.slice(0, at));
        if (!(n >= 1 && n <= MOST) || n === mine) continue;
        if (at === -1) { if (!found.includes(n)) found.push(n); } else kinds[n] = rest.slice(at + 1);
    }
    return found.sort((a, b) => a - b).map((n) => ({ n, kind: kinds[n] || "" }));
}

/**
 * Connect the network card of a v86 machine. `n` is the machine number of the tab.
 * `lease` is how long the machine may keep its address, in seconds, before it asks again.
 * Returns { state(), close() }. state() is { number, address, bound, guest, out, in }.
 */
export function connect(emulator, n, { lease = 3600, onChange = () => {}, onTraffic = () => {} } = {}) {
    const labMac = [0x52, 0x54, 0x00, 0x4c, 0x41, n], ip = [10, 0, 0, n];
    const serverMac = [0x52, 0x54, 0x00, 0x4c, 0x41, 0xfe], serverIp = [10, 0, 0, 254];
    const st = { number: n, address: ip.join("."), bound: false, guest: null, out: 0, in: 0, dhcp: [] };
    let guestMac = null;
    const wire = new BroadcastChannel(WIRE), peers = new BroadcastChannel(PEERS);
    const give = (frame) => { st.in++; emulator.bus.send("net0-receive", frame); };

    /* ---- the DHCP server of this one machine ---- */
    const reply = (request, type) => {
        const options = [53, 1, type, 54, 4, ...serverIp];
        if (type !== 6) options.push(51, 4, (lease >>> 24) & 255, (lease >>> 16) & 255, (lease >>> 8) & 255, lease & 255, 1, 4, 255, 255, 255, 0, 28, 4, 10, 0, 0, 255);
        options.push(255);
        const bootp = new Uint8Array(240 + options.length + (60 - Math.min(60, options.length)));
        bootp[0] = 2; bootp[1] = 1; bootp[2] = 6;
        bootp.set(request.subarray(4, 8), 4);                                   /* the number of the exchange */
        bootp.set(request.subarray(10, 12), 10);                                /* flags */
        if (type !== 6) bootp.set(ip, 16);                                      /* your address */
        bootp.set(serverIp, 20);
        bootp.set(request.subarray(28, 44), 28);                                /* the hardware address of the client */
        bootp.set([99, 130, 83, 99], 236);
        bootp.set(options, 240);
        const frame = new Uint8Array(14 + 20 + 8 + bootp.length);
        frame.set(guestMac || BROADCAST, 0); frame.set(serverMac, 6); frame[12] = 8; frame[13] = 0;
        const ipAt = 14, udpAt = 34, total = 20 + 8 + bootp.length;
        frame[ipAt] = 0x45; frame[ipAt + 2] = total >> 8; frame[ipAt + 3] = total & 255; frame[ipAt + 8] = 64; frame[ipAt + 9] = 17;
        frame.set(serverIp, ipAt + 12); frame.set([255, 255, 255, 255], ipAt + 16);
        const check = sum16(frame, ipAt, ipAt + 20); frame[ipAt + 10] = check >> 8; frame[ipAt + 11] = check & 255;
        frame[udpAt + 1] = 67; frame[udpAt + 3] = 68; frame[udpAt + 4] = (8 + bootp.length) >> 8; frame[udpAt + 5] = (8 + bootp.length) & 255;
        frame.set(bootp, udpAt + 8);
        give(frame);
    };
    const dhcp = (bootp) => {
        if (bootp.length < 240 || bootp[0] !== 1 || !same(bootp, 236, [99, 130, 83, 99])) return;
        let type = 0, wanted = null;
        for (let at = 240; at < bootp.length && bootp[at] !== 255;) {
            if (bootp[at] === 0) { at++; continue; }
            const code = bootp[at], size = bootp[at + 1];
            if (code === 53) type = bootp[at + 2];
            if (code === 50 && size === 4) wanted = bootp.subarray(at + 2, at + 6);
            at += 2 + size;
        }
        if (type === 1) { st.dhcp.push("discover"); reply(bootp, 2); return; }                      /* DISCOVER: offer the address */
        if (type === 3) {                                                                           /* REQUEST: yes for the address of this tab, no for any other */
            const asked = wanted || bootp.subarray(12, 16), yes = same(asked, 0, ip);
            st.dhcp.push(yes ? "ack" : "nak " + Array.from(asked).join("."));
            reply(bootp, yes ? 5 : 6);
            if (st.bound !== yes) { st.bound = yes; onChange(state()); }
            return;
        }
        if (type === 7 || type === 4) { st.dhcp.push(type === 7 ? "release" : "decline"); if (st.bound) { st.bound = false; onChange(state()); } }
    };

    /* ---- frames of the machine ---- */
    const fromGuest = (frame) => {
        if (!frame || frame.length < 14) return;
        if (!guestMac || !same(frame, 6, guestMac)) { guestMac = Array.from(frame.subarray(6, 12)); st.guest = guestMac.map((b) => b.toString(16).padStart(2, "0")).join(":"); }
        const type = (frame[12] << 8) | frame[13];
        if (type === 0x0800) {
            const ihl = (frame[14] & 15) * 4, udp = 14 + ihl;
            if (frame[23] === 17 && frame.length >= udp + 8 && ((frame[udp + 2] << 8) | frame[udp + 3]) === 67) { dhcp(frame.subarray(udp + 8)); return; }
            if (same(frame, 0, serverMac) || !same(frame, 26, ip)) return;         /* for the server in the page, or from an address this tab does not have */
        } else if (type === 0x0806) {
            if (same(frame, 38, serverIp)) {                                        /* who has the address of the DHCP server: the page */
                if (((frame[20] << 8) | frame[21]) !== 1) return;
                const answer = new Uint8Array(60);
                answer.set(guestMac, 0); answer.set(serverMac, 6); answer.set([8, 6, 0, 1, 8, 0, 6, 4, 0, 2], 12);
                answer.set(serverMac, 22); answer.set(serverIp, 28); answer.set(frame.subarray(22, 32), 32);
                give(answer);
                return;
            }
            if (!same(frame, 28, ip)) return;                                       /* an address this tab does not have */
        } else return;                                                               /* only IPv4 and ARP travel between the tabs */
        const out = new Uint8Array(frame);
        out.set(labMac, 6);
        if (type === 0x0806) out.set(labMac, 22);
        st.out++;
        if (!(out[0] & 1)) onTraffic();             /* a frame to one machine is an answer or a call; what the machine tells everybody now and then is not */
        try { wire.postMessage(out); } catch (e) { /* the channel is closed */ }
    };
    const fromWire = (data) => {
        if (!guestMac || !data || data.length < 14) return;
        const frame = new Uint8Array(data);
        const mine = same(frame, 0, labMac);
        if (!mine && !(frame[0] & 1)) return;                                       /* for another machine */
        /* a frame for this machine alone, or the question who has its address: someone wants it (the talk of the other machines among themselves does not count) */
        if (mine || (((frame[12] << 8) | frame[13]) === 0x0806 && frame.length >= 42 && same(frame, 38, ip))) onTraffic();
        if (mine) frame.set(guestMac, 0);
        if (((frame[12] << 8) | frame[13]) === 0x0806 && frame.length >= 42 && same(frame, 32, labMac)) frame.set(guestMac, 32);
        give(frame);
    };
    const state = () => ({ number: st.number, address: st.address, bound: st.bound, guest: st.guest, out: st.out, in: st.in, dhcp: st.dhcp.slice(-8) });

    emulator.add_listener("net0-send", fromGuest);
    wire.onmessage = (event) => { try { fromWire(event.data); } catch (e) { /* a frame this file cannot read */ } };
    /* the tabs tell each other that they are there: a new machine says hello and the open ones answer */
    peers.onmessage = (event) => { const said = event.data || {}; if (said.hello && said.machine && said.machine !== n) { try { peers.postMessage({ here: true, machine: n }); } catch (e) { /* closed */ } } onChange(state()); };
    peers.postMessage({ hello: true, machine: n });
    return { state, close() { emulator.remove_listener("net0-send", fromGuest); wire.close(); peers.close(); } };
}
