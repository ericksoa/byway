"""Rebuild Byway's compact city index from the GeoNames CC BY 4.0 daily export."""
import io, json, re, sys, zipfile
from urllib.request import urlopen
from pathlib import Path
src = "https://download.geonames.org/export/dump/cities15000.zip"
data = Path(sys.argv[1]).read_bytes() if len(sys.argv)>1 else urlopen(src,timeout=90).read()
cities=[]
scripts = {"JP":r"[一-龯]", "KR":r"[가-힣]", "CN":r"[一-龯]", "TW":r"[一-龯]", "TH":r"[ก-๛]", "RU":r"[А-я]", "GR":r"[Α-ω]", "IL":r"[א-ת]", "UA":r"[А-яІі]", "IR":r"[ا-ی]"}
with zipfile.ZipFile(io.BytesIO(data)) as archive:
    for line in archive.open('cities15000.txt'):
        id_,name,_,aliases,lat,lon,_,kind,country,*tail = line.decode().rstrip().split('\t')
        if kind not in ("PPLC","PPLA","PPLA2","PPLA3","PPLA4","PPLA5","PPL","PPLG"): continue
        population=int(tail[5] or 0)
        names=aliases.split(',')
        if country=="MX" and 'Ciudad de México' in names: name='Ciudad de México'
        if country in scripts and not re.search(scripts[country],name):
            name=next((a for a in names if re.search(scripts[country],a) and len(a)<=28),name)
        cities.append([int(id_),name,round(float(lon),5),round(float(lat),5),population])
out=Path(__file__).resolve().parents[1]/'data'/'route-cities.json'
out.write_text('[\n'+',\n'.join(json.dumps(row,ensure_ascii=False,separators=(',',':')) for row in sorted(cities))+'\n]\n')
print(len(cities),'named places')
