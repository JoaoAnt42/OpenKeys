import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer, request, type ClientRequest, type IncomingHttpHeaders, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { resolveConfig } from 'vite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { linkImportHandler } from '../scripts/link-import';
import { videoId } from '../src/ui/linkImport/link';
import { fixturePath, readFixtureBytes } from './helpers';

const FAKE = fixturePath('link-import/bin/yt-dlp');
const POLL = { timeout: 5000, interval: 20 };

interface Run {
  pid: number;
  args: string[];
  out: string;
  wrote?: string;
}

interface Reply {
  status: number;
  headers: IncomingHttpHeaders;
  body: Buffer;
}

let dir: string;
let log: string;
let server: Server;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'link-import-test-'));
  log = join(dir, 'runs.jsonl');
  process.env.FAKE_YT_DLP_LOG = log;
});

afterEach(() => {
  for (const { pid } of runs()) if (alive(pid)) process.kill(pid);
  server?.closeAllConnections();
  server?.close();
  delete process.env.FAKE_YT_DLP_LOG;
  rmSync(dir, { recursive: true, force: true });
});

function runs(): Run[] {
  if (!existsSync(log)) return [];
  const byPid = new Map<number, Run>();
  for (const line of readFileSync(log, 'utf8').trim().split('\n')) {
    const entry = JSON.parse(line) as Run;
    byPid.set(entry.pid, { ...byPid.get(entry.pid), ...entry });
  }
  return [...byPid.values()];
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function serve(command = FAKE): Promise<number> {
  server = createServer(linkImportHandler({ command }));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return (server.address() as AddressInfo).port;
}

function send(port: number, url: string, origin: string | null = `http://127.0.0.1:${port}`, method = 'POST', body = JSON.stringify({ url })): { req: ClientRequest; reply: Promise<Reply> } {
  const req = request({
    host: '127.0.0.1',
    port,
    method,
    path: '/__link-import',
    headers: { 'Content-Type': 'application/json', ...(origin === null ? {} : { Origin: origin }) },
  });
  const reply = new Promise<Reply>((resolve, reject) => {
    req.on('error', reject);
    req.on('response', (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (chunk: Buffer) => chunks.push(chunk));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks) }));
    });
  });
  req.end(body);
  return { req, reply };
}

const watch = (id: string) => `https://www.youtube.com/watch?v=${id}`;
const reason = (reply: Reply) => (JSON.parse(reply.body.toString()) as { error: string }).error;
const folderRemoved = (run: Run) => expect.poll(() => existsSync(dirname(run.out)), POLL).toBe(false);

