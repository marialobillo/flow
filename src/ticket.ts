import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { parseDocument } from 'yaml';

export type TicketField = 'title' | 'allowed_paths' | 'verify_commands';

export type Ticket = {
  title: string;
  allowed_paths: string[];
  verify_commands: string[];
  body: string;
};

export type TicketError = {
  /** The wrong field, or null when the problem is the file itself. */
  field: TicketField | null;
  message: string;
};

export type TicketResult =
  | { ok: true; ticket: Ticket }
  | { ok: false; error: TicketError };

type Check<T> = { ok: true; value: T } | { ok: false; error: TicketError };

// Group 1 is the front matter, group 2 is the body.
const FRONT_MATTER = /^---[ \t]*\r?\n(?:([\s\S]*?)\r?\n)??---[ \t]*(?:\r?\n([\s\S]*))?$/;

function fail(field: TicketField | null, message: string): { ok: false; error: TicketError } {
  return { ok: false, error: { field, message } };
}

// Error messages must not quote the file: it may hold a secret.
function parseFrontMatter(source: string): Check<Record<string, unknown>> {
  let value: unknown;
  try {
    const document = parseDocument(source, { prettyErrors: false, logLevel: 'error' });
    if (document.errors.length > 0) {
      return fail(null, 'Front matter is invalid: it is not valid YAML');
    }
    value = document.toJS();
  } catch {
    return fail(null, 'Front matter is invalid: it is not valid YAML');
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return fail(null, 'Front matter is invalid: it is not a set of named fields');
  }
  return { ok: true, value: value as Record<string, unknown> };
}

function isFilledText(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

function checkText(field: TicketField, value: unknown): Check<string> {
  if (value === undefined) return fail(field, `${field} is missing`);
  if (!isFilledText(value)) return fail(field, `${field} must be text that is not blank`);
  return { ok: true, value };
}

function checkList(field: TicketField, value: unknown): Check<string[]> {
  if (value === undefined) return fail(field, `${field} is missing`);
  if (!Array.isArray(value)) return fail(field, `${field} must be a list`);
  if (value.length === 0) return fail(field, `${field} must not be empty`);
  if (!value.every(isFilledText)) {
    return fail(field, `${field} must only have text items that are not blank`);
  }
  return { ok: true, value };
}

// Both POSIX and Windows rules: a ticket may be written on any system.
function leavesRepository(entry: string): boolean {
  return (
    path.posix.isAbsolute(entry) ||
    path.win32.isAbsolute(entry) ||
    // "C:temp" is relative to a drive, so isAbsolute() does not catch it.
    /^[a-z]:/i.test(entry) ||
    entry.split(/[\\/]/).includes('..')
  );
}

export function parseTicket(text: string): TicketResult {
  const match = FRONT_MATTER.exec(text.replace(/^\uFEFF/, ''));
  if (!match) return fail(null, 'Front matter is missing or not closed');

  const frontMatter = parseFrontMatter(match[1] ?? '');
  if (!frontMatter.ok) return frontMatter;
  const fields = frontMatter.value;

  const title = checkText('title', fields.title);
  if (!title.ok) return title;

  const allowedPaths = checkList('allowed_paths', fields.allowed_paths);
  if (!allowedPaths.ok) return allowedPaths;
  const badPath = allowedPaths.value.find(leavesRepository);
  if (badPath !== undefined) {
    return fail(
      'allowed_paths',
      `allowed_paths has a path that is absolute, has a drive letter or has "..": ${JSON.stringify(badPath)}`,
    );
  }

  const verifyCommands = checkList('verify_commands', fields.verify_commands);
  if (!verifyCommands.ok) return verifyCommands;

  return {
    ok: true,
    ticket: {
      title: title.value,
      allowed_paths: allowedPaths.value,
      verify_commands: verifyCommands.value,
      body: match[2] ?? '',
    },
  };
}

export async function readTicket(file: string): Promise<TicketResult> {
  let text: string;
  try {
    text = await readFile(file, 'utf8');
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code ?? 'unknown error';
    return fail(null, `Cannot read ticket file ${file} (${code})`);
  }
  return parseTicket(text);
}
