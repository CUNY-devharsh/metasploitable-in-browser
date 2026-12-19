# Third-party software

The files written for this project are under the GNU General Public License, version 2 or later. See [LICENSE](LICENSE).

The site this repository publishes also contains software by other people. This file names that software, who made it, and its license. Each entry was checked against the project's own license file or website on December 19, 2026.

## What the site hands to a visitor

| Software | Used for | By | License | Source |
| --- | --- | --- | --- | --- |
| Metasploitable 2 (`metasploitable-linux-2.0.0.zip`, SHA-256 `2ae8788e95273eee87bd379a250d86ec52f286fa7fe84773a3a8f6524085a1ff`) | The machine: its whole disk | Rapid7 | The project page on SourceForge names the BSD License and the GNU General Public License version 2.0. The programs on the disk keep their own licenses, see below | https://sourceforge.net/projects/metasploitable/ |
| v86 0.5.476 | Emulator of the machine | The v86 contributors | BSD 2-Clause | https://github.com/copy/v86 |
| SeaBIOS and the VGA BIOS it builds (`seabios.bin`, `vgabios.bin`, taken from the v86 repository) | Firmware of the machine | The SeaBIOS project | LGPL version 3 | https://www.seabios.org/ |

The site serves the license texts of the emulator beside it: `v86/LICENSE-v86.txt` and `v86/LICENSE-bios.txt`.

## Software inside the machine

The disk holds Ubuntu 8.04 (Hardy Heron) for 32-bit PCs with the services and web applications that Rapid7 put on it and set up to be weak. Each package keeps its own license. The machine lists them in its folder `/usr/share/doc/`, one `copyright` file for each package. The Linux kernel is under GPL version 2.

The source of the Ubuntu packages is in the archive of old Ubuntu releases, http://old-releases.ubuntu.com/ubuntu/, under `hardy`.

The build changes no file of that system. It fills the unused blocks of the two file systems with zeros and switches off their check by age. `tools/build.sh` says why.

## Names

Metasploitable and Metasploit are names of Rapid7. Ubuntu is a trademark of Canonical. This is an unofficial copy for teaching. Rapid7 and Canonical did not make this site and do not endorse it.
