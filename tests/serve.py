#!/usr/bin/env python3
"""Serve the site the way the host sg does: in a subfolder, under the same strict policy, published files only.
Usage: python3 tests/serve.py [port]   then open http://localhost:<port>/arena/"""
import http.server, os, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PUBLIC = ('index.html', 'css/', 'js/', 'vendor/')
POLICY = ("default-src 'none'; script-src 'self'; worker-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; "
          "media-src 'self' data: blob:; connect-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'")
class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k): super().__init__(*a, directory=ROOT, **k)
    def send_head(self):
        path = self.path.split('?')[0].split('#')[0]
        if not path.startswith('/arena/'): self.send_error(404); return None
        rest = path[len('/arena/'):] or 'index.html'
        if '..' in rest or not rest.startswith(PUBLIC): self.send_error(404); return None
        self.path = '/' + rest; return super().send_head()
    def end_headers(self):
        self.send_header('Content-Security-Policy', POLICY); self.send_header('X-Content-Type-Options', 'nosniff'); self.send_header('Cache-Control', 'no-cache'); super().end_headers()
    def log_message(self, fmt, *a):
        if len(a) > 1 and str(a[1]).startswith(('4', '5')): super().log_message(fmt, *a)
if __name__ == '__main__':
    http.server.ThreadingHTTPServer(('0.0.0.0', int(sys.argv[1]) if len(sys.argv) > 1 else 8812), Handler).serve_forever()
