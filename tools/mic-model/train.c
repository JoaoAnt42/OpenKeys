// Trains the key model (src/core/input/mic/keymodel.ts) on the recordings of make-data.ts.
//
//   clang -O3 -ffast-math -mcpu=native -framework Accelerate train.c -o train     (macOS)
//   cc -O3 -ffast-math -march=native train.c -lopenblas -lpthread -lm -o train    (elsewhere)
//   ./train model.bin <epochs> <validation prefix> <training prefix>...
//
// A prefix stands for the files <prefix>_0.bin, <prefix>_1.bin and so on. The wiring (CONTEXT, PLACES,
// RIVALS) must match keymodel.ts. Plain C with hand-written gradients, so that nothing has to be installed.
#ifdef __APPLE__
#include <Accelerate/Accelerate.h>
#else
#include <cblas.h>
#endif
#include <math.h>
#include <pthread.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

enum { BINS = 322, KEYS = 88, LOWEST = 21, ANSWERS = 2, KERNEL1 = 5, KERNEL2 = 3, REGISTER = 4 };
enum { CHANNELS1 = 16, CHANNELS2 = 10, HIDDEN = 64, SUMMARY = 10, LAST = 32 };
#define COUNT(a) ((int)(sizeof(a) / sizeof((a)[0])))

static const int CONTEXT[] = {0, 2, 4, 6, 8, 10, 13, 17, 21};
static const int PLACES[] = {-72, -57, -36, -21, -3, 0, 3, 15, 21, 33, 36, 39, 48, 57, 72, 84, 93, 101, 108, 114, 120, 129};
static const int RIVALS[] = {-24, -19, -12, -7, -2, -1, 0, 1, 2, 7, 12, 19, 24};
// Frames after a strike in which each answer must be yes, and around them where anything goes.
static const float YES[ANSWERS][2] = {{7, 9}, {14, 16}};
static const float MAYBE[ANSWERS][2] = {{4.5f, 12}, {11, 20}};

enum {
  C = COUNT(CONTEXT), P = COUNT(PLACES), R = COUNT(RIVALS),
  IN1 = KERNEL1 * C, IN2 = KERNEL2 * CHANNELS1, IN3 = P * CHANNELS2 + REGISTER, IN5 = R * SUMMARY + HIDDEN,
  FRAMES = 48,   // per thread and step
  THREADS = 8,
};

// ---- the network ------------------------------------------------------------------------------

typedef struct {
  float w1[IN1 * CHANNELS1], b1[CHANNELS1];
  float w2[IN2 * CHANNELS2], b2[CHANNELS2];
  float w3[IN3 * HIDDEN], b3[HIDDEN];
  float w4[HIDDEN * SUMMARY], b4[SUMMARY];
  float w5[IN5 * LAST], b5[LAST];
  float w6[LAST * ANSWERS], b6[ANSWERS];
} Net;
enum { WEIGHTS = sizeof(Net) / sizeof(float) };

// Everything one thread needs for a batch: inputs (x), activations (a) and their gradients (g).
typedef struct {
  float in[FRAMES * BINS * C];
  float x1[FRAMES * BINS * IN1], a1[FRAMES * BINS * CHANNELS1], x2[FRAMES * BINS * IN2], a2[FRAMES * BINS * CHANNELS2];
  float x3[FRAMES * KEYS * IN3], a3[FRAMES * KEYS * HIDDEN], a4[FRAMES * KEYS * SUMMARY];
  float x5[FRAMES * KEYS * IN5], a5[FRAMES * KEYS * LAST], out[FRAMES * KEYS * ANSWERS];
  float ga1[FRAMES * BINS * CHANNELS1], gx2[FRAMES * BINS * IN2], ga2[FRAMES * BINS * CHANNELS2];
  float gx3[FRAMES * KEYS * IN3], ga3[FRAMES * KEYS * HIDDEN], ga4[FRAMES * KEYS * SUMMARY];
  float gx5[FRAMES * KEYS * IN5], ga5[FRAMES * KEYS * LAST], gout[FRAMES * KEYS * ANSWERS];
} Work;

static void layer(int n, int in, int out, const float *x, const float *w, const float *b, float *y, int relu) {
  for (int i = 0; i < n; i++) memcpy(y + (size_t)i * out, b, out * sizeof(float));
  cblas_sgemm(CblasRowMajor, CblasNoTrans, CblasNoTrans, n, out, in, 1, x, in, w, out, 1, y, out);
  if (relu) for (int i = 0; i < n * out; i++) if (y[i] < 0) y[i] = 0;
}

