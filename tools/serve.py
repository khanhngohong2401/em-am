"""Local preview server for the Em Am site.

Same as `python -m http.server`, but every response says "do not cache", so the browser always
shows the newest files after an edit (plain http.server lets the browser reuse old copies).

    python tools/serve.py            # serves the em-am-site folder at http://127.0.0.1:5173
    python tools/serve.py 8000       # another port
"""
import functools
import http.server
import os
import sys


class NoCacheHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, must-revalidate')
        self.send_header('Expires', '0')
        super().end_headers()


def main():
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 5173
    site = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    handler = functools.partial(NoCacheHandler, directory=site)
    with http.server.ThreadingHTTPServer(('127.0.0.1', port), handler) as httpd:
        print(f'Em Am preview: http://127.0.0.1:{port}  (Ctrl+C to stop)')
        httpd.serve_forever()


if __name__ == '__main__':
    main()
