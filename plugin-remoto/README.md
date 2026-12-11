# Moodle Student Bridge (remote) · Claude plugin

![Moodle Student Bridge](logo.png)

Use Claude with your own Moodle account as a student. Ask for your upcoming deadlines, the details of an assignment, your grades and attendance, course files (Word, Excel and PDF, including scanned pages), announcements, forum discussions and messages. In apps that show MCP Apps, many answers come with compact interactive widgets.

This plugin runs nothing on your computer. It connects Claude to **your own** [Moodle Student Bridge](https://github.com/MattSeb15/moodle-student-bridge) server over HTTPS, the same server you can add on claude.ai as a custom connector. It is not affiliated with or endorsed by Moodle Pty Ltd.

## Before you install: deploy your server

You need your own server first. The guide [docs/REMOTO.md](https://github.com/MattSeb15/moodle-student-bridge/blob/main/docs/REMOTO.md) deploys it in one click on Render (free plan) or runs it from your computer with a tunnel. At the end you get a private URL like:

```
https://<your-server>.onrender.com/mcp/<MOODLE_REMOTO_CLAVE>
```

Your Moodle token stays on that server; the plugin never sees it.

## Install

In Claude Code:

```
/plugin install moodle-student-bridge-remote --marketplace MattSeb15/moodle-student-bridge
```

When the plugin is enabled, Claude asks for **Your server URL**: paste the full private URL, secret key included. It is stored in your system's secure credential store, because anyone with that URL can use your server.

If you would rather run everything on your computer, install `moodle-student-bridge` from the same marketplace instead.

## What it does and what it connects to

- It connects only to the server URL you enter. That server talks only to your Moodle site, using Moodle's official web-service API and your token.
- It is read-only unless you turned on write mode on your server. Every change (submissions, messages, forum posts, attendance) is a two-step action: a preview with every warning, then an explicit confirmation code.
- Downloads and the token-renewal page use temporary, single-use links that expire in minutes.

## Privacy Policy

Moodle Student Bridge has no backend run by the author, no analytics and no telemetry. Your server is yours: your token and your Moodle data go only to your Moodle site and to the AI client you use. The full policy covers data collection, use and storage, third-party sharing, retention and contact: [PRIVACY.md](https://github.com/MattSeb15/moodle-student-bridge/blob/main/PRIVACY.md).

## Support and license

Report problems at <https://github.com/MattSeb15/moodle-student-bridge/issues>. MIT license.
