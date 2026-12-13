import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, test } from 'node:test';
import { checkAllowedPaths } from '../src/allowed-paths.ts';
import type { Ticket } from '../src/ticket.ts';

let repo: string;
let base: string;

// The user's own git settings must not change how the test repository is built.
const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };

function git(...args: string[]): string {
  const identity = ['-c', 'user.name=Test', '-c', 'user.email=test@example.com'];
  return execFileSync('git', [...identity, ...args], { cwd: repo, env, encoding: 'utf8' });
}

async function write(file: string, content = `content of ${file}\n`): Promise<void> {
  const full = path.join(repo, file);
  await mkdir(path.dirname(full), { recursive: true });
  await writeFile(full, content);
}

function commit(): void {
  git('add', '--all');
  git('commit', '--quiet', '--message', 'change');
}

async function commitFiles(...files: string[]): Promise<void> {
  for (const file of files) await write(file);
  commit();
}

function check(...allowed_paths: string[]) {
  const ticket: Ticket = { title: 'x', allowed_paths, verify_commands: ['true'], body: '' };
  return checkAllowedPaths(ticket, base, repo);
}

const PASS = { status: 'pass' };
const fail = (...outside: string[]) => ({ status: 'fail', outside });

beforeEach(async () => {
  repo = await mkdtemp(path.join(tmpdir(), 'flow-paths-'));
  git('init', '--quiet');
  await commitFiles('README.md');
  base = git('rev-parse', 'HEAD').trim();
});

afterEach(async () => {
  await rm(repo, { recursive: true, force: true });
});

describe('changed files are checked against allowed_paths', () => {
  test('passes when every changed file is inside', async () => {
    await commitFiles('src/a.ts');
    assert.deepEqual(await check('src/'), PASS);
  });

  test('fails and names the file that is outside', async () => {
    await commitFiles('src/a.ts', 'docs/a.md');
    assert.deepEqual(await check('src/'), fail('docs/a.md'));
  });

  test('names every file outside, and no other', async () => {
    await commitFiles('src/a.ts', 'z.txt', 'docs/a.md');
    assert.deepEqual(await check('src/'), fail('docs/a.md', 'z.txt'));
  });

  test('looks at every commit after the base', async () => {
    await commitFiles('one.txt');
    await commitFiles('two.txt');
    assert.deepEqual(await check('src/'), fail('one.txt', 'two.txt'));
  });

  test('counts a changed file', async () => {
    await write('README.md', 'new content\n');
    commit();
    assert.deepEqual(await check('src/'), fail('README.md'));
  });

  test('does not count changes that are not committed', async () => {
    await write('README.md', 'new content\n');
    await write('staged.txt');
    git('add', 'staged.txt');
    await write('untracked.txt');
    assert.deepEqual(await check('src/'), PASS);
  });

  test('passes when nothing changed', async () => {
    assert.deepEqual(await check('src/'), PASS);
  });
});

describe('allowed_paths entries', () => {
  const cases: [name: string, entry: string, file: string, allowed: boolean][] = [
    ['folder entry allows any depth', 'src/', 'src/a/b.ts', true],
    ['folder entry does not allow a name that starts like it', 'src/', 'src-old/a.ts', false],
    ['file entry allows that file', 'src/a.ts', 'src/a.ts', true],
    ['file entry does not allow a longer name', 'src/a.ts', 'src/a.tsx', false],
    ['folder without the slash is one file', 'src', 'src/a.ts', false],
    ['pattern characters are not a pattern', 'src/*.ts', 'src/a.ts', false],
    ['case must match', 'src/A.ts', 'src/a.ts', false],
    ['name with a space', 'docs/my notes.md', 'docs/my notes.md', true],
    ['name with a non-ASCII letter', 'docs/año.md', 'docs/año.md', true],
  ];
  for (const [name, entry, file, allowed] of cases) {
    test(name, async () => {
      await commitFiles(file);
      assert.deepEqual(await check(entry), allowed ? PASS : fail(file));
    });
  }
});

describe('deleted files', () => {
  test('fails and names a deleted file that is outside', async () => {
    git('rm', '--quiet', 'README.md');
    commit();
    assert.deepEqual(await check('src/'), fail('README.md'));
  });
});

describe('renamed files', () => {
  async function rename(from: string, to: string): Promise<void> {
    await commitFiles(from);
    base = git('rev-parse', 'HEAD').trim();
    await mkdir(path.dirname(path.join(repo, to)), { recursive: true });
    git('mv', from, to);
    commit();
  }

  test('renamed out of the allowed paths names the new path', async () => {
    await rename('src/a.ts', 'lib/a.ts');
    assert.deepEqual(await check('src/'), fail('lib/a.ts'));
  });

  test('renamed into the allowed paths names the old path', async () => {
    await rename('lib/a.ts', 'src/a.ts');
    assert.deepEqual(await check('src/'), fail('lib/a.ts'));
  });
});

describe('a check that cannot run does not pass', () => {
  async function errorMessage(): Promise<string> {
    const result = await check('src/');
    assert.equal(result.status, 'error');
    return result.status === 'error' ? result.message : '';
  }

  for (const unknown of ['no-such-commit', '1234567890123456789012345678901234567890', '--all']) {
    test(`unknown base commit: ${unknown}`, async () => {
      base = unknown;
      assert.equal(await errorMessage(), `Base commit not found: ${unknown}`);
    });
  }

  test('folder that is not a git repository', async () => {
    await rm(path.join(repo, '.git'), { recursive: true, force: true });
    assert.match(await errorMessage(), /Cannot list the changed files: .*not a git repository/s);
  });
});
