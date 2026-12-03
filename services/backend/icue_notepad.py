"""
Bud-E <-> Corsair iCUE Xeneon Edge Doodle Pad Bridge (Pure Python stdlib)
-------------------------------------------------------------------------
Provides two seamless ways to sync the Corsair iCUE Doodle Pad widget
(`com.corsair.widget.doodle-pad`) into Bud-E's `scratch/notepad_latest.png`
and `/api/hud/context`:

1. Direct HTTP Push (`POST /api/notepad/sync`):
   Instant push from the Doodle Pad widget's Send-to-Antigravity button or
   auto-save hook (also works from Bud-E's built-in Notepad).

2. Automatic iCUE LevelDB Extraction (Zero-maintenance fallback):
   Auto-discovers active `com.corsair.widget.doodle-pad` widget GUIDs from
   `%APPDATA%/Corsair/CUE5/dashlcd/storage` and reads the latest `canvasData`
   PNG directly from QtWebEngine's `Local Storage/leveldb` (`.log` WAL and
   Snappy-compressed `.ldb` SSTables). Even if an iCUE update overwrites the
   widget HTML, Antigravity still sees every sketch live.
"""

import base64
import glob
import json
import os
import re
import struct
import time
import zlib

CUE5_DIR = os.path.expandvars(r"%APPDATA%\Corsair\CUE5")
DASHLCD_STORAGE = os.path.join(CUE5_DIR, "dashlcd", "storage")
WIDGET_STORAGE_ROOT = os.path.join(CUE5_DIR, "html_widgets_browser_storage")

PNG_SIG = b"\x89PNG\r\n\x1a\n"
PAT_UTF8 = b'"canvasData":"data:image/png;base64,'
PAT_UTF16 = '"canvasData":"data:image/png;base64,'.encode("utf-16le")
QUOTE_UTF16 = '"'.encode("utf-16le")


def _snappy_decompress(data: bytes) -> bytes:
    """Pure-Python Snappy block decompressor for LevelDB .ldb SSTable blocks."""
    n = len(data)
    pos = 0
    # Read uncompressed length (varint)
    uncompressed_len = 0
    shift = 0
    while pos < n:
        b = data[pos]
        pos += 1
        uncompressed_len |= (b & 0x7F) << shift
        if (b & 0x80) == 0:
            break
        shift += 7
        if shift > 35:
            raise ValueError("Invalid Snappy varint")

    out = bytearray()
    while pos < n:
        tag = data[pos]
        pos += 1
        tag_type = tag & 0x03
        if tag_type == 0:  # Literal
            length = (tag >> 2) + 1
            if length > 60:
                extra = length - 60
                if pos + extra > n:
                    break
                length = int.from_bytes(data[pos:pos + extra], "little") + 1
                pos += extra
            out.extend(data[pos:pos + length])
            pos += length
        else:
            if tag_type == 1:  # Copy 1-byte offset
                if pos >= n:
                    break
                length = ((tag >> 2) & 0x07) + 4
                offset = ((tag & 0xE0) << 3) | data[pos]
                pos += 1
            elif tag_type == 2:  # Copy 2-byte offset
                if pos + 2 > n:
                    break
                length = (tag >> 2) + 1
                offset = int.from_bytes(data[pos:pos + 2], "little")
                pos += 2
            else:  # Copy 4-byte offset
                if pos + 4 > n:
                    break
                length = (tag >> 2) + 1
                offset = int.from_bytes(data[pos:pos + 4], "little")
                pos += 4

            if offset == 0 or offset > len(out):
                raise ValueError("Invalid Snappy copy offset")
            start = len(out) - offset
            if offset >= length:
                out.extend(out[start:start + length])
            else:
                # Overlapping RLE copy
                for i in range(length):
                    out.append(out[start + i])
    return bytes(out)


