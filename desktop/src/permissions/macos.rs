// The checks and requests behind permissions/mod.rs, through the system's own calls: AVFoundation
// for the microphone, CoreGraphics for screen recording, the accessibility API, and a datagram onto
// the local network (macOS answers "No route to host" while that is not allowed).

use std::{
  ffi::c_void,
  net::{IpAddr, Ipv4Addr, Ipv6Addr, SocketAddr, SocketAddrV6, UdpSocket},
  os::fd::AsRawFd,
};

use block2::RcBlock;
use objc2::{
  msg_send,
  runtime::{AnyClass, AnyObject, Bool},
};
use serde_json::{json, Value};

#[link(name = "AVFoundation", kind = "framework")]
extern "C" {
  static AVMediaTypeAudio: *const AnyObject;
}

#[link(name = "CoreGraphics", kind = "framework")]
extern "C" {
  fn CGPreflightScreenCaptureAccess() -> bool;
  fn CGRequestScreenCaptureAccess() -> bool;
}

#[link(name = "ApplicationServices", kind = "framework")]
extern "C" {
  fn AXIsProcessTrusted() -> u8;
  fn AXIsProcessTrustedWithOptions(options: *const c_void) -> u8;
  static kAXTrustedCheckOptionPrompt: *const c_void;
}

#[link(name = "CoreFoundation", kind = "framework")]
extern "C" {
  static kCFBooleanTrue: *const c_void;
  static kCFTypeDictionaryKeyCallBacks: c_void;
  static kCFTypeDictionaryValueCallBacks: c_void;
  fn CFDictionaryCreate(
    allocator: *const c_void,
    keys: *const *const c_void,
    values: *const *const c_void,
    count: isize,
    key_callbacks: *const c_void,
    value_callbacks: *const c_void,
  ) -> *const c_void;
  fn CFRelease(object: *const c_void);
}

/// EHOSTUNREACH: what a connection to the local network gets while macOS does not allow it.
const NO_ROUTE: i32 = 65;
/// The discard port: the datagram asks nothing of the router.
const DISCARD: u16 = 9;

fn capture_device() -> Option<&'static AnyClass> {
  AnyClass::get(c"AVCaptureDevice")
}

/// AVAuthorizationStatus: 0 not determined, 1 restricted, 2 denied, 3 authorized.
fn microphone() -> &'static str {
  let Some(class) = capture_device() else { return "unknown" };
  // SAFETY: a class method of AVFoundation taking the framework's own media type constant
  let status: isize = unsafe { msg_send![class, authorizationStatusForMediaType: AVMediaTypeAudio] };
  match status {
    3 => "granted",
    0 => "notAsked",
    _ => "denied",
  }
}

fn screen_recording() -> &'static str {
  // SAFETY: takes nothing, asks nothing
  if unsafe { CGPreflightScreenCaptureAccess() } {
    "granted"
  } else {
    "notGranted"
  }
}

fn accessibility() -> &'static str {
  // SAFETY: takes nothing, asks nothing
  if unsafe { AXIsProcessTrusted() } != 0 {
    "granted"
  } else {
    "notGranted"
  }
}

