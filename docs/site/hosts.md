---
title: Desktop hosts
description: Show Seismic running on another machine in the desktop app, and switch between machines.
---

The desktop app can show Seismic running on this machine or on another one: a studio at home or a
build server, say. Each Seismic the app window can show is a **host**. A host on another
machine is a remote one: its agents run over there, and you direct them from here.

The app keeps one window. Switching hosts loads the other machine's Seismic in that window,
and the one you leave keeps running, its agents included. Phones and browsers do not use
hosts: they connect to one Seismic through **Connect a device**, as before.

## First start

On its first start the app asks **How do you want to use Seismic?**

- **On this machine**: agents run on this computer, with the coding tools installed here. Phones
  and other computers can connect to it later.
- **Remote connection**: Seismic already runs on another machine. The step shows **Your
  hosts**, the ones the app knows already, and below them the form to connect another
  machine.

A remote machine whose Seismic has no project yet does not ask: it goes straight on to set itself
up. While another host is on the list, every setup step has **Exit setup** on the left of its
buttons. After you confirm, the window switches to this machine's host (or, from this
machine, to the first remote one), and the setup goes on where it was the next time you open it.

## What the other machine needs

1. Open Seismic there and go to **Configuration → Remote devices**.
2. Turn on **Reachable from other devices** and choose how your network reaches it:
   - **Through Tailscale**: Tailscale runs on that machine, logged in, with HTTPS on in your
     tailnet. Seismic gives itself an HTTPS address there.
   - **At an address**: one of that machine's addresses, in a VPN or on the local network.
   - **Behind a proxy**: your own reverse proxy on that machine serves Seismic under host names
     you list in Seismic's settings file.
3. Make sure this machine reaches that address: the same tailnet, VPN or local network. Seismic
   does not go onto the open internet. On a Mac, the first connection to an address on your local
   network asks for **Local Network** access ([macOS permissions](/docs/macos-permissions/)).
4. Choose **Connect a device**. It shows a QR code, the address and a 6-digit code.

Each device under **Connected devices** has an icon: a smartphone for an iPhone or Android phone, a
tablet for an iPad, a monitor for a computer.

Devices are added only on the machine Seismic runs on. Opened from a phone or another computer,
**Remote devices** shows **Connected to** with that machine's name instead of its settings.

## Connect a host

Open the form with **New host** in the switcher, with **Remote connection** on the first
start, or on a Mac with **Host → New Host…**. Fill in:

- **Address or pairing link**: the address the other machine shows, such as
  `https://studio.tail1234.ts.net`. You can paste the pairing link from the QR code instead: it
  fills in the address and the code. Copy that link without opening it, since opening it pairs
  the device that opened it and uses up the code.
- **Code**: the 6 digits from **Connect a device**.
- **Name (optional)**: what the switcher calls the host. Empty, it shows the machine's host
  name.

Choose **Connect**. The app checks that a Seismic answers at the address, pairs with the code and
opens the other machine's Seismic in the window, signed in. If the code is wrong, has expired or
was used, the form says so: let the other machine show a new one.

## Switch hosts

The switcher sits at the top of the left menu ([where to find it](/docs/start/project-basics/#the-menu)), above Inbox, on every page in the app, on remote
hosts too. The host name appears on one line and ends with an ellipsis if it is too long
to fit. The status beneath reads **this machine** or **remote**, with the settings cog to its right.
Click the name to list the other hosts, with **New host** below them. The cog opens the shown
host's settings.

This machine's host is left off the list until a project is set up on it, for instance after you chose
**Remote connection** on the first start. **New host** then opens this machine's setup, which asks
again whether to set up Seismic here or connect another machine.

If the current remote is unavailable, **New host** is also on the recovery screen, even
when there are no other hosts to switch to.

On a Mac the **Host** menu in the menu bar lists them as well: **Control–Command–1** through
**Control–Command–9** open the first nine hosts in menu order (this machine first, once it is
set up), and the menu marks the current one. On Windows and Linux the switcher is the way
between hosts; closing the window there quits the app, while on a Mac it only hides it.

While the app checks that the host you picked answers, the window stays on the one you see.
If you pick another one meanwhile, your last pick wins. If you delete the host you picked
before it opens, the switch is cancelled and the window stays where it is.

Returning to a host brings back its last page and unsent drafts. When a draft attachment is
still uploading, the app asks first: **Switch after upload** keeps it in your draft, **Discard and
switch** cancels it, **Go back** keeps the current host open and the upload running. If
project settings have an unsaved draft, **Stay** keeps it open.

If this machine's server stops while you work in a remote host, you can keep working there.
Start it again to switch back.

## Manage hosts

The list lives on this machine's Seismic, on its **Hosts** page (the switcher's cog leads
there from every host). The cog beside a host opens its settings:

- **Name**: what the switcher calls it.
- **Address**: where the other machine answers. To move a host, change the address and
  **Pair again** with a code from the new address; the old address stays until pairing succeeds.
  Each address belongs to one host.
- **Pair again**: pair with a new code from **Connect a device**, for example after this app was
  removed under **Remote devices** on that machine.
- **Delete host**: takes the host off the list. That machine and its agents keep
  running. To unpair this app there too, remove it under **Remote devices** on that machine.

This machine's host can be renamed but not deleted: the app starts and stops that Seismic
itself. A remote host's pages can list and switch hosts but cannot change the list.

## When a host does not answer

When the selected host cannot be opened, the window shows **<host> is unresponsive**,
with the host's address and what happened below it, including when Seismic answers but its
page fails to load. **Try again** opens the page that failed and shows recovery again if it still
cannot load. After an interrupted pairing, it opens the last host page, or the host
home if you have yet to open a page. If Back returns to a maintenance page, **Try again** still
opens the page you originally asked for. **Switch host** lists the others.
**Recovery help**, beside **Try again**, opens this guide in your
browser. On a Mac, **File → Open in Browser** (**Shift–Command–B**) opens the host's address
in your browser.

If you go back to that screen after reconnecting, **Try again** checks the host again and
recovers unsent conversations, issue drafts and settings edits.

## When the app starts

The app opens the host you last chose. If that was a remote one, you go straight to it, without
passing through this machine's setup; opening **New host** does not change that. When the app
opens this machine and it has no project yet, also after an update, it switches to the remote host
you chose last, or else the first one on the list.

## After an update

The app reopens the selected host in its window, at its last page or at the screen above if
it is offline, and keeps unsent drafts of the hosts you switched away from. A selected remote
host reopens even if this machine's server cannot start. If Seismic cannot save your work
for the restart, it defers the update; it also waits while you dictate or play a demo in the shown
host.

Seismic keeps a copy of a host list it cannot read as `app-hosts.unreadable.json` in its home
directory; later copies get numbered names.
