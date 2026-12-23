#!/usr/bin/env bash
# Builds what the page needs beside its own files: the emulator (docs/v86), the
# terminal (docs/xterm), the disk of the machine in compressed pieces
# (docs/image/d) and the saved moment the page starts from
# (docs/image/state.bin.zst).
#
# The disk is the one of Metasploitable 2 as Rapid7 publishes it on SourceForge.
# The download is checked against a known SHA-256. Three things are done to the
# disk. No file of Metasploitable 2 is changed or removed by any of them:
#   1. Blocks that no file uses are filled with zeros (zerofree). They held old
#      data that nothing can read, and it would be a third of the download.
#   2. The file systems are told not to check themselves by age (tune2fs). The
#      last check was in 2012, so every start would spend a minute on it.
#   3. The eight files of image-files/ are added (tools/add-files.sh). They give
#      the machine a login prompt on its first serial port, which the page
#      shows as a terminal, the cyberchef command, and a start job that asks
#      the web servers for their first pages. The README lists them.
#
# Needs: curl, unzip, qemu-img (qemu-utils), zerofree, tune2fs, debugfs and
#        e2fsck (e2fsprogs), zstd, python3, node 20 or newer with
#        playwright-core (npm ci in tools/), Chrome, git.
# usage: tools/build.sh [SITE_FOLDER]       default: docs
set -euo pipefail
DIR="$(cd "$(dirname "$0")/.." && pwd)"
SITE="$(mkdir -p "${1:-$DIR/docs}" && cd "${1:-$DIR/docs}" && pwd)"
WORK="${LAB_WORK:-$DIR/work}"
V86_VERSION="${V86_VERSION:-0.5.476}"               # npm package: the emulator
V86_COMMIT="${V86_COMMIT:-9457e7a}"                 # git commit: the BIOS files
XTERM_VERSION="${XTERM_VERSION:-6.0.0}"             # npm package @xterm/xterm: the terminal
XTERM_FIT_VERSION="${XTERM_FIT_VERSION:-0.11.0}"    # npm package @xterm/addon-fit
SOURCE_NAME="metasploitable-linux-2.0.0.zip"
SOURCE_URL="${MSF2_URL:-https://downloads.sourceforge.net/project/metasploitable/Metasploitable2/$SOURCE_NAME}"
SOURCE_SHA256="2ae8788e95273eee87bd379a250d86ec52f286fa7fe84773a3a8f6524085a1ff"
SOURCE_BYTES=865084584
DISK_BYTES=8589934592
PIECE=1048576
MEMORY=536870912
BOOT_AT=32256                                       # the /boot file system, in bytes from the start of the disk
ROOT_AT=246987264                                   # the root file system (a logical volume)
mkdir -p "$WORK" "$SITE/v86" "$SITE/xterm" "$SITE/image"

echo "== 1/6 the emulator and the terminal"
if [ ! -f "$SITE/v86/libv86.js" ]; then
  tmp="$(mktemp -d)"
  (cd "$tmp" && npm pack --silent "v86@$V86_VERSION" >/dev/null && mkdir v86 && tar xzf v86-*.tgz -C v86)
  git clone --quiet --filter=blob:none --no-checkout https://github.com/copy/v86.git "$tmp/src"
  git -C "$tmp/src" checkout --quiet "$V86_COMMIT" -- bios/seabios.bin bios/vgabios.bin bios/COPYING.LESSER
  cp "$tmp/v86/package/build/libv86.js" "$tmp/v86/package/build/v86.wasm" "$tmp/src/bios/seabios.bin" "$tmp/src/bios/vgabios.bin" "$SITE/v86/"
  cp "$tmp/v86/package/LICENSE" "$SITE/v86/LICENSE-v86.txt"
  cp "$tmp/src/bios/COPYING.LESSER" "$SITE/v86/LICENSE-bios.txt"
  rm -rf "$tmp"
fi
if [ ! -f "$SITE/xterm/xterm.js" ]; then
  tmp="$(mktemp -d)"
  (cd "$tmp" && npm pack --silent "@xterm/xterm@$XTERM_VERSION" "@xterm/addon-fit@$XTERM_FIT_VERSION" >/dev/null && mkdir term fit && tar xzf xterm-xterm-*.tgz -C term && tar xzf xterm-addon-fit-*.tgz -C fit)
  cp "$tmp/term/package/lib/xterm.js" "$tmp/term/package/css/xterm.css" "$tmp/fit/package/lib/addon-fit.js" "$SITE/xterm/"
  cp "$tmp/term/package/LICENSE" "$SITE/xterm/LICENSE-xterm.txt"
  rm -rf "$tmp"
fi

echo "== 2/6 the disk of Metasploitable 2"
if [ ! -f "$WORK/base.img" ]; then
  if [ ! -f "$WORK/$SOURCE_NAME" ]; then curl -L --fail --retry 5 --retry-delay 10 -o "$WORK/$SOURCE_NAME" "$SOURCE_URL"; fi
  echo "$SOURCE_SHA256  $WORK/$SOURCE_NAME" | sha256sum -c -
  unzip -o -j -q "$WORK/$SOURCE_NAME" "Metasploitable2-Linux/Metasploitable.vmdk" -d "$WORK"
  qemu-img convert -O raw "$WORK/Metasploitable.vmdk" "$WORK/disk.tmp"
  rm -f "$WORK/Metasploitable.vmdk" "$WORK/$SOURCE_NAME"
  test "$(stat -c %s "$WORK/disk.tmp")" = "$DISK_BYTES"
  for at in "$BOOT_AT" "$ROOT_AT"; do
    # an ext3 file system starts here: its magic number is at byte 1080
    test "$(dd if="$WORK/disk.tmp" bs=1 skip=$((at + 1080)) count=2 status=none | od -An -tx1 | tr -d ' ')" = "53ef"
    zerofree "$WORK/disk.tmp?offset=$at"
    tune2fs -c 0 -i 0 "$WORK/disk.tmp?offset=$at" >/dev/null
  done
  mv "$WORK/disk.tmp" "$WORK/base.img"
fi

echo "== 3/6 the files this site adds to the machine"
# always from the prepared disk: add-files.sh only adds, it does not replace
cp --sparse=always "$WORK/base.img" "$WORK/disk.img"
bash "$DIR/tools/add-files.sh" "$WORK/disk.img" "$ROOT_AT" "$DIR/image-files"

echo "== 4/6 the disk in pieces"
rm -f "$SITE/image/state.bin" "$SITE/image/state.bin.zst"
python3 "$DIR/tools/split-disk.py" "$WORK/disk.img" "$SITE/image/d" "$PIECE" 19

echo "== 5/6 the description of the image"
cat > "$SITE/image/info.json" <<JSON
{
  "memory": $MEMORY,
  "disk": { "url": "image/d/disk.img.zst", "size": $DISK_BYTES, "piece": $PIECE },
  "state": null,
  "source": { "name": "$SOURCE_NAME", "url": "$SOURCE_URL", "bytes": $SOURCE_BYTES, "sha256": "$SOURCE_SHA256" },
  "emulator": "v86 $V86_VERSION",
  "terminal": "xterm.js $XTERM_VERSION",
  "built": "$(date -u +%Y-%m-%d)"
}
JSON

echo "== 6/6 the saved moment"
(cd "$DIR/tools" && node make-state.mjs "$SITE")
touch "$SITE/.nojekyll"
du -sh "$SITE"