static void layerBack(int n, int in, int out, const float *x, const float *w, const float *gy, float *gw, float *gb, float *gx) {
  cblas_sgemm(CblasRowMajor, CblasTrans, CblasNoTrans, in, out, n, 1, x, in, gy, out, 1, gw, out);
  for (int i = 0; i < n; i++) for (int j = 0; j < out; j++) gb[j] += gy[(size_t)i * out + j];
  if (gx) cblas_sgemm(CblasRowMajor, CblasNoTrans, CblasTrans, n, in, out, 1, gy, out, w, out, 0, gx, in);
}

// Collects row `row` (zeros off the edge) of a table with `rows` rows of `width`, or adds a gradient back to it.
static void gather(float *to, const float *table, int row, int rows, int width) {
  if (row < 0 || row >= rows) memset(to, 0, width * sizeof(float));
  else memcpy(to, table + (size_t)row * width, width * sizeof(float));
}
static void scatter(const float *g, float *table, int row, int rows, int width) {
  if (row < 0 || row >= rows) return;
  float *t = table + (size_t)row * width;
  for (int j = 0; j < width; j++) t[j] += g[j];
}
static void silence(float *g, const float *a, size_t n) { for (size_t i = 0; i < n; i++) if (a[i] <= 0) g[i] = 0; }

static void forward(const Net *net, Work *w, int n) {
  for (int i = 0; i < n; i++) for (int b = 0; b < BINS; b++) for (int q = 0; q < KERNEL1; q++)
    gather(w->x1 + ((size_t)i * BINS + b) * IN1 + q * C, w->in + (size_t)i * BINS * C, b + q - KERNEL1 / 2, BINS, C);
  layer(n * BINS, IN1, CHANNELS1, w->x1, net->w1, net->b1, w->a1, 1);
  for (int i = 0; i < n; i++) for (int b = 0; b < BINS; b++) for (int q = 0; q < KERNEL2; q++)
    gather(w->x2 + ((size_t)i * BINS + b) * IN2 + q * CHANNELS1, w->a1 + (size_t)i * BINS * CHANNELS1, b + q - KERNEL2 / 2, BINS, CHANNELS1);
  layer(n * BINS, IN2, CHANNELS2, w->x2, net->w2, net->b2, w->a2, 1);
  for (int i = 0; i < n; i++) for (int k = 0; k < KEYS; k++) {
    float *x = w->x3 + ((size_t)i * KEYS + k) * IN3, u = k / (KEYS - 1.f);
    for (int p = 0; p < P; p++) gather(x + p * CHANNELS2, w->a2 + (size_t)i * BINS * CHANNELS2, 3 * (k + 1) + PLACES[p], BINS, CHANNELS2);
    x += P * CHANNELS2;
    x[0] = u; x[1] = u * u; x[2] = u < .3f ? 1 - u / .3f : 0; x[3] = u > .7f ? (u - .7f) / .3f : 0;
  }
  layer(n * KEYS, IN3, HIDDEN, w->x3, net->w3, net->b3, w->a3, 1);
  layer(n * KEYS, HIDDEN, SUMMARY, w->a3, net->w4, net->b4, w->a4, 1);
  for (int i = 0; i < n; i++) for (int k = 0; k < KEYS; k++) {
    float *x = w->x5 + ((size_t)i * KEYS + k) * IN5;
    for (int r = 0; r < R; r++) gather(x + r * SUMMARY, w->a4 + (size_t)i * KEYS * SUMMARY, k + RIVALS[r], KEYS, SUMMARY);
    memcpy(x + R * SUMMARY, w->a3 + ((size_t)i * KEYS + k) * HIDDEN, HIDDEN * sizeof(float));
  }
  layer(n * KEYS, IN5, LAST, w->x5, net->w5, net->b5, w->a5, 1);
  layer(n * KEYS, LAST, ANSWERS, w->a5, net->w6, net->b6, w->out, 0);
}

