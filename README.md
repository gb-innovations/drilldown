# drilldown — side questions on any point, without cluttering the main chat

**Keep the big picture of your Claude Code conversation in an outline, ask about any point in a side panel, and send back to the main chat only what you decide.**

In a long session, every "is that right?" or "why?" goes into the main chat: the overview scrolls away, and the main context fills with questions the work itself does not need. drilldown moves those questions to the side. Each point of the outline opens its own discussion in a panel beside the chat, and the panel answers from the data: it checks each claim against your project files and the conversation history.

![drilldown in a terminal: /drilldown:outline turns the answer into a clickable OUTLINE of the conversation; a click opens the DRILLDOWN side panel, which checks the point against the files and confirms it; a side question is answered in the panel, and, if you want, only the conclusion goes to the main chat](assets/demo.gif)

## What it does

- **`/drilldown:outline`** asks Claude for an outline of the conversation: numbered points, sub-points and open questions. In the terminal you can type `/outline` and press Enter: the command menu completes it. In the fullscreen terminal layout, every point is clickable.
- **Click a point** and the **Details** panel opens beside the chat with an explanation of that point. Ask follow-up questions there: nothing you ask goes into the main chat.
- **Answers come from the data.** An agent checks every claim against your files and the conversation, and marks it:
  - ✓ confirmed in the data
  - ✗ wrong
  - ○ not found
  - ↗ from the web (only when the question is about something outside your project)

  Files and line numbers go in a **Sources** section at the end, not in the text.
- **⚠ The data disagree.** If what the agent found contradicts the point, the point gets ⚠ in the outline and the panel says why.
- **✎ Write conclusion in main chat** writes what you concluded (with a ⚠, the fix) in the main chat's input field and closes the panel; you read it and press Enter.
- **✓ Close the point as is** writes nothing in the chat: the point gets ✓, a ⚠ goes away, and the next outline keeps the point as it is.

  Both show once you have asked or commented, or when the point has a ⚠.
- **Marks next to each point:** ◆3 (three messages about it), ⚠ (the data disagree), ⚑ (a draft you have not sent), ✓ (closed: sent to the main chat or kept as it is; a new question removes it).
- **`/drill`** opens the panel for the text you selected with the mouse, or for a point by number (`/drill 3.2`). This works outside the fullscreen layout too.
- **Run `/drilldown:outline` again later.** Points keep their discussions, and new, changed and fixed points are marked. Findings from the panel are used to correct the next outline.
- **Everything is saved** as Markdown, one file per point, under `~/.claude/drilldown/<project>/<outline>/`.

While a check runs, the panel shows how long it has been running, the tokens it has used and how many times it has used a tool, and a fact about ancient Rome, a new one every 30 seconds. There are 50 facts, each with its ancient source.

## Install

At the prompt of a Claude Code session:

```
/plugin install drilldown --marketplace gb-innovations/drilldown
```

Answer `y` to add the marketplace, choose a scope, then run `/reload-plugins`.

From a shell:

```
claude plugin install drilldown --marketplace gb-innovations/drilldown
```

To update: `claude plugin marketplace update drilldown && claude plugin update drilldown@drilldown`, then `/reload-plugins`. What changed in each version is in the [changelog](CHANGELOG.md).

## Requirements

- **Claude Code 2.1.339 or later.** drilldown is a mod (a plugin with a hooks module), and it was tested on 2.1.339, 2.1.340 and 2.1.358.
- **Fullscreen terminal layout for clickable points.** Elsewhere the outline shows as plain text, and `/drill <number>` opens a point.
- **Developed and tested on macOS.** It has not been tried on Windows. If something does not work there, please [open an issue](https://github.com/gb-innovations/drilldown/issues).

## Cost, limits and privacy

- **Each explanation or answer runs a background agent on your account, with the same model as your session, so it uses tokens.** A check has no step limit: a point that needs a lot of searching can take several minutes. At most two checks run at the same time.
- **The agent has the permissions of your main chat.** Everything it does, its Bash commands and web searches included, goes through your permission rules and mode, and Claude Code asks you where it would ask in the main chat. It has no tools for editing files, starting other agents or sending messages, and it is told to only read. As in the main chat, Bash is harder to control than the file tools: a command that your permissions let run can still write a file, or read one that a `Read` rule denies.
- **Everything stays on your machine** in `~/.claude/drilldown`. drilldown sends nothing anywhere beyond the model calls Claude Code makes for it and the web searches your rules allow.

## Language

drilldown follows the language set in `/config`. Claude writes the outline and the answers in that language. Buttons and messages are in Greek when the language is Greek, and in English otherwise.

## License

MIT, see [LICENSE](LICENSE).

drilldown is an independent project by GB Innovations. It is not made, endorsed or supported by Anthropic. To report a security problem, see [SECURITY.md](SECURITY.md).
