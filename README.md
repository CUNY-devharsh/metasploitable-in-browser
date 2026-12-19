# Metasploitable 2 in a browser tab

Metasploitable 2 is a Linux machine that Rapid7 made weak on purpose, as a target to practice on. This repository puts it in a browser tab: no install, no account, no virtual machine program.

Open it here: https://cuny-devharsh.github.io/metasploitable-in-browser/

It is the target for the lab machines of [cyber-labs](https://github.com/CUNY-devharsh/cyber-labs). Open this page and a Kali or Parrot machine in two tabs of one browser, and the Kali tab reaches the Metasploitable tab over a private network that exists only between those tabs.

- The system is the one from Rapid7's download. No file of it was changed.
- The page starts the machine from a saved moment, so it is ready a few seconds after the download ends. The download is about 60 MB, and the disk comes in pieces as the machine reads them.
- Every lab machine in the browser gets a number. Machine N has the address `10.0.0.N`. The line under the screen of the machine says which address it has.
- Nothing is kept. Each time the page loads, the machine is back at its saved moment.

## Use it

1. Open the page. Wait until the line above the screen says that the machine is running and gives its address, for example `10.0.0.1`.
2. Press Open a Kali machine, or open [Parrot OS](https://cuny-devharsh.github.io/parrot-in-browser/) or the [CTF Terminal](https://cuny-devharsh.github.io/ctf-terminal/) in another tab of the same browser.
3. In that tab, use the address of the Metasploitable machine: `ping 10.0.0.1`, then the tools of your lab.

To look around inside the machine, click its screen and sign in with the name and password that the screen shows: `msfadmin` and `msfadmin`.

Start over puts the machine back at its saved moment. Do that when an exercise has left it in a state you do not want.

## What it is not

- It is not on the internet. The machine can reach the lab machines in the tabs of the same browser and nothing else, and nothing outside the browser can reach it. Two computers do not see each other's machines.
- It is not fast. It is an emulated PC of the 1990s kind inside a web page. Services answer, and a port scan of a few ports takes seconds, but heavy work takes patience.
- It is not a place to keep anything. Every reload starts the same machine again.

Metasploitable is full of known weaknesses. That is its purpose. Practice on this copy, and never try the same things on a machine that is not yours to test.

## The network between tabs

The lab machines of this account send their Ethernet frames to each other on a `BroadcastChannel`, and each tab holds a machine number as a Web Lock. Number N has the address `10.0.0.N` and the hardware address `52:54:00:4c:41:NN`. The README of cyber-labs describes this network.

Metasploitable was not made for that network. It asks for its address with DHCP, as on any network. So the page does three things for it, all in `docs/lab-net.js`:

- It answers the DHCP requests of its own machine with the address `10.0.0.N`. These frames never leave the tab.
- It gives the frames of the machine the hardware address that belongs to the number of the tab, in both directions.
- It passes IPv4 and ARP frames between the machine and the other tabs.

The saved moment was made by a machine that had the address of machine 1. In a tab with another number, the machine asks to keep that address a few seconds after the start, gets the answer no, and asks again from the beginning. That takes about seven seconds, and the page shows it.

## How it is built

`tools/build.sh` makes everything the page needs beside its own three files:

1. The emulator: [v86](https://github.com/copy/v86) 0.5.476 from npm and its BIOS files.
2. The disk: `metasploitable-linux-2.0.0.zip` from SourceForge, checked against the SHA-256 `2ae8788e95273eee87bd379a250d86ec52f286fa7fe84773a3a8f6524085a1ff`, turned into a raw disk image of 8 GB.
3. Two changes to the disk that touch no file: blocks that no file uses are filled with zeros, and the file systems are told not to check themselves by age. The first saves a third of the download. The second saves a minute at every start from the disk.
4. The disk in 8,192 pieces of 1 MiB, each compressed with zstd. The emulator fetches a piece when the machine reads from it. 1,747 pieces hold data, about 540 MB together.
5. The saved moment: `tools/make-state.mjs` opens the page in Chrome, lets the machine start from its disk, waits until it asks for the user name, has its address and has left its disk alone, and saves the state of the emulator. Nobody signs in.

The workflow `.github/workflows/pages.yml` runs the build and the test on GitHub's machine and publishes the result with GitHub Pages. Before its first run, set Settings, Pages, Source to GitHub Actions. The published site is about 600 MB. GitHub Pages allows 1 GB.

Build it on your own computer:

```
cd tools && npm ci && cd ..
bash tools/build.sh                 # needs curl, unzip, qemu-img, zerofree, tune2fs, zstd, python3, node, Chrome, git
node tools/serve.mjs docs 8940      # then open http://127.0.0.1:8940/metasploitable-in-browser/
```

The test server also shows the published lab sites of this account at the same local address, so a Kali tab opened there shares the network with the local machine.

## Tests

```
node tools/test/site.test.mjs docs
```

The test opens the built site in Chrome. The CTF Terminal takes machine number 1, and the Metasploitable page then starts as machine 2. The test checks that the machine changes to the address `10.0.0.2`, that the CTF Terminal pings it, that someone can sign in at its screen, that a 32-bit Kali tab pings it, finds four of its services open and loads the start page of its web server, and that Start over works. `BROWSER=firefox`, `BROWSER=webkit` or `BROWSER=msedge` runs it in another browser. `NO_KALI=1` leaves the Kali part out. The test also takes the web address of the published site in place of the folder:

```
node tools/test/site.test.mjs https://cuny-devharsh.github.io/metasploitable-in-browser/
```

## What was tested

On December 19, 2026, on Linux, on a site that `tools/build.sh` had just built, served at one local address beside the published CTF Terminal and the published 32-bit Kali:

| Browser | `site.test.mjs` | The machine ran after | It had its address after |
| --- | --- | --- | --- |
| Chrome 153 | 16 of 16 | 1.5 seconds | 4.9 seconds |
| Edge 159 | 16 of 16 | 1.7 seconds | 4.9 seconds |
| Firefox 159 | 16 of 16 | 1.8 seconds | 3.9 seconds |
| WebKit 27.2, the engine of Safari, in its build for Linux | 16 of 16 | 1.8 seconds | 4.4 seconds |

The times count from the moment the page was opened, with the files on the same computer. On the published site the download of the saved moment, 61 MB, comes first.

- From its disk, without the saved moment, the machine asked for the user name 116 to 121 seconds after the page was opened, in Chrome.
- The whole build ran on the test computer: the download with its check, the disk in 8,192 pieces (1,747 with data, 543 MB), and the saved moment (61 MB). The site folder was 608 MB.
- In an earlier build the moment was saved while the machine read from its disk. A machine started from that moment waited 30 seconds for the answer that could not come, and then went on. The build now waits until the disk has been left alone for 20 seconds.

- A Parrot tab, which runs on another emulator, reached the machine too: ping, four open services and the start page of the web server. That was a local build of this site beside the published Parrot.

On December 19, 2026, after the first release, on the published site, with the published CTF Terminal and the published 32-bit Kali beside it:

| Browser | `site.test.mjs` | The machine ran after | It had its address after |
| --- | --- | --- | --- |
| Chrome 153 | 16 of 16 | 4.2 seconds | 8.0 seconds |
| Firefox 159 | 16 of 16 | 3.3 seconds | 6.0 seconds |
| WebKit 27.2 | 16 of 16 | 1.8 seconds | 5.1 seconds |
| Edge 159 | 16 of 16 | 1.8 seconds | 5.6 seconds |

The test computer sits in a data center. At home the download of the saved moment, 61 MB, takes longer.

- The first run of the workflow on GitHub built the machine in 7 minutes 28 seconds, passed the test of the site in 1 minute 8 seconds and published the site.
- The launcher of cyber-labs lists the machine, and its button opens this site.

Not tested: Safari itself on a Mac or a phone, a home connection, and more than one Metasploitable tab at a time. What a lab does to the machine from a Kali tab was tested only as far as the checks above go: ping, four open services, and the start page of the web server.


## Files

| File | What it is |
| --- | --- |
| `docs/index.html` | The page |
| `docs/machine.js` | Starts the emulator, shows the status |
| `docs/lab-net.js` | The network: DHCP for the machine, hardware address, link to the other tabs |
| `tools/build.sh` | Builds the emulator files, the disk pieces and the saved moment |
| `tools/split-disk.py` | Cuts the disk into compressed pieces |
| `tools/make-state.mjs` | Makes the saved moment |
| `tools/serve.mjs` | The test server |
| `tools/test/site.test.mjs` | The test of the built site |
| `.github/workflows/pages.yml` | Builds, tests and publishes |

## Credits

Metasploitable 2 is made by Rapid7 (https://sourceforge.net/projects/metasploitable/). The emulator is v86 by Fabian Hemmer and its contributors. The full list, with the maker and the license of each piece, is in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

## License

Copyright (C) 2026 Devharsh Trivedi

This program is free software; you can redistribute it and/or modify it under the terms of the GNU General Public License as published by the Free Software Foundation; either version 2 of the License, or (at your option) any later version.

This program is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the GNU General Public License for more details.

The full text is in [LICENSE](LICENSE). The short name of this license is `GPL-2.0-or-later`.

This license covers the files written for this project. The published site also contains software by other people, under their own licenses. [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md) lists it.

## How to cite

Press Cite this repository on the GitHub page of this repository. GitHub builds the citation from [CITATION.cff](CITATION.cff).

In plain text:

Devharsh Trivedi. Metasploitable 2 in a browser tab. 2026. https://github.com/CUNY-devharsh/metasploitable-in-browser