/// An address beside `address` in its subnet that is none of this Mac's own (`own`, every
/// interface's), where the subnet has room for one: with a single host bit (a /31, RFC 3021) the
/// other address is the peer, with none (a /32) there is no neighbour. The host bits need not be
/// the low ones in a row: macOS takes a noncontiguous mask as given, so the neighbours are what
/// those bits span. Any range counts, shared (100.64/10) and public ones too: macOS takes the
/// subnet of a broadcast link as the local network whatever its addresses.
fn neighbour(address: Ipv4Addr, mask: Ipv4Addr, own: &[Ipv4Addr]) -> Option<Ipv4Addr> {
  let host = !mask.to_bits();
  if !unicast(address) || host == 0 {
    return None;
  }
  // a mask's host bits may reach into the first octet: every candidate is checked as the
  // address is, so none is the loopback, multicast or 0/8 the subnet happens to span
  let fits = |a: &Ipv4Addr| unicast(*a) && *a != address && !own.contains(a);
  if host.count_ones() == 1 {
    // a point-to-point link has no network or broadcast address: both are hosts
    return Some(Ipv4Addr::from_bits(address.to_bits() ^ host)).filter(fits);
  }
  let network = address.to_bits() & mask.to_bits();
  // Host numbers 1 up to the last but one omit the network and broadcast addresses.
  // First-octet host bits occupy the highest positions in the spread number. Skip whole
  // blocks in 0/8, loopback and multicast rather than counting their addresses as tries.
  // Within a valid block, every rejected address is ours, so scanning past those is bounded
  // by the number of addresses this Mac holds, even on a very large subnet.
  let hosts = (1u64 << host.count_ones()) - 1;
  let block_size = 1u64 << (host & 0x00ff_ffff).count_ones();
  let blocks = 1u64 << (host >> 24).count_ones();
  for block in 0..blocks {
    let start = block * block_size;
    let first = ((network | spread(start as u32, host)) >> 24) as u8;
    if first == 0 || first == 127 || (224..=239).contains(&first) {
      continue;
    }
    for n in start.max(1)..((block + 1) * block_size).min(hosts) {
      let candidate = Ipv4Addr::from_bits(network | spread(n as u32, host));
      if fits(&candidate) {
        return Some(candidate);
      }
    }
  }
  None
}

/// An address a datagram can go to as one host: not 0/8 (this network), the loopback, multicast
/// or the limited broadcast.
fn unicast(address: Ipv4Addr) -> bool {
  !(address.octets()[0] == 0 || address.is_loopback() || address.is_multicast() || address.is_broadcast())
}

/// `n` with its bits laid, lowest first, into the set bits of `host`: the `n`th address of a
/// subnet whose host bits are `host`, contiguous or not.
fn spread(mut n: u32, host: u32) -> u32 {
  let mut out = 0;
  let mut bits = host;
  while bits != 0 && n != 0 {
    let lowest = bits & bits.wrapping_neg();
    if n & 1 != 0 {
      out |= lowest;
    }
    n >>= 1;
    bits &= bits - 1;
  }
  out
}

/// An address of an interface, as `getifaddrs` lists it.
struct Entry {
  flags: i32,
  address: IpAddr,
  mask: Option<Ipv4Addr>,
  link: u32,
}

impl Entry {
  /// Up, and neither the loopback nor a tunnel (a VPN's).
  fn usable(&self) -> bool {
    self.flags & libc::IFF_UP != 0 && self.flags & libc::IFF_RUNNING != 0 && self.flags & (libc::IFF_LOOPBACK | libc::IFF_POINTOPOINT) == 0
  }
}

/// Every interface's addresses.
fn entries() -> std::io::Result<Vec<Entry>> {
  let mut found = Vec::new();
  let mut list: *mut libc::ifaddrs = std::ptr::null_mut();
  // SAFETY: getifaddrs fills a list that stays valid until freeifaddrs; each entry is read through
  // the address family it names
  unsafe {
    if libc::getifaddrs(&mut list) != 0 {
      return Err(std::io::Error::last_os_error());
    }
    let mut at = list;
    while let Some(entry) = at.as_ref() {
      at = entry.ifa_next;
      let Some(address) = entry.ifa_addr.as_ref() else { continue };
      let flags = entry.ifa_flags as i32;
      match address.sa_family as i32 {
        libc::AF_INET => {
          let mask = (entry.ifa_netmask as *const libc::sockaddr_in).as_ref().map(|m| Ipv4Addr::from(u32::from_be(m.sin_addr.s_addr)));
          let address = Ipv4Addr::from(u32::from_be((*(entry.ifa_addr as *const libc::sockaddr_in)).sin_addr.s_addr));
          found.push(Entry { flags, address: address.into(), mask, link: libc::if_nametoindex(entry.ifa_name) });
        }
        libc::AF_INET6 => {
          let address = Ipv6Addr::from((*(entry.ifa_addr as *const libc::sockaddr_in6)).sin6_addr.s6_addr);
          found.push(Entry { flags, address: address.into(), mask: None, link: libc::if_nametoindex(entry.ifa_name) });
        }
        _ => {}
      }
    }
    libc::freeifaddrs(list);
  }
  Ok(found)
}

