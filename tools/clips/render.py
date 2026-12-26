"""Draws the clips in scenes.js and writes them into assets/media/ (mp4, poster, and the stills that share a scene).
    python3 tools/clips/render.py                     all clips (needs Chrome, ffmpeg)
    python3 tools/clips/render.py anim-boil-water     just that one
    python3 tools/clips/render.py --sheet DIR [name]  six frames of each into DIR, nothing in assets/ touched
"""
import http.server, os, shutil, subprocess, sys, tempfile, threading

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
MEDIA = os.path.join(ROOT, "assets", "media")
CHROME = os.environ.get("CHROME", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")
args = sys.argv[1:]
sheet = args[1] if args[:1] == ["--sheet"] else None
only = args[2:] if sheet else args
work, end, failed = tempfile.mkdtemp(), threading.Event(), []


def ff(*a):
    subprocess.run(["ffmpeg", "-v", "error", "-y", *a], check=True, stdin=subprocess.DEVNULL)


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a):
        super().__init__(*a, directory=ROOT)

    def do_POST(self):
        body = self.rfile.read(int(self.headers["Content-Length"]))
        kind, *rest = self.path.strip("/").split("/")
        try:
            if kind == "frame":
                d = os.path.join(work, rest[0]); os.makedirs(d, exist_ok=True)
                open(os.path.join(d, "%04d.jpg" % int(rest[1])), "wb").write(body)
            elif kind == "still":
                open(os.path.join(sheet or MEDIA, rest[0] + ".webp"), "wb").write(body)
            elif kind == "done":
                src = os.path.join(work, rest[0], "%04d.jpg")
                if sheet:
                    ff("-i", src, "-vf", "scale=640:-2,tile=2x3:padding=4", "-frames:v", "1", os.path.join(sheet, rest[0] + ".png"))
                else:
                    out = os.path.join(MEDIA, rest[0] + ".mp4")
                    ff("-framerate", "30", "-i", src, "-vf", "scale=out_range=tv:out_color_matrix=bt709,format=yuv420p", "-c:v", "libx264", "-preset", "slow", "-crf", "25",
                       "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-movflags", "+faststart", out)
                    print(rest[0], os.path.getsize(out) // 1024, "KB", flush=True)
            elif kind == "fail":
                failed.append(body.decode()); end.set()
            elif kind == "end":
                end.set()
        except Exception as e:                       # stop rather than leave half a set
            failed.append(repr(e)); end.set()
        self.send_response(200); self.send_header("Content-Length", "0"); self.end_headers()

    def log_message(self, *a):
        pass


server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
threading.Thread(target=server.serve_forever, daemon=True).start()
url = "http://127.0.0.1:%d/tools/clips/clips.html?go=1&only=%s%s" % (server.server_port, ",".join(only), "&sheet=6" if sheet else "")
chrome = subprocess.Popen([CHROME, "--headless=new", "--user-data-dir=" + os.path.join(work, "chrome"), "--no-first-run", url], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
ok = end.wait(1500)
chrome.terminate(); chrome.wait()
shutil.rmtree(work, ignore_errors=True)
if failed or not ok:
    sys.exit("Failed: " + (failed[0] if failed else "timed out"))
