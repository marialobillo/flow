#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { verify, type Verdict } from './verify.ts';

const USAGE = 'Usage: flow verify TICKET_FILE --base COMMIT';
const EXIT_CODES: Record<Verdict['result'], number> = { pass: 0, fail: 1, error: 2 };

function readArguments(args: string[]): { ticketFile: string; base: string } | null {
  try {
    const { positionals, values } = parseArgs({
      args,
      allowPositionals: true,
      options: { base: { type: 'string' } },
    });
    const [command, ticketFile, ...rest] = positionals;
    if (command !== 'verify' || !ticketFile || !values.base || rest.length > 0) return null;
    return { ticketFile, base: values.base };
  } catch {
    return null;
  }
}

async function main(args: string[]): Promise<number> {
  const input = readArguments(args);
  if (!input) {
    console.error(USAGE);
    return 2;
  }

  // Git never lists files in its own folder, so the verdict cannot dirty the repository.
  const gitFolder = execFileSync('git', ['rev-parse', '--absolute-git-dir'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).replace(/\n$/, '');
  const file = path.join(gitFolder, 'flow', 'verdict.json');
  await rm(file, { force: true });

  const verdict = await verify(input.ticketFile, input.base, process.cwd());
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify(verdict, null, 2)}\n`);

  // The output of the commands may hold a secret: print none of it.
  console.log(`${verdict.result}: ${file}`);
  if (verdict.error !== undefined) console.error(verdict.error);
  return EXIT_CODES[verdict.result];
}

try {
  process.exitCode = await main(process.argv.slice(2));
} catch (error) {
  console.error((error as Error).message.trim());
  process.exitCode = 2;
}
