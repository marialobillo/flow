# Tasks

## 1. Allowed paths check

- [x] 1.1 Add the check in `src/allowed-paths.ts`: it lists the files changed from the base commit, and passes or fails with the files outside. Verify a test on a temporary git repo passes for one case inside `allowed_paths` and one outside.
- [x] 1.2 Match folder entries (ending with `/`) and file entries, case-sensitive, with no patterns. Verify tests for the scenarios of "Allowed path entries match a folder or one file" and "Paths are compared as git reports them" pass.
- [x] 1.3 Count deleted files. Verify a test that deletes a file outside `allowed_paths` fails and names it.
- [x] 1.4 Count renamed files with both names. Verify tests for a rename out of and into the allowed paths name the path that is outside.
- [x] 1.5 Return an error when the changed files cannot be listed. Verify tests for an unknown base commit and a folder that is not a git repository get an error, and `npm test` passes.
