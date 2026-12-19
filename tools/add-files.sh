#!/usr/bin/env bash
# Adds the files of a folder to an ext3 file system that lies inside a disk
# image, without mounting it (debugfs). It only adds: when the file system has
# one of the files already, it stops and changes nothing.
#
# Files under /usr/local/bin and /usr/local/sbin become programs (mode 755), the
# others get mode 644. All belong to root.
#
# usage: tools/add-files.sh IMAGE BYTES_TO_THE_FILE_SYSTEM FOLDER
set -euo pipefail
IMAGE="$1"; AT="$2"; FROM="$(cd "$3" && pwd)"
fs="$IMAGE?offset=$AT"
has() { debugfs -R "stat $1" "$fs" 2>/dev/null | grep -q "^Inode:"; }
script="$(mktemp)"
trap 'rm -f "$script"' EXIT
while read -r f; do
  f="${f#.}"
  if has "$f"; then echo "add-files: the image has $f already" >&2; exit 1; fi
done < <(cd "$FROM" && find . -type f | sort)
while read -r d; do
  d="${d#.}"
  has "$d" || echo "mkdir $d" >> "$script"
done < <(cd "$FROM" && find . -mindepth 1 -type d | sort)
while read -r f; do
  f="${f#.}"
  case "$f" in /usr/local/bin/*|/usr/local/sbin/*) mode=0100755 ;; *) mode=0100644 ;; esac
  printf 'write %s %s\nsif %s mode %s\nsif %s uid 0\nsif %s gid 0\n' "$FROM$f" "$f" "$f" "$mode" "$f" "$f" >> "$script"
done < <(cd "$FROM" && find . -type f | sort)
debugfs -w -f "$script" "$fs" >/dev/null 2>&1
while read -r f; do
  f="${f#.}"
  has "$f" || { echo "add-files: $f did not get into the image" >&2; exit 1; }
  echo "added $f"
done < <(cd "$FROM" && find . -type f | sort)
# the file system must be sound afterwards
e2fsck -fn "$fs" >/dev/null 2>&1 || { echo "add-files: the file system has faults after the change" >&2; e2fsck -fn "$fs" | tail -5 >&2; exit 1; }