/// Where a datagram reaches the local network from `entries`, one place per usable interface, with
/// the index of the interface it is to leave by: a neighbour in the IPv4 subnet of each broadcast
/// link, never an address of this Mac's own (sent there, it would not leave the Mac), then the
/// all-nodes group of each IPv6 link, so a network without IPv4 or with a VPN as default route is
/// found too. An index of 0 is an interface whose index could not be read: it is kept, so the check
/// tells a link it could not try from no link at all (`probe`).
fn targets(entries: &[Entry]) -> Vec<(SocketAddr, u32)> {
  let own: Vec<Ipv4Addr> = entries.iter().filter_map(|e| match e.address { IpAddr::V4(a) => Some(a), IpAddr::V6(_) => None }).collect();
  let mut v4 = Vec::new();
  let mut v6 = Vec::new();
  for entry in entries.iter().filter(|e| e.usable()) {
    match (entry.address, entry.mask) {
      (IpAddr::V4(address), Some(mask)) if entry.flags & libc::IFF_BROADCAST != 0 => v4.extend(neighbour(address, mask, &own).map(|to| (SocketAddr::from((to, DISCARD)), entry.link))),
      (IpAddr::V6(address), _) if address.is_unicast_link_local() => {
        v6.push((SocketAddr::V6(SocketAddrV6::new(Ipv6Addr::new(0xff02, 0, 0, 0, 0, 0, 0, 1), DISCARD, 0, entry.link)), entry.link));
      }
      _ => {}
    }
  }
  v4.extend(v6);
  let mut seen = Vec::new();
  v4.retain(|to| {
    let new = !seen.contains(to);
    seen.push(*to);
    new
  });
  v4
}

/// What one datagram to the local network came to.
#[derive(Clone, Copy, PartialEq, Debug)]
enum Sent {
  /// It went out: the local network is allowed.
  Out,
  /// macOS stopped it ("No route to host").
  Stopped,
  /// That link is not there after all (down, no address, unreachable). A neighbour that is down
  /// (`EHOSTDOWN`) is not: the link is, so that counts as `Failed`.
  NoLink,
  /// Seismic could not try it (no socket, no buffers, any other error): says nothing of the network.
  Failed,
}

impl Sent {
  fn of(result: std::io::Result<usize>) -> Self {
    match result {
      Ok(_) => Sent::Out,
      Err(e) => match e.raw_os_error() {
        Some(NO_ROUTE) => Sent::Stopped,
        Some(libc::ENETDOWN | libc::ENETUNREACH | libc::EADDRNOTAVAIL) => Sent::NoLink,
        _ => Sent::Failed,
      },
    }
  }
}

/// The answer from every datagram's outcome: `granted` where one went out, `notGranted` where macOS
/// stopped one; else `probeFailed` where Seismic could not try a link, and `noNetwork` only where
/// there was no link to try.
fn verdict(sent: &[Sent]) -> Result<&'static str, String> {
  if sent.contains(&Sent::Out) {
    Ok("granted")
  } else if sent.contains(&Sent::Stopped) {
    Ok("notGranted")
  } else if sent.contains(&Sent::Failed) {
    Err("probeFailed".into())
  } else {
    Err("noNetwork".into())
  }
}

/// The socket option (level, name) that keeps a datagram to `to` on one interface: IP_BOUND_IF or
/// IPV6_BOUND_IF. Without it macOS picks the route, and a VPN's more specific route through its
/// tunnel carries a datagram for a LAN address past Local Network privacy (TN3179).
fn bound_if(to: &SocketAddr) -> (libc::c_int, libc::c_int) {
  match to {
    SocketAddr::V4(_) => (libc::IPPROTO_IP, libc::IP_BOUND_IF),
    SocketAddr::V6(_) => (libc::IPPROTO_IPV6, libc::IPV6_BOUND_IF),
  }
}

