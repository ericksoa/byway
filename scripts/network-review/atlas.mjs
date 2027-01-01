// Review offline with relative paths and escaped map data.
// Each marker addresses an actual frame, and each line a physical way section.
export function atlas(graph, summary, photos) {
  const rows = graph.edges
    .map((e) => ({
      name: e.name,
      way: e.way,
      coords: e.coordinates,
      kind: e.highway,
      length: Math.round(e.length),
      shots: photos.get(e.key) || [],
    }))
    .sort(
      (a, b) =>
        (a.shots[0]?.drive ?? Infinity) - (b.shots[0]?.drive ?? Infinity) ||
        (a.shots[0]?.at ?? Infinity) - (b.shots[0]?.at ?? Infinity),
    )
  const clips = (summary.motion || [])
    .filter((v) => /^motion-\d+\.mp4$/.test(v.file))
    .map((v) => `<a href="${v.file}">Drive ${+v.drive} · ${Math.round(v.start)} m</a>`)
    .join(' &nbsp; ')
  const data = JSON.stringify(rows).replaceAll('<', '\\u003c')
  return `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Byway · ${summary.area} road review</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#111e23;color:#f6f0dc;font:16px system-ui,sans-serif}
header,footer{padding:18px 3vw;display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}
main{padding:0 3vw;display:grid;grid-template-columns:2fr 3fr;gap:22px}
h1{margin:0;font:normal 31px Georgia,serif;text-transform:capitalize}
b,a{color:#f7b35c}small,footer{color:#b3c8c6;font-size:14px}
svg,img{display:block;width:100%;border-radius:12px}
svg{background:#f8f2df;max-height:75vh}
path{fill:none;stroke:#377977;stroke-width:3.5;cursor:pointer}
path.missing{stroke:#ca5d3d;stroke-dasharray:4 2}
path:hover,path.active{stroke:#af3324;stroke-width:8;stroke-dasharray:none}
circle{fill:#ffad42;stroke-width:3;stroke:#472a1a;pointer-events:none}
img{aspect-ratio:16/9;object-fit:contain;background:#0a1215}
nav{display:flex;align-items:center;gap:9px;margin:15px 0;flex-wrap:wrap}
select,button{padding:8px 14px;background:#f7edd9;border:0;border-radius:8px;font:inherit;max-width:100%;cursor:pointer}
button{background:#e9ae62;color:#14232a}
select{min-width:150px;max-width:60%;flex:1}
h2{font:normal 27px Georgia,serif;margin:13px 0}
@media(max-width:750px){main{grid-template-columns:1fr}svg{max-height:40vh}}
</style><header><h1>Byway · ${summary.area.replaceAll('-', ' ')}</h1>
<div><b>${summary.rendered.km.toFixed(2)} km</b> sampled · ${summary.rendered.count} of ${summary.eligible.count} sections · ${summary.shots} views</div></header>
${summary.options?.serviceAudit ? '<header>Simulator QA only · unnamed service roads · public access unconfirmed</header>' : ''}
<main><div><svg id="map" aria-label="Road sections"></svg>
<p><small>Select a road or use ← and → to browse. Dashes indicate missing coverage.</small></p></div>
<div><img id="view" alt="Sampled driver view">
<nav><button id="prev" aria-label="Previous view">←</button><select aria-label="Road section" id="roads"></select><button id="next" aria-label="Next view">→</button><span id="index"></span></nav>
<h2 id="name"></h2><small id="detail"></small>
${clips ? `<p>Motion clips &nbsp; ${clips}</p>` : ''}</div></main>
<footer><span>Geographic sampling · one pass per centerline · ${new Date(summary.source.timestamp_osm_base).toISOString().slice(0, 10)} · <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a></span>
<span><a href="coverage.json">Coverage</a> · <a href="missing.json">Missing sections</a> · <a href="excluded.json">Exclusions</a></span></footer><script>
const rows=${data}, el=id=>document.getElementById(id), map=el('map')
const points=rows.flatMap(r=>r.coords)
const min=Math.min(...points.map(p=>p[0])),topY=Math.max(...points.map(p=>p[1]))
const scale=Math.cos(topY*Math.PI/180)
const xy=([x,y])=>[(x-min)*111195*scale,(topY-y)*111195]
const w=Math.max(...points.map(p=>xy(p)[0])),h=Math.max(...points.map(p=>xy(p)[1]))
const length=Math.max(w,h,1),m=length*.03
map.setAttribute('viewBox',[-m,-m,w+2*m,h+2*m].join(' '))
const add=tag=>map.appendChild(document.createElementNS(map.namespaceURI,tag))
const nav=[]
for(const [i,r]of rows.entries()){
 r.path=add('path')
 r.path.setAttribute('d','M'+r.coords.map(xy).join('L'))
 r.path.style.strokeWidth=length/370
 if(!r.shots.length)r.path.classList.add('missing')
 r.start=nav.length
 for(const shot of r.shots)nav.push({i,shot})
 if(!r.shots.length)nav.push({i})
 r.path.onclick=()=>show(r.start)
}
for(const i of rows.map((_,i)=>i).sort((a,b)=>rows[a].name.localeCompare(rows[b].name))){
 const r=rows[i];el('roads').add(new Option(r.name+' · '+r.length+' m',i))
}
const dot=add('circle')
dot.setAttribute('r',length/95)
let current=0,last
function show(n){
 current=(n+nav.length)%nav.length
 const {i,shot}=nav[current],r=rows[i]
 if(last){last.classList.remove('active');last.style.strokeWidth=length/370}
 last=r.path;last.classList.add('active');last.style.strokeWidth=length/160
 map.insertBefore(last,dot)
 el('roads').value=i;el('name').textContent=r.name
 el('index').textContent=(current+1)+' / '+nav.length
 el('detail').textContent='OSM way '+r.way+' · '+r.kind+' · '+r.length+' m · '+(shot?'Drive '+shot.drive+' at '+Math.round(shot.at)+' m':'Missing')
 dot.style.display=shot?'':'none'
 if(shot){el('view').src=shot.file;const [x,y]=xy(shot.point);dot.setAttribute('cx',x);dot.setAttribute('cy',y)}
 else el('view').removeAttribute('src')
}
el('roads').onchange=e=>show(rows[e.target.value].start)
el('prev').onclick=()=>show(current-1);el('next').onclick=()=>show(current+1)
document.onkeydown=e=>{if(e.target===el('roads'))return;if(e.key==='ArrowRight')show(current+1);if(e.key==='ArrowLeft')show(current-1)}
if(nav.length)show(rows.find(r=>r.shots[0]?.drive===0)?.start??nav.findIndex(n=>n.shot))
</script></html>`
}
