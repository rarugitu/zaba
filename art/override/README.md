# Overrides (PRD §7.2, AG-07, SG-08)

Drop an artist's or musician's file here to replace a generated asset — no code changes needed.

- **Art:** `art/override/<asset-id>.png` — must match the template exactly (see `art/templates/<id>-template.png`
  and `.txt`): same sheet size, palette colors only (`art/palette.json`). `npm run assets` validates it and uses it
  instead of the generated sheet; if it doesn't fit the template, the build says why and keeps the generated one.
- **Sound / music:** `art/override/audio/<sound-id>.(wav|mp3|ogg|m4a)` — IDs as in `src/assets/spec.ts`
  (`SFX_IDS`, `MUSIC_IDS`). Music files loop seamlessly (except `mus-chorus`). `npm run assets` copies them into the build.

Everything here must be released under **CC0** so the project stays fully open (PRD D12, PR-05).