static void backward(const Net *net, Work *w, int n, Net *g) {
  layerBack(n * KEYS, LAST, ANSWERS, w->a5, net->w6, w->gout, g->w6, g->b6, w->ga5);
  silence(w->ga5, w->a5, (size_t)n * KEYS * LAST);
  layerBack(n * KEYS, IN5, LAST, w->x5, net->w5, w->ga5, g->w5, g->b5, w->gx5);
  memset(w->ga4, 0, (size_t)n * KEYS * SUMMARY * sizeof(float));
  for (int i = 0; i < n; i++) for (int k = 0; k < KEYS; k++) for (int r = 0; r < R; r++)
    scatter(w->gx5 + ((size_t)i * KEYS + k) * IN5 + r * SUMMARY, w->ga4 + (size_t)i * KEYS * SUMMARY, k + RIVALS[r], KEYS, SUMMARY);
  silence(w->ga4, w->a4, (size_t)n * KEYS * SUMMARY);
  layerBack(n * KEYS, HIDDEN, SUMMARY, w->a3, net->w4, w->ga4, g->w4, g->b4, w->ga3);
  for (int i = 0; i < n * KEYS; i++) scatter(w->gx5 + (size_t)i * IN5 + R * SUMMARY, w->ga3, i, n * KEYS, HIDDEN);
  silence(w->ga3, w->a3, (size_t)n * KEYS * HIDDEN);
  layerBack(n * KEYS, IN3, HIDDEN, w->x3, net->w3, w->ga3, g->w3, g->b3, w->gx3);
  memset(w->ga2, 0, (size_t)n * BINS * CHANNELS2 * sizeof(float));
  for (int i = 0; i < n; i++) for (int k = 0; k < KEYS; k++) for (int p = 0; p < P; p++)
    scatter(w->gx3 + ((size_t)i * KEYS + k) * IN3 + p * CHANNELS2, w->ga2 + (size_t)i * BINS * CHANNELS2, 3 * (k + 1) + PLACES[p], BINS, CHANNELS2);
  silence(w->ga2, w->a2, (size_t)n * BINS * CHANNELS2);
  layerBack(n * BINS, IN2, CHANNELS2, w->x2, net->w2, w->ga2, g->w2, g->b2, w->gx2);
  memset(w->ga1, 0, (size_t)n * BINS * CHANNELS1 * sizeof(float));
  for (int i = 0; i < n; i++) for (int b = 0; b < BINS; b++) for (int q = 0; q < KERNEL2; q++)
    scatter(w->gx2 + ((size_t)i * BINS + b) * IN2 + q * CHANNELS1, w->ga1 + (size_t)i * BINS * CHANNELS1, b + q - KERNEL2 / 2, BINS, CHANNELS1);
  silence(w->ga1, w->a1, (size_t)n * BINS * CHANNELS1);
  layerBack(n * BINS, IN1, CHANNELS1, w->x1, net->w1, w->ga1, g->w1, g->b1, NULL);
}

// ---- recordings -------------------------------------------------------------------------------

typedef struct { float onset, key; } Note;
typedef struct { int frames, notes; Note *note; uint8_t *rows; } Clip;
typedef struct { Clip *clip; int count; } Set;

static void load(Set *set, const char *prefix) {
  for (int i = 0;; i++) {
    char path[1024];
    snprintf(path, sizeof path, "%s_%d.bin", prefix, i);
    FILE *f = fopen(path, "rb");
    if (!f) { if (!i) { fprintf(stderr, "no recordings at %s\n", path); exit(1); } return; }
    int head[2];
    while (fread(head, 4, 2, f) == 2) {
      set->clip = realloc(set->clip, (set->count + 1) * sizeof(Clip));
      Clip *c = &set->clip[set->count++];
      *c = (Clip){head[0], head[1], malloc(sizeof(Note) * (head[1] + 1)), malloc((size_t)head[0] * BINS)};
      if (fread(c->note, sizeof(Note), c->notes, f) != (size_t)c->notes || fread(c->rows, BINS, c->frames, f) != (size_t)c->frames) { fprintf(stderr, "%s is cut off\n", path); exit(1); }
    }
    fclose(f);
  }
}

// What the network sees at a frame: `look` in keymodel.ts.
static void input(const Clip *c, int frame, float *to) {
  const uint8_t *row[C];
  float ref = 0, sum = 0;
  for (int k = 0; k < C; k++) {
    int f = frame - CONTEXT[k];
    row[k] = c->rows + (size_t)(f < 0 ? 0 : f) * BINS;
    for (int b = 0; b < BINS; b++) if (row[k][b] > ref) ref = row[k][b];
  }
  for (int b = 0; b < BINS; b++) sum += row[0][b];
  if (sum / BINS + 50 > ref) ref = sum / BINS + 50;
  for (int b = 0; b < BINS; b++) for (int k = 0; k < C; k++) { float v = (row[k][b] - ref) / 120.f + 1; to[b * C + k] = v < 0 ? 0 : v; }
}

// 1 = yes, 0 = no, -1 = either is fine.
static void labels(const Clip *c, int frame, float *y) {
  memset(y, 0, KEYS * ANSWERS * sizeof(float));
  for (int i = 0; i < c->notes; i++) {
    float since = frame - c->note[i].onset;
    float *a = y + ((int)c->note[i].key - LOWEST) * ANSWERS;
    for (int j = 0; j < ANSWERS; j++) {
      if (since >= YES[j][0] && since < YES[j][1]) a[j] = 1;
      else if (since >= MAYBE[j][0] && since < MAYBE[j][1] && a[j] == 0) a[j] = -1;
    }
  }
}

