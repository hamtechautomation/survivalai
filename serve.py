#!/usr/bin/env python3
"""
serve.py — serve the guide, Bunker Bot and Kiwix from ONE address, so a phone
or tablet (over your LAN or Tailscale) gets the full thing, AI included.

    python3 serve.py                          # http://127.0.0.1:8080
    python3 serve.py --kiwix http://[::1]:8090  # also proxy kiwix-serve at /kiwix/

Why not plain `python3 -m http.server`? The browser talks to Ollama directly
at http://localhost:11434 — which on a phone means the phone itself. This
server forwards the few Ollama endpoints Bunker Bot needs (/api/tags,
/api/chat, /api/embed, /api/version) on the same origin, and bunker-bot.js
tries that origin first. Nothing else under /api/ is exposed, so a device that
can reach the guide can't pull, copy or delete models.

/api/ is limited to your own network and tailnet, and to pages from this
guide, by three checks (403 otherwise):
  1. the client is on loopback, a private LAN (10/8, 172.16/12, 192.168/16),
     link-local, IPv6 ULA (fc00::/7), Tailscale (100.64.0.0/10), or the same
     IPv6 /64 as one of this machine's own global addresses (home networks
     where the ISP hands out global IPv6);
  2. the Host header names this machine: localhost or a local/Tailscale IP as
     above, this machine's own hostnames, a name with no dot or ending in
     .local, .lan, .home.arpa or .internal, a *.ts.net name, or a name given
     with --allow-host. This stops DNS rebinding (another website pointing its
     own name at your LAN address); X-Forwarded-Host is never trusted;
  3. an Origin header, if sent, names the same host as the Host header (the
     port may differ: tailscale serve keeps Host but terminates https on 443),
     so another website can't send blind cross-site POSTs.

These keep other websites out; they are not a password. Anyone on your network
or tailnet can use Bunker Bot. Never run `tailscale funnel` on this port: every
request from the internet would then arrive from loopback.

For Kiwix, start kiwix-serve with --urlRootLocation=/kiwix so its links line
up with the /kiwix/ prefix used here.

Zero dependencies — Python 3 standard library only.
"""
import argparse, functools, http.client, http.server, ipaddress, os, socket, sys, urllib.parse

OLLAMA_ALLOWED = {('GET', '/api/tags'), ('GET', '/api/version'),
                  ('POST', '/api/chat'), ('POST', '/api/embed')}
HOP_HEADERS = {'connection', 'keep-alive', 'transfer-encoding', 'upgrade',
               'proxy-connection', 'te', 'trailer', 'host', 'content-length'}


LOCAL_SUFFIXES = ('.local', '.lan', '.home.arpa', '.internal', '.ts.net')
LOCAL_NETS = [ipaddress.ip_network(n) for n in (
    '127.0.0.0/8', '10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16',   # loopback, RFC 1918
    '169.254.0.0/16', '100.64.0.0/10',                               # link-local, Tailscale
    '::1/128', 'fe80::/10', 'fc00::/7')]                             # v6 loopback, link-local, ULA


@functools.lru_cache(maxsize=None)
def own_v6_nets():
    """The /64s of this machine's own global IPv6 addresses, worked out once.
    Phones on a home network with ISP-assigned IPv6 connect from the same /64."""
    addrs = set()
    for name in {socket.gethostname(), socket.getfqdn()}:
        try:
            for info in socket.getaddrinfo(name, None, socket.AF_INET6):
                addrs.add(info[4][0])
        except OSError:
            pass
    try:  # the default-route source address; a UDP connect sends no packets
        with socket.socket(socket.AF_INET6, socket.SOCK_DGRAM) as sk:
            sk.connect(('2001:4860:4860::8888', 53))
            addrs.add(sk.getsockname()[0])
    except OSError:
        pass
    nets = set()
    for a in addrs:
        try:
            ip = ipaddress.IPv6Address(a.split('%')[0])
        except ValueError:
            continue
        if ip.is_global:
            nets.add(ipaddress.IPv6Network((int(ip) >> 64 << 64, 64)))
    return frozenset(nets)


