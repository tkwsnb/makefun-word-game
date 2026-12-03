// EMBERWORDS — make.fun entry hand-in script (Node 22, standard library only).
// A blacksmith-forge word game where falling red-hot letters cool over 20 seconds in a 7-slot
// tray and every forged word leaves its final letter glowing as an EMBER that must start your
// next word, building up to a x5 chain multiplier across a 90-second round.
//
// Serve locally with `node serve.ts` and open http://localhost:8080.
// Build the dossier locally with:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { closeSync, lstatSync, openSync, readdirSync, readSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';
import {
  DOSSIER_MAX_BYTES,
  DOSSIER_MAX_IMAGES,
  DossierError,
  GAME_PATH_MAX_BYTES,
  INDEX_HTML_MAX_BYTES,
  type DossierCaps,
} from './vendor/makefun-game.ts';

const entryRoot = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(outputDir, { recursive: true });
cpSync(join(entryRoot, 'game'), join(outputDir, 'game'), { recursive: true });
mkdirSync(join(outputDir, 'screenshots'), { recursive: true });
if (existsSync(join(entryRoot, 'screenshots'))) {
  cpSync(join(entryRoot, 'screenshots'), join(outputDir, 'screenshots'), { recursive: true });
}

// Gate caps matching the competition scorer (reference/gate.json).
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  const dossierJson = buildDossier(outputDir, caps);
  writeFileSync(join(outputDir, 'dossier.json'), dossierJson);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(formatRefusalReport(outputDir, 'game', caps, err));
  process.exitCode = 1;
}

