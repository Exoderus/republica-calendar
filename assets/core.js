/* Shared client helpers; no external dependencies. */
function safeHttps(v){try{const u=new URL(String(v||''));return u.protocol==='https:'&&!!u.hostname&&!u.username&&!u.password;}catch{return false;}}
function csvSafe(v){const s=String(v??'');return /^\s*[=+\-@\t\r]/.test(s)?"'"+s:s;}
function isOpenTask(t){return !['Gata','Anulată','Nu se aplică'].includes(t.stare);}
function splitIds(s){return String(s||'').split(',').map(x=>x.trim()).filter(Boolean);}
function blockers(t,all){return splitIds(t.dependsOn).filter(id=>!all.some(x=>x.id===id&&['Gata','Nu se aplică'].includes(x.stare)));}
function taskState(t,all){return isOpenTask(t)&&blockers(t,all).length?'Blocat':t.stare;}
function isPublishable(e){return e.status==='Confirmat'&&e.vizibil==='Public'&&e.aprobatPublicare==='DA'&&!!e.descrierePublic&&safeHttps(e.afis)&&(!splitIds(e.module).includes('bilete')||safeHttps(e.bilLink));}
function actualDate(s){if(!/^\d{4}-\d{2}-\d{2}$/.test(s||''))return false;const d=new Date(s+'T00:00:00Z');return !isNaN(d)&&d.toISOString().slice(0,10)===s;}
function actualTime(s){return /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(s||'');}
function eventInterval(e){let start=dayN(e.montajData||e.data)*1440+(minOf(e.montaj)??minOf(e.acces)??minOf(e.start)??0);const base=dayN(e.data)*1440,st=minOf(e.start)??0;let fin=minOf(e.demontaj)??minOf(e.sfarsit)??st+120;if(fin<=st)fin+=1440;return [start,base+fin];}
function timeLabel(n){n=((n%1440)+1440)%1440;return String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');}
function maxConcurrent(rows,start,end){const marks=[];rows.forEach(r=>{const a=r.start>start?r.start:start,b=r.end<end?r.end:end;if(a<b){marks.push([a,+r.cantitate]);marks.push([b,-r.cantitate]);}});marks.sort((a,b)=>a[0].localeCompare(b[0])||a[1]-b[1]);let current=0,max=0;marks.forEach(m=>{current+=m[1];max=Math.max(current,max);});return max;}