def _parse_leveldb_wal(data: bytes):
    """Reassemble full LevelDB WAL (.log) records across 32KB block boundaries."""
    BLOCK_SIZE = 32768
    records = []
    cur = bytearray()
    pos = 0
    n = len(data)
    while pos < n:
        block_offset = pos % BLOCK_SIZE
        if BLOCK_SIZE - block_offset < 7:
            pos += BLOCK_SIZE - block_offset
            continue
        if pos + 7 > n:
            break
        length = int.from_bytes(data[pos + 4:pos + 6], "little")
        rtype = data[pos + 6]
        if pos + 7 + length > n:
            break
        payload = data[pos + 7:pos + 7 + length]
        pos += 7 + length
        if rtype == 1:  # FULL
            records.append(bytes(payload))
            cur.clear()
        elif rtype == 2:  # FIRST
            cur = bytearray(payload)
        elif rtype == 3:  # MIDDLE
            cur.extend(payload)
        elif rtype == 4:  # LAST
            cur.extend(payload)
            records.append(bytes(cur))
            cur.clear()
        elif rtype == 0:  # ZERO padding
            rem = BLOCK_SIZE - (pos % BLOCK_SIZE)
            if rem < BLOCK_SIZE:
                pos += rem
    return records


def _read_varint(buf: bytes, pos: int):
    val = 0
    shift = 0
    n = len(buf)
    while pos < n:
        b = buf[pos]
        pos += 1
        val |= (b & 0x7F) << shift
        if (b & 0x80) == 0:
            return val, pos
        shift += 7
    return val, pos


def _extract_ldb_blocks(data: bytes):
    """Decode LevelDB SSTable (.ldb) data blocks (supports raw and Snappy)."""
    n = len(data)
    if n < 48:
        return []
    # LevelDB SSTable footer is last 48 bytes; magic = 0xdb4775248b80fb57
    magic = int.from_bytes(data[-8:], "little")
    if magic != 0xDB4775248B80FB57:
        return [data]

    footer = data[-48:-8]
    # metaindex_handle (offset, size), then index_handle (offset, size)
    _, p = _read_varint(footer, 0)
    _, p = _read_varint(footer, p)
    idx_off, p = _read_varint(footer, p)
    idx_size, p = _read_varint(footer, p)

    def read_block(offset: int, size: int) -> bytes:
        if offset + size + 5 > n:
            return b""
        raw_blk = data[offset:offset + size]
        comp_type = data[offset + size]
        if comp_type == 1:
            try:
                return _snappy_decompress(raw_blk)
            except Exception:
                return b""
        return raw_blk

    index_block = read_block(idx_off, idx_size)
    if len(index_block) < 4:
        return []

    num_restarts = int.from_bytes(index_block[-4:], "little")
    entries_end = len(index_block) - 4 - num_restarts * 4
    if entries_end < 0:
        return []

    blocks = []
    pos = 0
    while pos < entries_end:
        shared, pos = _read_varint(index_block, pos)
        non_shared, pos = _read_varint(index_block, pos)
        val_len, pos = _read_varint(index_block, pos)
        if pos + non_shared + val_len > entries_end:
            break
        pos += non_shared
        val_bytes = index_block[pos:pos + val_len]
        pos += val_len
        blk_off, vp = _read_varint(val_bytes, 0)
        blk_size, _ = _read_varint(val_bytes, vp)
        blk = read_block(blk_off, blk_size)
        if blk:
            blocks.append(blk)
    return blocks


def _find_last_canvas_b64(blob: bytes):
    """Find the last base64 PNG data URL stored under canvasData in UTF-8 or UTF-16LE."""
    best_pos = -1
    best_b64 = None

    idx8 = blob.rfind(PAT_UTF8)
    if idx8 != -1:
        start = idx8 + len(PAT_UTF8)
        end = blob.find(b'"', start)
        if end != -1 and end > start:
            best_pos = idx8
            best_b64 = blob[start:end].decode("ascii", errors="ignore")

    idx16 = blob.rfind(PAT_UTF16)
    if idx16 != -1 and idx16 > best_pos:
        start = idx16 + len(PAT_UTF16)
        end = blob.find(QUOTE_UTF16, start)
        if end != -1 and end > start:
            best_b64 = blob[start:end].decode("utf-16le", errors="ignore")

    return best_b64