describe('link import helper', () => {
  it.each([
    ['AC13: names the audio after a title with dots and non-English letters', 'success0001', 'Nocturne Op. 9 No. 2 (Frédéric Chopin) – ノクターン.wav'],
    ['AC11: calls a video without a title "YouTube video"', 'noTitle0001', 'YouTube video.wav'],
    ['AC11: calls a video whose title is not text "YouTube video"', 'numberTitle', 'YouTube video.wav'],
    ['data contract: keeps a title with half a character', 'brokenTitle', 'Waltz \ufffd.wav'],
  ])('%s', async (_case, id, name) => {
    const reply = await send(await serve(), `https://youtu.be/${id}?si=share`).reply;

    expect(reply.status, reply.body.subarray(0, 200).toString()).toBe(200);
    expect(reply.headers['x-file-name']).toBe(encodeURIComponent(name));
    expect(new Uint8Array(reply.body)).toEqual(readFixtureBytes('link-import/notes.wav'));
    expect(runs()).toHaveLength(1);
    expect(runs()[0].args.slice(-2)).toEqual(['--', watch(id)]);
    await folderRemoved(runs()[0]);
  });

  it.each([
    ['AC6: a video longer than 15 minutes, before downloading it', 'tooLong0001', /15 min/i, false],
    ['AC7: a live stream, before downloading it', 'liveNow0001', /\blive\b/i, false],
    ['AC7: a video whose length is null, before downloading it', 'nullLength1', /length|how long/i, false],
    ['AC7: a video with no length at all, before downloading it', 'noLength001', /length|how long/i, false],
    ['AC11: an answer that is not JSON', 'notJson0001', /\w/, true],
    ['AC11: a duration that is not a number', 'textLength1', /\w/, true],
    ['AC12: a run that ends without an audio file', 'noAudio0001', /without any audio/i, true],
    ['AC12: a run that ends with an empty audio file', 'emptyAudio1', /without any audio/i, true],
    ['data contract: a download error, with the reason from its last ERROR line', 'gone0000001', /^(?!.*(ERROR|\[youtube\]|gone0000001|earlier)).*This video is unavailable/s, true],
    ['data contract: a failure without a reason', 'noReason001', /could not download the audio/i, true],
    ['data contract: a sign-in error, without suggesting cookies', 'signIn00001', /^(?!.*cookie).*(sign.?in|log.?in)/is, true],
  ])('refuses %s', async (_case, id, message, mayDownload) => {
    const reply = await send(await serve(), watch(id)).reply;

    expect(runs()).toHaveLength(1);
    expect(reply.status).toBeGreaterThanOrEqual(400);
    expect(reply.headers['content-type']).toMatch(/application\/json/);
    expect(reply.headers['x-file-name']).toBeUndefined();
    expect(reason(reply)).toMatch(message);
    if (!mayDownload) expect(runs()[0].wrote).toBeUndefined();
    await folderRemoved(runs()[0]);
  });

  it('AC9: says to install yt-dlp when the download tool is missing', async () => {
    const reply = await send(await serve(join(dir, 'yt-dlp')), watch('success0001')).reply;

    expect(reply.status).toBeGreaterThanOrEqual(400);
    expect(reason(reply)).toMatch(/install/i);
    expect(reason(reply)).toMatch(/yt-dlp/);
  });

  it.each<[string, string | null, string, RegExp]>([
    ['AC10: a request from another web page', 'https://example.com', watch('success0001'), /^403$/],
    ['AC10: a request from another port on the same host', 'http://127.0.0.1:1', watch('success0001'), /^403$/],
    ['AC10: a request without an Origin', null, watch('success0001'), /^403$/],
    ['data contract: a link that is not to one video', 'own', 'https://www.youtube.com/playlist?list=PLsuccess0001', /^4\d\d$/],
  ])('starts no download for %s', async (_case, origin, url, status) => {
    const port = await serve();
    const reply = await send(port, url, origin === 'own' ? undefined : origin).reply;

    expect(String(reply.status)).toMatch(status);
    expect(reason(reply)).toEqual(expect.any(String));
    expect(runs()).toEqual([]);
  });

  it.each([
    ['another method', 'GET', '', 405],
    ['a body that is not JSON', 'POST', '{', 400],
    ['the longest body allowed, without a link', 'POST', '1'.repeat(4096), 400],
    ['a body over the limit', 'POST', '1'.repeat(4097), 413],
  ])('data contract: refuses %s', async (_case, method, body, status) => {
    const reply = await send(await serve(), '', undefined, method, body).reply;

    expect(reply.status).toBe(status);
    expect(reason(reply)).toEqual(expect.any(String));
    expect(runs()).toEqual([]);
  });

  it.each(['SIGINT', 'SIGTERM'] as const)('data contract: stopping npm run dev with %s stops the download and removes the partial file', async (stop) => {
    const free = createServer();
    await new Promise<void>((resolve) => free.listen(0, '127.0.0.1', resolve));
    const { port } = free.address() as AddressInfo;
    await new Promise((resolve) => free.close(resolve));
    const env = { ...process.env, PATH: `${dirname(FAKE)}${delimiter}${process.env.PATH}` };
    const dev = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port)], { env });
    try {
      await new Promise<void>((resolve) => dev.stdout.on('data', (text) => String(text).includes('Local') && resolve()));
      send(port, watch('slow0000001')).reply.catch(() => {});
      await expect.poll(() => runs()[0]?.wrote, POLL).toMatch(/\.part$/);
      const [run] = runs();

      dev.kill(stop);

      await expect.poll(() => alive(run.pid), POLL).toBe(false);
      await folderRemoved(run);
    } finally {
      dev.kill('SIGKILL');
    }
  });

  it('AC8: cancelling the request stops the download and removes the partial file', async () => {
    const { req, reply } = send(await serve(), watch('slow0000001'));
    reply.catch(() => {});
    await expect.poll(() => runs()[0]?.wrote, POLL).toMatch(/\.part$/);
    const [run] = runs();
    expect(existsSync(run.wrote!)).toBe(true);

    req.destroy();

    await expect.poll(() => alive(run.pid), POLL).toBe(false);
    await folderRemoved(run);
    expect(existsSync(run.wrote!)).toBe(false);
  });
});

describe('video links', () => {
  it('data contract: reads the id from a link to one video and from nothing else', () => {
    const id = 'aB3_-fGh1Jk';
    const accepted = [
      `https://www.youtube.com/watch?v=${id}`,
      `https://youtube.com/watch?v=${id}&list=PL123&t=30s`,
      `https://m.youtube.com/watch?v=${id}`,
      `https://music.youtube.com/watch?si=share&v=${id}`,
      `https://youtu.be/${id}?si=share`,
      `https://www.youtube.com/shorts/${id}`,
      `https://www.youtube.com/live/${id}?feature=share`,
      `https://www.youtube.com/embed/${id}`,
      `youtu.be/${id}`,
      `www.youtube.com/watch?v=${id}`,
    ];
    const refused = [
      '',
      id,
      '--exec=touch',
      'https://www.youtube.com/',
      'https://www.youtube.com/@channel',
      'https://www.youtube.com/playlist?list=PL123',
      'https://www.youtube.com/watch?list=PL123',
      'https://www.youtube.com/watch?v=short',
      `https://www.youtube.com/watch?v=${id}x`,
      `https://example.com/watch?v=${id}`,
      `https://notyoutube.com/watch?v=${id}`,
      `https://youtube.com.example.com/watch?v=${id}`,
    ];

    expect(accepted.map(videoId)).toEqual(accepted.map(() => id));
    expect(refused.filter((link) => videoId(link) !== null)).toEqual([]);
  });
});

describe('npm run dev', () => {
  it('AC16: keeps port 5173 and stops instead of moving to another one', async () => {
    const root = process.cwd();
    const config = await resolveConfig({ root, configFile: join(root, 'vite.config.ts'), logLevel: 'silent' }, 'serve');

    expect(config.server).toMatchObject({ port: 5173, strictPort: true });
    expect(config.preview.strictPort).toBe(false);
  });
});
