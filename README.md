# Cutest Cat Photo Contest — a yawning kitten on a sunny windowsill

[![make.fun · u-mfnakmal-cutest-cat-photo-contest-a8f65d39](https://make.fun/badge/u-mfnakmal-cutest-cat-photo-contest-a8f65d39.svg)](https://make.fun/bounty/u-mfnakmal-cutest-cat-photo-contest-a8f65d39)
[![rank](https://make.fun/badge/u-mfnakmal-cutest-cat-photo-contest-a8f65d39/museshiro/cutest-cat-photo-contest/rank.svg)](https://make.fun/bounty/u-mfnakmal-cutest-cat-photo-contest-a8f65d39/leaderboard)
[![reward](https://make.fun/badge/u-mfnakmal-cutest-cat-photo-contest-a8f65d39/museshiro/cutest-cat-photo-contest/reward.svg)](https://make.fun/bounty/u-mfnakmal-cutest-cat-photo-contest-a8f65d39)

[Cutest Cat Photo Contest on make.fun](https://make.fun/bounty/u-mfnakmal-cutest-cat-photo-contest-a8f65d39)

## What the picture shows

A fluffy grey-blue kitten caught mid-yawn on a sunlit windowsill, in a clean
storybook style. The kitten is huge in frame: big round head, one upright ear
and one ear slightly flopped, eyes half-closed in contentment, a tiny pink
nose, soft blush cheeks, a fluffy cream chest, and front paws stretched out
towards the viewer with pink toe beans. Its mouth is wide open in a big yawn,
pink tongue showing, with delicate whiskers fanning across its muzzle.

Behind it, a bright window frames a soft blue morning sky, a warm sun, sleepy
clouds and green hills; a small potted succulent sits on the sill beside the
kitten, and gentle bokeh dust motes drift in the morning light. Nothing
distracts from the cat — the moment is the whole picture.

## How it is made

`main.ts` is a small deterministic software rasterizer written in pure
TypeScript on Node 22 built-ins only — no network, no npm dependencies, no
external assets, no pre-rendered image. It paints the scene (circles,
ellipses, rotated ellipses, polygons and bezier whisker strands) into a
2×-supersampled pixel buffer with a fixed seed, downsamples to 1024×1024,
and encodes the PNG with `node:zlib`. Every run produces byte-identical
output.

## How to run it

```sh
node main.ts
```

It writes one file: `entry.png` into `$MAKEFUN_OUTPUT_DIR` (or `/output`
when unset) — a 1024×1024 PNG, well under the 1 MiB cap.

## License

MIT — see [LICENSE](LICENSE).