/** Collect every dossier cap or structure refusal for `dir` so local runs report all issues at once. */
function collectDossierRefusals(dir: string, root: 'game' | 'app', limits: DossierCaps): string[] {
  const issues: string[] = [];
  const fmt = (val: number): string => val.toLocaleString('en-US');
  const getCap = (key: 'max_files' | 'max_bytes' | 'path_max_bytes'): number | undefined =>
    (limits as unknown as Record<string, number | undefined>)[`${root}_${key}`];

  const isDir = (target: string): boolean => {
    try {
      return lstatSync(target).isDirectory();
    } catch {
      return false;
    }
  };

  const readEntries = (target: string, label: string) => {
    try {
      return readdirSync(target, { withFileTypes: true });
    } catch {
      issues.push(`dossier: ${label} cannot be read`);
      return [];
    }
  };

  const treeDir = join(dir, root);
  const maxEntries = getCap('max_files') ?? Infinity;
  const maxTreeBytes = getCap('max_bytes') ?? Infinity;
  const maxPathBytes = getCap('path_max_bytes') ?? GAME_PATH_MAX_BYTES;

  if (!isDir(treeDir)) {
    issues.push(`dossier: ${root}/ is missing or not a directory`);
  } else {
    const files: { path: string; bytes: number }[] = [];
    const dirs: string[] = [];
    const longPaths: string[] = [];
    const byTop = new Map<string, number>();
    let entryCount = 0;
    const stack = [''];

    while (stack.length > 0) {
      const rel = stack.pop()!;
      const curPath = rel === '' ? treeDir : join(treeDir, rel);
      const curLabel = rel === '' ? `${root}/` : `${root}/${rel}/`;
      for (const entry of readEntries(curPath, curLabel)) {
        const path = rel === '' ? entry.name : `${rel}/${entry.name}`;
        const pathBytes = Buffer.byteLength(path);
        if (pathBytes > maxPathBytes) {
          longPaths.push(`dossier cap: ${root}/${path} path is ${fmt(pathBytes)} bytes (max ${fmt(maxPathBytes)})`);
        }
        entryCount++;
        const top = path.split('/')[0]!;
        const st = lstatSync(join(treeDir, path));
        if (st.isDirectory()) {
          dirs.push(path);
          stack.push(path);
        } else if (st.isFile()) {
          files.push({ path, bytes: st.size });
        } else {
          issues.push(`dossier: ${root}/${path} is not a regular file or directory`);
        }
        if (rel !== '') byTop.set(top, (byTop.get(top) ?? 0) + 1);
      }
    }

    issues.push(...longPaths.slice(0, 5));
    if (longPaths.length > 5) {
      issues.push(`dossier cap: ... and ${fmt(longPaths.length - 5)} more paths over ${fmt(maxPathBytes)} bytes`);
    }
    if (entryCount > maxEntries) {
      const biggest = [...byTop]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([top, count]) => `${root}/${top}/ (${fmt(count)})`);
      issues.push(
        `dossier cap: ${root}/ has ${fmt(entryCount)} entries (max ${fmt(maxEntries)})${
          biggest.length > 0 ? `; most in ${biggest.join(', ')}` : ''
        }`,
      );
    }

    const totalBytes = files.reduce((sum, f) => sum + f.bytes, 0);
    if (totalBytes > maxTreeBytes) {
      const largest = [...files]
        .sort((a, b) => b.bytes - a.bytes)
        .slice(0, 3)
        .map((f) => `${root}/${f.path} (${fmt(f.bytes)} bytes)`);
      issues.push(`dossier cap: ${root}/ totals ${fmt(totalBytes)} bytes (max ${fmt(maxTreeBytes)}); largest: ${largest.join(', ')}`);
    }

    const indexFile = files.find((f) => f.path === 'index.html');
    if (dirs.includes('index.html')) {
      issues.push(`dossier: ${root}/index.html is a directory, not a file`);
    } else if (!indexFile) {
      issues.push(`dossier: ${root}/index.html is missing`);
    } else if (indexFile.bytes > INDEX_HTML_MAX_BYTES) {
      issues.push(`dossier cap: ${root}/index.html is ${fmt(indexFile.bytes)} bytes (max ${fmt(INDEX_HTML_MAX_BYTES)})`);
    }
  }

  const shotsDir = join(dir, 'screenshots');
  const maxShots = Math.min(limits.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
  const maxShotBytes = Math.min(limits.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);

  if (!isDir(shotsDir)) {
    issues.push('dossier: screenshots/ is missing or not a directory');
  } else {
    const shots = readEntries(shotsDir, 'screenshots/')
      .filter((e) => e.isFile() && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort();

    if (shots.length === 0) issues.push('dossier: screenshots/ holds no image');
    if (shots.length > maxShots) {
      issues.push(`dossier cap: screenshots/ has ${fmt(shots.length)} files (max ${fmt(maxShots)}): ${shots.join(', ')}`);
    }

    const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    for (const name of shots) {
      const filePath = join(shotsDir, name);
      if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) {
        issues.push(`dossier: screenshots/${name} has an invalid filename`);
      }
      const bytes = lstatSync(filePath).size;
      if (bytes > maxShotBytes) {
        issues.push(`dossier cap: screenshots/${name} is ${fmt(bytes)} bytes (max ${fmt(maxShotBytes)})`);
      }
      const head = Buffer.alloc(8);
      const fd = openSync(filePath, 'r');
      try {
        readSync(fd, head, 0, 8, 0);
      } finally {
        closeSync(fd);
      }
      const isPng = head.equals(pngMagic);
      const isJpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
      if (!isPng && !isJpeg) {
        issues.push(`dossier: screenshots/${name} is neither a PNG nor a JPEG`);
      }
    }
  }

  return issues;
}

/** Format a readable stderr report whenever buildDossier refuses the output directory. */
function formatRefusalReport(dir: string, root: 'game' | 'app', limits: DossierCaps, err: Error): string {
  let issues: string[] = [];
  try {
    issues = collectDossierRefusals(dir, root, limits);
  } catch {
    // Fall back to buildDossier's message below.
  }
  if (issues.length === 0) return `main.ts: no dossier.json written: ${err.message}`;
  return [
    `main.ts: no dossier.json written (${issues.length === 1 ? '1 reason' : `${issues.length} reasons`}):`,
    ...issues.map((line) => `  ${line}`),
    `(first refusal: ${err.message})`,
  ].join('\n');
}
