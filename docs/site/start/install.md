---
title: Install
description: How to install Seismic.
---

The install guide lives on its own page: **[Install Seismic](/install/)**.

:::note[In beta]
Seismic is in beta. The page links the desktop app's downloads on GitHub and walks through
building from source.
:::

## System requirements

| | Requirement |
| --- | --- |
| macOS | macOS 15 (Sequoia) or later. Older versions may work, but are not tested or supported. |
| Linux | 64-bit x86 or ARM, with glibc 2.35 or newer (the baseline of Ubuntu 22.04, which the AppImage is built on). The Debian package also needs WebKitGTK 4.1 (2.40 or later) and the GStreamer plugins; its dependencies pull them in. |
| Windows | Coming soon, not yet supported. |
| Memory | Recommended: 16 GB of RAM or more; 8 GB works for a few cards at a time. Every working card runs its own agent, its own checkout and often its own app, so memory use grows with the number of cards in progress. These are planning figures, not tested minimums. |
| Disk | Plan for a few GB plus room for a checkout per active card; the need depends on your repositories. |
| Tools | Git, and the agent CLI you want to use (such as Claude Code) signed in. |

## Beta versions

The desktop app is offered releases by default. To try a version before its release, turn on
**Receive beta versions** under **Configuration → About Seismic → Updates**. The app is offered the newest beta at
its next check for updates, at its start or within six hours, and releases after that. A beta may
have faults. Turning the setting off does not go back to an earlier version; the app is offered
releases again.

When Claude Code is installed but signed out, **Log in to Claude Code** in Seismic's setup starts a restricted login session on the computer running Seismic. Open the sign-in link on the device you are using and paste a response into Seismic if Claude asks for one. The same control appears when a Claude agent needs to sign in again.

On a Windows host, use **Open sign-in on Windows host** or **Open token renewal on Windows host**. Complete the flow in the terminal that opens on that computer. For token renewal, paste the generated token into Seismic afterward.

For token renewal or token save from another device, connect to Seismic over HTTPS. You can also renew or save a token in Seismic on the host computer.

Finish sign-in from the device where you started it. Each session accepts one complete response from Claude. Paste the whole response, including the part after `#`. You can cancel while Claude is starting. You can reopen a renewal for up to ten minutes. When the new token is ready, select **Save generated token** or choose **Discard renewal** to clear the session without saving. If Seismic shows the token in the transcript or you created it in a terminal, paste it into the token field and select **Save token**. You can start a new sign-in once the renewal is cleared or expires.

Once Seismic runs, set up each repository it works on with its
[repository settings](/docs/reference/settings/).

On a Mac, [macOS permissions](/docs/macos-permissions/) explains the permission prompts Seismic
and its agents bring up, and which ones to allow.

To show Seismic running on another machine in the desktop app, see
[Desktop hosts](/docs/hosts/).
