# Metasploitable 2 in a browser tab

Metasploitable 2 is a Linux machine that Rapid7 made weak on purpose, as a target to practice on. This repository puts it in a browser tab: no install, no account, no virtual machine program.

Open it here: https://cuny-devharsh.github.io/metasploitable-in-browser/

It is the target for the lab machines of [cyber-labs](https://github.com/CUNY-devharsh/cyber-labs). Open this page and a Kali or Parrot machine in two tabs of one browser, and the Kali tab reaches the Metasploitable tab over a private network that exists only between those tabs.

- The system is the one from Rapid7's download. No file of it was changed or removed. Six small files were added, for the terminal of the page and the `cyberchef` command. They are listed under [What was added to the machine](#what-was-added-to-the-machine).
- You work in a real terminal: it fills its box, keeps 5,000 earlier lines to scroll back to, copies and pastes, and goes full screen.
- The page starts the machine from a saved moment, so it is ready a few seconds after the download ends. The download is about 60 MB, and the disk comes in pieces as the machine reads them.
- Every lab machine in the browser gets a number. Machine N has the address `10.0.0.N`. The line under the terminal says which address it has.
- Nothing is kept. Each time the page loads, the machine is back at its saved moment.

## Use it

1. Open the page. Wait until the line above the terminal says that the machine is running and gives its address, for example `10.0.0.1`.
2. Press Open a Kali machine, or open [Parrot OS](https://cuny-devharsh.github.io/parrot-in-browser/) or the [CTF Terminal](https://cuny-devharsh.github.io/ctf-terminal/) in another tab of the same browser.
3. In that tab, use the address of the Metasploitable machine: `ping 10.0.0.1`, then the tools of your lab.

To look around inside the machine, click the terminal and sign in with the name and password that it shows: `msfadmin` and `msfadmin`.

- Scroll back with the mouse wheel or Shift+PageUp. Select text and press Ctrl+C to copy it, Ctrl+V to paste. On a Mac, use Cmd.
- Full screen gives the whole screen to the terminal. Esc leaves it.
- `cyberchef` is a command in the machine, and so are the names of the CyberChef operations, as in the Kali and Parrot tabs: `echo hello | to-base64`, `cyberchef md5 -s hello`. The page runs them. See [ctf-terminal](https://github.com/CUNY-devharsh/ctf-terminal).
- The screen of the emulated PC is still there, folded under the terminal. It shows the machine start. Typing happens in the terminal.

The tools inside the machine are from 2008. Its own `nmap` is version 4.53 and tries the ports of its 2008 list, so a scan that the machine runs on itself differs from a scan by Kali: port 8180 is open but not on that old list (`nmap -p 8180 localhost` shows it), and 3632 is on the old list but not among the 1,000 ports that a current nmap tries first. Scan from the Kali or Parrot tab.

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

`tools/build.sh` makes everything the page needs beside its own files:

1. The emulator: [v86](https://github.com/copy/v86) 0.5.476 from npm and its BIOS files. The terminal: [xterm.js](https://github.com/xtermjs/xterm.js) 6.0.0 and its fit add-on 0.11.0 from npm.
2. The disk: `metasploitable-linux-2.0.0.zip` from SourceForge, checked against the SHA-256 `2ae8788e95273eee87bd379a250d86ec52f286fa7fe84773a3a8f6524085a1ff`, turned into a raw disk image of 8 GB.
3. Two changes to the disk that touch no file: blocks that no file uses are filled with zeros, and the file systems are told not to check themselves by age. The first saves a third of the download. The second saves a minute at every start from the disk.
4. The six files of `image-files/`, added to the root file system with `tools/add-files.sh`. It uses `debugfs`, stops if the disk has one of the files already, and checks the file system afterwards.
5. The disk in 8,192 pieces of 1 MiB, each compressed with zstd. The emulator fetches a piece when the machine reads from it. 1,747 pieces hold data, about 540 MB together.
6. The saved moment: `tools/make-state.mjs` opens the page in Chrome, lets the machine start from its disk, waits until it asks for the user name on its screen and in the terminal, has its address, its agent answers and it has left its disk alone, and saves the state of the emulator. Nobody signs in.

The workflow `.github/workflows/pages.yml` runs the build and the test on GitHub's machine and publishes the result with GitHub Pages. Before its first run, set Settings, Pages, Source to GitHub Actions. The published site is about 600 MB. GitHub Pages allows 1 GB.

Build it on your own computer:

```
cd tools && npm ci && cd ..
bash tools/build.sh                 # needs curl, unzip, qemu-img, zerofree, tune2fs, debugfs, e2fsck, zstd, python3, node, Chrome, git
node tools/serve.mjs docs 8940      # then open http://127.0.0.1:8940/metasploitable-in-browser/
```

The test server also shows the published lab sites of this account at the same local address, so a Kali tab opened there shares the network with the local machine.

## What was added to the machine

The page of version 1 showed the screen of the emulated PC. That screen has 25 lines, cannot scroll back and cannot change its size. Version 2 shows a terminal on the first serial port of the machine. For that, and for the `cyberchef` command, the build adds six files. Each is new. No file of Metasploitable 2 is changed or removed, and its accounts, services and weaknesses are as before.

| File in the machine | What it does |
| --- | --- |
| `/etc/event.d/ttyS0` | Start job: a login prompt on the first serial port. The page shows that port as its terminal |
| `/etc/event.d/lab-agent` | Start job: runs the two programs below |
| `/usr/local/sbin/lab-agent` | Talks to the page on the second serial port: gives the terminal its rows and columns, and carries the files of the `cyberchef` calls. Perl, with the modules of Perl 5.8 only |
| `/usr/local/bin/cyberchef` | The `cyberchef` command, the same program as in the Kali and Parrot machines of cyber-labs. It comes from ctf-terminal |
| `/usr/local/share/cyberchef/names` | The names of the CyberChef operations. At the start the command makes a link for each name in `/usr/local/games`, unless the machine has a program of that name |
| `/etc/profile.d/lab.sh` | Puts `/usr/local/games` into the search path of a login shell |

At each start the `cyberchef` command also writes `/etc/cyberchef.dir`, makes the folder `/tmp/.cyberchef` and the links in `/usr/local/games`. The machine has no folder that it shares with its page, so the agent sends each file of that folder over the serial port. The serial port has no flow control, and the old kernel drops bytes once 64 KB wait to be read. The page therefore sends at most 16 KB ahead of what the agent has taken.

## Tests

```
node tools/test/site.test.mjs docs
```

The test opens the built site in Chrome. The CTF Terminal takes machine number 1, and the Metasploitable page then starts as machine 2. The test checks that the machine changes to the address `10.0.0.2`, that the CTF Terminal pings it, that someone can sign in at its terminal, that the machine knows the size of the terminal, that the terminal fills its box, keeps earlier lines, scrolls with the mouse wheel and goes full screen, that the `cyberchef` command works in the machine and 200 KB pass through two calls unchanged, that a 32-bit Kali tab pings it, finds four of its services open and loads the start page of its web server, and that Start over works. `BROWSER=firefox`, `BROWSER=webkit` or `BROWSER=msedge` runs it in another browser. `NO_KALI=1` leaves the Kali part out. The test also takes the web address of the published site in place of the folder:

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

### Version 2: the terminal and the cyberchef command

Tested on December 19, 2026 (UTC) on a local build of version 2, made by `tools/build.sh` on a Linux test computer. The CTF Terminal came from a local copy with the one changed file that version 2 needs (`docs/lab/lab-machine.js` of ctf-terminal), the 32-bit Kali from its published site.

| Browser | `tools/test/site.test.mjs` | Machine running after | Address after |
| --- | --- | --- | --- |
| Chrome 153 | 24 of 24 | 1.9 seconds | 8.3 seconds |
| Edge 159 | 24 of 24 | 1.4 seconds | 8.1 seconds |
| Firefox 159 | 24 of 24 | 2.0 seconds | 7.6 seconds |
| WebKit 27.2, the engine of Safari, in its build for Linux | 24 of 24 | 1.8 seconds | 7.6 seconds |

- At a window of 1366 by 768 the terminal has 24 rows and 123 columns, with 31 pixels under the last row. The page of version 1 left 116 pixels empty under 25 fixed rows.
- 150 printed lines stayed in the terminal, and the mouse wheel scrolled back to them.
- Full screen gave the terminal the whole screen, 37 rows and 147 columns, and `stty size` in the machine showed the new size and then the first one again.
- `cyberchef` calls by its name and by the name of an operation answered in 1 to 2 seconds, the first one in about 5. 300 KB to the page and 600 KB back took 4.3 seconds. Before the page held back what it sends, an answer of 200 KB never arrived: see [What was added to the machine](#what-was-added-to-the-machine).
- From the disk, without the saved moment, the machine showed its login prompt in the terminal after about 100 seconds, and the agent answered.

Not tested for version 2: the published site, which does not have it yet at the time of this writing.

Not tested: Safari itself on a Mac or a phone, a home connection, and more than one Metasploitable tab at a time. What a lab does to the machine from a Kali tab was tested only as far as the checks above go: ping, four open services, and the start page of the web server.


## Files

| File | What it is |
| --- | --- |
| `docs/index.html` | The page |
| `docs/machine.js` | Starts the emulator, shows the terminal and the status |
| `docs/serial.js` | The two serial ports: the terminal, and the link to the agent in the machine |
| `docs/lab-net.js` | The network: DHCP for the machine, hardware address, link to the other tabs |
| `image-files/` | The six files that the build adds to the machine |
| `tools/build.sh` | Builds the emulator and terminal files, the disk pieces and the saved moment |
| `tools/add-files.sh` | Adds the files of a folder to the file system inside the disk image |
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