def composite_png_on_background(png_bytes: bytes, bg_rgb=(75, 75, 75)) -> bytes:
    """
    Pure-Python alpha composite of a standard 8-bit RGBA PNG (HTML5 canvas output)
    onto an opaque solid background so white AND black strokes are always clearly visible.
    Falls back to original png_bytes if the PNG is not standard 8-bit RGBA.
    """
    try:
        if not png_bytes.startswith(PNG_SIG):
            return png_bytes
        pos = 8
        width = height = bit_depth = color_type = interlace = None
        idat_parts = []
        n = len(png_bytes)
        while pos + 8 <= n:
            length = struct.unpack(">I", png_bytes[pos:pos + 4])[0]
            ctype = png_bytes[pos + 4:pos + 8]
            cdata = png_bytes[pos + 8:pos + 8 + length]
            pos += 12 + length
            if ctype == b"IHDR":
                width, height, bit_depth, color_type, _, _, interlace = struct.unpack(">IIBBBBB", cdata)
            elif ctype == b"IDAT":
                idat_parts.append(cdata)
            elif ctype == b"IEND":
                break

        # Only composite standard non-interlaced 8-bit RGBA (HTML5 canvas.toDataURL format)
        if color_type != 6 or bit_depth != 8 or interlace != 0 or not width or not height:
            return png_bytes

        raw = zlib.decompress(b"".join(idat_parts))
        bpp = 4
        stride = width * bpp
        expected = height * (stride + 1)
        if len(raw) < expected:
            return png_bytes

        br, bg, bb = bg_rgb
        prev_row = bytearray(stride)
        out_rows = bytearray()

        idx = 0
        for _ in range(height):
            ftype = raw[idx]
            idx += 1
            row = bytearray(raw[idx:idx + stride])
            idx += stride

            if ftype == 1:  # Sub
                for i in range(bpp, stride):
                    row[i] = (row[i] + row[i - bpp]) & 0xFF
            elif ftype == 2:  # Up
                for i in range(stride):
                    row[i] = (row[i] + prev_row[i]) & 0xFF
            elif ftype == 3:  # Average
                for i in range(stride):
                    left = row[i - bpp] if i >= bpp else 0
                    row[i] = (row[i] + ((left + prev_row[i]) >> 1)) & 0xFF
            elif ftype == 4:  # Paeth
                for i in range(stride):
                    a = row[i - bpp] if i >= bpp else 0
                    b = prev_row[i]
                    c = prev_row[i - bpp] if i >= bpp else 0
                    p = a + b - c
                    pa = abs(p - a)
                    pb = abs(p - b)
                    pc = abs(p - c)
                    pr = a if (pa <= pb and pa <= pc) else (b if pb <= pc else c)
                    row[i] = (row[i] + pr) & 0xFF
            elif ftype != 0:
                return png_bytes

            prev_row = row

            # Filter 0 RGB output row
            out_row = bytearray(1 + width * 3)
            out_row[0] = 0
            o = 1
            for i in range(0, stride, 4):
                a = row[i + 3]
                if a == 0:
                    out_row[o] = br
                    out_row[o + 1] = bg
                    out_row[o + 2] = bb
                elif a == 255:
                    out_row[o] = row[i]
                    out_row[o + 1] = row[i + 1]
                    out_row[o + 2] = row[i + 2]
                else:
                    inv = 255 - a
                    out_row[o] = (row[i] * a + br * inv) // 255
                    out_row[o + 1] = (row[i + 1] * a + bg * inv) // 255
                    out_row[o + 2] = (row[i + 2] * a + bb * inv) // 255
                o += 3
            out_rows.extend(out_row)

        def make_chunk(chunk_type: bytes, chunk_data: bytes) -> bytes:
            crc = zlib.crc32(chunk_type + chunk_data) & 0xFFFFFFFF
            return struct.pack(">I", len(chunk_data)) + chunk_type + chunk_data + struct.pack(">I", crc)

        ihdr = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
        comp = zlib.compress(bytes(out_rows), 6)
        return PNG_SIG + make_chunk(b"IHDR", ihdr) + make_chunk(b"IDAT", comp) + make_chunk(b"IEND", b"")
    except Exception:
        return png_bytes


