import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { Ticket } from './ticket.ts';

export type AllowedPathsResult =
  | { status: 'pass' }
  | { status: 'fail'; outside: string[] }
  | { status: 'error'; message: string };

const run = promisify(execFile);

async function git(repository: string, args: string[]): Promise<string> {
  const { stdout } = await run('git', args, { cwd: repository, maxBuffer: 64 * 1024 * 1024 });
  return stdout;
}

// An entry that ends with "/" is a folder. Any other entry is one file.
function isAllowed(file: string, entries: string[]): boolean {
  return entries.some((entry) => (entry.endsWith('/') ? file.startsWith(entry) : file === entry));
}

function errorResult(message: string): AllowedPathsResult {
  return { status: 'error', message };
}

/** Checks the files changed between the base commit and HEAD against allowed_paths. */
export async function checkAllowedPaths(
  ticket: Ticket,
  base: string,
  repository: string,
): Promise<AllowedPathsResult> {
  let commit: string;
  try {
    // --quiet makes git exit with 1, and only then, when there is no such commit.
    const args = ['rev-parse', '--verify', '--quiet', '--end-of-options', `${base}^{commit}`];
    commit = (await git(repository, args)).trim();
  } catch (error) {
    const { code, message } = error as { code?: number | string; message: string };
    if (code === 1) return errorResult(`Base commit not found: ${base}`);
    return errorResult(`Cannot list the changed files: ${message.trim()}`);
  }

  let output: string;
  try {
    // Without rename detection, a rename is listed as its old and its new path.
    const args = ['diff-tree', '-r', '--no-renames', '--name-only', '-z', commit, 'HEAD'];
    output = await git(repository, args);
  } catch (error) {
    return errorResult(`Cannot list the changed files: ${(error as Error).message.trim()}`);
  }

  const outside = output
    .split('\0')
    .filter((file) => file !== '' && !isAllowed(file, ticket.allowed_paths))
    .sort();
  return outside.length === 0 ? { status: 'pass' } : { status: 'fail', outside };
}
