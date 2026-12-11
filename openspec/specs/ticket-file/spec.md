# ticket-file Specification

## Purpose

Defines the ticket file that flow and people both read: its fields, what reading it returns, and when it is rejected.

## Requirements

### Requirement: Ticket file format
A ticket SHALL be a Markdown file that starts with YAML front matter between two `---` lines. The front matter MUST have `title` (text), `allowed_paths` (list of text) and `verify_commands` (list of text). The text after the front matter is the ticket body. Other front matter fields SHALL be ignored.

#### Scenario: Valid ticket
- **WHEN** a file with all three fields filled in is read
- **THEN** the result is a success with the title, the allowed paths and verify commands in file order, and the body

#### Scenario: Extra field
- **WHEN** a valid ticket also has a field that is not listed above
- **THEN** the read succeeds and the extra field is not returned

#### Scenario: CRLF line endings or byte order mark
- **WHEN** a valid ticket uses CRLF line endings, starts with a byte order mark, or both
- **THEN** the read succeeds with the same fields, and the body keeps its line endings

### Requirement: Unreadable tickets are rejected
Reading SHALL return an error, and not crash, when the file cannot be read or has no valid front matter. The error MUST say what is wrong, and names no field.

#### Scenario: File does not exist
- **WHEN** the given file does not exist
- **THEN** the result is an error that says the file cannot be read

#### Scenario: No front matter
- **WHEN** the file does not start with a front matter block, or the block is not closed
- **THEN** the result is an error that says the front matter is missing

#### Scenario: Text before the front matter
- **WHEN** there is any text before the opening `---` line
- **THEN** the result is an error that says the front matter is missing

#### Scenario: Front matter is not a valid mapping
- **WHEN** the front matter is not valid YAML, or is not a set of named fields
- **THEN** the result is an error that says the front matter is invalid

#### Scenario: Repeated field
- **WHEN** the front matter has the same field twice
- **THEN** the result is an error that says the front matter is invalid

#### Scenario: Alias with no target
- **WHEN** the front matter uses a YAML alias that points to nothing
- **THEN** the result is an error that says the front matter is invalid

### Requirement: Required fields are checked
Reading SHALL return an error that names the field when `title`, `allowed_paths` or `verify_commands` is missing or has the wrong type.

#### Scenario: Missing field
- **WHEN** any one of the three fields is absent
- **THEN** the error names that field

#### Scenario: Wrong type
- **WHEN** `title` is not text, or one of the two lists is not a list of text
- **THEN** the error names that field

#### Scenario: Blank text
- **WHEN** `title`, or an item in either list, is empty or only spaces
- **THEN** the error names that field

### Requirement: Lists must not be empty
Reading SHALL reject an empty `allowed_paths` or `verify_commands`.

#### Scenario: Empty allowed_paths
- **WHEN** `allowed_paths` is an empty list
- **THEN** the error names `allowed_paths`

#### Scenario: Empty verify_commands
- **WHEN** `verify_commands` is an empty list
- **THEN** the error names `verify_commands`

### Requirement: Allowed paths stay inside the repository
Reading SHALL reject a path in `allowed_paths` that is absolute, starts with a drive letter and a colon, or has a `..` segment. The error MUST name `allowed_paths` and the bad path.

#### Scenario: Absolute path
- **WHEN** a path is absolute, such as `/etc/hosts` or `C:\temp`
- **THEN** the error names `allowed_paths` and that path

#### Scenario: Drive letter
- **WHEN** a path starts with a drive letter and a colon, such as `C:temp` or `d:x`
- **THEN** the error names `allowed_paths` and that path

#### Scenario: Parent segment
- **WHEN** a path has `..` as a segment, such as `../x` or `src/../x`
- **THEN** the error names `allowed_paths` and that path

#### Scenario: Dots inside a name
- **WHEN** a path has two dots inside a name, such as `src/a..b.ts`
- **THEN** the path is accepted

#### Scenario: Names that start or end with dots
- **WHEN** a path has a segment that is not exactly `..`, such as `..env.example` or `src/...`
- **THEN** the path is accepted
