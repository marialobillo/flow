# Spec Delta

## Purpose

Checks, outside the agent, that a branch only changed files that its ticket allows.

## ADDED Requirements

### Requirement: Changed files are listed from the base commit
The check SHALL look at every file that differs between the base commit and the last commit of the current branch. Added, changed and deleted files MUST count. A renamed file MUST count with both its old and its new path.

#### Scenario: Changes in more than one commit
- **WHEN** the branch has several commits after the base commit that change different files
- **THEN** all of those files are checked

#### Scenario: Deleted file
- **WHEN** the branch deletes a file that is outside `allowed_paths`
- **THEN** the check fails and names that file

#### Scenario: Renamed out of the allowed paths
- **WHEN** the branch renames an allowed file to a path that is not allowed
- **THEN** the check fails and names the new path

#### Scenario: Renamed into the allowed paths
- **WHEN** the branch renames a file that is not allowed to a path that is allowed
- **THEN** the check fails and names the old path

#### Scenario: Change that is not committed
- **WHEN** a file outside `allowed_paths` is changed but not committed
- **THEN** the check does not count that file

### Requirement: Allowed path entries match a folder or one file
An entry in `allowed_paths` that ends with `/` SHALL allow every file under that folder, at any depth. Any other entry SHALL allow only the file with exactly that path. Entries MUST NOT be read as patterns.

#### Scenario: Folder entry
- **WHEN** the entry is `src/` and the changed file is `src/a/b.ts`
- **THEN** the file is allowed

#### Scenario: Name that only starts like the folder
- **WHEN** the entry is `src/` and the changed file is `src-old/a.ts`
- **THEN** the file is not allowed

#### Scenario: File entry
- **WHEN** the entry is `src/a.ts`
- **THEN** `src/a.ts` is allowed and `src/a.tsx` is not

#### Scenario: Folder written without the slash
- **WHEN** the entry is `src` and the changed file is `src/a.ts`
- **THEN** the file is not allowed

#### Scenario: Pattern characters
- **WHEN** the entry is `src/*.ts` and the changed file is `src/a.ts`
- **THEN** the file is not allowed

### Requirement: Paths are compared as git reports them
Paths SHALL be relative to the repository root, use `/` as separator, and be compared case-sensitive. The check MUST NOT change the case or the separators of an entry or of a changed path.

#### Scenario: Different case
- **WHEN** the entry is `src/A.ts` and the changed file is `src/a.ts`
- **THEN** the file is not allowed

#### Scenario: Name with spaces or non-ASCII letters
- **WHEN** a changed file has a space or a non-ASCII letter in its name and an entry names it exactly
- **THEN** the file is allowed

### Requirement: The result names the files outside the allowed paths
The check SHALL fail when at least one changed file is not allowed, and MUST name every such file and no other. It SHALL pass when every changed file is allowed.

#### Scenario: All files inside
- **WHEN** every changed file is allowed
- **THEN** the check passes

#### Scenario: Some files outside
- **WHEN** some changed files are allowed and two are not
- **THEN** the check fails and names those two files only

#### Scenario: No changes
- **WHEN** no file differs between the base commit and the current branch
- **THEN** the check passes

### Requirement: A check that cannot run does not pass
When the changed files cannot be listed, the check SHALL return an error that is different from a pass and from a fail.

#### Scenario: Unknown base commit
- **WHEN** the base commit does not exist in the repository
- **THEN** the result is an error that says the base commit was not found

#### Scenario: Not a git repository
- **WHEN** the given folder is not inside a git repository
- **THEN** the result is an error
