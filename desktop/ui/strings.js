
window.SEISMIC_STRINGS = {
  "title": "Seismic",
  "starting": "Seismic is starting …",
  "updating": "Seismic is updating …",
  "status": {
    "unresponsive": "{0} is unresponsive",
    "unreachable": "Nothing answers at {0}. The machine may be off or asleep, or not on this network.",
    "notSeismic": "Something answers at {0}, but it is not Seismic.",
    "notLoaded": "Seismic answers at {0}, but its page did not load.",
    "check": "Check whether Seismic answers at {0}.",
    "retry": "Try again",
    "retrying": "Trying …",
    "help": "Recovery help",
    "others": "Switch host",
    "switching": "Switching to {0} …",
    "gone": "{0} is no longer available.",
    "drafts": "Couldn’t save the drafts from this host. Reconnect it or use Forward to return to its page, then try again.",
    "switchFailed": "Couldn’t switch to {0}. Try again."
  },
  "foreign": {
    "title": "Seismic is already running",
    "why": "A Seismic server that this app did not start is running on this computer (port {0}), for example one started with “bun start” in a terminal. The app only shows a server it started itself: macOS counts a server and its agents as part of whatever started it, so the permissions you grant Seismic would not reach them.",
    "what": "Shut that server down and the app starts its own on the same projects. Agents in the middle of a turn pause first and carry on afterwards.",
    "whatArgs": "Shut that server down and the app starts its own with the projects saved in Seismic’s settings, not the repositories that server was started with. Agents in the middle of a turn pause first and carry on afterwards.",
    "whatHome": "Shut that server down and the app starts its own with the projects saved in Seismic’s settings. Agents in the middle of a turn pause first and carry on afterwards.",
    "shutDown": "Shut down server and continue",
    "exit": "Stop and Exit",
    "stopping": "Shutting down the server … Agents in the middle of a turn pause first.",
    "stopFailed": "The server did not answer. Try again, or stop it where it was started.",
    "developer": "Working on Seismic itself? Shut the server down, then in the app turn on Configuration → Advanced → Enable developer mode and Developer → Attach to running servers. Quit the app and start your server again: the app then attaches to it."
  }
};

window.fillString = (template, ...values) => template.replace(/\{(\d+)\}/g, (_, i) => values[i]);
