"""Regenerate the judge-facing source ZIP; exclude all archives and screenshots."""
from pathlib import Path
import zipfile
root=Path(__file__).resolve().parents[1]
out=root/'web'/'xetlo-source.zip'
with zipfile.ZipFile(out,'w',zipfile.ZIP_DEFLATED,compresslevel=9) as z:
 for p in sorted(root.rglob('*')):
  if not p.is_file(): continue
  rel=p.relative_to(root)
  if any(part in {'node_modules','.git','screenshots','__pycache__'} for part in rel.parts) or p.suffix in {'.zip','.pyc'} or rel.name.startswith('.env') or rel.name.startswith('qa-'): continue
  if p.name.endswith(('.pem','.key')): raise RuntimeError('Key file excluded; inspect package')
  z.write(p,Path('xetlo')/rel)
print(out)
