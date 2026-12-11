import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { parseTicket, readTicket, type TicketField } from '../src/ticket.ts';

const VALID: Record<TicketField, string> = {
  title: 'title: Add a reader',
  allowed_paths: 'allowed_paths:\n  - src/\n  - test/ticket.test.ts',
  verify_commands: 'verify_commands:\n  - npm ci\n  - npm test',
};

const FIELDS = Object.keys(VALID) as TicketField[];
const LISTS = ['allowed_paths', 'verify_commands'] as const;

/** A valid ticket with some fields replaced. A null field is left out. */
function ticket(changes: Partial<Record<TicketField, string | null>> = {}): string {
  const lines = FIELDS.map((field) => (field in changes ? changes[field] : VALID[field]));
  return `---\n${lines.filter((line) => line !== null).join('\n')}\n---\nThe body.\n`;
}

function errorOf(text: string) {
  const result = parseTicket(text);
  assert.ok(!result.ok, 'expected an error');
  return result.error;
}

describe('valid ticket', () => {
  let dir: string;
  before(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'flow-ticket-'));
  });
  after(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  const expected = {
    title: 'Add a reader',
    allowed_paths: ['src/', 'test/ticket.test.ts'],
    verify_commands: ['npm ci', 'npm test'],
    body: 'The body.\n',
  };

  test('is read from a file with its fields in order and its body', async () => {
    const file = path.join(dir, 'ticket.md');
    await writeFile(file, ticket());
    assert.deepEqual(await readTicket(file), { ok: true, ticket: expected });
  });

  test('extra field is not returned', () => {
    const text = ticket({ title: `${VALID.title}\nowner: someone` });
    assert.deepEqual(parseTicket(text), { ok: true, ticket: expected });
  });

  test('may use CRLF line endings and start with a byte order mark', () => {
    const text = `\uFEFF${ticket().replaceAll('\n', '\r\n')}`;
    assert.deepEqual(parseTicket(text), {
      ok: true,
      ticket: { ...expected, body: 'The body.\r\n' },
    });
  });
});

describe('unreadable ticket', () => {
  test('file does not exist', async () => {
    const result = await readTicket(path.join(tmpdir(), 'flow-no-such-ticket.md'));
    assert.ok(!result.ok);
    assert.equal(result.error.field, null);
    assert.match(result.error.message, /Cannot read ticket file .*ENOENT/);
  });

  const noFrontMatter = {
    'no front matter': '# Just Markdown\n',
    'block that is not closed': '---\ntitle: x\n',
    'text before the block': `intro\n${ticket()}`,
    'empty file': '',
  };
  for (const [name, text] of Object.entries(noFrontMatter)) {
    test(name, () => {
      const error = errorOf(text);
      assert.equal(error.field, null);
      assert.match(error.message, /Front matter is missing/);
    });
  }

  const invalid = {
    'bad YAML': 'title: [unclosed',
    'repeated field': 'title: a\ntitle: b',
    'unknown alias': 'title: *nothing',
    'a list': '- a\n- b',
    'plain text': 'hello',
    'nothing between the lines': '',
  };
  for (const [name, source] of Object.entries(invalid)) {
    test(`front matter with ${name}`, () => {
      const error = errorOf(`---\n${source}\n---\n`);
      assert.equal(error.field, null);
      assert.match(error.message, /Front matter is invalid/);
    });
  }

  test('error from bad YAML does not contain the file content', () => {
    for (const source of ['key: "hunter2', 'key: *hunter2', 'key: !hunter2 [x']) {
      const error = errorOf(`---\n${source}\n---\n`);
      assert.doesNotMatch(error.message, /hunter2/);
    }
  });
});

describe('wrong field is named', () => {
  for (const field of FIELDS) {
    test(`missing ${field}`, () => {
      assert.equal(errorOf(ticket({ [field]: null })).field, field);
    });
  }

  const wrongTitles = ['title: 12', 'title: [a]', 'title:', 'title: ""', 'title: "   "'];
  for (const line of wrongTitles) {
    test(`wrong or blank title: ${line}`, () => {
      assert.equal(errorOf(ticket({ title: line })).field, 'title');
    });
  }

  for (const field of LISTS) {
    const wrongValues = {
      'text, not a list': 'npm test',
      'no value': '',
      'a number item': '[1]',
      'a nested list': '[[a]]',
      'an empty item': '[""]',
      'a blank item': '[a, "  "]',
    };
    for (const [name, value] of Object.entries(wrongValues)) {
      test(`${field} with ${name}`, () => {
        assert.equal(errorOf(ticket({ [field]: `${field}: ${value}` })).field, field);
      });
    }

    test(`empty ${field}`, () => {
      const error = errorOf(ticket({ [field]: `${field}: []` }));
      assert.equal(error.field, field);
      assert.match(error.message, /must not be empty/);
    });
  }
});

describe('allowed_paths stay inside the repository', () => {
  const withPath = (entry: string) =>
    ticket({ allowed_paths: `allowed_paths: [src/, ${JSON.stringify(entry)}]` });

  const bad = [
    '/etc/hosts',
    'C:\\temp',
    'C:/temp',
    'C:temp',
    'd:x',
    '\\\\server\\share',
    '..',
    '../x',
    'src/../x',
    'src/..',
    '..\\x',
    'src\\..\\x',
  ];
  for (const entry of bad) {
    test(`rejects ${entry}`, () => {
      const error = errorOf(withPath(entry));
      assert.equal(error.field, 'allowed_paths');
      assert.ok(error.message.includes(JSON.stringify(entry)));
    });
  }

  for (const entry of ['src/a..b.ts', '..env.example', 'src/...', '.github/workflows']) {
    test(`accepts ${entry}`, () => {
      assert.equal(parseTicket(withPath(entry)).ok, true);
    });
  }
});
