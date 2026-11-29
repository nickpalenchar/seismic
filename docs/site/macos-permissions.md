---
title: macOS permissions
description: Which macOS permission prompts Seismic and its agents bring up, what each one is for, and which ones to allow.
---

On a Mac, the desktop app's setup has a **Permissions** step, after the recommended features, and
**Configuration → OS Permissions** shows the same list later: each permission with what it is for,
a check mark once it is granted, a cross while it is not, a question mark where macOS does not
say, and a button to grant it. Seismic recommends all of them. One you leave out, macOS asks for the first time something
running under Seismic needs it. Where macOS lets an app explain a prompt (Microphone, Local Network,
controlling Terminal), the prompt says why Seismic asks. Notifications are not on that list: Seismic
asks for them on its own, and they are optional ([below](#which-ones-to-allow-in-the-desktop-app)).

## Granting them in Seismic

- **Grant** brings up macOS's prompt. Once you answer, the row shows **Granted**.
- The setup step never stops you: with a permission still missing, its button reads **Proceed
  without** and how many.
- macOS prompts only once. After that, or where you said no, the button is **Open System Settings**,
  at the permission's pane, and the row updates as you turn Seismic on there.
- **Local Network** shows **Not checked yet** until you choose **Grant**: macOS has no way to check
  it without asking, so Seismic tries the local network only when you choose **Grant** or, after
  that, **Check again**, never on its own. Right after **Grant** the row shows a cross while
  macOS's prompt is open: once you allow it there, choose **Check again**. Refused, the row offers
  **Check again** and **Open System Settings**; once granted, **Check again** stays, in case you
  turn it off later. On a Mac with no local network to try (no Wi-Fi or Ethernet), the row says so
  and goes back to **Not checked yet**, even if it was granted before, with its button kept. When
  Seismic could not try the network at all (a fault on this Mac, not a missing network), the row
  says that instead.
- **App Management**: macOS has no prompt Seismic could bring up and does not say whether it is on,
  so the row shows a question mark and its button opens the **App Management** pane directly, where
  you turn Seismic on. Left off, an agent's change to an app is stopped, and macOS asks or shows a
  notice that Seismic was prevented from modifying apps, which leads to the same pane.
- When a button fails (macOS does not bring up its prompt, or System Settings does not open), its
  row says so: try again, or open **System Settings → Privacy & Security** and the permission
  yourself.
- **Screen Recording**, once turned on, applies after Seismic is quit and opened again.
- On a remote host, or from a phone or a browser, the list shows with its buttons disabled:
  permissions are granted on the machine Seismic runs on, in its app.

## Why Seismic asks for things it never does itself

macOS counts every process the Seismic app starts as part of the app: its server, every agent, and
every command an agent runs. When an agent upgrades a Homebrew app or lets Playwright replace its
browser, macOS asks in Seismic's name.

## When a Seismic server is already running

That only holds for a server the app started itself. A server started some other way, for
example with `bun start` in a terminal, belongs to whatever started it, and so do its agents:
the permissions you grant Seismic would not reach them. So when the app opens on a Mac and finds
such a server running on this computer, it does not show it. It shows **Seismic is already
running** instead (while another host is open, choosing **This Machine** shows it), with the
server's port and three choices:

- **Continue (kill server)** stops that server (agents in the middle of a turn pause
  first) and the app starts its own, on the same projects where that server read them from a
  file (`--config`, or the home's own). A server started with repositories on its command line
  had no file: the app then starts with the projects saved in Seismic's settings.
- **Check again** checks that server at once and says whether it still runs and answers.
- **Quit** quits the app and leaves that server running.

The screen stays for as long as that server's process runs, even when it does not answer, and
goes on by itself as soon as the server stops. If that server ended without cleaning up and its
process number has since gone to another program, **Check again** finds that this program
started after the server last wrote down where it runs, and the app starts its own. Should that
server answer again later, the app asks it to stop, as **Continue (kill server)** would, since
one home serves one Seismic.

People who work on Seismic itself can let the app show a server started with `bun start`: its
**Configuration → Advanced → Enable developer mode** and **Developer → Attach to running
servers** ([CONTRIBUTING.md](https://github.com/nickpalenchar/seismic/blob/main/CONTRIBUTING.md)).
The app then shows that server as it is. What the server and its agents do (Screen Recording,
Accessibility, App Management, Automation, Files & Folders) is asked in the name of the terminal
app you started it from ([below](#seismic-in-a-browser)), whatever **OS Permissions** shows for
Seismic. The microphone is the exception: you talk to the app's window, so it stays the app's, and
**Grant** there still applies. Turning the option off, or developer mode, which turns it off too,
takes effect at once: the app leaves that server and shows the screen above.

On Windows and Linux no permission depends on what started the server, so the app shows any
Seismic running on the computer, and Settings has no developer mode.

## Which ones to allow, in the desktop app

Allow a permission when you want Seismic, or its agents, to do what it is for. Denied, only that
step fails, and an agent reports it.

| Permission | What asks for it | Allow? |
| --- | --- | --- |
| **Notifications** | Seismic, when an agent needs you while you are looking elsewhere. On the first project canvas Seismic asks with its own card, **Notifications on this computer**, before any agent needs you: **Turn on** or **No thanks**. In the desktop app macOS shows the app's notifications without a prompt of its own and turns them off in **System Settings → Notifications**; in a browser, **Turn on** brings up the browser's prompt for the site. Without them, waiting cards show only in Seismic. | Optional |
| **Microphone** | The first time you hold Space or press the microphone button. | If you use voice |
| **Local Network** | Seismic or an agent connecting to another machine on your network: a host on another machine **At an address** on your network, or a device or server on your network an agent tests against. Phones and computers that connect to this Seismic need no permission, and neither does anything on this Mac. Denied, those connections fail with "No route to host". | If you connect to machines or devices on your network |
| **Automation**, controlling Terminal | **Log in in a terminal**, **Reauthenticate** and **Enable in a terminal** (Safari's remote automation), which open Terminal with the command. Denied, you run the command in a terminal yourself. | If you want Seismic to open Terminal for you |
| **Files & Folders** (Desktop, Documents, Downloads, iCloud Drive, external drives) | A project folder in one of those places, or an agent reading a file there. The clones Seismic makes live in `~/.seismic` and need none of these. | For the places your projects are in |
| **App Management** | An agent or command that updates or removes an app on this Mac: installing a new build over an installed copy, upgrading a Homebrew app, Playwright replacing its Chromium, removing a checkout that holds a built `.app`. This can happen in any kind of project. | If you want agents to update or remove apps |
| **Screen Recording** | An agent taking a screenshot or video of a window on your screen, such as a native Mac app's for a demo. Web demos use a headless browser and iOS demos the simulator's own recorder, which need none. | If agents should capture your screen |
| **Accessibility** | An agent clicking and typing in another app's window, such as a native Mac app's to test it. | If agents should control other apps |
| **Bluetooth** | An agent talking to a Bluetooth device. | If agents work with Bluetooth devices |
| **Full Disk Access** | Nothing in Seismic. It would let every agent read your mail, messages and other apps' data. | No |
| **Camera, Contacts, Calendars, Reminders, Photos, Location, Input Monitoring, Speech Recognition** | Nothing in Seismic. Voice is transcribed by Seismic's own model, not by macOS. | No |

Most projects need only the microphone, and notifications if you like them. The others depend on what you ask agents
to do: a Mac app project often has agents capture and click through the app, and sometimes install
it over a copy in Applications; a web project whose agents upgrade Homebrew apps needs App
Management too.

## Seismic in a browser

In a browser, the page's own permissions belong to the browser: it asks for the microphone and
notifications per site, and macOS asks once for the browser's own microphone access. Who holds the
others depends on who started the server.

- **Open in Browser** in the desktop app (**File → Open in Browser**, **Shift–Command–B**, or
  **Open in browser** under **Configuration → About Seismic**) opens the app's Seismic in your default
  browser, signed in. The server stays the one the app started, so what the server and agents do
  is still asked in the app's name, as in the table above, and the app's **Configuration → OS
  Permissions** still grants it. In the browser tab that section shows the list with its buttons
  disabled.
- **`bun start`** from a terminal: what the server and agents do (App Management, Files & Folders,
  Screen Recording, Accessibility, Automation) is asked in the name of the terminal app Seismic was
  started from. **Local Network** is not asked for programs started from Terminal or over SSH;
  another terminal app may ask in its own name.

The same holds for agents you run in a terminal without Seismic.

## Changing an answer

- **The desktop app**: **Configuration → OS Permissions**, or Notifications in **System Settings → Notifications → Seismic**; the others in
  **System Settings → Privacy & Security**, under the permission, turning Seismic on or off.
- **In a browser**: the microphone and notifications in the browser's settings for Seismic's
  address; the browser's own microphone access in **System Settings → Privacy & Security →
  Microphone**. Opened with **Open in Browser**, the rest as for the desktop app.
- **Started from a terminal**: the permission in **System Settings → Privacy & Security**, turning
  that terminal app on or off.
