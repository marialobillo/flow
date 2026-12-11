# Proposal

## Why

flow needs the ticket as a file, so the check outside the agent and the people read the same thing. This is the first piece of flow (issue #1): later checks depend on it.

## What Changes

- Define the ticket file: a Markdown file with front matter that has `title`, `allowed_paths` and `verify_commands`.
- Add a function that reads a ticket file and returns its data, or a clear error that names the wrong field.
- Reject bad tickets: a missing field, an empty `allowed_paths`, an empty `verify_commands`, and a path that is absolute, starts with a drive letter, or has `..`.
- Set up the TypeScript project, with tests run by the built-in `node:test`.

Out of scope:

- Anything on GitHub (publishing, issues, pushes).
- Running the agent.
- Any verify logic: matching changed files against `allowed_paths`, or running `verify_commands`.

## Capabilities

### New Capabilities
- `ticket-file`: the ticket file format, how it is read, and when it is rejected.

### Modified Capabilities

None.

## Impact

- New project files: `package.json`, `tsconfig.json`, test setup, `src/`, `.gitignore`.
- New dependencies: a YAML parser at run time; TypeScript and Node types for development. The test runner is part of Node.
- Needs Node 24.
- No existing code or specs are affected.
