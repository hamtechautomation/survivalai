"""serve.py: /api/* only answers requests whose Host names this machine or the LAN
(DNS-rebinding guard). Starts the real server on a free port; no Ollama needed,
so a good Host gets 502 (upstream down) rather than 403.

    python3 -m unittest tests/test_serve.py
"""
import http.client, ipaddress, os, socket, subprocess, sys, time, unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
import serve  # noqa: E402


def free_port(family=socket.AF_INET, host='127.0.0.1'):
    with socket.socket(family, socket.SOCK_STREAM) as s:
        s.bind((host, 0))
        return s.getsockname()[1]


def start(bind, port):
    # Ollama "upstream" is a closed local port, so forwarded calls fail fast with 502.
    dead = free_port()
    p = subprocess.Popen([sys.executable, os.path.join(ROOT, 'serve.py'), '--bind', bind,
                          '--port', str(port), '--root', ROOT, '--ollama', f'http://127.0.0.1:{dead}'],
                         stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    host = bind if bind not in ('::', '0.0.0.0') else '127.0.0.1'
    for _ in range(50):
        try:
            socket.create_connection((host, port), timeout=0.2).close()
            return p
        except OSError:
            time.sleep(0.1)
    p.kill()
    raise RuntimeError('serve.py did not start: ' + p.stdout.read().decode())


def get(port, path, host_header, addr='127.0.0.1', method='GET', headers=None, body=None):
    c = http.client.HTTPConnection(addr, port, timeout=5)
    h = dict(headers or {})
    if host_header is None:                      # no Host header at all
        c.putrequest(method, path, skip_host=True, skip_accept_encoding=True)
        for k, v in h.items():
            c.putheader(k, v)
        c.endheaders(body)
    else:
        h['Host'] = host_header
        c.request(method, path, body=body, headers=h)
    r = c.getresponse()
    r.read()
    c.close()
    return r.status


class HostRules(unittest.TestCase):
    def test_allowed(self):
        for h in ('localhost', 'localhost:8080', '127.0.0.1:8080', '[::1]:8080', '192.168.1.20:8080',
                  '10.1.2.3', '172.16.0.9', '[fe80::1]', '100.100.1.1', 'my-mac.local:8080',
                  'raspberrypi:8080', 'box.tail1234.ts.net', 'nas.home.arpa', socket.gethostname()):
            self.assertTrue(serve.host_allowed(h), h)

    def test_rejected(self):
        for h in ('', 'evil.example.com', 'evil.example.com:8080', '8.8.8.8', '[2606:4700::1111]:80',
                  'localhost.evil.com', 'ts.net.evil.com', '172.32.0.1', '0.0.0.0:8080'):
            self.assertFalse(serve.host_allowed(h), h)

    def test_client_must_be_local_or_tailnet(self):
        good = {'Host': 'localhost:8080'}
        for ip in ('127.0.0.1', '::1', '192.168.1.20', '10.0.0.5', '172.31.2.2', '169.254.1.1',
                   'fe80::1%en0', 'fd7a:115c:a1e0::1', '100.101.1.2', '::ffff:192.168.1.20'):
            self.assertIsNone(serve.api_refusal(ip, good, own_v6=frozenset()), ip)
        for ip in ('8.8.8.8', '81.2.69.160', '2a00:1450:4009::200e', '::ffff:8.8.8.8', '172.32.0.1',
                   '100.128.0.1', '0.0.0.0'):
            self.assertIn('own network', serve.api_refusal(ip, good, own_v6=frozenset()), ip)

    def test_origin_rules(self):
        ok = lambda o, h='localhost:8080': serve.origin_allowed(o, h)
        self.assertTrue(ok(None))
        self.assertTrue(ok('http://localhost:8080'))
        self.assertTrue(ok('http://[::1]:8080', '[::1]:8080'))
        self.assertTrue(ok('http://pi.local', 'pi.local'))
        self.assertTrue(ok('http://pi.local:8080', 'pi.local:8080'))
        self.assertFalse(ok('http://evil.example.com'))
        self.assertFalse(ok('null'))
        self.assertFalse(ok('http://192.168.1.50', '192.168.1.10:8080'))   # another LAN device's page
        self.assertFalse(ok('http://pi.local', 'localhost:8080'))
        # tailscale serve keeps the Host header and terminates https on 443: only the port differs
        self.assertTrue(ok('https://box.tail1234.ts.net', 'box.tail1234.ts.net'))
        self.assertTrue(ok('https://box.tail1234.ts.net', 'box.tail1234.ts.net:8080'))
        # a Funnel page on someone else's tailnet, visited by the owner, posting to localhost
        self.assertFalse(ok('https://attacker.tail9999.ts.net', 'localhost:8080'))
        self.assertFalse(ok('https://attacker.tail9999.ts.net', 'box.tail1234.ts.net'))
        self.assertFalse(ok('https://evil.example.com', 'evil.example.com'))  # not an allowed host

    def test_same_v6_64_as_this_machine(self):
        mine = frozenset({ipaddress.ip_network('2a02:c7c:1234:5600::/64')})
        good = {'Host': 'pi.local:8080'}
        self.assertIsNone(serve.api_refusal('2a02:c7c:1234:5600:1c2b:3d4e:5f60:7a8b', good, own_v6=mine))
        self.assertIsNotNone(serve.api_refusal('2a02:c7c:1234:5601::5', good, own_v6=mine))   # next /64
        self.assertIsNotNone(serve.api_refusal('2a00:1450:4009::200e', good, own_v6=mine))
        self.assertIsNotNone(serve.api_refusal('2a02:c7c:1234:5600::5', good, own_v6=frozenset()))
        self.assertTrue(all(n.prefixlen == 64 and n.is_global for n in serve.own_v6_nets()))
        self.assertIs(serve.own_v6_nets(), serve.own_v6_nets())

    def test_own_hostnames_worked_out_once(self):
        self.assertIs(serve.own_hostnames(), serve.own_hostnames())

    def test_allow_host_flag(self):
        self.assertFalse(serve.host_allowed('bunker.example.org'))
        self.assertTrue(serve.host_allowed('bunker.example.org:8080', {'bunker.example.org'}))


class LiveServer(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.port = free_port()
        cls.proc = start('127.0.0.1', cls.port)

    @classmethod
    def tearDownClass(cls):
        cls.proc.terminate()
        cls.proc.wait(5)
        cls.proc.stdout.close()

    def test_bad_host_gets_403_on_api(self):
        self.assertEqual(get(self.port, '/api/tags', 'evil.example.com'), 403)
        self.assertEqual(get(self.port, '/api/tags', f'attacker.test:{self.port}'), 403)

    def test_good_host_reaches_the_proxy(self):
        for h in (f'localhost:{self.port}', f'127.0.0.1:{self.port}', f'192.168.1.5:{self.port}',
                  'phone-box.tail1234.ts.net'):
            # 502: passed the Host check, then found no Ollama on the dead upstream port
            self.assertEqual(get(self.port, '/api/tags', h), 502, h)

    def test_absent_host_refused(self):
        self.assertEqual(get(self.port, '/api/tags', None), 403)

    def test_post_chat_passes_the_checks(self):
        body = b'{"model":"x","messages":[]}'
        hdrs = {'Content-Type': 'application/json', 'Origin': f'http://localhost:{self.port}'}
        # 502: allowed through, then no Ollama behind it
        self.assertEqual(get(self.port, '/api/chat', f'localhost:{self.port}', method='POST', headers=hdrs, body=body), 502)

    def test_foreign_origin_refused(self):
        body = b'{}'
        for origin in ('http://evil.example.com', 'null', 'https://attacker.tail9999.ts.net', 'http://192.168.1.50'):
            self.assertEqual(get(self.port, '/api/chat', f'localhost:{self.port}', method='POST',
                                 headers={'Origin': origin, 'Content-Type': 'text/plain'}, body=body), 403, origin)

    def test_x_forwarded_host_ignored(self):
        self.assertEqual(get(self.port, '/api/tags', 'evil.example.com',
                             headers={'X-Forwarded-Host': f'localhost:{self.port}'}), 403)
        self.assertEqual(get(self.port, '/api/tags', f'localhost:{self.port}',
                             headers={'X-Forwarded-Host': 'evil.example.com'}), 502)

    def test_unlisted_api_still_403(self):
        self.assertEqual(get(self.port, '/api/pull', f'localhost:{self.port}'), 403)

    def test_guide_pages_not_host_checked(self):
        self.assertEqual(get(self.port, '/index.html', f'localhost:{self.port}'), 200)


@unittest.skipUnless(socket.has_ipv6, 'no IPv6')
class DualStack(unittest.TestCase):
    def test_bind_all_takes_ipv4_and_ipv6(self):
        try:
            port = free_port(socket.AF_INET6, '::1')
        except OSError:
            self.skipTest('IPv6 loopback unavailable')
        p = start('::', port)
        try:
            self.assertEqual(get(port, '/index.html', 'localhost', '127.0.0.1'), 200)
            self.assertEqual(get(port, '/index.html', 'localhost', '::1'), 200)
        finally:
            p.terminate()
            p.wait(5)
            p.stdout.close()


if __name__ == '__main__':
    unittest.main()
