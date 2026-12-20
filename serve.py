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

For Kiwix, start kiwix-serve with --urlRootLocation=/kiwix so its links line
up with the /kiwix/ prefix used here.

Zero dependencies — Python 3 standard library only.
"""
import argparse, http.client, http.server, os, sys, urllib.parse

OLLAMA_ALLOWED = {('GET', '/api/tags'), ('GET', '/api/version'),
                  ('POST', '/api/chat'), ('POST', '/api/embed')}
HOP_HEADERS = {'connection', 'keep-alive', 'transfer-encoding', 'upgrade',
               'proxy-connection', 'te', 'trailer', 'host', 'content-length'}


def make_handler(root, ollama, kiwix):
    class Handler(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *a, **kw):
            super().__init__(*a, directory=root, **kw)

        def log_message(self, fmt, *args):  # quieter: only errors
            if args and str(args[1])[:1] in '45':
                super().log_message(fmt, *args)

        def _route(self):
            path = urllib.parse.urlsplit(self.path).path
            if path.startswith('/api/'):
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


def main():
    here = os.path.dirname(os.path.abspath(__file__))
    ap = argparse.ArgumentParser(description=__doc__.split('\n\n')[0])
    ap.add_argument('--port', type=int, default=8080)
    ap.add_argument('--bind', default='127.0.0.1',
                    help='address to listen on (default 127.0.0.1; use 0.0.0.0 for your LAN)')
    ap.add_argument('--root', default=here, help='guide folder to serve (default: this folder)')
    ap.add_argument('--ollama', default='http://127.0.0.1:11434')
    ap.add_argument('--kiwix', default='', help='kiwix-serve base URL to expose at /kiwix/')
    a = ap.parse_args()
    if not os.path.isfile(os.path.join(a.root, 'index.html')):
        sys.exit(f'{a.root} has no index.html — is the guide folder (or drive) there?')
    srv = http.server.ThreadingHTTPServer((a.bind, a.port), make_handler(a.root, a.ollama, a.kiwix.rstrip('/')))
    print(f'Serving {a.root} on http://{a.bind}:{a.port}  (Ollama → {a.ollama}'
          + (f', Kiwix → {a.kiwix} at /kiwix/' if a.kiwix else '') + ')', flush=True)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == '__main__':
    main()
