# Tasks

## 1. Project setup

- [x] 1.1 Add `package.json` (ES module, Node 24 in `engines`, `yaml`; dev: TypeScript and `@types/node` 24), `.nvmrc` and `.gitignore` (`node_modules/`, `dist/`, `.env`). Verify `npm install` succeeds and `package-lock.json` is created.
- [x] 1.2 Add a strict `tsconfig.json` (settings in design.md) and the `npm test` script `tsc && node --test`, with one first `*.test.ts` file using `node:test`. Verify `npm test` passes on Node 24, and fails on a type error before any test runs.

## 2. Ticket reader

- [x] 2.1 Add the ticket types and the reader for a valid ticket in `src/`. Verify tests for "Valid ticket" and "Extra field" pass.
- [x] 2.2 Return errors for a missing file, missing or open front matter, and invalid YAML. Verify each has a test, and that an error from bad YAML does not contain the file content.
- [x] 2.3 Return errors that name the field for a missing field, wrong type, blank text and empty list. Verify there is at least one test per case, for each field it applies to.
- [x] 2.4 Reject absolute paths and `..` segments. Verify tests cover POSIX and Windows absolute paths, `..` with both separators, and that `src/a..b.ts` is accepted.
- [x] 2.5 Reject paths that start with a drive letter and a colon. Verify tests for `C:temp` and `d:x` pass, and `npm test` passes.

## 3. Final check

- [x] 3.1 From a clean checkout on Node 24, run `npm ci && npm test` and verify it passes.