def local_ip(addr, own_v6=None):
    """True for an address on this machine, the LAN or the tailnet."""
    try:
        ip = ipaddress.ip_address(str(addr).split('%')[0])
    except ValueError:
        return False
    if getattr(ip, 'ipv4_mapped', None):
        ip = ip.ipv4_mapped
    if any(ip.version == n.version and ip in n for n in LOCAL_NETS):
        return True
    if ip.version == 6:
        return any(ip in n for n in (own_v6_nets() if own_v6 is None else own_v6))
    return False


@functools.lru_cache(maxsize=None)
def own_hostnames():
    """This machine's names, worked out once (getfqdn can do a DNS lookup)."""
    names = {'localhost'}
    for n in (socket.gethostname(), socket.getfqdn()):
        n = (n or '').lower().rstrip('.')
        if n:
            names.update({n, n.split('.')[0], n.split('.')[0] + '.local'})
    return frozenset(names)


def split_host(host_header):
    """'Name:port' or '[v6]:port' -> lower-case host without port or brackets."""
    h = (host_header or '').strip().lower()
    if h.startswith('['):
        h = h[1:h.find(']')] if ']' in h else ''
    elif h.count(':') == 1:
        h = h.split(':')[0]
    return h.rstrip('.')


def host_allowed(host_header, extra=()):
    """True if a Host header names this machine or the local network."""
    h = split_host(host_header)
    if not h:
        return False
    try:
        ipaddress.ip_address(h.split('%')[0])
        return local_ip(h)
    except ValueError:
        pass
    if h in extra or h in own_hostnames():
        return True
    return '.' not in h or h.endswith(LOCAL_SUFFIXES)


def origin_allowed(origin, host_header, extra=()):
    """No Origin (same-origin GETs, curl) is fine; otherwise its host must be
    allowed and the same as the Host header's (the port may differ)."""
    if origin is None:
        return True
    u = urllib.parse.urlsplit(origin.strip().lower())
    if u.scheme not in ('http', 'https') or not u.hostname or not host_allowed(u.netloc, extra):
        return False                       # includes Origin: null (sandboxed or file pages)
    return split_host(u.netloc) == split_host(host_header)


def api_refusal(client, headers, extra=(), own_v6=None):
    """Why an /api/ request is refused, or None if it may go to Ollama."""
    if not local_ip(client, own_v6):
        return 'Bunker Bot only answers your own network and tailnet'
    if not host_allowed(headers.get('Host'), extra):
        return "Host not allowed: open the guide by this machine's name or address"
    if not origin_allowed(headers.get('Origin'), headers.get('Host'), extra):
        return 'Requests from other websites are not forwarded'
    return None