// ---- training ---------------------------------------------------------------------------------

typedef struct { int id; Work *work; Net grad; double loss; long frames; } Worker;
static Net net;
static Set training, validation;
static Worker workers[THREADS];
static int *orderClip, *orderFrame;
static long chosen, cursor;

static void inParallel(void *(*job)(void *)) {
  pthread_t t[THREADS];
  for (int i = 0; i < THREADS; i++) pthread_create(&t[i], NULL, job, &workers[i]);
  for (int i = 0; i < THREADS; i++) pthread_join(t[i], NULL);
}

static uint64_t seed = 88172645463325252ULL;
static double uniform(void) { seed ^= seed << 13; seed ^= seed >> 7; seed ^= seed << 17; return (seed % 1000003) / 1000003.; }

static void initialise(float *w, int n, int inputs) {
  for (int i = 0; i < n; i++) { double s = -6; for (int j = 0; j < 12; j++) s += uniform(); w[i] = s * 0.8 * sqrt(2. / inputs); }
}

static void *trainBatch(void *p) {
  Worker *t = p;
  float *y = malloc(sizeof(float) * FRAMES * KEYS * ANSWERS);
  memset(&t->grad, 0, sizeof(Net));
  for (int i = 0; i < FRAMES; i++) {
    long q = cursor + (long)t->id * FRAMES + i;
    input(&training.clip[orderClip[q]], orderFrame[q], t->work->in + (size_t)i * BINS * C);
    labels(&training.clip[orderClip[q]], orderFrame[q], y + (size_t)i * KEYS * ANSWERS);
  }
  forward(&net, t->work, FRAMES);
  for (int i = 0; i < FRAMES * KEYS * ANSWERS; i++) {
    float q = 1 / (1 + expf(-t->work->out[i])), weight = y[i] > 0 ? 2 : 1;
    t->work->gout[i] = y[i] < 0 ? 0 : weight * (q - y[i]);
    if (y[i] >= 0) t->loss -= weight * (y[i] > 0 ? logf(q + 1e-7f) : logf(1 - q + 1e-7f));
  }
  t->frames += FRAMES;
  backward(&net, t->work, FRAMES, &t->grad);
  free(y);
  return NULL;
}

// Frames near a strike teach the most; the rest is mostly silence and ringing.
static void chooseFrames(void) {
  chosen = 0;
  for (int i = 0; i < training.count; i++) {
    Clip *c = &training.clip[i];
    char *near = calloc(c->frames + 32, 1);
    for (int j = 0; j < c->notes; j++) for (int d = 2; d < 22; d++) if ((int)c->note[j].onset + d < c->frames) near[(int)c->note[j].onset + d] = 1;
    for (int f = 0; f < c->frames; f++) if (uniform() < (near[f] ? .75 : c->notes ? .35 : .6)) { orderClip[chosen] = i; orderFrame[chosen++] = f; }
    free(near);
  }
  for (long i = chosen - 1; i > 0; i--) {
    long j = (long)(uniform() * (i + 1));
    int c = orderClip[i], f = orderFrame[i];
    orderClip[i] = orderClip[j]; orderFrame[i] = orderFrame[j]; orderClip[j] = c; orderFrame[j] = f;
  }
}

static float *heard;       // answers for every validation frame
static long *clipStart;

static void *validateClips(void *p) {
  Worker *t = p;
  for (int i = t->id; i < validation.count; i += THREADS) {
    Clip *c = &validation.clip[i];
    for (int f = 0; f < c->frames; f += FRAMES) {
      int n = c->frames - f < FRAMES ? c->frames - f : FRAMES;
      for (int j = 0; j < n; j++) input(c, f + j, t->work->in + (size_t)j * BINS * C);
      forward(&net, t->work, n);
      for (int j = 0; j < n * KEYS * ANSWERS; j++) heard[(clipStart[i] + f) * KEYS * ANSWERS + j] = 1 / (1 + expf(-t->work->out[j]));
    }
  }
  return NULL;
}

