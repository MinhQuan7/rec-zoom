# rec-zoom patch notes (windows-capture 2.0.1)

Upstream crate is vendored so we can feed native-resolution WGC frames into
MediaStreamSource while encoding at a smaller size. MediaTranscoder then scales.

## Change

`VideoSettingsBuilder::input_size(width, height)` — optional.

- Encoded output size remains `width` / `height` on the builder.
- Uncompressed MSS / DirectX expected frame size uses `input_size` when set.
- When unset, behavior matches upstream (input == encoded size).
- `send_frame` still compares against the **input** size; matching frames pass
  through without `CopySubresourceRegion` cropping.

## Upgrade path

1. Diff `src/encoder.rs` against the new upstream release.
2. Re-apply the `input_size` field, builder method, `build()` return arity, and
   the two `CreateUncompressed` call sites in `VideoEncoder::new` /
   `new_from_stream`.
3. Bump the version in this folder’s `Cargo.toml` and the root `[patch.crates-io]`.
