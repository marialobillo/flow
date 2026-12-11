# Design

## Context

The repository has only OpenSpec files. There is no code, package or test setup yet. See proposal.md for the motivation and specs/ticket-file/spec.md for the behavior.

## Goals / Non-Goals

**Goals:**
- One small reader that later checks can call.
- A project setup that later changes can build on.

**Non-Goals:**
- A command line interface.
- Deciding how `allowed_paths` entries match files (exact, folder or pattern). The allowed paths check (issue #2) decides that.

## Decisions

- **The reader returns a result, it does not throw.** The result is either `{ ok: true, ticket }` or `{ ok: false, error: { field, message } }`. `field` is `null` for file-level errors. A bad ticket is an expected case, and callers must handle it. Alternative: throw a custom error; callers could forget to catch it.
- **Report the first error only**, in the order `title`, `allowed_paths`, `verify_commands`. It keeps the result simple. Alternative: collect all errors; can be added later if people need it.
- **Parse YAML with the `yaml` package** and split the `---` block in our own code. Alternative: `gray-matter`, which does both but brings more than we need.
- **Validate by hand.** There are only three fields. Alternative: `zod`; revisit if the format grows.
- **Check paths with both POSIX and Windows rules**, and split on `/` and `\` to find `..`. A ticket may be written on any system.
- **Project setup:** ES modules, strict TypeScript, Node 24 (`engines` and `.nvmrc`).
- **Test runner: `node:test`.** It is part of Node, so it adds no dependency.
- **Node runs the TypeScript files itself.** `npm test` is `tsc && node --test`: the type check runs first, and the tests run only if it passes. Node 24 removes the types on load, so there is no build step, loader or flag. `node --test` finds `*.test.ts` files by itself. Node does not check types, so `tsc` stays. Alternatives: `tsx`, an extra dependency; compiling to `dist/` before testing, an extra step.
- **`tsconfig.json` matches what Node can run:** `module: nodenext`, `noEmit`, `allowImportingTsExtensions` (imports use `.ts`), `erasableSyntaxOnly` (no `enum` or other syntax that needs compiling) and `verbatimModuleSyntax` (type imports are marked with `type`). Tried on Node 24.11.0 with a small sample.

## Risks / Trade-offs

- [YAML errors can quote lines of the file, which may hold a secret] → Error messages do not include the file content or the parser's code frame.
- [A typo in an optional-looking field is ignored] → All three known fields are required, so a misspelled one is reported as missing.
- [A symlink inside an allowed path can point outside the repository] → Not handled here. The reader checks path text only.
- [The local shell may run Node 22] → `.nvmrc` pins Node 24.
- [Node does not run `.ts` files from inside `node_modules`] → Fine while flow runs from its own source. Publishing it as a package would need a build step.
