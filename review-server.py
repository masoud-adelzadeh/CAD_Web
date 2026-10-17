import re,hashlib,base64
from pathlib import Path
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from functools import partial
html=Path('deploy/v2/index.html').read_bytes()
script=re.findall(rb'<script type="module">(.*?)</script>',html,re.S)
assert len(script)==1
script_hash=base64.b64encode(hashlib.sha256(script[0]).digest()).decode()
class Handler(SimpleHTTPRequestHandler):
 def end_headers(self):
  self.send_header('Content-Security-Policy',"default-src 'none'; script-src 'sha256-"+script_hash+"'; script-src-attr 'none'; style-src 'unsafe-inline'; img-src data: blob:; font-src 'none'; connect-src 'none'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'")
  super().end_headers()
 def do_GET(self):
  if self.path=='/favicon.ico':
   self.send_response(204);self.end_headers();return
  super().do_GET()
ThreadingHTTPServer(('127.0.0.1',18943),partial(Handler,directory='deploy/v2')).serve_forever()