/// A socket whose datagrams to `to` can leave only by interface `link`. An interface without an
/// index cannot be bound to, and an unbound datagram may leave through a VPN's tunnel.
fn socket_on(to: &SocketAddr, link: u32) -> std::io::Result<UdpSocket> {
  if link == 0 {
    return Err(std::io::Error::new(std::io::ErrorKind::NotFound, "the interface has no index"));
  }
  let any: SocketAddr = if to.is_ipv4() { (Ipv4Addr::UNSPECIFIED, 0).into() } else { (Ipv6Addr::UNSPECIFIED, 0).into() };
  let socket = UdpSocket::bind(any)?;
  let (level, name) = bound_if(to);
  let index = link as libc::c_int;
  // SAFETY: the option takes the interface index as an int, read from the pointer during the call
  let set = unsafe { libc::setsockopt(socket.as_raw_fd(), level, name, (&index as *const libc::c_int).cast(), std::mem::size_of::<libc::c_int>() as libc::socklen_t) };
  if set != 0 {
    return Err(std::io::Error::last_os_error());
  }
  // macOS counts the ends of a /31 on a broadcast link as its subnet's broadcast and network
  // address, and refuses a datagram to either without SO_BROADCAST (EACCES), granted or not
  if to.is_ipv4() {
    socket.set_broadcast(true)?;
  }
  Ok(socket)
}

/// What a datagram to `to`, kept on interface `link`, came to. Only the send itself is read with
/// `Sent::of`: a socket that could not be made or bound is `Failed`, whatever its error.
fn probe(to: SocketAddr, link: u32) -> Sent {
  let socket = match socket_on(&to, link) {
    Ok(socket) => socket,
    Err(e) => {
      eprintln!("seismic: no socket for the local network check to {to} on interface {link}: {e}");
      return Sent::Failed;
    }
  };
  let result = socket.send_to(&[0], to);
  if let Err(e) = &result {
    if e.raw_os_error() != Some(NO_ROUTE) {
      eprintln!("seismic: the local network check to {to} on interface {link} failed: {e}");
    }
  }
  Sent::of(result)
}

/// Whether the local network is reachable, by a datagram to each place `targets` finds, bound to
/// its interface, until one goes out (`verdict`). The first one asks the owner.
fn local_network() -> Result<&'static str, String> {
  let entries = entries().map_err(|e| {
    eprintln!("seismic: the interfaces could not be listed for the local network check: {e}");
    "probeFailed".to_string()
  })?;
  let mut sent = Vec::new();
  for (to, link) in targets(&entries) {
    let outcome = probe(to, link);
    if outcome == Sent::Out {
      return Ok("granted");
    }
    sent.push(outcome);
  }
  verdict(&sent)
}

/// `{ microphone, screenRecording, accessibility }`; Local Network has no check that asks nothing.
pub fn states() -> Value {
  json!({
    "microphone": microphone(),
    "screenRecording": screen_recording(),
    "accessibility": accessibility(),
  })
}

