# The key model

The small neural network that hears piano keys in the microphone (`src/core/input/mic/keymodel.ts`). This folder
renders its training data and trains it. Nothing here runs in the app.

```sh
tools/mic-model/run.sh /path/to/work/folder
```

The run needs `ffmpeg` (for the Salamander samples), a C compiler, 2 GB of disk and about an hour on a laptop. It renders
19 hours of playing and writes
`src/core/input/mic/keymodel.weights.ts`. Afterwards run `npm test` and `npm run accuracy`.

1. `make-data.ts` renders random performances (`performance.ts`) with a sampled or synthetic piano
   (`instruments.ts`), plays them through a random room, microphone and disturbance (`room.ts`), and stores what the
   app's own analysis makes of them, with the notes that were played. Everything follows from a seed.
2. `train.c` trains the network. The wiring in it must match `keymodel.ts`.
3. `pack.mjs` turns the weights into 16-bit integers inside a TypeScript module.

If you change the analysis (`spectrum.ts`, `rows.ts`), the model has to be trained again.

Only use sounds whose licence allows it: the Salamander recordings are CC-BY 3.0, everything else is generated.
