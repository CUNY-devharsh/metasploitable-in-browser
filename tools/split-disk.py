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

def one(start):
    with open(image, "rb") as f:
        f.seek(start); data = f.read(piece)
    packed = zero_packed if data == zero_plain else compress(data)
    with open(os.path.join(out, f"disk-{start}-{start + piece}.img.zst"), "wb") as f: f.write(packed)
    return (data != zero_plain, len(packed))

with ThreadPoolExecutor(max_workers=os.cpu_count() or 2) as pool:
    results = list(pool.map(one, range(0, size, piece)))
print(f"pieces={len(results)} with_data={sum(1 for r in results if r[0])} bytes={sum(r[1] for r in results)} piece={piece} size={size}")
