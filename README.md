# World's Worst Guard Dog: The Snack Heist

![Bounty](https://make.fun/badge/u-ikancesi-world-s-worst-guard-dog-the-snack-heist-525e4e1a.svg)
![Rank](https://make.fun/badge/u-ikancesi-world-s-worst-guard-dog-the-snack-heist-525e4e1a/bountyprojext/guard-dog-116/rank.svg)
![Reward](https://make.fun/badge/u-ikancesi-world-s-worst-guard-dog-the-snack-heist-525e4e1a/bountyprojext/guard-dog-116/reward.svg)

Entry for the make.fun bounty [World's Worst Guard Dog: The Snack Heist](https://make.fun/bounty/u-ikancesi-world-s-worst-guard-dog-the-snack-heist-525e4e1a).

A huge guard dog in his cap and star badge has decided the raccoon who
climbed through the kitchen window is not an intruder but a colleague.
He holds one foreleg out flat as an elevator platform so the little
thief can reach the cookie jar on the counter, and politely holds a
serving tray with the other paw to catch the falling loot. Eyes shut,
tongue out, tail wagging, hearts floating — he has never guarded
anything better. The raccoon, perched on the paw like a balcony, one
arm buried in the jar and a sack already overflowing, could not be
more pleased with the arrangement.

The picture is drawn procedurally in `main.ts` at runtime: shapes
painted onto a double-size canvas, box-downsampled for smooth edges,
and hand-encoded as a PNG with Node's built-in zlib. No image assets,
no fonts, and no text anywhere in the artwork. The output is a
1024×1024 PNG written to `/output/entry.png`.

## Run it

Requires Node.js 22 or newer (for built-in TypeScript support). No
dependencies to install.

```sh
node main.ts              # writes /output/entry.png
node main.ts ./entry.png  # or pass your own output path
```

## License

MIT
