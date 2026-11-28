# M1 Progress Log

## Role
- Owner of `crates/encoder/**` (Rust encoder crate)

## Branch
- `feat/m1-encoder`

## Tasks
- [ ] Set up encoder crate structure (src/lib.rs, Cargo.toml)
- [ ] Implement `encode` function according to contract (density scheme, header frame)
- [ ] Integrate ffmpeg CLI usage for PNG → MP4 conversion
- [ ] Add error handling and validation (magic, version, sha256)
- [ ] Write unit tests for header parsing and frame encoding
- [ ] Update `PROGRESS-m1.md` with status after each commit

## Current Status
- **Setup**: Completed (crate skeleton created)
- **Implementation**: In progress
- **Testing**: Not started

## Notes
- Follow the encoding format exactly (128-byte header, row 0 reserved, 3‑byte per pixel).
- Ensure the crate compiles with the shared `core` crate (M5).
- Run `cargo test` after each change; ensure all tests pass.

## Next Steps (today)
1. Fix encode implementation to compile.
2. Run `cargo build` to verify.
3. Commit changes.

--- 

*Signed,*  
M1