/// Brings up the prompt for `name`. Local Network answers what its datagram found.
pub fn ask(name: &str) -> Result<Option<&'static str>, String> {
  match name {
    "microphone" => {
      let class = capture_device().ok_or("unknown")?;
      let done = RcBlock::new(|_: Bool| {});
      // SAFETY: as above; the block is copied by AVFoundation and called once on any thread
      let _: () = unsafe { msg_send![class, requestAccessForMediaType: AVMediaTypeAudio, completionHandler: &*done] };
    }
    "screenRecording" => {
      // SAFETY: shows the system's prompt the first time, opens nothing afterwards
      unsafe { CGRequestScreenCaptureAccess() };
    }
    "accessibility" => {
      // SAFETY: a one-entry dictionary of the framework's own key and CoreFoundation's true,
      // released after the call
      unsafe {
        let keys = [kAXTrustedCheckOptionPrompt];
        let values = [kCFBooleanTrue];
        let options = CFDictionaryCreate(
          std::ptr::null(),
          keys.as_ptr(),
          values.as_ptr(),
          1,
          &kCFTypeDictionaryKeyCallBacks as *const c_void,
          &kCFTypeDictionaryValueCallBacks as *const c_void,
        );
        AXIsProcessTrustedWithOptions(options);
        CFRelease(options);
      }
    }
    "localNetwork" => return local_network().map(Some),
    _ => return Err("unknown".into()),
  }
  Ok(None)
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn finds_a_neighbour_in_the_subnet_of_the_link() {
    let at = |a: [u8; 4], m: [u8; 4]| neighbour(Ipv4Addr::from(a), Ipv4Addr::from(m), &[Ipv4Addr::from(a)]);
    assert_eq!(at([192, 168, 1, 23], [255, 255, 255, 0]), Some(Ipv4Addr::new(192, 168, 1, 1)));
    assert_eq!(at([10, 0, 0, 1], [255, 0, 0, 0]), Some(Ipv4Addr::new(10, 0, 0, 2)));
    assert_eq!(at([169, 254, 7, 9], [255, 255, 0, 0]), Some(Ipv4Addr::new(169, 254, 0, 1)));
    // shared and public ranges on a link are its local network too
    assert_eq!(at([100, 64, 3, 7], [255, 192, 0, 0]), Some(Ipv4Addr::new(100, 64, 0, 1)));
    assert_eq!(at([203, 0, 113, 1], [255, 255, 255, 0]), Some(Ipv4Addr::new(203, 0, 113, 2)));
    // a /31 is a point-to-point link: the other address is the peer, from either end
    assert_eq!(at([192, 168, 1, 22], [255, 255, 255, 254]), Some(Ipv4Addr::new(192, 168, 1, 23)));
    assert_eq!(at([192, 168, 1, 23], [255, 255, 255, 254]), Some(Ipv4Addr::new(192, 168, 1, 22)));
    // unless this Mac holds the peer's address too
    let both = [Ipv4Addr::new(10, 0, 0, 0), Ipv4Addr::new(10, 0, 0, 1)];
    assert_eq!(neighbour(both[0], Ipv4Addr::new(255, 255, 255, 254), &both), None);
    // a noncontiguous mask spans the addresses its host bits make, never one outside it
    assert_eq!(at([192, 168, 0, 22], [255, 255, 254, 255]), Some(Ipv4Addr::new(192, 168, 1, 22)));
    assert_eq!(at([192, 168, 0, 22], [255, 255, 0, 255]), Some(Ipv4Addr::new(192, 168, 1, 22)));
    assert_eq!(at([192, 168, 0, 22], [255, 255, 254, 252]), Some(Ipv4Addr::new(192, 168, 0, 21)));
    assert_eq!(at([192, 168, 0, 21], [255, 255, 254, 252]), Some(Ipv4Addr::new(192, 168, 0, 22)));
    // a mask whose host bit is in the first octet never reaches the loopback, multicast or 0/8
    assert_eq!(at([126, 10, 0, 1], [254, 255, 255, 255]), None);
    assert_eq!(at([192, 10, 0, 1], [223, 255, 255, 255]), None);
    assert_eq!(at([128, 10, 0, 1], [127, 255, 255, 255]), None);
    // with more host bits it takes the hosts and skips the loopback its first-octet bit spans
    assert_eq!(at([126, 0, 0, 2], [254, 255, 255, 252]), Some(Ipv4Addr::new(126, 0, 0, 1)));
    let lower: Vec<Ipv4Addr> = [1, 2, 3].map(|h| Ipv4Addr::new(126, 0, 0, h)).into();
    assert_eq!(neighbour(lower[0], Ipv4Addr::new(254, 255, 255, 252), &lower), None);
    // The invalid 0/8 block contains far more than 4,096 addresses; the next block is usable.
    assert_eq!(at([1, 10, 0, 1], [254, 255, 0, 0]), Some(Ipv4Addr::new(1, 10, 0, 0)));
    let mine = [Ipv4Addr::new(1, 10, 0, 0), Ipv4Addr::new(1, 10, 0, 1)];
    assert_eq!(neighbour(mine[1], Ipv4Addr::new(254, 255, 0, 0), &mine), Some(Ipv4Addr::new(1, 10, 0, 2)));
    // An interface can hold the first 4,096 hosts without losing the next neighbour.
    let many: Vec<Ipv4Addr> = (1u16..=4096).map(|n| Ipv4Addr::new(10, 1, (n >> 8) as u8, n as u8)).collect();
    assert_eq!(neighbour(many[0], Ipv4Addr::new(255, 255, 0, 0), &many), Some(Ipv4Addr::new(10, 1, 16, 1)));
    // past .0.21 to .0.23 the next host is .1.20, not .0.24 outside the subnet
    let mine: Vec<Ipv4Addr> = [21, 22, 23].map(|h| Ipv4Addr::new(192, 168, 0, h)).into();
    assert_eq!(neighbour(mine[0], Ipv4Addr::new(255, 255, 254, 252), &mine), Some(Ipv4Addr::new(192, 168, 1, 20)));
    // its network address and broadcast (.0.20 and .1.23) are no neighbours
    assert_eq!(spread(7, !u32::from(Ipv4Addr::new(255, 255, 254, 252))), u32::from(Ipv4Addr::new(0, 0, 1, 3)));
    // the loopback is no link, a /32 has no neighbour to try
    assert_eq!(at([127, 0, 0, 1], [255, 0, 0, 0]), None);
    assert_eq!(at([192, 168, 1, 23], [255, 255, 255, 255]), None);
  }

  #[test]
  fn never_aims_at_an_address_of_this_macs_own() {
    let v4 = |a: [u8; 4], m: [u8; 4]| Entry { flags: libc::IFF_UP | libc::IFF_RUNNING | libc::IFF_BROADCAST, address: Ipv4Addr::from(a).into(), mask: Some(Ipv4Addr::from(m)), link: 4 };
    let mask = [255, 255, 255, 0];
    // one interface holding .1 and .2: each entry skips both
    let both = [v4([192, 168, 1, 1], mask), v4([192, 168, 1, 2], mask)];
    assert_eq!(targets(&both), vec![(SocketAddr::from(([192, 168, 1, 3], DISCARD)), 4)]);
    // an address on another interface (a down one too) is this Mac's as well
    let mut elsewhere = Entry { flags: 0, ..v4([10, 0, 0, 1], [255, 0, 0, 0]) };
    elsewhere.address = Ipv4Addr::new(192, 168, 1, 1).into();
    assert_eq!(targets(&[v4([192, 168, 1, 7], mask), elsewhere]), vec![(SocketAddr::from(([192, 168, 1, 2], DISCARD)), 4)]);
    // a /30 whose two hosts are both this Mac's has no neighbour
    assert_eq!(targets(&[v4([10, 1, 1, 1], [255, 255, 255, 252]), v4([10, 1, 1, 2], [255, 255, 255, 252])]), vec![]);
  }

  #[test]
  fn keeps_each_datagram_on_the_interface_it_was_aimed_at() {
    let entry = |address: IpAddr, mask: Option<[u8; 4]>, link: u32| Entry { flags: libc::IFF_UP | libc::IFF_RUNNING | libc::IFF_BROADCAST, address, mask: mask.map(Ipv4Addr::from), link };
    let wifi = entry(Ipv4Addr::new(192, 168, 1, 7).into(), Some([255, 255, 255, 0]), 11);
    let wifi6 = entry(Ipv6Addr::new(0xfe80, 0, 0, 0, 0, 0, 0, 7).into(), None, 11);
    let ethernet = entry(Ipv4Addr::new(10, 0, 0, 5).into(), Some([255, 255, 255, 0]), 6);
    // an interface without an index stays a target, one that cannot be bound to
    let unknown = entry(Ipv4Addr::new(172, 16, 0, 5).into(), Some([255, 255, 255, 0]), 0);
    let all_nodes = SocketAddr::V6(SocketAddrV6::new(Ipv6Addr::new(0xff02, 0, 0, 0, 0, 0, 0, 1), DISCARD, 0, 11));
    let unknown_neighbour = SocketAddr::from(([172, 16, 0, 1], DISCARD));
    assert_eq!(
      targets(&[wifi, wifi6, ethernet, unknown]),
      vec![(SocketAddr::from(([192, 168, 1, 1], DISCARD)), 11), (SocketAddr::from(([10, 0, 0, 1], DISCARD)), 6), (unknown_neighbour, 0), (all_nodes, 11)]
    );
    // it is a link Seismic could not try, not a missing network, and nothing is sent unbound
    assert_eq!(socket_on(&unknown_neighbour, 0).unwrap_err().kind(), std::io::ErrorKind::NotFound);
    assert_eq!(probe(unknown_neighbour, 0), Sent::Failed);
    assert_eq!(verdict(&[probe(unknown_neighbour, 0)]), Err("probeFailed".into()));
    assert_eq!(bound_if(&SocketAddr::from(([192, 168, 1, 1], DISCARD))), (libc::IPPROTO_IP, libc::IP_BOUND_IF));
    assert_eq!(bound_if(&all_nodes), (libc::IPPROTO_IPV6, libc::IPV6_BOUND_IF));
    // an IPv4 datagram may go to what macOS counts as a broadcast, the ends of a /31
    // SAFETY: a NUL-terminated name, read during the call
    let loopback = unsafe { libc::if_nametoindex(c"lo0".as_ptr()) };
    assert!(socket_on(&unknown_neighbour, loopback).unwrap().broadcast().unwrap());
  }

  #[test]
  fn tells_a_failed_try_from_a_missing_network() {
    let os = |code: i32| Sent::of(Err(std::io::Error::from_raw_os_error(code)));
    assert_eq!(Sent::of(Ok(1)), Sent::Out);
    assert_eq!(os(65), Sent::Stopped);
    assert_eq!(os(libc::ENETDOWN), Sent::NoLink);
    assert_eq!(os(libc::EHOSTDOWN), Sent::Failed);
    assert_eq!(os(libc::EMFILE), Sent::Failed);
    assert_eq!(os(libc::ENOBUFS), Sent::Failed);
    assert_eq!(verdict(&[Sent::NoLink, Sent::Out]), Ok("granted"));
    assert_eq!(verdict(&[Sent::Failed, Sent::Stopped]), Ok("notGranted"));
    // a link was there but could not be tried: no word of joining a network
    assert_eq!(verdict(&[Sent::NoLink, Sent::Failed]), Err("probeFailed".into()));
    assert_eq!(verdict(&[Sent::NoLink]), Err("noNetwork".into()));
    assert_eq!(verdict(&[]), Err("noNetwork".into()));
  }

  #[test]
  fn sends_only_onto_the_local_network() {
    for (to, link) in targets(&entries().unwrap()) {
      assert_ne!(link, 0, "{to}");
      match to {
        SocketAddr::V4(v4) => assert!(unicast(*v4.ip()), "{to}"),
        SocketAddr::V6(v6) => assert!(v6.ip().is_multicast() && v6.scope_id() != 0, "{to}"),
      }
    }
  }

  #[test]
  fn checks_without_touching_the_network() {
    let states = states();
    assert!(states.get("localNetwork").is_none());
    for name in ["microphone", "screenRecording", "accessibility"] {
      assert!(["granted", "denied", "notAsked", "notGranted", "unknown"].contains(&states[name].as_str().unwrap()), "{name}: {}", states[name]);
    }
    assert_eq!(ask("camera"), Err("unknown".into()));
  }
}
