# @mxh110708/dsh-session-delete

Zero-dependency DeepSeek Harness (DSH) plugin that adds a native red **"删除对话"** action to the sidebar session context menu for both normal and archived conversations.

## Features

- Works for both **normal** and **archived** conversations (mounted directly under Archive / Unarchive in the session context menu).
- Safely detaches live sessions, cleans workspace / archive / pin records, removes local session files and projection caches with strict path-containment checks, and refreshes the sidebar immediately.
- Optional confirmation modal (`confirmBeforeDelete`, default `true`) and running-session guard (`allowForceDeleteRunning`, default `true`).
- Includes `/session-delete <sessionId> [--force]` slash command.

## Install in DSH

Open **Plugins → Add Plugin** in DeepSeek Harness and enter:

```
https://github.com/mxh110708/dsh-session-delete
```

## License

MIT