// Notes found and notes made up, counting each stretch of evidence above the threshold once.
static void report(void) {
  inParallel(validateClips);
  for (int a = 0; a < ANSWERS; a++) for (float need = .5f; need < .95f; need += .2f) {
    long found = 0, played = 0, invented = 0;
    for (int i = 0; i < validation.count; i++) {
      Clip *c = &validation.clip[i];
      char *used = calloc(c->notes + 1, 1);
      for (int k = 0; k < KEYS; k++) for (int f = 0, up = 0; f < c->frames; f++) {
        float q = heard[((clipStart[i] + f) * KEYS + k) * ANSWERS + a];
        if (q < need * .6f) up = 0;
        if (q < need || up) continue;
        up = 1;
        int match = -1;
        for (int j = 0; j < c->notes && match < 0; j++) if (!used[j] && (int)c->note[j].key - LOWEST == k && f - c->note[j].onset >= MAYBE[a][0] && f - c->note[j].onset < MAYBE[a][1]) match = j;
        if (match < 0) invented++; else { used[match] = 1; found++; }
      }
      for (int j = 0; j < c->notes; j++) played += c->note[j].onset + MAYBE[a][1] < c->frames;
      free(used);
    }
    printf("  %s %.1f: heard %.3f right %.3f", a ? "late" : "early", need, (double)found / played, (double)found / (found + invented + 1e-9));
  }
  printf("\n");
}

static void save(const char *path) {
  int32_t sizes[8] = {0x4d4b4f, CHANNELS1, CHANNELS2, HIDDEN, SUMMARY, LAST, R, C};
  FILE *f = fopen(path, "wb");
  fwrite(sizes, 4, 8, f);
  fwrite(&net, sizeof net, 1, f);
  fclose(f);
}

int main(int argc, char **argv) {
  if (argc < 5) { fprintf(stderr, "usage: train <model> <epochs> <validation prefix> <training prefix>...\n"); return 1; }
  int epochs = atoi(argv[2]);
  load(&validation, argv[3]);
  for (int i = 4; i < argc; i++) load(&training, argv[i]);
  long frames = 0, held = 0;
  for (int i = 0; i < training.count; i++) frames += training.clip[i].frames;
  clipStart = malloc(validation.count * sizeof(long));
  for (int i = 0; i < validation.count; i++) { clipStart[i] = held; held += validation.clip[i].frames; }
  heard = malloc(held * KEYS * ANSWERS * sizeof(float));
  orderClip = malloc(frames * sizeof(int));
  orderFrame = malloc(frames * sizeof(int));
  for (int i = 0; i < THREADS; i++) { workers[i].id = i; workers[i].work = malloc(sizeof(Work)); }
  initialise(net.w1, COUNT(net.w1), IN1); initialise(net.w2, COUNT(net.w2), IN2); initialise(net.w3, COUNT(net.w3), IN3);
  initialise(net.w4, COUNT(net.w4), HIDDEN); initialise(net.w5, COUNT(net.w5), IN5); initialise(net.w6, COUNT(net.w6), LAST);
  for (int a = 0; a < ANSWERS; a++) net.b6[a] = -4;
  printf("%d recordings, %.1f hours, %d weights\n", training.count, frames * 512. / 48000 / 3600, WEIGHTS);

  // Adam, with the learning rate falling along a half cosine.
  float *weight = (float *)&net, *mean = calloc(WEIGHTS, 4), *square = calloc(WEIGHTS, 4);
  long step = 0, steps = 0;
  for (int e = 0; e < epochs; e++) {
    time_t begin = time(NULL);
    chooseFrames();
    if (!steps) steps = epochs * (chosen / (FRAMES * THREADS));
    for (int i = 0; i < THREADS; i++) workers[i].loss = workers[i].frames = 0;
    for (cursor = 0; cursor + FRAMES * THREADS <= chosen; cursor += FRAMES * THREADS) {
      inParallel(trainBatch);
      step++;
      float rate = 1e-3f * (1 + cosf(M_PI * fmin(1, (double)step / steps))) + 1e-5f;
      if (step < 300) rate *= step / 300.f;
      float fix1 = 1 - powf(.9f, step), fix2 = 1 - powf(.999f, step);
      for (int i = 0; i < WEIGHTS; i++) {
        float g = 0;
        for (int t = 0; t < THREADS; t++) g += ((float *)&workers[t].grad)[i];
        g /= FRAMES * THREADS;
        mean[i] = .9f * mean[i] + .1f * g;
        square[i] = .999f * square[i] + .001f * g * g;
        weight[i] -= rate * (mean[i] / fix1 / (sqrtf(square[i] / fix2) + 1e-7f) + 1e-5f * weight[i]);
      }
    }
    double loss = 0;
    long n = 0;
    for (int i = 0; i < THREADS; i++) { loss += workers[i].loss; n += workers[i].frames; }
    printf("epoch %d, %lds, loss %.4f", e + 1, time(NULL) - begin, loss / n);
    report();
    fflush(stdout);
    save(argv[1]);
  }
  return 0;
}
