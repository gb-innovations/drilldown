# Changelog

What changed for people who use drilldown. The newest version is first.

## 1.0.1 (2026-12-26)

- Fixed: the panel's agent was told to search your files only with two tools that Claude Code does not give it while it has Bash. It now also searches with Bash (`grep`, `find`), and still reads files with `Read`.

## 1.0.0 (2026-12-26)

The first official release. For users it works like 0.9.16; the changes are around it:

- The tests run on GitHub for every change, on the oldest supported version of Claude Code (2.1.339) and on the latest one.
- Security problems can be reported privately: see [SECURITY.md](SECURITY.md).
- The README says where drilldown has been tested, and that it is not made by Anthropic.
- The code that draws the panel is split into smaller parts, with no change in what you see.
- Fixed: when the data disagreed with a point and the agent gave no reason, the next outline request could contain a Greek phrase in a conversation in another language.

## 0.9.16 (2026-12-26)

- The panel's agent has the permissions of your main chat, for its Bash commands too. Before this, its calculations ran in a macOS sandbox that did not follow your `Read` rules.

## 0.9.9 to 0.9.15 (2026-12-25)

- The actions on a point are icons at the edge of the panel: ✎ writes the conclusion in the main chat's input field and closes the panel, ✓ closes the point as it is.
- A mark under the ✕ makes the panel full window and back.
- The question field starts with one line and grows with the text.
- Saved files have their titles in your language.

## 0.9.5 to 0.9.8 (2026-12-13)

- While a check runs, the panel shows its time, tokens and tool uses.
- ✓ means that a point is closed. A new question on it removes the ✓.
- A question the panel could not take stays in its field.

## 0.9.3 and 0.9.4 (2026-12-10)

- The first versions in this repository.
