"""serve.py: /api/* only answers requests whose Host names this machine or the LAN
(DNS-rebinding guard). Starts the real server on a free port; no Ollama needed,
so a good Host gets 502 (upstream down) rather than 403.

    python3 -m unittest tests/test_serve.py
"""
import http.client, os, socket, subprocess, sys, time, unittest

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


def get(port, path, host_header, addr='127.0.0.1'):
    c = http.client.HTTPConnection(addr, port, timeout=5)
    c.request('GET', path, headers={'Host': host_header} if host_header is not None else {})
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
