from pathlib import Path
import base64, re
root=Path(__file__).resolve().parents[1]
p=root/'panel/index.html'
s=p.read_text(encoding='utf-8')
for scene in ['sunrise','day','dusk','night']:
    image=root/'design-assets'/f'sky-{scene}.webp'
    encoded=base64.b64encode(image.read_bytes()).decode()
    pattern=r'\.pixel-banner\[data-scene='+scene+r'\]\{--scene-art:url\(data:image/webp;base64,[A-Za-z0-9+/=]+\)\}'
    s,n=re.subn(pattern,'.pixel-banner[data-scene='+scene+']{--scene-art:url(data:image/webp;base64,'+encoded+')}',s)
    assert n==1,scene
p.write_text(s,encoding='utf-8')