def find_doodle_pad_leveldb_dirs():
    """Find all LevelDB directories belonging to Corsair iCUE Doodle Pad widgets."""
    widget_ids = []
    if os.path.exists(DASHLCD_STORAGE):
        try:
            with open(DASHLCD_STORAGE, "r", encoding="utf-8", errors="ignore") as f:
                xml_text = f.read()
            # Match <id>{guid}</id> near com.corsair.widget.doodle-pad
            for m in re.finditer(
                r"<id>\{([0-9a-fA-F-]+)\}</id>\s*<typeId>com\.corsair\.widget\.doodle-pad</typeId>",
                xml_text,
            ):
                wid = m.group(1).lower()
                if wid not in widget_ids:
                    widget_ids.append(wid)
        except Exception:
            pass

    dirs = []
    if os.path.isdir(WIDGET_STORAGE_ROOT):
        for wid in widget_ids:
            for entry in glob.glob(os.path.join(WIDGET_STORAGE_ROOT, f"{wid}*")):
                ldb = os.path.join(entry, "Local Storage", "leveldb")
                if os.path.isdir(ldb):
                    dirs.append((wid, ldb))

        # Fallback: if XML didn't match, scan all widget leveldb dirs
        if not dirs:
            for entry in glob.glob(os.path.join(WIDGET_STORAGE_ROOT, "*")):
                ldb = os.path.join(entry, "Local Storage", "leveldb")
                if os.path.isdir(ldb):
                    dirs.append((os.path.basename(entry), ldb))
    return dirs


def get_icue_doodle_latest_mtime():
    """Return the most recent modification timestamp of any iCUE Doodle Pad LevelDB file."""
    latest = 0.0
    for _, ldb in find_doodle_pad_leveldb_dirs():
        for ext in ("*.log", "*.ldb"):
            for fp in glob.glob(os.path.join(ldb, ext)):
                try:
                    mt = os.path.getmtime(fp)
                    if mt > latest:
                        latest = mt
                except Exception:
                    pass
    return latest


def extract_latest_icue_doodle_png(composite_bg=True):
    """
    Extract the most recent PNG bytes from Corsair iCUE Doodle Pad's LevelDB storage.
    Returns (png_bytes, mtime, widget_id) or (None, 0.0, None).
    """
    candidates = []
    for wid, ldb in find_doodle_pad_leveldb_dirs():
        ldb_files = sorted(glob.glob(os.path.join(ldb, "*.ldb")), key=lambda p: (os.path.getmtime(p), os.path.basename(p)))
        log_files = sorted(glob.glob(os.path.join(ldb, "*.log")), key=lambda p: (os.path.getmtime(p), os.path.basename(p)))

        last_b64 = None
        last_mtime = 0.0

        # Older compacted SSTables first
        for fp in ldb_files:
            try:
                with open(fp, "rb") as f:
                    raw = f.read()
                mt = os.path.getmtime(fp)
                for blk in _extract_ldb_blocks(raw):
                    b64 = _find_last_canvas_b64(blk)
                    if b64:
                        last_b64 = b64
                        last_mtime = max(last_mtime, mt)
            except Exception:
                continue

        # Newest uncompacted WAL logs last (always take priority if present)
        for fp in log_files:
            try:
                with open(fp, "rb") as f:
                    raw = f.read()
                mt = os.path.getmtime(fp)
                for rec in _parse_leveldb_wal(raw):
                    b64 = _find_last_canvas_b64(rec)
                    if b64:
                        last_b64 = b64
                        last_mtime = max(last_mtime, mt)
            except Exception:
                continue

        if last_b64:
            candidates.append((last_mtime, wid, last_b64))

    if not candidates:
        return None, 0.0, None

    candidates.sort(key=lambda x: x[0], reverse=True)
    mtime, wid, b64 = candidates[0]
    try:
        png_bytes = base64.b64decode(b64)
        if not png_bytes.startswith(PNG_SIG):
            return None, 0.0, None
        if composite_bg:
            png_bytes = composite_png_on_background(png_bytes, bg_rgb=(75, 75, 75))
        return png_bytes, mtime, wid
    except Exception:
        return None, 0.0, None


