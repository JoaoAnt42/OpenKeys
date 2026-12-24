#!/bin/bash
# Renders the training recordings, trains the key model and writes src/core/input/mic/keymodel.weights.ts.
# Usage: tools/mic-model/run.sh <work folder> [recordings] [epochs]
set -euo pipefail
cd "$(dirname "$0")/../.."
work=${1:?where to put the recordings}
recordings=${2:-4900}
epochs=${3:-8}
jobs=7
here=tools/mic-model
mkdir -p "$work"

OUT="$work/make-data.mjs" npx rolldown --config $here/bundle.config.mjs
render() { # name, recordings, seed
  local pids=()
  for i in $(seq 0 $((jobs - 1))); do
    NODE_PATH="$PWD/node_modules" node "$work/make-data.mjs" "$i" $(($2 / jobs)) "$3" "$work/$1_$i.bin" &
    pids+=($!)
  done
  for p in "${pids[@]}"; do wait "$p"; done
}
render validation 98 900000001
render training "$recordings" 100000007

if [ "$(uname)" = Darwin ]; then
  clang -O3 -ffast-math -mcpu=native -framework Accelerate -Wno-deprecated-declarations $here/train.c -o "$work/train"
else
  cc -O3 -ffast-math -march=native $here/train.c -lopenblas -lpthread -lm -o "$work/train"
fi
# The trainer runs its own threads.
VECLIB_MAXIMUM_THREADS=1 OPENBLAS_NUM_THREADS=1 "$work/train" "$work/model.bin" "$epochs" "$work/validation" "$work/training"
node $here/pack.mjs "$work/model.bin" src/core/input/mic/keymodel.weights.ts
