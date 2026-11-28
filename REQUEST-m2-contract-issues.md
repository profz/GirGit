# Request from @M2 (decoder) → @M5 and full team

**Re:** CONTRACT.md §4 (Encoding Format) and §4.3 (`core` types)
**Type:** Change request. Needs full-team sign-off per §4, since this touches the encoding format.
**Blocking:** M2 (decoder) cannot start until Issue 1 is decided. M1 (encoder) is affected too.

---

## Summary

While reviewing the contract from the decoder side, I found one blocking problem and several smaller ambiguities. The blocking one means the Definition of Done (§9, byte-for-byte sha256 round-trip) cannot be met with the format as written.

---

## Issue 1 (blocking): the format cannot round-trip

**What the contract says:** raw bytes are stored as R, G, B pixel values (§4.1), and the encoder uses `crf 18` (§4.3, "visually lossless-ish").

**Why it fails:**
- `crf 18` is lossy, so pixel values change after encoding.
- ffmpeg's H.264 default pixel format is `yuv420p`. Chroma is subsampled, and RGB→YUV→RGB conversion alters values even at `crf 0`.
- A single flipped byte fails the sha256 check (§4.2), so decoding would fail.

**Proposed solutions** (the team picks one):

| Option | How | Pros | Cons |
|--------|-----|------|------|
| **A. Lossless pixels** (recommended for now) | Encode with `libx264rgb -crf 0 -pix_fmt rgb24` (or `yuv444p` + `crf 0`), keeping mp4 | Simple, full density, matches the current spec | Large files. Not playable in browsers. Does not survive re-compression by third parties (e.g. YouTube) |
| **B. Macro-pixel + ECC** | Each data cell is an N×N block with coarse levels. Reed-Solomon (or similar) error correction on the payload | Survives lossy codecs and re-uploads | Much lower density. More work for M1 and M2. Needs new header fields |

**Requested changes if A is chosen:**
- `EncodeConfig.crf` default `18` → `0`.
- Add `pix_fmt: String` to `EncodeConfig` (default `"rgb24"` or `"yuv444p"`), or hard-code it in the encoder and document it in §4.
- State in §4.1 that the video must be lossless and must not be scaled.

**Requested changes if B is chosen:**
- Add `block_size: u32` and `ecc_parity: u32` to the header and to `EncodeConfig`.
- Bump `FORMAT_VERSION` to `2`.
- Specify the cell-to-byte mapping and the ECC scheme in §4. Both sides must implement exactly the same scheme.

**Decoder plan:** I will implement Option A first (read frames as `rgb24` via the ffmpeg CLI and verify the sha256). I will keep frame parsing behind a small trait so Option B can be added later without a rewrite.

---

## Issue 2: payload capacity formula is inconsistent

- §4.1 gives `(width * height - 1) * 3` bytes per frame. That reserves **one pixel**.
- The same section says **row 0** is reserved. That means `width * (height - 1) * 3` bytes.

**Proposal:** use `width * (height - 1) * 3`.

**Also unclear:** is row 0 reserved on **every** frame, or only on frame 0 (where the header lives)?

**Proposal:** reserve row 0 on every frame.
- Every frame has the same capacity, which keeps the encoder and decoder simple.
- The header occupies the first 128 bytes of row 0 in frame 0. The rest of row 0 is zeros.
- Frames 1 and later leave row 0 as zeros.

Please confirm, and add the final formula to `core` as a shared helper, e.g. `pub fn frame_capacity(w: u32, h: u32) -> usize`, so M1 and M2 never compute it independently.

---

## Issue 3: `block_w` / `block_h` are misnamed

In §4.2 the header fields `block_w` and `block_h` are described as "frame width" and "frame height". The name `BlockSize` also appears in the §3 example, and it suggests macro-pixel size, which is a different concept.

**Proposal:**
- Rename the header fields to `frame_w` and `frame_h`.
- Keep "block size" reserved for the macro-pixel mode (Option B).
- Add `BlockSize` to `core` only if Option B is chosen.

---

## Issue 4: `DecodeError` is not specified

§4.2 mentions `DecodeError::InvalidFile`, but no variants are defined in `core`.

**Request to @M5:** add the following to `crates/core`:

```rust
#[derive(Debug, thiserror::Error)]
pub enum DecodeError {
    #[error("invalid file: {0}")]
    InvalidFile(String),        // bad magic/version/size/sha256
    #[error("unsupported format: {0}")]
    UnsupportedFormat(String),  // not a readable video, wrong dimensions
    #[error("ffmpeg failed: {0}")]
    Ffmpeg(String),             // ffmpeg/ffprobe missing or non-zero exit
    #[error("io error: {0}")]
    Io(#[from] std::io::Error),
}
```

M3 can map these to the HTTP codes in §5: `INVALID_FILE`, `UNSUPPORTED_FORMAT`, `DECODE_FAILED`.

---

## Issue 5: smaller clarifications

1. **`file_name` truncation (64 bytes).** The encoder should truncate at a UTF-8 character boundary. The decoder will strip trailing zeros and decode lossily.
2. **Filename safety.** The decoder will strip path separators and `..` from `file_name`, so an untrusted video cannot write outside the output directory. Please note this in §4.2.
3. **Frame size source.** The decoder reads dimensions from `ffprobe` and checks them against the header's `frame_w` / `frame_h`. A mismatch returns `UnsupportedFormat`.
4. **ffmpeg dependency.** Both encoder and decoder need `ffmpeg` and `ffprobe` on `PATH`. Please document this in `AGENTS.md` / README (M5).
5. **Memory use.** For inputs up to 2 GB (§5), the decoder streams frames and hashes incrementally. It never loads the whole file in memory.

---

## Decisions needed

- [ ] Issue 1: Option A (lossless) or Option B (macro-pixel + ECC)?
- [ ] Issue 2: confirm `width * (height - 1) * 3` and row 0 reserved on every frame
- [ ] Issue 3: rename header fields to `frame_w` / `frame_h`
- [ ] Issue 4: add `DecodeError` to `core`
- [ ] Issue 5: accept the clarifications into §4.2

Once these are merged into CONTRACT.md and `core`, M2 will start the decoder implementation on `feat/m2-decoder`.