def make_handler(root, ollama, kiwix, allow_hosts=()):
    own_hostnames()                        # once, at startup
    own_v6_nets()
    class Handler(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *a, **kw):
            super().__init__(*a, directory=root, **kw)

        def log_message(self, fmt, *args):  # quieter: only errors
            if args and str(args[1])[:1] in '45':
                super().log_message(fmt, *args)

        def _route(self):
            path = urllib.parse.urlsplit(self.path).path
            if path.startswith('/api/'):
                why = api_refusal(self.client_address[0], self.headers, allow_hosts)
                if why:
                    self.send_error(403, why)
                    return None, None
                if (self.command, path) in OLLAMA_ALLOWED:
                    return ollama, self.path
                self.send_error(403, 'Only Bunker Bot endpoints are forwarded')
                return None, None
            if kiwix and (path == '/kiwix' or path.startswith('/kiwix/')):
                if self.command != 'GET' and self.command != 'HEAD':
                    self.send_error(405)
                    return None, None
                return kiwix, self.path
            return False, None

        def _proxy(self, upstream, path):
            u = urllib.parse.urlsplit(upstream)
            conn_cls = http.client.HTTPSConnection if u.scheme == 'https' else http.client.HTTPConnection
            body = None
            if self.command == 'POST':
                body = self.rfile.read(int(self.headers.get('Content-Length') or 0))
            headers = {k: v for k, v in self.headers.items() if k.lower() not in HOP_HEADERS}
            # Ollama checks Origin against OLLAMA_ORIGINS; the request is now
            # same-origin from the browser's point of view, so drop it.
            headers.pop('Origin', None)
            try:
                conn = conn_cls(u.hostname, u.port, timeout=600)
                conn.request(self.command, path, body=body, headers=headers)
                resp = conn.getresponse()
            except OSError as e:
                self.send_error(502, f'Upstream unavailable: {e}')
                return
            self.send_response(resp.status, resp.reason)
            for k, v in resp.getheaders():
                if k.lower() not in HOP_HEADERS:
                    self.send_header(k, v)
            # Stream (Ollama chat is newline-delimited JSON): close-delimited body
            self.send_header('Connection', 'close')
            self.end_headers()
            self.close_connection = True
            if self.command == 'HEAD':
                return
            try:
                while True:
                    chunk = resp.read1(65536)
                    if not chunk:
                        break
                    self.wfile.write(chunk)
                    self.wfile.flush()
            except (BrokenPipeError, ConnectionResetError):
                pass  # client hit Stop / closed the tab
            finally:
                conn.close()

        def do_GET(self):
            up, path = self._route()
            if up is None:
                return
            if up is False:
                return super().do_GET()
            self._proxy(up, path)

        def do_HEAD(self):
            up, path = self._route()
            if up is None:
                return
            if up is False:
                return super().do_HEAD()
            self._proxy(up, path)

        def do_POST(self):
            up, path = self._route()
            if up is None:
                return
            if up is False:
                self.send_error(405)
                return
            self._proxy(up, path)

    return Handler


class ServerV6(http.server.ThreadingHTTPServer):
    address_family = socket.AF_INET6

    def server_bind(self):
        # '::' also takes IPv4 (dual stack), like `python3 -m http.server`
        if self.server_address[0] == '::':
            try:
                self.socket.setsockopt(socket.IPPROTO_IPV6, socket.IPV6_V6ONLY, 0)
            except (AttributeError, OSError):
                pass
        super().server_bind()


def make_server(bind, port, handler):
    if ':' in bind:
        try:
            return ServerV6((bind, port), handler)
        except OSError:
            if bind != '::':
                raise
            bind = '0.0.0.0'              # IPv6 switched off: all IPv4 addresses
    return http.server.ThreadingHTTPServer((bind, port), handler)


def main():
    here = os.path.dirname(os.path.abspath(__file__))
    ap = argparse.ArgumentParser(description=__doc__.split('\n\n')[0])
    ap.add_argument('--port', type=int, default=8080)
    ap.add_argument('--bind', default='127.0.0.1',
                    help='address to listen on (default 127.0.0.1; 0.0.0.0 for your LAN, '
                         ':: for your LAN over IPv4 and IPv6)')
    ap.add_argument('--root', default=here, help='guide folder to serve (default: this folder)')
    ap.add_argument('--ollama', default='http://127.0.0.1:11434')
    ap.add_argument('--kiwix', default='', help='kiwix-serve base URL to expose at /kiwix/')
    ap.add_argument('--allow-host', action='append', default=[], metavar='NAME',
                    help='extra hostname allowed to use Bunker Bot (repeatable), e.g. a custom DNS name')
    a = ap.parse_args()
    if not os.path.isfile(os.path.join(a.root, 'index.html')):
        sys.exit(f'{a.root} has no index.html — is the guide folder (or drive) there?')
    handler = make_handler(a.root, a.ollama, a.kiwix.rstrip('/'),
                           {h.lower().rstrip('.') for h in a.allow_host})
    srv = make_server(a.bind, a.port, handler)
    shown = f'[{a.bind}]' if ':' in a.bind else a.bind
    print(f'Serving {a.root} on http://{shown}:{a.port}  (Ollama → {a.ollama}'
          + (f', Kiwix → {a.kiwix} at /kiwix/' if a.kiwix else '') + ')', flush=True)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == '__main__':
    main()
