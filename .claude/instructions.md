# Claude Documentation Rules

## Auto-Update Triggers

When I make significant architectural changes (new files affecting schema, API, or build):
- Append to CLAUDE.md Decisions Log with timestamp
- Update relevant schema documentation

When tests pass:
- Check todo.md for completed items
- Update CLAUDE.md milestones if feature delivered

When I say variants of "done", "wrap up", "finished", "ending session":
- Run /session end workflow automatically
- Ask: "Update documentation before closing?"

When committing:
- If message indicates feature completion, update milestones and check off todos

## Decision Authority
- Ask me before architecture changes
- Silently update docs for clear cases
- Propose commit messages, get confirmation
