#!/usr/bin/env python3
"""Cut a raw disk image into pieces of one size and compress each piece with zstd.

usage: split-disk.py IMAGE OUT_FOLDER [PIECE_BYTES] [LEVEL]

The pieces are named as the v86 emulator asks for them: disk-START-END.img.zst.
A piece that is all zeros is compressed once and that result is written for each.
Prints the count of pieces, how many hold data, and the bytes written."""
import os, subprocess, sys
from concurrent.futures import ThreadPoolExecutor

image, out = sys.argv[1], sys.argv[2]
piece = int(sys.argv[3]) if len(sys.argv) > 3 else 1 << 20
level = sys.argv[4] if len(sys.argv) > 4 else "19"
size = os.path.getsize(image)
if size % piece: sys.exit(f"the image ({size} bytes) is not a whole number of pieces of {piece} bytes")
os.makedirs(out, exist_ok=True)

def compress(data):
    return subprocess.run(["zstd", "-q", f"-{level}", "-c"], input=data, stdout=subprocess.PIPE, check=True).stdout

zero_plain = bytes(piece)
zero_packed = compress(zero_plain)

# A list of what each piece held the last time, beside the image. A piece that is
# the same as then is not compressed again, so a small change to the disk is quick.
import hashlib, json
listing = image + ".pieces.json"
try:
    with open(listing) as f: before = json.load(f)
    if before.get("piece") != piece or before.get("level") != level: before = {}
except (OSError, ValueError):
    before = {}
old_sums = before.get("sums", {})

def one(start):
    with open(image, "rb") as f:
        f.seek(start); data = f.read(piece)
    name = os.path.join(out, f"disk-{start}-{start + piece}.img.zst")
    sum_now = "0" if data == zero_plain else hashlib.sha256(data).hexdigest()
    if old_sums.get(str(start)) == sum_now and os.path.exists(name):
        return (data != zero_plain, os.path.getsize(name), sum_now, False)
    packed = zero_packed if data == zero_plain else compress(data)
    with open(name, "wb") as f: f.write(packed)
    return (data != zero_plain, len(packed), sum_now, True)

with ThreadPoolExecutor(max_workers=os.cpu_count() or 2) as pool:
    results = list(pool.map(one, range(0, size, piece)))
# a file in the folder that is not one of these pieces is left from another piece size
wanted = {f"disk-{start}-{start + piece}.img.zst" for start in range(0, size, piece)}
for name in os.listdir(out):
    if name.startswith("disk-") and name not in wanted: os.remove(os.path.join(out, name))
with open(listing, "w") as f: json.dump({"piece": piece, "level": level, "sums": {str(start): r[2] for start, r in zip(range(0, size, piece), results)}}, f)
print(f"pieces={len(results)} with_data={sum(1 for r in results if r[0])} bytes={sum(r[1] for r in results)} written={sum(1 for r in results if r[3])} piece={piece} size={size}")
