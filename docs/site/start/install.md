---
title: Install
description: How to install Seismic.
---

The install guide lives on its own page: **[Install Seismic](/install/)**.

:::note[Coming soon]
For now Seismic is built from source; the page walks through it. Official release channels are
coming soon.
:::

## System requirements

| | Requirement |
| --- | --- |
| macOS | macOS 15 (Sequoia) or later. Older versions may work, but are not tested or supported. |
| Windows, Linux | A current 64-bit release. |
| Memory | 8 GB of RAM at least; 16 GB or more recommended. Every working card runs its own agent, its own checkout and often its own app, so memory use grows with the number of cards in progress. |
| Disk | A few GB free, plus room for a checkout per active card. |
| Tools | Git, and the agent CLI you want to use (such as Claude Code) signed in. |

Once Seismic runs, set up each repository it works on with its
[repository settings](/docs/reference/settings/).

On a Mac, [macOS permissions](/docs/macos-permissions/) explains the permission prompts Seismic
and its agents bring up, and which ones to allow.

To show Seismic running on another machine in the desktop app, see
[Desktop hosts](/docs/hosts/).
