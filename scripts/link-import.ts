import { spawn } from 'node:child_process';
import { createReadStream, rmSync } from 'node:fs';
import { mkdtemp, readdir, rm, stat } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import type { Plugin } from 'vite';
import { MAX_RECORDING_SECONDS } from '../src/core/score/limits.ts';
import { FAILED, videoId } from '../src/ui/linkImport/link.ts';

const MAX_BODY_BYTES = 4096;
const MAX_OUTPUT_CHARS = 64 * 1024;

const UNREADABLE_ANSWER = 'Could not read what yt-dlp said about this video. Nothing was saved.';
const MISSING_TOOL = 'OpenKeys needs yt-dlp to read YouTube links. Install it and try again.';

interface Run {
  code: number | null;
  stdout: string;
  stderr: string;
  failure: NodeJS.ErrnoException | null;
}

interface VideoInfo {
  title?: unknown;
  duration?: unknown;
  is_live?: unknown;
}

function refuse(res: ServerResponse, status: number, error: string): void {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error }));
}

function sameOrigin({ headers }: IncomingMessage): boolean {
  try {
    return new URL(headers.origin ?? '').host === headers.host;
  } catch {
    return false;
  }
}

function readBody(req: IncomingMessage): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) resolve(null);
      else chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString()));
    req.on('error', reject);
  });
}

function run(command: string, args: string[], signal: AbortSignal): Promise<Run> {
  return new Promise((resolve) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'], signal });
    let stdout = '';
    let stderr = '';
    let failure: NodeJS.ErrnoException | null = null;
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => (stdout = (stdout + chunk).slice(-MAX_OUTPUT_CHARS)));
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => (stderr = (stderr + chunk).slice(-MAX_OUTPUT_CHARS)));
    child.on('error', (e) => (failure = e));
    child.on('close', (code) => resolve({ code, stdout, stderr, failure }));
  });
}

function downloadError(stderr: string): string {
  const line = stderr
    .split('\n')
    .filter((l) => l.startsWith('ERROR:'))
    .pop();
  const reason = line?.replace(/^ERROR:\s*(\[youtube\] [\w-]{11}:\s*)?/, '').replace(/[.\s]+$/, '');
  if (!reason) return FAILED;
  if (/sign in|log ?in|--cookies/i.test(reason)) return "This video asks you to sign in to YouTube, so it can't be downloaded. Nothing was saved.";
  return `${reason}. Nothing was saved.`;
}

function readInfo(stdout: string): VideoInfo | null {
  try {
    const info: unknown = JSON.parse(stdout);
    return typeof info === 'object' && info !== null ? info : null;
  } catch {
    return null;
  }
}

function refusal({ duration, is_live }: VideoInfo): string | null {
  if (is_live === true) return "Live streams can't be imported. Nothing was saved.";
  if (duration === undefined || duration === null) return "This video's length isn't known, so it wasn't downloaded. Nothing was saved.";
  if (typeof duration !== 'number') return UNREADABLE_ANSWER;
  if (duration > MAX_RECORDING_SECONDS) return `This video is longer than ${MAX_RECORDING_SECONDS / 60} minutes, the limit for recordings. Nothing was saved.`;
  return null;
}

async function download(res: ServerResponse, command: string, id: string, folder: string, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return;
  const { code, stdout, stderr, failure } = await run(
    command,
    [
      '--ignore-config',
      '--quiet',
      '--no-warnings',
      '--no-playlist',
      '--no-simulate',
      '--socket-timeout',
      '15',
      '-f',
      'bestaudio[ext=webm]/bestaudio',
      '--match-filters',
      `!is_live & duration<=${MAX_RECORDING_SECONDS}`,
      '--print',
      'pre_process:%(.{title,duration,is_live})j',
      '-o',
      join(folder, 'audio.%(ext)s'),
      '--',
      `https://www.youtube.com/watch?v=${id}`,
    ],
    signal,
  );
  if (signal.aborted) return;
  if (failure) return refuse(res, 500, failure.code === 'ENOENT' ? MISSING_TOOL : 'Could not run yt-dlp. Nothing was saved.');
  if (code !== 0) return refuse(res, 422, downloadError(stderr));
  const info = readInfo(stdout);
  if (!info) return refuse(res, 502, UNREADABLE_ANSWER);
  const reason = refusal(info);
  if (reason) return refuse(res, 422, reason);
  const name = (await readdir(folder)).find((n) => /^audio\.\w+$/.test(n));
  const size = name ? (await stat(join(folder, name))).size : 0;
  if (!name || !size) return refuse(res, 502, 'yt-dlp finished without any audio. Nothing was saved.');
  if (signal.aborted) return;
  const title = typeof info.title === 'string' && info.title.trim() ? info.title : 'YouTube video';
  res.writeHead(200, {
    'Content-Type': 'application/octet-stream',
    'Content-Length': size,
    'X-File-Name': encodeURIComponent(Buffer.from(title + extname(name)).toString()),
  });
  await pipeline(createReadStream(join(folder, name)), res);
}

async function answer(req: IncomingMessage, res: ServerResponse, command: string, gone: AbortController): Promise<void> {
  if (req.method !== 'POST') return refuse(res, 405, 'Only POST is allowed.');
  if (!sameOrigin(req)) return refuse(res, 403, 'This request did not come from OpenKeys. Nothing was saved.');
  const body = await readBody(req);
  if (body === null) return refuse(res, 413, 'That request is too long. Nothing was saved.');
  let url: unknown;
  try {
    url = (JSON.parse(body) as { url?: unknown } | null)?.url;
  } catch {
    return refuse(res, 400, 'Could not read that request. Nothing was saved.');
  }
  const id = typeof url === 'string' ? videoId(url) : null;
  if (!id) return refuse(res, 400, 'That is not a link to one YouTube video. Nothing was saved.');
  const folder = await mkdtemp(join(tmpdir(), 'openkeys-link-'));
  const stop = () => process.exit(130);
  const cleanUp = () => {
    gone.abort();
    rmSync(folder, { recursive: true, force: true });
  };
  process.once('SIGINT', stop);
  process.once('exit', cleanUp);
  try {
    await download(res, command, id, folder, gone.signal);
  } finally {
    await rm(folder, { recursive: true, force: true }).catch(() => {});
    process.off('SIGINT', stop);
    process.off('exit', cleanUp);
  }
}

export function linkImportHandler({ command = 'yt-dlp' }: { command?: string } = {}) {
  return (req: IncomingMessage, res: ServerResponse): void => {
    const gone = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) gone.abort();
    });
    answer(req, res, command, gone).catch(() => {
      if (res.headersSent) res.destroy();
      else refuse(res, 500, FAILED);
    });
  };
}

export function linkImport(): Plugin {
  return {
    name: 'link-import',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__link-import', linkImportHandler());
    },
  };
}
