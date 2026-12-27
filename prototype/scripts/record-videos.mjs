import { chromium } from 'playwright-core';
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const ROOT = path.resolve(import.meta.dirname, '..');
const VIDEOS_DIR = path.join(ROOT, 'videos');
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = 5189;
const BASE_URL = `http://127.0.0.1:${PORT}`;

const JOBS = [
  {
    file: '01-vaskmedmeg-prezentare-completa.mp4',
    query: '?video=1&scene=full&lang=no',
    maxWaitMs: 210000,
  },
  {
    file: '02-webadmin-statistici-shopify.mp4',
    query: '?video=1&scene=s2&lang=no',
    maxWaitMs: 60000,
  },
  {
    file: '03-magazin-happy-hour-vipps.mp4',
    query: '?video=1&scene=s1&lang=no',
    maxWaitMs: 60000,
  },
];

async function waitForServer(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Preview server did not start at ${url}`);
}

async function main() {
  fs.mkdirSync(VIDEOS_DIR, { recursive: true });
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vmm-rec-'));

  const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--host', '127.0.0.1', '--strictPort'], {
    cwd: ROOT,
    stdio: 'ignore',
  });

  try {
    await waitForServer(BASE_URL);
    const browser = await chromium.launch({
      executablePath: CHROME,
      headless: true,
      args: ['--no-sandbox', '--disable-gpu-sandbox', '--force-device-scale-factor=1'],
    });

    try {
      for (const job of JOBS) {
        console.log(`Recording ${job.file} ...`);
        const context = await browser.newContext({
          viewport: { width: 1280, height: 720 },
          recordVideo: {
            dir: tmpDir,
            size: { width: 1280, height: 720 },
          },
        });
        const page = await context.newPage();
        await page.goto(`${BASE_URL}/${job.query}`, { waitUntil: 'networkidle' });
        await page.waitForFunction(() => window.__PROTO_DONE__ === true, null, { timeout: job.maxWaitMs });
        await page.waitForTimeout(800);

        const video = page.video();
        await context.close();
        const webmPath = await video.path();
        const outMp4 = path.join(VIDEOS_DIR, job.file);

        execFileSync(
          'ffmpeg',
          [
            '-y',
            '-i', webmPath,
            '-an',
            '-c:v', 'libx264',
            '-preset', 'medium',
            '-crf', '20',
            '-pix_fmt', 'yuv420p',
            '-movflags', '+faststart',
            outMp4,
          ],
          { stdio: 'ignore' }
        );
        const sizeMb = (fs.statSync(outMp4).size / (1024 * 1024)).toFixed(2);
        console.log(`Saved ${outMp4} (${sizeMb} MB)`);
      }
    } finally {
      await browser.close();
    }
  } finally {
    server.kill('SIGTERM');
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
