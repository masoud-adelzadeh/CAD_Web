"""Package the Vite production output as a single static HTML entry point."""
from pathlib import Path
import re,hashlib,json
root=Path(__file__).resolve().parent
html=(root/'dist/index.html').read_text()
pattern=r'<script\b(?P<attrs>[^>]*)src="(?P<src>/v2/assets/[^"?]+\.js)"(?P<tail>[^>]*)></script>'
matches=list(re.finditer(pattern,html));assert len(matches)==1
m=matches[0];asset=root/'dist'/m['src'].removeprefix('/v2/')
js=asset.read_text();assert not re.search(r'\bimport\s*\(',js),'Dynamic chunks require explicit staging'
html=html[:m.start()]+'<script type="module">'+js.replace('</script','<\\/script')+'</script>'+html[m.end():]
assert not re.search(r'<(?:script|link)\b[^>]*(?:src|href)="/v2/assets/',html)
out=root/'deploy/v2';out.mkdir(parents=True,exist_ok=True);(out/'index.html').write_text(html)
raw=(out/'index.html').read_bytes();rid='v2-'+hashlib.sha256(raw).hexdigest()[:12]
(root/'deploy/release-id').write_text(rid+'\n');print(rid,len(raw))
