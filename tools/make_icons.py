"""Genera los PNG del ícono (rombo dorado) sin dependencias."""
import struct, sys, zlib

def png(size, path):
    bg, gold = (0x14, 0x16, 0x1a), (0xe0, 0xa4, 0x3a)
    c = size / 2
    rows = []
    for y in range(size):
        row = bytearray([0])
        for x in range(size):
            d = abs(x + .5 - c) / (size * .30) + abs(y + .5 - c) / (size * .36)
            row += bytes(gold if (d <= 1 and d > 0.5) else bg)
        rows.append(bytes(row))
    raw = zlib.compress(b"".join(rows), 9)
    chunk = lambda t, d: struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d))
    data = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0)) + chunk(b"IDAT", raw) + chunk(b"IEND", b"")
    open(path, "wb").write(data)

for s in (180, 192, 512):
    png(s, f"icon-{s}.png")
