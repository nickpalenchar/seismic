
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
    "newHost": "New host",
    "thisMachine": "this machine",
    "switching": "Switching to {0} …",
    "gone": "{0} is no longer available.",
    "drafts": "Couldn’t save the drafts from this host. Reconnect it or use Forward to return to its page, then try again.",
    "switchFailed": "Couldn’t switch to {0}. Try again."
  },
  "foreign": {
    "title": "Seismic is already running",
    "why": "A Seismic server not started by this app is already running (port {0}). To go on, that server has to be shut down.",
    "shutDown": "Shut down server and continue",
    "exit": "Exit, leave server running",
    "stopping": "Shutting down the server … Agents in the middle of a turn pause first.",
    "stopFailed": "The server did not answer. Try again, or stop it where it was started.",
    "checkAgain": "Check again",
    "checking": "Checking the server …",
    "running": "The server is still running.",
    "silent": "The server is still running, but does not answer. Stop it where it was started, or try again."
  }
};

window.fillString = (template, ...values) => template.replace(/\{(\d+)\}/g, (_, i) => values[i]);