def _meta_path(scratch_dir: str) -> str:
    return os.path.join(scratch_dir, "notepad_meta.json")


def load_notepad_meta(scratch_dir: str) -> dict:
    p = _meta_path(scratch_dir)
    if os.path.exists(p):
        try:
            with open(p, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            pass
    return {}


def _save_notepad_meta(scratch_dir: str, meta: dict):
    os.makedirs(scratch_dir, exist_ok=True)
    p = _meta_path(scratch_dir)
    tmp = p + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(meta, f, indent=2)
    os.replace(tmp, p)


def _atomic_write_bytes(path: str, data: bytes):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + ".tmp"
    with open(tmp, "wb") as f:
        f.write(data)
    os.replace(tmp, path)


def save_direct_notepad_sync(scratch_dir: str, image_b64: str = None, text: str = None, source: str = "icue_doodle_pad"):
    """Save a directly pushed notepad image and/or text to scratch/notepad_latest.png."""
    os.makedirs(scratch_dir, exist_ok=True)
    meta = load_notepad_meta(scratch_dir)
    now = int(time.time())
    img_path = os.path.join(scratch_dir, "notepad_latest.png")
    txt_path = os.path.join(scratch_dir, "notepad_latest.txt")

    saved_bytes = 0
    if image_b64:
        b64 = image_b64.split(",", 1)[1] if "," in image_b64 else image_b64
        raw_bytes = base64.b64decode(b64)
        if not raw_bytes.startswith(PNG_SIG):
            raise ValueError("Invalid PNG image payload")
        _atomic_write_bytes(img_path, raw_bytes)
        saved_bytes = len(raw_bytes)
        meta["image_path"] = img_path
        meta["size_bytes"] = saved_bytes

    if text is not None:
        with open(txt_path, "w", encoding="utf-8") as f:
            f.write(text)
        meta["text"] = text
        meta["text_path"] = txt_path

    meta["source"] = source
    meta["updated_at"] = now
    meta["icue_mtime"] = max(float(meta.get("icue_mtime", 0.0)), get_icue_doodle_latest_mtime())
    _save_notepad_meta(scratch_dir, meta)
    return meta


def sync_icue_notepad_if_newer(scratch_dir: str, force: bool = False):
    """
    If Corsair iCUE Doodle Pad's LevelDB has been updated more recently than our
    last sync (or if force=True), extract the latest drawing to scratch/notepad_latest.png.
    """
    latest_mtime = get_icue_doodle_latest_mtime()
    if latest_mtime <= 0.0:
        return None

    img_path = os.path.join(scratch_dir, "notepad_latest.png")
    meta = load_notepad_meta(scratch_dir)
    last_icue_mtime = float(meta.get("icue_mtime", 0.0))

    if not force and os.path.exists(img_path) and latest_mtime <= last_icue_mtime + 0.01:
        return meta

    png_bytes, mtime, wid = extract_latest_icue_doodle_png(composite_bg=True)
    if not png_bytes:
        return None

    _atomic_write_bytes(img_path, png_bytes)
    meta["source"] = "icue_doodle_pad_leveldb"
    meta["widget_id"] = wid
    meta["image_path"] = img_path
    meta["size_bytes"] = len(png_bytes)
    meta["icue_mtime"] = max(latest_mtime, mtime)
    meta["updated_at"] = int(mtime) if mtime else int(time.time())
    _save_notepad_meta(scratch_dir, meta)
    return meta
