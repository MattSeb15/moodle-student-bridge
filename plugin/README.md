# Moodle Student Bridge · Claude plugin

![Moodle Student Bridge](logo.png)

Use Claude with your own Moodle account as a student. Ask for your upcoming deadlines, the details of an assignment, your grades and attendance, course files (Word, Excel and PDF, including scanned pages), announcements, forum discussions and messages. In apps that show MCP Apps, many answers come with compact interactive widgets.

This plugin starts the open-source [Moodle Student Bridge](https://github.com/MattSeb15/moodle-student-bridge) MCP server on your computer with `npx`, pinned to an exact version published on npm with provenance. It is not affiliated with or endorsed by Moodle Pty Ltd.

## Install

In Claude Code:

```
/plugin install moodle-student-bridge --marketplace MattSeb15/moodle-student-bridge
```

When the plugin is enabled, Claude asks for:

- **Moodle URL**: your site, for example `https://moodle.my-university.edu`.
- **Mobile app token**: your personal token for the `moodle_mobile_app` service. It is stored in your system's secure credential store. The [main README](https://github.com/MattSeb15/moodle-student-bridge#readme) explains how to get it.
- Optional: time zone, write mode, anonymous mode, scanned PDF pages per read and minimum attendance.

Node.js 20.12 or later is required.

## What it does and what it connects to

- It reads your Moodle data only when Claude calls one of its tools, using Moodle's official web-service API and your own token.
- It connects only to the Moodle URL you enter (and to the npm registry, once, to download the pinned package).
- It is read-only by default. If you turn on write mode, every change (submissions, messages, forum posts, attendance) is a two-step action: a preview with every warning, then an explicit confirmation code. Nothing is changed without your approval.
- It keeps a local history of confirmed write actions, without the token, in `~/.moodle-student-bridge/historial.jsonl`.

## Privacy Policy

Moodle Student Bridge has no backend run by the author, no analytics and no telemetry. Your token and your Moodle data go only to your Moodle site and to the AI client you use. The full policy covers data collection, use and storage, third-party sharing, retention and contact: [PRIVACY.md](https://github.com/MattSeb15/moodle-student-bridge/blob/main/PRIVACY.md).

## Support and license

Report problems at <https://github.com/MattSeb15/moodle-student-bridge/issues>. MIT license.
