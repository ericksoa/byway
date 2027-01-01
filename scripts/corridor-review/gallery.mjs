export function gallery(rows, coverage) {
  const data = JSON.stringify(rows.filter((r) => r.file)).replaceAll('<', '\\u003c')
  const { start, end, samples, saved } = coverage.totals
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Byway · Corridor inspection</title><style>body{background:#0c191b;color:#f5f4e7;font:16px system-ui,sans-serif;margin:3vh auto;padding:0 2em;max-width:1024px}header,nav{display:flex;align-items:center;gap:14px;flex-wrap:wrap}h1{font:28px Georgia,serif}img{width:100%;border-radius:14px}header{justify-content:space-between}nav{margin-top:14px}input{flex:1;accent-color:#f6ae52}b,a{color:#f6ae52}button,select{padding:9px 18px;background:#f5ead6;color:#0c191b;border-radius:10px;border:0;font:inherit}small{color:#cad8d3}p{min-height:1em}</style>
<header><h1>Byway · Driver review</h1><span>${samples} samples · ${saved} views · ${((end - start) / 1000).toFixed(2)} km</span></header>
<img id="shot" alt="Simulated driver view">
<nav><button id="prev">←</button><input id="range" type="range" min="0" value="0" aria-label="View"><button id="next">→</button><select id="filter"><option value="">All views</option><option value="boards">Sign panels</option>${coverage.photos ? '<option value="photo">Photo candidates</option><option value="forward">Same direction</option>' : ''}</select></nav>
<h2 id="road"></h2><p id="details"></p><b id="flags"></b><p id="photo" hidden></p>${coverage.photos ? '<a href="review-queue.json">Review by kilometre</a> · <a href="photo-links.json">Photo links</a>' : ''}
<p><a href="coverage.json">Coverage</a> · <a href="issues.json">Inspection flags</a> · <a href="frames.json">Stations</a> ${coverage.motion.map((v) => '<a href="' + v.file + '">Motion at ' + v.start + ' m</a>').join(' · ')}</p><small>© OpenStreetMap contributors · OpenCities · USGS 3DEP and imagery · <a href="https://github.com/ericksoa/byway/blob/main/docs/field/peninsula.md">Photo and data credits</a> · Geometry flags identify candidates for inspection. Sign panels can be occluded.</small>
<script>
const rows=${data},el=id=>document.getElementById(id),range=el('range'),filter=el('filter')
for(const flag of new Set(rows.flatMap(r=>r.flags)))filter.add(new Option(flag,flag))
let views=rows
function view(i){
 range.max=views.length-1
 range.value=Math.max(0,Math.min(views.length-1,+i))
 const r=views[range.value]
 if(!r)return
 el('shot').src=r.file
 el('road').textContent=r.road+' · '+(r.at/1000).toFixed(3)+' km'
 el('details').textContent=r.lanes+' lanes · '+r.altitude+' m elevation · '+(r.pairedAtCamera?'Opposite way '+r.pairedAtCamera+' · ':'')+r.boards.map(b=>[b.type,b.exit,b.ref,b.dest].filter(Boolean).join(' ')).join(' / ')
 el('flags').textContent=r.flags.join(' · ')
 const panel=el('photo'),photo=r.photo
 panel.hidden=!photo
 panel.replaceChildren()
 if(photo){
   const link=document.createElement('a')
   link.href=photo.url
   link.target='_blank'
   link.rel='noopener noreferrer'
   link.textContent='Compare on Panoramax ↗'
   panel.append(link,' · '+(photo.opposite?'Opposite heading':'Same heading')+' · '+photo.offset+' m from sample · '+photo.date+' UTC · '+photo.author+' · '+photo.license)
 }
}
range.oninput=()=>view(range.value)
el('next').onclick=()=>view(+range.value+1)
el('prev').onclick=()=>view(+range.value-1)
filter.onchange=()=>{views=rows.filter(r=>!filter.value||(filter.value==='boards'?r.boards.length:filter.value==='photo'?r.photo:filter.value==='forward'?r.photo&&!r.photo.opposite:r.flags.includes(filter.value)));view(0)}
document.onkeydown=e=>{if(e.target===range||e.target===filter)return;if(e.key==='ArrowRight')view(+range.value+1);if(e.key==='ArrowLeft')view(+range.value-1)}
view(0)</script></html>`
}
