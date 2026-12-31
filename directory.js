'use strict';

// Read the public register as data. Never import its scripts, HTML or styles.
const source = 'https://naveenkumar-dse.github.io/dse-doctoral-alumni/';
const maxBytes = 6 * 1024 * 1024;
const maxRecords = 10000;
function publicLink(item) {
  if (typeof item !== 'string' || /[\x00-\x1f\\]/.test(item)) return '';
  if (/^#[\w-]/.test(item)) return item;
  if (!/^https?:\/\//i.test(item)) return '';
  try {
    const url = new URL(item);
    if (url.username || url.password) return '';
    return url.href;
  } catch { return ''; }
}
function normalise(key, value) {
  if (key === '__proto__' || key === 'constructor' || key === 'prototype') throw new Error('Unexpected record key');
  if (typeof value !== 'string') return value;
  if (value.length > 30000 || /[<>\u0000]/.test(value)) throw new Error('Unexpected record format');
  if (/^(?:portraits|mphil\/portraits|cv)\//.test(value)) {
    const asset = new URL(value, source);
    if (!asset.href.startsWith(source) || !/\.(?:png|jpe?g|webp|pdf)$/i.test(asset.pathname)) return '';
    return asset.href;
  }
  if (/^\s*(?:javascript|data|vbscript|file|blob)\s*:/i.test(value)) return '';
  return value;
}
function extract(rows, key) {
  const prefix = 'const ' + key + '=';
  const matches = rows.filter(line => line.startsWith(prefix));
  if (matches.length !== 1 || !matches[0].endsWith(';')) throw new Error('Unexpected data format');
  const value = JSON.parse(matches[0].slice(prefix.length, -1), normalise);
  const list = key === 'register' ? value.people : value;
  if (!Array.isArray(list) || !list.length || list.length > maxRecords) throw new Error('Missing directory');
  const seen = new Set();
  for (const item of list) {
    if (!item || typeof item.name !== 'string' || !item.name.trim()) throw new Error('Missing name');
    const id = key === 'students' ? item.id : item.slug;
    if (typeof id !== 'string' || !/^[\w-]{1,160}$/.test(id) || seen.has(id)) throw new Error('Invalid or repeated profile');
    seen.add(id);
    if (item.id != null && !/^[\w-]{1,160}$/.test(item.id)) throw new Error('Invalid identifier');
    for (const field of ['photo','eventPhoto']) {
      if (item[field] && !publicLink(item[field]).startsWith('https://')) delete item[field];
    }
    if (item.photoBackup && !publicLink(item.photoBackup[0]).startsWith('https://')) delete item.photoBackup;
    if (item.email && !/^[^\s<>?&\r\n]+@[^\s<>?&\r\n]+$/.test(item.email)) delete item.email;
  }
  return value;
}
// A notice is optional. Never treat it as a graduate record.
function noticeList(lines) {
  const rows = lines.filter(line => line.startsWith('const vivaNotices='));
  if (rows.length !== 1 || !rows[0].endsWith(';')) return [];
  try {
    const items = JSON.parse(rows[0].slice('const vivaNotices='.length, -1), normalise);
    return Array.isArray(items) && items.length <= maxRecords ? items : [];
  } catch { return []; }
}
function departmentPDF(url) {
  return typeof url === 'string' && /^https?:\/\/econdse\.org\/wp-content\/uploads\/(?:\d{4}\/\d{2}\/)?[a-z0-9][\w.()%-]*\.pdf$/i.test(url);
}
function universityPDF(url) {
  return typeof url === 'string' && /^https:\/\/duls\.du\.ac\.in\/(?:duls\/sites\/default\/files|oldcrl\/Doc\.Bib)\/[\w.()&%/-]+\.pdf(?:#page=[1-9]\d*)?$/i.test(url) && !url.includes('..');
}
async function loadRecords() {
  const response = await fetch(source, {
    redirect: 'error', credentials: 'omit', referrerPolicy: 'no-referrer',
    cache: 'no-cache', signal: window.AbortSignal?.timeout?.(16000)
  });
  if (!response.ok || !response.headers.get('Content-Type')?.includes('text/html')) throw new Error('Source unavailable');
  const stream = response.body.getReader();
  let text = '', bytes = 0;
  const decode = new TextDecoder('utf-8', {fatal:true});
  for (;;) {
    const {done, value} = await stream.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > maxBytes) {
      await stream.cancel();
      throw new Error('Unexpected response size');
    }
    text += decode.decode(value, {stream:true});
  }
  text += decode.decode();
  const lines = text.split('\n').map(x => x.trim());
  const records = {
    data: extract(lines, 'data'),
    register: extract(lines, 'register'),
    students: extract(lines, 'students'),
    notices: noticeList(lines)
  };
  const update = text.match(/Last updated <time datetime="(\d{4}-\d{2}-\d{2})">/);
  if (update && Number.isFinite(Date.parse(update[1]))) {
    const el = document.querySelector('footer time');
    el.dateTime = update[1];
    el.textContent = 'Last updated ' + new Date(update[1]).toLocaleDateString('en-GB', {
      day:'numeric', month:'long', year:'numeric', timeZone:'UTC'
    });
  }
  return records;
}
async function startDirectory() {
  const main = document.getElementById('main');
  try {
    const records = await loadRecords();
    initialise(records);
    main.removeAttribute('aria-busy');
  } catch {
    const fallback = document.getElementById('recovery');
    main.replaceChildren(fallback.content.cloneNode(true));
    main.removeAttribute('aria-busy');
    main.querySelector('a').addEventListener('click', event => {
      event.preventDefault();
      location.reload();
    });
  }
}
startDirectory();
function initialise({data, register, students: mphilRecords, notices}) {
document.addEventListener('error', e => {
  const image = e.target;
  if (!(image instanceof HTMLImageElement)) return;
  switch (image.dataset.fallback) {
    case 'initials': portraitUnavailable(image); break;
    case 'gallery':
      image.hidden = true;
      if (image.nextElementSibling) image.nextElementSibling.hidden = false;
      break;
    case 'founder': image.parentElement?.remove(); break;
    case 'figure':
      image.closest('figure')?.setAttribute('hidden', '');
      image.closest('.fr-intro')?.classList.add('fr-noimage');
      break;
  }
}, true);

const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const plain=s=>String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f.’'‐–-]/g,'').replace(/\s+/g,' ').trim();
const join=arr=>arr.filter(Boolean).map(esc).join(' · ');
const menu={graduates:'Directory',decades:'Decades',careers:'Careers',institutions:'Institutions',international:'International',faculty:'Faculty',mphil:'MPhil'};
const decades=[1950,1960,1970,1980,1990,2000,2010,2020];
const cohort=y=>data.filter(d=>d.decade===y);
const period=y=>y===2020?'Recent':y+'s';
const path=d=>'#alumni/'+d.slug;
const abc=(a,b)=>a.name.localeCompare(b.name);
// A static release can outlive a CV. Retain the citation after the link expires.
function expireCVs(records,day){
 for(const d of records){
  for(const ref of d.sources)if(ref[3]&&ref[3]<day)ref[1]='';
  if(d.thesisSource&&!d.sources[d.thesisSource-1][1]&&d.librarySource)d.thesisSource=d.librarySource;
  for(const k of ['personal','profile'])if(d[k]?.[2]&&d[k][2]<day)delete d[k];
  if(d.cvUntil&&d.cvUntil<day)delete d.cv;
 }
}
expireCVs(data,new Date().toISOString().slice(0,10));
const external=(url,txt,cl='')=>!publicLink(url)?esc(txt):'<a class="'+cl+'" target="_blank" rel="noopener noreferrer" href="'+esc(publicLink(url))+'">'+esc(txt)+'</a>';
// Keep the register names as stable sort, filter and link keys.
const nameStyle=n=>n.replace(/\b([A-Z])(?=\s|$)/g,'$1.');
const graduateName=d=>nameStyle(d.name);
// Break long card names at the space nearest the middle. Keep the full name searchable.
function cardName(name){
 if(name.length<15)return esc(name);
 const middle=(name.length-1)/2;
 let cut=0;
 for(let i=name.indexOf(' ');i>0;i=name.indexOf(' ',i+1)){
  if(name[i-1]==='.'&&name[i+2]==='.')continue; // Keep adjacent initials together.
  if(Math.abs(i-middle)<Math.abs(cut-middle))cut=i;
 }
 if(!cut)return esc(name);
 const first=name.slice(0,cut),last=name.slice(cut+1);
 const width=Math.max(first.length,last.length);
 const size=width>=18?' extra-wide':width>=14?' wide':width>=12?' medium':'';
 return '<span class="name-lines'+size+'"><span>'+esc(first)+'</span> <span>'+esc(last)+'</span></span>';
}
// Name citations are separate controls from the link that opens the profile.
function recordName(p){
 const note=p.recordName?'<span>'+esc(p.recordLabel||'DU records')+' · '+esc(p.recordName)+'</span>':'';
 const refs=Array.isArray(p.nameSources)?p.nameSources:[];
 const links=refs.filter(pair=>Array.isArray(pair)&&typeof pair[0]==='string'&&pair[0].trim()&&publicLink(pair[1]).startsWith('https://'))
  .map(([label,url])=>external(url,label+' ↗')).join('');
 const sources=links?'<span class="name-evidence" role="group" aria-label="Name sources for '+esc(p.name)+'">'+links+'</span>':'';
 return note||links?'<div class="degree-name">'+note+sources+'</div>':'';
}
const institutionPage=p=>p.linkStaff&&p.staffPage||p.home;
const advisorName=n=>n==='V. K. R. V. Rao'?'Prof. V.K.R.V. Rao':nameStyle(n);
const frameFor={r51:'lahiri',r67:'mundle','h1960-30':'chopra',r46:'khatiwada',d23366:'chaudhary',r85:'ramaswamy',d26009:'sagar',d22507:'vineeta',r54:'madhur',r42:'kapila'};
function portraitUnavailable(img){
 const backup=img.dataset.backup;
 if(!backup){img.remove();return}
 const link=img.closest('a.photolink');
 if(link && publicLink(img.dataset.credit))link.href=publicLink(img.dataset.credit);
 delete img.dataset.backup;
 img.src=backup;
}
const portrait=(d,large=false)=>{
 const a=d.name.replace(/[(),]/g,'').split(/\s+/),letters=a[0][0]+(a.length>1?a.at(-1)[0]:'');
 let frame='';
 if(d.frame){
  const [w,x,y,side]=d.frame;
  const offset=v=>(50-v/side*100).toFixed(4)+'%';
  frame=`class="fr-archive" style="width:${(100*w/side).toFixed(4)}%;left:${offset(x)};top:${offset(y)}" `;
 }
 const backup=d.photoBackup?' data-backup="'+esc(d.photoBackup[0])+'" data-credit="'+esc(publicLink(d.photoBackup[1]))+'"':'';
 return '<span class="face t'+d.name.charCodeAt(0)%4+(d.photo&&frameFor[d.id]?' '+frameFor[d.id]:'')+'" aria-hidden="true">'+esc(letters.toUpperCase())+(d.photo?'<img '+frame+'alt="" '+(large?'':'loading="lazy" decoding="async" ')+'referrerpolicy="no-referrer" src="'+esc(d.photo)+'"'+backup+' data-fallback="initials">':'')+'</span>'
};
const magnify='<svg viewBox="0 0 24 24" width="21" height="21" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="10" cy="10" r="6.8"/><path d="M15 15l6 6"/></svg>';
const sliders='<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M2 7h5m5 0h10M2 17h10m5 0h5"/><circle cx="9.5" cy="7" r="2.5"/><circle cx="14.5" cy="17" r="2.5"/></svg>';
const institutionLink=(label,url)=>url?external(url,label+' ↗','orglink'):esc(label);
const workEmail=(email,office=false)=>email?'<span class="work-contact">'+(office?'<span class="contact-label">Office email</span> ':'')+'<a class="work-email" href="mailto:'+esc(email)+'">'+esc(email).replace('@','<wbr>@')+'</a></span>':'';
function shortInstitution(p,org,directory){
 const outside=p.academicSite||p.staffPage||p.professionalPage;
 const label=p.academicSite?'Academic website':p.staffPage?(p.staffPage.includes('#:~:text=')?'Institutional directory':'Institutional profile'):p.professionalPage?(/linkedin\.com\//.test(outside)?'LinkedIn profile':'Professional profile'):'DSE directory profile';
 const target=outside?' target="_blank" rel="noopener noreferrer"':' data-directory="true"';
 const title=label+' · '+p.name;
 return '<a class="orglink card-institution" href="'+esc(publicLink(outside||directory))+'" title="'+esc(title)+'" aria-label="'+esc((p.short||org)+' · '+title)+'"'+target+'>'+esc(p.short||org)+' <span aria-hidden="true">'+(outside?'↗':'→')+'</span></a>'
}
const placeLine=p=>p.workplace?'<small class="workplace">'+esc(p.workplace)+'</small>':'';
function publicContact(p){
 if(p.deceased)return '';
 if(p.email)return workEmail(p.email,p.office);
 const direct=p.contact||p.linkedin||p.professional||p.website;
 const bio=(p.current||p.publicBio)&&(p.personal?.[1]||p.profile?.[1]);
 const url=direct||bio;
 if(!url||url===p.home)return '';
 const label=p.contactLabel||(/linkedin\.com\//.test(url)?'LinkedIn':p.website||p.personal?.[1]===url?'Academic website':'Professional profile');
 return external(url,label+' ↗','contact-site')
}
function cardLinks(p,org,directory,profile=false){
 const contact=publicContact(p);
 const school=p.current&&org?shortInstitution(p,org,directory):'';
 const affiliation=school?'<div class="footer-affiliation"><span class="footer-label">Current affiliation</span>'+school+'</div>':'';
 if(!profile&&!school&&!contact&&!p.deceased)return '';
 return '<div class="cardbottom">'+contact+(affiliation||(p.deceased?'<span>In memoriam</span>':''))+(profile?'<b>View profile</b>':'')+'</div>'
}
const employer=d=>d.notable||d.last;
const position=d=>d.notableRole||d.role;
const affiliationLabel=d=>d.deceased?'Notable appointment':d.current?'Current affiliation':d.retired?'Former affiliation':'Last recorded affiliation';
const advisors=d=>(d.supervisor||'').split(/, | and | & | \/ /).filter(Boolean);
const advisorLine=(d,interactive=false)=>{
 const names=advisors(d);
 if(!names.length)return '';
 const namesHTML=names.map(n=>interactive&&dseFaculty.has(n)?'<a href="#advisor/'+encodeURIComponent(n)+'">'+esc(advisorName(n))+'</a>':esc(advisorName(n))).join(' <span class="dot">·</span> ');
 return '<div class="advisor"><span>'+(names.length>1?'Advisors':'Advisor')+'</span> <strong>'+namesHTML+'</strong></div>'
};
function affiliation(d,hero=false,other=''){
 if(!employer(d))return '';
 const institution=hero&&d.current?institutionLink(employer(d),institutionPage(d)):esc(employer(d));
 const when=(!d.current&&!d.deceased&&d.lastYear)?' · '+d.lastYear:'';
 const role=position(d)?'<strong class="role">'+esc(position(d))+'</strong>':'';
 const heading=d.current&&!hero?'Position and affiliation':affiliationLabel(d);
 const school='<div class="organisation">'+institution+'</div>';
 return '<div class="appointment"><div class="kicker">'+heading+when+'</div>'+(d.current?role+school+placeLine(d):school+role)+other+'</div>'
}
const date=d=>d.year?'<span title="'+(d.yearType==='Award'?'PhD award year':'PhD year as reported in the cited records')+'">PhD '+d.year+'</span>':'';
const sources=d=>'<details class="references"><summary>Sources <small>'+d.sources.length+'</small></summary><ol>'+d.sources.map(([title,url,host],i)=>'<li value="'+(i+1)+'">'+external(url,title)+'<small>'+esc(host)+'</small></li>').join('')+'</ol></details>';
function citation(d,n){
 const [title,url]=d.sources[n-1];
 const label=' aria-label="Source '+n+'" title="'+esc(title)+'"';
 return publicLink(url)?'<a href="'+esc(publicLink(url))+'"'+label+' target="_blank" rel="noopener noreferrer">'+n+'</a>':'<span class="ref-number"'+label+'>'+n+'</span>'
}
const timeline=d=>'<div class="timeline">'+d.career.map(g=>'<article><h3>'+esc(g.org||g.roles[0][1])+(g.country&&!['International','Multiple locations'].includes(g.country)?'<strong class="work-place">'+esc(g.country)+'</strong>':'')+'</h3>'+g.roles.map(([dt,role,refs])=>'<div class="post"><span>'+esc(g.org?role:'')+(dt?'<time>'+esc(dt)+'</time>':'')+'</span><small>'+refs.map(n=>citation(d,n)).join('')+'</small></div>').join('')+'</article>').join('')+'</div>';
function card(d,context='',showBatch=true,display='Grid',country=''){
 const match=country&&d.country!==country?d.career.find(g=>splitRegions(g.country).includes(country)):null;
 let other='';
 if(match){
  const title=match.roles.map(r=>r[1]).filter(Boolean).at(-1);
  other='<div class="past-place"><div class="kicker">Appointment in '+esc(country)+'</div>'+
   (match.org?'<div class="organisation">'+esc(match.org)+'</div>':'')+
   (title?'<strong class="role">'+esc(title)+'</strong>':'')+'</div>';
 }
 const appointment=d.current?affiliation(d,false,other):other?'<div class="appointment">'+other+'</div>':affiliation(d);
 const connection=context?'<div class="connection">'+esc(context)+'</div>':'';

 const yearLabel=d.batch?(showBatch?'Batch '+d.batch.year:''):date(d);
 const label=[yearLabel,esc(d.area)].filter(Boolean).join('<i class="meta-break"> · </i>');
 return '<article class="card"><div class="name">'+portrait(d)+'<div><h3><a class="profile-link" href="'+path(d)+'">'+cardName(graduateName(d))+'</a></h3>'+recordName(d)+(label?'<div class="meta">'+label+'</div>':'')+connection+'</div></div>'+
 appointment+
 (d.thesis?'<div class="dissertation"><div class="kicker">Doctoral thesis</div><strong class="titletext">'+esc(d.thesis)+'</strong>'+advisorLine(d)+'</div>':advisorLine(d))+
 (!d.thesis&&!appointment?'<div class="degreeonly">PhD in Economics<br>Delhi School of Economics</div>':'')+
 cardLinks(d,employer(d),path(d),true)+'</article>'
}
const dse='https://dse.du.ac.in/';
const imgBase=dse+'userfiles/images/';
const gallerySource=dse+'Gallery';
const dseHistory=dse+'About-DSE/About-Us';
const campus=(file,caption)=>({src:'https://www.dse.du.ac.in/userfiles/images/dseimages/'+file+'.jpg',caption,source:dse,context:'Campus',era:'Campus'});
const batch=(file,caption)=>({src:imgBase+'my_gallery/Old_batch/'+file+'.jpg',caption:'DSE · '+caption,source:gallerySource,context:'Class photograph',era:file.slice(0,3)+'0s'});
const pictures=[
 campus('economics-1-1','Department of Economics'),
 {caption:'Jawaharlal Nehru opens Birla Bhawan',src:imgBase+'JLN%20inaugurating%20the%20DSE%20building%20(1).jpg',context:'18 January 1956',era:'1950s',source:dseHistory},
 batch('1967-68%20Batch','1967–68 session'),
 batch('1998-2000-Eco','Economics, 1998–2000'),
 batch('2000-2002-Eco','Economics, 2000–02'),
 campus('DSE%20Banyan%20Tree','The banyan tree'),
 campus('DSE%20gate','The school gates'),
 campus('RTL3','Ratan Tata Library'),
 campus('DSE%20Building','Birla Bhawan'),
 batch('1949-50','1949–50 session'),batch('1950-51','1950–51 session'),batch('1951-52','1951–52 session'),
 batch('1952-53','1952–53 session'),batch('1953-54%20Batch','1953–54 session'),batch('1953-55%20Batch','1953–55 session'),
 batch('1954-55','1954–55 session'),batch('1955-57%20Batch','1955–57 session'),
 batch('1962-63%20Batch','1962–63 session'),batch('1963-64%20Batch','1963–64 session'),batch('1965-66%20Batch','1965–66 session'),
 batch('2001-2003-Eco','Economics, 2001–03')
];
// Use undated campus views where the archive has no Economics photograph for a decade.
const shownPicture={1950:1,1960:2,1970:7,1980:8,1990:3,2000:4,2010:5,2020:6};
const photoOrder=[0,5,6,7,8,9,10,11,12,13,14,15,16,1,17,18,19,2,3,4,20];
const albumState={};
let lastPhotoKey='all',touchStart;
const photoKey=y=>y||'all';
const albumIndex=()=>albumState[lastPhotoKey]??shownPicture[lastPhotoKey]??0;
const chevron=(x)=>'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="'+(x<0?'M15 5l-7 7 7 7':'M9 5l7 7-7 7')+'"/></svg>';
const photoButton=(x)=>'<button type="button" data-photo="'+x+'" aria-label="'+(x<0?'Previous':'Next')+' photograph">'+chevron(x)+'</button>';
const photoCaption=(i,full=false)=>{
 const item=pictures[i];
 return '<div class="photo-tools">'+(full?'':'<button data-photo="open" class="enlarge" aria-label="Open campus gallery"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" aria-hidden="true"><path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5"/></svg></button>')+
 '<div class="photo-text" aria-live="polite"><span>'+esc(item.context)+(full?' · '+(photoOrder.indexOf(i)+1)+' / '+pictures.length:'')+'</span><strong>'+esc(item.caption)+'</strong></div>'+photoButton(-1)+photoButton(1)+'</div>';
};
function galleryDialog(){
 const i=albumIndex(),item=pictures[i];
 return '<div class="gallery-top"><div><small>Delhi School of Economics</small><h2 id="album-heading">Campus photographs</h2></div><button type="button" data-photo="close" aria-label="Close gallery">×</button></div>'+
 '<div class="gallery-nav">'+[...new Set(pictures.map(p=>p.era))].sort((a,b)=>a==='Campus'?-1:b==='Campus'?1:a.localeCompare(b)).map(era=>'<button data-era="'+era+'" aria-pressed="'+(item.era===era)+'">'+era+'</button>').join('')+'</div>'+
 '<div class="gallery-print"><img src="'+esc(item.src)+'" alt="'+esc(item.caption)+'" data-fallback="gallery"><p hidden>Open the source below to view the photograph.</p></div>'+
 photoCaption(i,true)+'<div class="photo-credit">'+external(item.source,'Delhi School of Economics ↗')+external(item.src,'Original image ↗')+'</div>';
}
function showPhoto(n){
 const i=(n+pictures.length)%pictures.length;albumState[lastPhotoKey]=i;
 const modal=$('album'),focus=document.activeElement?.dataset;
 if(modal?.open){
  const active=focus?.era?'[data-era="'+focus.era+'"]':'[data-photo="'+(focus?.photo||'close')+'"]';
  modal.innerHTML=galleryDialog();
  modal.querySelector(active)?.focus({preventScroll:true});
 }
 const img=$('hero-photo'),bar=$('photobar');
 if(!img)return;
 img.classList.toggle('archive',pictures[i].era!=='Campus');
 img.style.backgroundImage='url("'+pictures[i].src+'")';
 if(!bar)return;
 bar.innerHTML=photoCaption(i);
 if(!modal?.open&&focus?.photo)bar.querySelector('[data-photo="'+focus.photo+'"]')?.focus({preventScroll:true})
}
function advancePhoto(step){
 const i=albumIndex();
 if(!$('album')?.open){showPhoto(i+step);return}
 const next=(photoOrder.indexOf(i)+step+photoOrder.length)%photoOrder.length;
 showPhoto(photoOrder[next])
}
function openAlbum(i){
 let modal=$('album');
 if(!modal){
  modal=document.createElement('dialog');modal.id='album';modal.setAttribute('aria-labelledby','album-heading');
  modal.addEventListener('click',e=>{if(e.target===modal)modal.close()});
  document.body.appendChild(modal)
 }
 albumState[lastPhotoKey]=i;modal.innerHTML=galleryDialog();modal.showModal()
}
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-photo],[data-era],[data-album]');
 if(!b)return;
 const {photo,era,album}=b.dataset;
 if(era){showPhoto(photoOrder.find(i=>pictures[i].era===era));return}
 if(album!==undefined){lastPhotoKey='decades';openAlbum(Number(album));return}
 if(photo==='close')$('album').close();
 else if(photo==='open')openAlbum(albumIndex());
 else advancePhoto(Number(photo))
});
document.addEventListener('keydown',e=>{
 if(e.key!=='ArrowLeft'&&e.key!=='ArrowRight')return;
 if($('album')?.open||e.target.closest?.('#photobar')){
  e.preventDefault();advancePhoto(e.key==='ArrowLeft'?-1:1)
 }
});
document.addEventListener('touchstart',e=>{
 touchStart=e.target.closest('.gallery-print,.banner')&&e.touches.length===1?e.touches[0]:null
},{passive:true});
document.addEventListener('touchend',e=>{
 if(!touchStart)return;
 const x=touchStart.clientX-e.changedTouches[0].clientX,y=touchStart.clientY-e.changedTouches[0].clientY;
 touchStart=null;if(Math.abs(x)>55&&Math.abs(x)>Math.abs(y)*1.6)advancePhoto(x>0?1:-1)
},{passive:true});
const legacy='<p class="legacy">Founded in 1949 by Prof. V.K.R.V. Rao, the Delhi School of Economics has trained economists from <a href="#international">India and abroad</a>. <span>Graduates of its doctoral programme teach, conduct research and mentor students at universities and research institutes.</span> <span>They have also pursued <a href="#careers">careers</a> in government, central banks, policy think tanks and multilateral organisations, advising on public finance, monetary policy and economic development.</span></p><blockquote class="founder-quote"><a class="founder-portrait" href="https://www.isec.ac.in/biographical-sketch/" target="_blank" rel="noopener noreferrer" aria-label="Prof. V.K.R.V. Rao, biography and portrait at the Institute for Social and Economic Change"><img alt="Prof. V.K.R.V. Rao" width="62" height="74" src="https://www.isec.ac.in/wp-content/uploads/2023/08/vkrvrao-photo-1-3-214x300.jpg" data-fallback="founder"></a><div><strong>“After all there are many universities, but only one Delhi School of Economics.”</strong><cite><a href="https://dse.du.ac.in/" target="_blank" rel="noopener noreferrer">Prof. V.K.R.V. Rao</a> · Founder Director</cite></div></blockquote>';
function home(y,batch="",count=cohort(y).length){
 lastPhotoKey=photoKey(y);
 const i=albumIndex(),item=pictures[i];
 return '<div class="banner '+(y?'cohort':'landing')+'"><div id="hero-photo" aria-hidden="true" class="'+(item.era!=='Campus'?'archive':'')+'" style="background-image:url(&quot;'+esc(item.src)+'&quot;)"></div><div class="frame"><div class="introduction"><div class="overline">Department of Economics'+(y?' &nbsp; / &nbsp; '+period(y):'')+'</div><h1>Doctoral Alumni</h1>'+
 (y?'<p>'+(batch==='all'?'All recorded batches':batch?batchLabel(batch):y===2020?'Recent graduates':'Graduates of the '+period(y))+' · '+count+(count===1?' profile':' profiles')+'</p>':legacy)+
 '</div>'+(y?'<div id="photobar">'+photoCaption(i)+'</div>':world())+'</div></div>'
}
const albumPreview=()=>'<section class="album-preview"><div class="eyebrow">Campus life</div><h2>From the archives</h2><div class="prints">'+[1,2,3,4].map(i=>'<button type="button" data-album="'+i+'"><span><img alt="" loading="lazy" src="'+pictures[i].src+'"></span><strong>'+pictures[i].era+'</strong>'+pictures[i].caption+'</button>').join('')+'</div></section>';

const options=(pairs,current)=>pairs.map(([v,l])=>'<option value="'+esc(v)+'" '+(current===v?'selected':'')+'>'+esc(l)+'</option>').join('');
const picker=(key,label,pairs,s)=>'<select id="'+key+'" aria-label="'+label+'">'+options(pairs,s[key])+'</select>';
const allsectors=[...new Set(data.map(x=>x.sector).filter(Boolean))].sort();
const allFields=[...new Set(data.map(d=>d.area).filter(Boolean))].sort();
// Include public policy appointments held after retirement from a previous post.
const featured=[
 'r27','r25','r51','h1990-3','r29',
 'r0','r10','r67','r71','r46',
 'r32','d16846','r102','r106','d14710',
 'r62','d24442','d28267','r73','x1'
];
const featureOrder=new Map(featured.map((id,i)=>[id,i]));
const directoryYear=d=>d.batch?.year??d.year;
const listingYear=d=>directoryYear(d)??d.decade;
const byFeature=(a,b)=>(featureOrder.get(a.id)??featured.length)-(featureOrder.get(b.id)??featured.length)||(listingYear(b)||0)-(listingYear(a)||0)||abc(a,b);
// Markers represent workplace countries or territories. The hub marks the DSE campus.
const points={
 'India':[77.21,28.68],'Australia':[134,-25],'Bangladesh':[90,23],'Barbados':[-59.5,13],
 'Belgium':[4.2,50.2],'Brazil':[-50,-16],'Cambodia':[105,12.6],'Canada':[-108,55],
 'Egypt':[30,26],'Fiji':[178,-17.7],'Finland':[26,64],'France':[2,46],'Germany':[11,51],
 'Ghana':[-1,7.9],'Hong Kong':[114.16,22.3],'Italy':[12.5,42.4],'Japan':[138,37],
 'Kenya':[38,.2],'Lebanon':[35.8,33.9],'Malaysia':[102,3],'Nepal':[84,28],
 'Netherlands':[5.8,53.2],'New Zealand':[173,-41],'Pakistan':[69,30],'Philippines':[122,13],
 'Poland':[19,52],'South Korea':[127.6,36.3],'Sri Lanka':[80.7,7.6],'Switzerland':[8.2,46.9],
 'Tanzania':[35,-7],'Thailand':[100,16.8],'Türkiye':[35,39],'Uganda':[32.4,1.5],
 'United Arab Emirates':[54,24],'United Kingdom':[-3.6,54.9],'United States':[-98,38.8],'Uzbekistan':[63,41.7]
};
const splitRegions=c=>(c||'').split(' and ').filter(x=>Object.hasOwn(points,x));
const countryList=d=>[...new Set([d.country,...d.career.map(g=>g.country)].flatMap(splitRegions))];
const abroad=d=>countryList(d).some(c=>c!=='India');
const byCountry=new Map(Object.keys(points).sort().map(c=>[c,data.filter(d=>countryList(d).includes(c)).sort(byFeature)]).filter(([,people])=>people.length));
const destination=c=>'#country/'+encodeURIComponent(c);
const project=([x,y])=>[+(398+2.84*x*(1-.20*(y/90)**2)).toFixed(1),+(241-2.7*y).toFixed(1)];
function countrySelect(selected='',label='Choose a country'){
 return '<select id="workplaces" class="countries" aria-label="Country or territory of employment"><option value="">'+label+'</option>'+[...byCountry].map(([c,ds])=>'<option value="'+esc(c)+'" '+(selected===c?'selected':'')+'>'+esc(c)+' ('+ds.length+')</option>').join('')+'</select>'
}
const coastline='M219.4,386.4 223.1,388 226.9,388.7 226,390 223.5,390.2 222,389.2 221.3,390.3 219.2,391.2 216.3,390.8 214.3,390 211.4,389.6 207.8,388.1 204.8,386.7 200.6,383.7 202.9,384.2 206.9,386 210.6,387 211.7,385.8 212.2,383.9 214.5,382.8 216.4,383.1 217.7,384.4 219.4,386.4ZM242.4,379 244.8,380.2 244.1,381.1 240.7,381.9 239.3,381 237.3,382.2 235.7,381 238.7,379.4 241,380.1 242.4,379ZM585.4,375.2 581.3,375.4 581.5,374 582.1,372.8 583.9,373.1 586.4,373.5 585.4,375.2ZM794,351.1 796.3,352.1 797.9,351.7 800.2,351.2 801.8,351.4 800.9,354.6 799.7,355.5 798.7,357.7 798,356.9 795.5,358.8 793.4,358.6 792.4,356.3 792.6,354.5 791.8,352.1 792.3,350.9 794,351.1ZM869.1,351.5 869.3,352.6 871.6,351.5 872,352.6 871.5,353.8 870.1,355 867.5,357 865.7,358.1 866.2,359.4 864.1,359.4 861.4,360.5 860,362.2 857.3,365 854.7,366.2 853.1,366.9 850.6,366.9 849.2,366 846.4,365.8 846.3,364.8 848.6,362.8 853,360.1 854.9,359.6 857.3,358.6 860.1,357.2 862.3,355.8 864.3,353.8 865.6,353.1 866.5,351.6 868.9,350.3 869.1,351.5ZM877.9,338.6 878.9,341.5 879.6,339.6 880.6,340.4 880.3,342.4 882.2,343.3 884,343.5 885.9,342.5 887.2,342.8 885.7,345.2 884.3,346.7 882.2,346.7 881.2,347.5 881,348.7 880.4,349.2 878.9,350.6 876.8,352.5 874.3,353.6 874.1,352.8 873.1,352.5 875.5,350.2 875.2,348.8 872.6,347.7 873.1,346.7 875.4,345.8 876.6,343.7 877,341.9 876.5,340.1 875.8,338.5 874.4,336.1 873.9,334.2 874.9,334 876,335.5 877.9,336.2 877.9,338.6ZM866.9,300.8 865.7,301.5 864.3,300.8 862.5,299.5 860.9,298.1 859.4,296.2 859.2,295.3 860.4,295.3 861.8,296.2 862.9,297.2 863.6,297.9 865.6,299.6 866.9,300.8ZM900.8,287.8 901.7,288.6 901,290 899.2,290.4 897.7,290 897.6,288.9 898.8,287.9 900,288.3 900.8,287.8ZM903.8,286.4 902,286.9 901.7,285.9 903.2,285.4 904.2,285.2 905.9,284.4 905.7,285.7 903.8,286.4ZM-109.5,285.6 -109.9,284.4 -109.5,285.6ZM871.5,285.5 870.5,285.8 869.7,284.6 869.9,283.9 871.5,285.5ZM870,281.3 870.1,283.5 869.4,283.2 868.5,282.6 868.7,280.5 870,281.3ZM539.5,277.6 539.9,280.8 540.5,282.1 540.2,283.4 539.7,284.2 538.8,282.6 538.2,283.4 538.7,285.4 538.4,286.6 537.6,287.2 537.3,289.5 536,292.6 534.4,296.3 532.4,301.5 531.1,305.2 529.7,308.3 527.4,309 524.9,310.1 523.3,309.4 521.1,308.5 520.5,307 520.4,304.7 519.5,302.5 519.4,300.6 520,298.6 521.3,298.1 521.3,297.2 522.8,295.2 523.1,293.5 522.5,292.2 522,290.5 521.9,288 523,286.5 523.4,284.8 524.8,284.7 526.4,284.1 527.5,283.6 528.7,283.6 530.4,282.1 532.8,280.4 533.7,279 533.3,277.9 534.5,278.2 536.1,276.3 536.2,274.7 537.2,273.5 538.2,274.7 538.9,275.8 539.5,277.6ZM803.8,278.2 804.6,280.3 806.5,279.3 807.3,280.4 808.6,281.5 808.1,282.7 808.5,285 808.7,286.3 809.4,286.6 809.9,289 809.4,290.4 810.1,292.2 812.9,293.6 814.7,294.9 816.4,296.1 815.9,296.7 817.3,298.4 817.8,301.3 819.1,300.7 820,301.9 820.8,301.5 820.7,304.3 822.4,306 823.5,307 825.3,309.2 825.6,311.4 825.4,312.9 824.8,314.6 825.6,316.9 824.9,319.3 824.2,320.5 822.8,322.9 822.5,324.5 821.5,326.4 819.6,328.9 817.2,330.2 815.7,332.3 814.4,333.6 813,336 811.5,337.3 810.3,339.3 809.4,341.2 809.3,342 807.4,343 804.3,343.1 801.5,344.2 799.9,345.2 797.9,346.4 796,345.2 794.5,344.7 795.3,343.3 793.6,343.8 790.7,345.8 788.5,345.1 787.1,344.6 785.6,344.4 783.2,343.7 781.8,342 781.9,339.9 781.6,338.6 780.5,337.5 778,337.2 779.2,335.8 779.1,333.8 777.2,335.7 774.7,336.2 776.5,334.7 777.3,333.2 778.7,331.8 778.9,329.8 776.1,332.1 774.2,333.1 772.6,335.2 770.7,334.1 771.2,332.7 769.9,330.7 768.7,329.7 769.3,329.1 766.1,327.4 764.2,327.4 761.8,326 756.8,326.3 753,327.3 749.7,328.2 747.1,328 743.9,329.4 741.3,330 740.5,331.4 739.2,332.5 736.9,332.6 735.1,332.8 732.8,332.3 730.7,332.6 728.8,332.7 726.8,334.2 726.1,334.1 724.5,334.8 723,335.7 721,335.6 719.2,335.6 716.6,333.8 715.2,333.3 715.6,331.8 717.1,331.4 717.7,330.8 717.7,329.8 718.5,328 718.5,326.4 717.5,323.6 717.3,322.1 717.7,320.5 716.9,318.8 717,318 715.9,316.9 715.9,314.8 714.7,312.7 714.5,311.5 715.5,312.7 715,310.2 716.2,311 716.9,312 717,310.6 716,308.5 715.8,307.6 715.3,306.8 715.8,305.3 716.5,304.6 717.1,303.3 717,301.7 718.4,299.7 718.3,301.8 719.8,299.9 722.2,299 723.7,297.9 726,296.9 727.3,296.7 728,297 730.3,296 732.1,295.7 732.6,295.1 733.3,294.9 734.9,294.9 737.9,294.1 739.6,292.9 740.5,291.5 742.3,290.1 742.6,289.1 742.8,287.6 745,285.3 746,287.6 747.2,287.1 746.4,285.8 747.4,284.5 748.6,285.1 749.1,283 750.8,281.7 751.6,280.6 753,280.2 753.2,279.4 754.4,279.7 755.8,278.7 757.2,278.3 759.1,279.5 760.6,281.1 762.3,281.2 764.1,281.4 763.6,279.9 765.2,277.8 766.5,277.1 766.2,276.4 767.5,274.8 769.3,273.9 770.7,274.2 773.1,273.7 773.2,272.3 771.2,271.4 772.7,271 774.6,271.7 776,272.8 778.3,273.5 779.1,273.2 780.8,274.1 782.5,273.3 783.6,273.5 784.3,273 785.5,274.4 784.6,275.8 783.4,276.9 782.4,277 782.7,278.1 781.7,279.4 780.6,280.7 780.7,281.5 782.8,283 784.8,283.9 786.2,284.8 788,286.4 788.8,286.4 790.2,287.1 790.6,287.9 793.1,288.8 795.1,287.9 795.8,286.4 796.6,285.2 797.1,283.8 798.2,281.6 797.9,280.3 798.2,279.5 798.1,278 798.6,276 799.2,275.4 798.9,274.5 799.7,273.1 800.3,271.6 800.5,270.8 801.6,269.8 802.3,271.1 802.4,272.8 803,274.3 803.9,275.7 804,277.2 803.8,278.2ZM857.2,269.3 857.9,270.2 855.9,270.2 855,268.6 856.6,269.2ZM739.9,268.6 738.8,268.7 735.1,266.8 737.8,266.3 739.2,267.1 740.2,267.9 739.9,268.6ZM853.7,267.7 852.6,267.7 850.9,267.4 850.3,267 850.6,266 852.4,266.4 853.3,266.9 853.7,267.7ZM856.1,266.9 853.7,265.1 853.3,263.5 854.2,263.5 855.1,265.6 856.1,266.9ZM750.5,268.4 748,269 748,267.7 749.4,266.1 752.2,265 752.6,264.4 755.1,263.8 757,263.7 757.9,263.3 759,263.7 757.9,264.4 754.9,265.6 752.5,266.4 750.5,268.4ZM732.3,262.9 733.3,263.6 735,263.4 735.7,264.5 732.4,265 730.4,265.4 728.9,265.4 729.9,263.8 731.5,263.8 732.3,262.9ZM746.5,262.9 746,264.4 741.7,265.1 737.9,264.8 738,263.8 740.3,263.2 742,264 743.9,263.8 746.5,262.9ZM851.3,263.5 849.2,262.9 847.7,261.9 846.7,261 848.4,261.4 850.7,262.7 851.3,263.5ZM844.8,260.8 843,260.4 841.9,259.3 843.7,260 844.8,260.8ZM706.1,259.3 711.6,259.6 712.2,258.5 717.4,259.8 718.4,261.5 722.6,262 726,263.6 722.7,264.6 719.7,263.5 717.1,263.6 714.2,263.4 711.6,262.9 708.3,261.9 706.2,261.6 705.1,262 699.9,260.9 699.5,259.7 696.9,259.5 698.9,256.9 702.4,257.1 704.6,258.1 705.8,258.3 706.1,259.3ZM780.3,257.8 778.7,259.6 778.5,257.6 779.1,256.6 779.7,255.7 780.3,256.5 780.3,257.8ZM840.2,259.4 839.4,259.7 838.2,258.6 837.1,256.9 836.5,254.9 837.2,255.4 838,256 839.3,257.7 840.6,258.7 840.2,259.4ZM829.3,255.8 827.8,256 827.3,256.8 825.8,257.4 824.3,258.1 822.8,258.1 820.5,257.3 818.9,256.5 819.2,255.7 821.7,256.1 823.2,255.9 823.7,254.6 824.4,255.9 826,255.7 826.8,254.8 828.4,253.8 828.2,252.3 829.9,252.2 830.3,254.1 829.3,255.8ZM759.3,250.3 758.2,251.2 756.2,250.7 755.7,249.6 758.6,249.4 759.3,250.3ZM768.5,249.4 769.4,251.4 767.1,250.3 764.7,250.1 763.1,250.3 761.1,250.2 761.8,248.7 765.3,248.6 768.5,249.4ZM832.7,253.1 831.8,253.9 831.3,252.3 830.7,251.2 829.4,250.3 827.8,249.2 825.8,248.4 826.6,247.8 828.1,248.5 829.1,249.1 830.2,249.7 831.4,250.9 832.4,251.7 832.7,253.1ZM779,244.1 779.7,248.5 782.6,250.1 785,247.2 788.3,245.6 790.8,245.6 793.2,246.5 795.3,247.5 798.4,248 803.3,249.9 808.5,251.4 810.4,252.8 811.9,254.2 812.3,255.8 816.9,257.4 817.6,258.9 814.9,259.1 815.5,260.9 817.9,262.7 819.5,265.6 821.2,265.5 821,266.7 823.1,267.1 822.2,267.7 825.2,268.8 824.8,269.6 822.9,269.8 822.2,269.1 819.8,268.8 817,268.4 814.9,266.6 813.4,265.1 812.1,262.8 808.5,261.6 806,262.4 804.3,263.3 804.5,265.3 802.2,266.2 800.6,265.7 797.7,265.6 795.3,263.4 792.5,262.9 791.7,263.6 788.1,263.7 789.5,261.5 791.3,260.8 790.7,257.8 789.4,255.6 784,253.3 781.7,253 777.5,250.6 776.6,251.9 775.5,252.1 774.9,251.1 774.9,249.9 772.8,248.6 775.9,247.6 777.9,247.7 777.7,247 773.5,247 772.4,245.4 769.9,244.9 768.7,243.5 772.5,242.9 774,242 778.5,243.1 779,244.1ZM753.7,237.2 751.4,239.8 749.3,240.4 746.5,239.8 741.8,240 739.3,240.4 738.9,242.4 741.4,244.8 743,243.6 748.3,242.7 748,243.9 746.8,243.5 745.6,245.1 743.1,246.1 745.7,249.6 745.1,250.5 747.6,253.6 747.5,255.4 746,256.2 744.9,255.3 746.4,253.1 743.5,254.1 742.9,253.4 743.2,252.3 741.2,250.7 741.5,248.1 739.6,248.9 739.8,252.1 739.8,255.9 738,256.3 736.8,255.5 737.6,253 737.3,250.4 736.1,250.4 735.2,248.6 736.4,246.8 736.9,244.7 738.3,240.6 738.9,239.5 741.3,237.5 743.5,238.3 747.1,238.6 750.4,238.5 753.2,236.6 753.7,237.2ZM763.5,237.9 763.3,240.3 761.9,240 761.4,241.7 762.6,243.1 761.8,243.4 760.7,241.7 759.8,238.3 760.4,236.1 761.3,235.1 761.5,236.6 763.2,236.8 763.5,237.9ZM698.3,256.8 695.1,256.9 692.8,254.6 689.2,252.4 688,250.8 685.9,248.6 684.5,246.5 682.4,242.8 679.9,240.5 679.1,238.2 678,236.1 675.4,234.4 673.9,232.1 671.7,230.6 668.7,227.6 668.4,226.2 670.3,226.3 674.7,226.8 677.2,229.5 679.5,231.3 681.1,232.4 683.8,235.3 686.7,235.4 689.1,237.2 690.7,239.5 692.9,240.7 691.8,242.9 693.4,243.9 694.4,243.9 694.9,245.8 695.8,247.3 697.9,247.6 699.3,249.3 698.5,252.6 698.3,256.8ZM732.7,236.1 735.9,238.6 732.6,238.9 731.6,240.7 731.8,243.2 729,245 728.9,247.7 727.7,251.8 727.3,250.9 724.1,252.1 723,250.4 721,250.3 719.6,249.4 716.2,250.4 715.2,249.1 713.3,249.2 711,248.9 710.6,245.3 709.2,244.6 707.8,242.2 707.4,239.9 707.7,237.4 709.4,235.6 711.5,236.5 713.7,236 714.2,233.7 715.4,233.2 718.8,232.6 720.8,230.5 722.2,228.8 723.3,227.8 725.6,226.3 727.8,224.4 729.1,222.3 730.3,222.3 731.8,223.7 731.9,224.8 733.8,225.6 736.2,226.4 736.1,227.5 734.2,227.6 734.7,228.9 732.6,229.8 731.1,232.3 733.2,234.8 732.7,236.1ZM756.3,218.3 756.7,220.1 756.9,221.6 756.1,224.1 754.9,221.3 753.6,222.7 754.6,224.7 753.9,225.9 750.5,224.4 749.6,222.4 750.4,221.1 748.5,219.8 747.7,221 746.3,220.9 744.3,222.4 743.8,221.6 744.8,219.3 746.6,218.5 748.1,217.5 749.1,218.8 751.2,218 751.6,216.8 753.6,216.7 753.3,214.6 755.7,215.9 756,217.3 756.3,218.3ZM628.4,224.3 626,224.9 624.6,222.7 624,218.9 625.1,214.5 627.1,216 628.5,217.9 630,220.7 629.6,223.5 628.4,224.3ZM225.4,213.7 223,214 223.4,213 223.3,211.9 225,211.6 225.4,213.7ZM749.2,213.2 748.2,214.1 747.4,215.8 746.6,216.6 744.7,214.8 745.3,214.1 746,213.3 746.1,211.6 747.7,211.5 747.4,213.3 749.3,210.7 749.2,213.2ZM733.8,215.8 730.2,218.4 731.5,216.5 733.4,214.9 735,213 736.3,210.3 737,212.5 735.2,214 733.8,215.8ZM742.9,208.9 744.7,209.7 746.5,209.7 746.5,210.9 745.3,212 743.6,212.8 743.4,211.6 743.5,210.2 742.9,208.9ZM753.1,208.2 754.1,211.2 751.9,210.5 752,211.4 752.8,213 751.5,213.6 751.3,211.7 750.4,211.6 749.9,210 751.5,210.2 751.4,209.2 749.5,207.1 752.3,207.2 753.1,208.2ZM741.7,205.7 741.1,208 739.8,206.7 738.2,204.6 740.6,204.7 741.7,205.7ZM739.6,191 741.5,191.8 742.3,191.1 742.6,191.8 742.3,192.9 743.4,194.8 742.9,197.1 741.4,198 741.1,200.2 742,202.3 743.5,202.6 744.7,202.3 748.4,203.8 748.2,205.3 749.2,205.9 749,207.2 746.7,205.8 745.5,204.4 744.9,205.4 743,203.8 740.4,204.2 739,203.6 739,202.5 739.8,201.8 738.9,201.2 738.6,202.1 737.1,200.6 736.6,199.4 736.2,196.8 737.4,197.7 737.3,193.5 737.9,191 739.6,191ZM213.2,191.8 212.5,192.5 210.4,192.4 208.7,192.5 208.6,191.4 211.4,191 212.8,191.2 213.2,191.8ZM181.3,192.8 180.4,193.2 178.9,192.8 177.3,191.8 177.7,191.2 178.9,191 179.6,191.1 181.4,191.3 182.9,192 183.3,192.7 181.3,192.8ZM193.9,187.3 196.3,187.8 198.9,187.3 200.5,188 201.7,188.9 203.2,188.9 203.1,189.7 204.3,189.8 205.6,190.7 204.5,191.8 203.2,191.3 201.9,191.4 201,191.2 200.5,191.7 199.4,191.9 199,191.2 198,191.6 196.8,193.5 196.1,193.1 196,192.3 194.1,191.8 192.8,192 191.1,191.8 189.7,192.3 188.3,191.5 188.6,190.6 191.2,191 193.3,191.2 194.3,190.6 193.1,189.4 193.2,188.4 191.5,188 192.2,187.2 193.9,187.3ZM708.7,190.6 706.4,191.9 704,191 703.6,188.7 704.9,187.5 707.9,186.7 709.5,186.8 710.2,187.8 709.1,189 708.7,190.6ZM-39.8,189.5 -40.9,189.5 -40.7,188.8 -41,187.8 -40.3,187.1 -40.2,186.3 -38.9,186.8 -38.1,187.4 -37.5,188.3 -38.8,189.1 -39.8,189.5ZM-40.6,185.3 -41.6,185.5 -42,184.9 -41,184.5 -40.3,184.9ZM-42.3,183.8 -43.9,184 -42.3,183.8ZM-44.7,183.4 -46,183.5 -46.3,182.8 -45.6,182.4 -44.7,183.4ZM-49.1,181.6 -50.4,181.4 -49.7,181 -49.1,181.6ZM174.6,179.5 175.6,180.5 178.3,180.2 179.2,180.9 181.4,182.5 183.1,183.7 184,183.7 185.6,184.3 185.4,185 187.4,185.1 189.5,186.2 189.1,186.9 187.2,187.2 185.3,187.3 183.4,187.1 179.3,187.4 181.3,185.9 180.2,185.2 178.4,185 177.5,184.2 177,182.7 175.4,182.8 172.9,182.1 172.1,181.5 168.5,181.1 167.5,180.6 168.6,179.9 165.9,179.7 163.8,181.1 162.6,181.2 162.1,181.8 160.7,182.1 159.5,181.9 161.1,181 161.8,180.1 163.1,179.5 164.6,178.9 166.8,178.7 167.5,178.4 169.9,178.6 172.1,178.6 174.6,179.5ZM180.9,176.8 180.2,177 179.6,175.4 178.6,174.6 179.4,172.9 180.3,173 181,175.3 180.9,176.8ZM737.7,179.5 736.8,181.7 735,179.4 734.4,177.4 735.7,174.7 737.6,172.7 739,173.5 738.8,175.1 737.7,179.5ZM180.8,169.2 177.8,169.7 177.7,168.7 179,168.5 180.8,168.5ZM183.1,169.2 182.5,171.1 182.2,169.4 181,168.3 183.1,169.2ZM769.4,148.8 769.9,149.7 768.8,151.4 767.4,150.5 766.2,151.1 765.8,152.7 763.8,151.9 763.5,150.6 764.7,149 766.3,149.3 767.2,148.2 769.4,148.8ZM493.1,144.7 491.3,145.8 491.7,146.6 488.9,147.7 487.5,147.3 486.8,146.2 488.1,146.1 488.7,145.5 490.7,145.5 493.1,144.7ZM463.2,144.6 464.7,145.5 466.9,145.4 468.9,145.5 470.4,145.7 470.1,146.5 466.1,146.7 462.7,145.7 463.2,144.6ZM440.5,137.8 439.6,139.9 440,140.7 439.5,142.1 437.3,141.1 435.9,140.8 432.1,139.4 432.4,138.1 435.6,138.3 438.4,138 440.5,137.8ZM423.1,129.7 424.7,131.6 424.4,135.2 423.2,135.1 422.1,136 421,135.2 420.9,132 420.2,130.4 421.7,130.6 423.1,129.7ZM784.7,140.7 784.3,142.9 785.1,144.2 784.2,146.1 781,147.4 776.2,147.6 773,150.6 770.9,149.6 770.3,147.6 765.6,148.2 762.7,149.5 759.5,149.5 762.7,151.5 761.9,156.1 760.3,157.2 758.8,156.2 758.9,153.7 757,153 755.5,151.1 757.9,150.3 758.9,148.6 761.4,147.2 763,145.3 768.2,144.5 771.3,145.1 773,140.3 775.1,141.6 778.4,138.9 779.7,137.8 780.5,134.5 779.1,131.5 779.8,129.8 782.5,129.3 785.1,133 785.7,135.2 783.9,137.9 784.7,140.7ZM424,127.2 423.1,129.3 421.9,128.7 421.2,126.9 421.7,125.9 423.4,124.9 424,127.2ZM787,121.7 789.1,122.3 790.6,121.2 792.2,124.2 788.5,124.9 786.9,127.6 782.1,125.8 781.5,128.7 778.5,128.8 777.3,126.1 778,124 780.9,123.9 780.4,120.1 780.5,118 784.6,120.8 787,121.7ZM226.9,115.3 228.8,115.7 231.3,115.6 229.8,116.7 228.8,116.9 225.5,115.7 225,114.8 226.1,114 226.9,115.3ZM232.9,108.4 231.6,108.5 228.3,107.6 226,106.3 227,106.1 230.4,106.8 232.9,107.9ZM67.6,110 66.2,110.4 62.1,109.2 61.7,108.2 59.6,107.3 59.3,106.5 56.8,106 56.2,104.5 56.7,103.9 59.3,104.5 60.8,104.9 63.2,105.2 63.8,106.1 64.7,107.4 67,108.5 67.6,110ZM248.7,104.1 246.6,106.5 248.5,105.6 250.2,106.2 249.1,107.1 251.4,107.9 252.7,107.2 255.2,108 254.1,110 256.1,109.5 256.2,111 256.8,112.7 255.4,115 254.2,115.1 252.5,114.6 253.3,112.4 252.6,112.1 249.2,114.4 247.6,114.3 249.7,113 247.2,112.4 244.3,112.6 239.1,112.5 238.8,111.7 240.6,110.7 239.6,110 242,108.4 245.4,104.1 247.3,102.5 249.8,101.6 251,101.7 250.4,102.4 248.7,104.1ZM48.3,95.1 50.9,94.9 49,97.9 50.5,100.1 49.4,100.1 48.3,98.9 47.8,97.6 46.7,96.8 46.7,95.6 47.2,94.7 48.3,95.1ZM780,104 784.5,108.8 780.2,107.9 780,111.8 783.6,114.5 784.1,116.4 781.5,114.8 780.5,116.9 779.2,114.6 778.6,112 777.3,109.1 777.1,107 775.9,103.4 773.3,100.8 772.2,97.1 774.1,95.8 772.6,94.6 773.6,94.2 775,96 776.9,98.6 777.9,101.3 780,104ZM380,99.9 375.3,101.5 371.5,101.1 373.8,98.3 372.5,95.5 376.1,93.4 378.1,92.1 380.3,92 383.1,93.7 381.7,95.6 382.1,97.5 380,99.9ZM431.3,90.9 429.8,93 427,91.5 426.6,90.4 430.4,89.5 431.3,90.9ZM-1.5,86.8 -4.6,87.8 -5.6,87.1 -5.5,85.9 -2.6,84.9 -1.1,84.5 0.6,84.7 1.3,85.5 -1.5,86.8ZM390.2,82.7 387.4,85.6 390,85.2 392.9,85.3 392.2,87.5 389.8,89.9 392.5,90 395.1,93.5 396.9,93.9 398.5,97 399.2,98.1 402.4,98.6 402.1,100.3 400.8,101.1 401.9,102.5 399.5,103.9 395.9,103.9 391.4,104.6 390.1,104.1 388.4,105.4 385.9,105.1 384,106.1 382.6,105.6 386.6,102.7 388.9,102.1 384.8,101.7 384,100.6 386.8,99.8 385.4,98.3 385.9,96.6 389.8,96.8 390.2,95.2 388.5,93.5 385.3,93.1 384.6,92.3 385.6,91.1 384.8,90.4 383.3,91.7 383.2,89.1 381.9,87.7 382.9,84.9 385,82.7 387.1,82.9 390.2,82.7ZM-30.6,79.2 -32.4,79.7 -33.8,79.2 -35,78.4 -32.2,78 -30.3,78.2 -30.6,79.2ZM194.4,73.2 193,74.6 191.9,74.4 191.4,73.6 192.8,72.6 193.9,72.6 194.4,73.2ZM188,71.7 184.6,73.2 182.8,73.1 182.4,72.4 184.7,71.1 188.2,71.2ZM-40.7,68.8 -39.4,69.3 -37.7,69 -36,69.7 -33.7,70.1 -36.3,71 -37.9,70.4 -38.6,69.9 -41,70 -40.7,68.8ZM181.9,63.7 182,64.9 183.4,64.5 184.7,65.2 187.2,66.1 189.9,67 189.8,68.3 191.7,68 193.3,68.9 190.8,69.8 187,69.1 185.9,67.9 183,69.4 179,70.8 178.5,69.2 175,69.4 177.6,68.1 178.5,66 180.1,63.5 181.9,63.7ZM361.3,61.6 360.6,63.3 363.4,65.2 360,67.2 352.5,69.1 350.3,69.6 347,69.2 339.9,68.3 342.5,67.1 337,65.8 341.6,65.3 341.5,64.5 336.3,63.8 338.1,62.1 342,61.7 345.8,63.5 349.7,62.1 352.9,62.8 357.1,61.4 361.3,61.6ZM206.5,59.7 203.7,59.8 203.4,58.5 204.9,57 207.3,56.6 209,57.4 208.8,58.5 206.5,59.7ZM-44.6,61.2 -43.3,61.9 -42.7,59.9 -36.1,60.3 -32.7,62.9 -35.9,64 -40.2,64.3 -41.8,67 -43.1,67.5 -45.5,67.4 -46.9,66.5 -49.8,65.7 -49.6,64.5 -52,64.1 -55.1,64.4 -55.9,63.5 -54.7,62.5 -58.1,63.1 -57.8,64.4 -59.9,65.6 -53.2,54.8 -48.3,56.9 -43.4,59.5 -44.6,61.2ZM158.4,54.4 156.5,55.4 153.4,54.5 151.3,54.8 148.3,53.6 150.8,52.8 152.9,51.6 155.3,52.4 156.7,52.9 157.2,53.4 158.4,54.4ZM845.9,49.8 843.2,49.9 842.2,49 844.6,47.9 845.9,49.8ZM-46.5,49.6 -49.9,49.8 -48.6,47.9 -46.2,47.8 -43.1,48.6 -46.5,49.6ZM171.5,53.4 170.6,56.1 174.6,54 177.1,55.7 175.7,57.7 177.6,59.6 180.8,57.6 183.4,55.3 184.4,52.3 187.9,52.5 191.5,52.9 194.4,54.3 194.2,55.6 191.9,57 193.3,58.5 192.6,59.8 187.1,61.7 183.4,62.1 181.1,61.3 179.9,62.6 176.8,64.9 175.7,66.1 172.2,67.9 168.5,68.1 166.1,69.3 165.4,71 162.4,71.3 158.6,73.5 154.9,76.6 153.2,78.7 152.2,81.8 155.9,82.3 156.3,84.8 157,86.9 160.8,86.3 165.3,87.5 167.7,88.5 169.2,89.8 172.3,90.5 174.8,91.7 179.1,91.8 181.9,92.1 180.9,94.4 181.1,97.2 182.4,100.2 185.7,102.7 188,101.9 190,99.1 189.6,94.8 188,93.4 192.5,92.1 195.9,90.2 197.8,88.4 198,86.6 196.7,84.3 194.1,82.2 197.8,79.4 197.3,77 197.4,72.7 199.4,72.1 203.6,72.8 206.2,73.1 208.5,72.4 210.7,73.3 213.5,74.9 214,75.9 218.6,76.1 218,78.4 218.1,81.8 220.4,82.2 221.9,83.8 226,82.3 229.1,79.3 231.1,78.1 232.6,80.5 235.3,83.9 237.6,87.2 236.2,88.9 239.5,90.4 241.6,91.9 245.6,92.6 247.2,93.5 247.8,95.8 249.8,96.2 250.7,97.2 250.5,100.2 248.4,101.2 246.4,102.2 241.8,103.1 238.1,105.3 233.6,105.8 228,105.2 224,105.2 221.2,105.4 218.6,107.3 215,108.5 210.5,112.1 207,114.6 209.4,114.1 214.3,110.6 220.3,108.3 224.3,108.1 226.4,109.4 223.6,111.2 224,114.1 224.6,116.2 227.9,117.5 232.4,117.1 235.5,114.1 235.4,116 237,117 233.4,118.8 227.2,120.4 224.4,121.5 221.1,123.4 219,123.2 219.3,120.9 224.3,118.7 220,118.8 216.9,119.1 217.2,120 214.2,121.3 211.2,122.3 208.3,123.1 206.4,124.8 205.8,126.7 206.4,128.1 207.6,128.2 207.4,127.2 208.1,127.8 207.8,128.6 205.9,129 204.6,129 202.5,129.4 201.3,129.6 199.7,129.7 197.3,130.5 201.4,130 202.1,130.5 198.2,131.3 196.5,131.3 195.6,131.7 196.4,131.8 195.5,133.8 193.2,135.9 193.1,135.2 191.8,134.4 192.1,135.8 192.7,136.3 192.6,137.3 191.6,138.4 189.7,140.5 190.6,138.6 189.3,137.5 189.4,135.3 188.7,136.5 189,138.2 187.3,137.8 189,138.6 188.7,141.2 189.5,141.4 189.6,142.3 189.6,145 187.6,147 184.7,147.8 182.6,149.4 181.2,149.6 179.7,150.6 179.2,151.5 175.9,153.2 174.2,154.5 172.6,156.1 172,158 172.2,159.9 172.9,162.2 173.9,164.1 173.7,165.3 174.7,168.4 174.4,170.2 174.2,171.3 173.3,172.9 172.4,173.3 171.1,173 170.8,171.8 169.8,171.2 168.6,168.8 167.5,166.8 167.2,165.7 168,163.9 167.4,162.4 165.5,160.2 164.5,159.8 161.5,161 159.9,159.6 158.2,158.9 155,159.3 152.6,159 150.5,159.1 149.2,159.5 149.7,160.3 149.5,161.4 150,161.9 149.4,162.3 148.4,161.9 147.3,162.4 145.3,162.3 143.4,160.9 141,161.2 139,160.6 137.3,160.8 134.9,161.4 132,163.4 129.1,164.6 127.4,165.9 126.6,167.1 126.3,168.9 126.3,170.2 126.7,171.2 125.3,173.5 124.6,175.5 123.9,179.1 123.5,180.4 123.8,181.9 124.5,183.2 124.9,185.3 126.5,187.3 127.1,188.8 128,190.2 130.9,190.9 132,192 134.5,191.3 136.7,191 138.9,190.5 140.7,190 142.6,188.9 143.4,187.4 143.8,185.1 144.4,184.3 146.4,183.6 149.4,183 151.9,183.1 153.6,182.8 154.2,183.4 154,184.7 152.3,186.3 151.5,188 151.5,189.6 150.6,191.7 149.9,191 149.3,191.4 149.7,192.2 149.2,193.4 149,194.7 148.8,196.4 148.2,197.1 147,198.1 147.9,198.6 149,198.5 149.9,198.2 150.7,198.1 151.4,198.2 152.7,198.5 154,198.4 154.9,198.1 156.2,197.9 156.9,198.1 157.6,198 159.4,198.2 160.7,198.7 161.5,199.4 162.5,199.8 163.2,200.5 162.7,201.4 163,202.4 162.3,203.3 161.9,204.4 161.7,205.6 161.8,206.3 161.8,207.5 161.1,208.9 161.2,209.6 160.6,210.3 160.7,211 161.8,212.9 162.8,214 164.1,215.2 165.1,216.1 166.1,216.8 167.2,217.3 168.6,217.1 169.8,216.4 171.5,215.9 172.5,215 174.1,215.2 175.5,215.6 176.8,216 177.7,216.8 178.7,217.6 180.2,217.7 182.4,215.8 183.6,215.5 183.6,214.6 184.2,212.3 185.9,211.1 187.7,211 190.2,210.7 192.4,209.3 193.6,208.7 195,207.4 196,207.6 196.7,208.3 196.1,209.2 194.3,210.2 195.2,211.4 195.1,212.8 193.8,214.4 194.8,216.5 196,216.3 196.7,214.4 195.9,213.4 195.8,211.4 199.4,210.3 199.1,209 200.1,208.2 201,210.1 203,210.1 204.8,211.6 204.9,212.5 207.4,212.5 210.4,212.2 212,213.5 214.2,213.8 215.8,212.9 219.4,212.1 222.8,212.1 220.3,212.9 221.2,214.1 223.5,214.3 225.6,215.7 226,217.8 227.5,217.8 228.6,218.4 230.4,219.4 232.1,221.2 232.2,222.6 233.2,222.6 234.7,223.9 235.8,224.9 239.2,225.4 241.8,224.7 244.9,225.5 245.8,225.8 247.9,226.4 250.9,228.7 251.4,229.8 252.3,229.7 253,231.1 254.6,235.9 256.1,236.3 256.2,238.2 254,240.4 254.9,241.2 259.9,241.6 260,244.3 262.2,242.6 265.8,243.5 270.5,245.2 271.9,246.8 271.4,248.3 274.7,247.4 280.2,248.9 284.5,248.8 288.7,251 292.3,254 294.5,254.8 297,254.9 298,255.8 299,259.2 299.5,260.8 298.4,265.3 297,267.1 293.1,270.8 291.4,273.9 289.3,276.2 288.6,276.3 287.9,278.2 288.2,283.3 287.6,287.5 287.4,289.2 286.5,290.3 286.2,293.9 283.4,297.4 283.1,300.2 280.9,301.4 280.3,303 277.3,303 272.9,304.1 271,305.3 267.9,306 264.7,308.2 262.5,310.9 262.3,312.9 262.8,314.4 262.5,317.1 262,318.4 260.1,319.9 257.4,324.7 255.2,326.8 253.4,328.1 252.4,330.6 250.7,332.2 249.7,333.9 246.7,335.4 244.6,334.8 243.1,335.1 240.5,334 238.6,334 236.8,332.6 236.7,334 240.5,336.3 240.3,338.1 242.1,339.3 242.1,340.6 239.9,344.1 236,345.5 230.6,346.1 227.6,345.8 228.3,347.4 228,349.5 228.7,350.8 227.2,351.8 224.5,352.2 221.7,351.2 220.8,351.9 221.5,354.6 223.5,355.4 224.8,354.5 225.8,355.9 223.5,356.8 221.5,358.4 221.5,361.2 221.1,362.6 218.6,362.6 216.7,364 216.2,366 219.2,368 221.8,368.5 221.3,371 218.4,372.5 217.2,375.6 215,376.7 214.1,378 215.5,380.8 217.6,382.3 216.4,382.2 214,382.2 212.9,382.9 210.7,383.8 210.8,386.3 209.7,386.4 206.5,385.5 203.1,383.7 199.5,382.1 198.3,380.4 198.8,378.8 197.1,377 195.8,372.4 196.5,369.8 198.9,367.7 194.7,366.9 196.8,364.6 197,360.1 200.1,361 200.6,355.4 198.7,354.7 198.4,358.1 196.6,357.7 196.9,353.8 197,348.8 198,347 196.8,344.4 196.1,341.3 197.3,341.2 198.4,336.9 199.7,332.6 200.4,328.5 199.3,324.5 199.8,322.3 199.1,318.9 200.4,315.6 200.4,310.4 200.8,304.8 201.2,298.8 200.7,294.3 199.8,290.5 196.9,289 196.6,287.9 190.8,285.2 185.6,282.2 183.3,280.6 182,278.3 182.4,277.5 179.8,274 176.8,269 173.9,263.6 172.7,262.4 171.8,260.4 169.5,258.7 167.5,257.6 168.4,256.4 166.9,253.8 167.8,251.9 170,250.2 171.5,248.2 170.9,247 169.8,248.2 168.1,247.1 168.6,246.3 168.2,243.9 169.1,243.4 169.7,241.8 170.7,240 170.5,238.9 172.1,238.3 174.1,237.3 173.7,236.4 174.7,236.2 174.6,234.9 175.3,233.9 176.7,233.7 177.9,232 179,230.6 178,230 178.6,228.4 178,225.9 178.6,225.2 178.2,222.9 177.1,221.5 176.2,220.7 175.6,219.3 176.3,218.5 175.6,218.4 175.1,217.5 173.7,216.7 172.5,216.9 171.9,217.8 170.7,218.5 169.8,219.2 171.1,220.6 170.3,221 168.6,221.5 168.1,219.9 166.8,220.2 166.3,219.1 165.1,218.9 164.4,218.6 163.2,218.6 161.3,218.2 160.7,217.6 161,216.6 160.2,215.9 159.1,215.4 158.1,215 158,214.2 157.3,213.8 157.4,214.6 156.8,215.2 156.2,214.4 155.3,214.2 155,212.8 155.4,212 154.6,211.6 155.3,211.1 154.4,210.2 153.1,209.1 152.5,208.2 151.4,207.4 150,206.1 150.8,206.1 150.6,205.1 149.8,204.9 149.4,205.5 147.8,205.5 146.8,205.2 145.6,204.7 144.1,204.5 143.3,203.9 141.9,203.4 140.1,203.4 138.9,202.9 137.4,201.7 134.5,198.8 133.1,198 130.8,197.3 129.2,197.5 126.9,198.5 125.4,198.7 123.5,198 121.4,197.5 118.9,196.3 116.8,195.9 113.7,194.6 111.5,193.3 110.8,192.6 109.3,192.5 106.5,191.6 105.4,190.4 102.6,188.8 101.3,187.1 100.8,185.8 101.8,185.6 101.6,184.8 102.3,184.1 102.4,183.2 101.6,181.9 101.5,180.9 100.7,179.5 98.6,176.8 96.1,174.7 95,173 92.7,171.9 92.3,171.3 93,169.6 91.6,169 90.2,167.7 89.8,165.8 88.3,165.6 87,164.1 85.9,162.8 85.9,162 84.8,159.9 84.1,157.9 84.4,156.8 82.6,155.8 81.6,155.9 80.2,155.1 79.5,156.2 79.7,157.5 79.6,159.6 80.4,160.7 82.1,162.5 82.5,163.2 83.1,164.3 83.9,166 84.6,166.7 85,167.6 86.6,169 87.1,171.5 87.8,172.7 88.4,174 88.3,175.4 89.7,175.5 90.6,176.7 91.5,177.9 90,179.4 89,177.7 87.4,176.2 85.5,174.9 84.2,174.2 84.6,172.2 84.4,170.8 83.2,169.9 81.5,168.7 80.4,168.4 78.8,167.7 77.4,166.1 78.8,166.1 80,165.1 80.3,163.9 78.5,161.9 77,161.2 76.3,159.5 75.6,157.7 74.7,155.6 74.1,153.2 73.9,151.8 72.4,150.2 71.2,149.9 71,149.1 69.5,149 68.7,148.3 66.2,148 65.6,147.6 65.6,146.1 63.5,143.4 62.1,139.6 61.3,138.1 59.8,135.8 60,133.6 58.9,132.2 60.1,129.9 60.6,127.6 60.3,125.5 62.1,123 64.1,118.1 64.7,114.5 64.6,112.2 64.2,110.9 64.7,110.4 68.3,111.3 68.9,113.8 69.8,113.1 70,110.9 69.8,108.7 65.1,106 63.6,104.9 59.2,103.8 58.5,101.4 59.5,99.7 56.5,98.6 56.8,96.4 54.3,94.4 54.8,93 53.7,92 51.7,91.2 51.9,88.8 49.4,86.6 49,84.1 46.6,83.9 42.4,83.8 39.7,83 35.5,80.2 33.3,79.7 29.2,78.8 25.5,79 21,77.8 18.4,76.6 15.3,77.2 15,79.1 13.5,79.2 10.2,79.8 7.5,80.7 4.4,81.3 4.7,79.7 7.1,77 10.3,76.2 9.9,75.5 5.9,77 3.3,78.8 -1.4,80.8 -0.1,82.1 -3.5,84 -6.8,85.1 -9.8,86 -11,87.2 -15.7,88.5 -17.1,89.8 -20.7,91 -22.4,90.8 -25.2,91.5 -28.3,92.4 -30.9,93.3 -35.8,94.1 -32.5,92.4 -29.6,91.6 -26.1,90.1 -22.7,89.8 -20.9,88.7 -16.5,87.1 -15.7,86.5 -13.3,85.6 -11.9,83.5 -9.8,81.9 -13.2,82.7 -13.8,82.3 -15.7,83.3 -16.7,81.9 -17.9,82.9 -18.2,81.5 -21.3,82.6 -22.9,82.6 -22.3,81 -21.4,80 -22.5,79 -26.2,79.5 -27.7,78.3 -29.1,77.6 -28.3,76.1 -29.7,74.9 -27.9,73.4 -25,71.9 -23.3,70.5 -21.2,70.3 -19.6,70.7 -16.9,69.4 -15.1,69.7 -12.8,68.8 -12.6,67.6 -13.7,67.1 -11.3,66.1 -12.9,66.1 -15.9,66.7 -17,67.3 -18.7,66.7 -22.4,67 -25.8,66.3 -26.3,65.3 -28.6,63.7 -24.4,62.6 -18,61.2 -15.9,61.2 -17,62.6 -11.6,62.5 -12.7,60.8 -15.2,59.8 -16.3,58.4 -18,57.3 -21,56.4 -18.7,55 -14.2,54.9 -10.3,53.7 -9,52.4 -5.7,51.1 -3,50.8 2.4,49.6 4.6,49.8 9.2,48.3 12.7,48.9 13.8,50.1 15.2,49.6 19.3,49.8 18.8,50.4 22.3,50.8 25,50.6 29.8,51.4 34.5,51.7 36.2,52 39.8,51.6 43.1,52.4 45.6,52.8 50,53.4 53.3,54.7 55.8,55 58.5,53.8 62,53 65.5,53.3 69.8,52.1 74.2,51.5 75.4,52.6 77.6,52 78.7,50.7 80.3,51 83.4,53.4 87.6,51.6 87,53.6 90.3,53.2 91.6,52.4 94.5,52.5 97.8,53.7 103.3,54.7 106.5,55.1 109.1,55 111.9,56.3 107.8,57.7 112.1,58.2 119.1,57.9 121.4,57.5 123.4,59.1 126.7,57.7 124.6,56.6 126.6,55.6 129.7,55.5 131.8,55.2 133.6,55.9 135.5,57.4 138.4,57.1 142.4,58.4 146.5,57.9 150.1,58 150.4,56.3 152.8,55.8 156.4,56.8 155.5,59.3 157.9,57.2 159.9,57.2 161.9,54.5 159.8,52.8 157.3,51.8 158.5,48.8 162.1,46.8 165.3,47.2 167.4,48.4 169.7,51.5 167,52.8 171.5,53.4ZM116.6,43.6 114.8,44.8 120.6,44 123.5,45.4 126.9,44 128.7,44.9 129.7,47.5 131.4,46.4 130.8,43.7 133.1,43.3 135.4,43.7 137.7,44.8 138.2,47.4 138.2,49.3 141.9,50.7 145.9,51.9 145.2,53.1 141,53.3 142.3,54.4 141.1,55.4 136.7,54.9 132.6,54.2 129.7,54.4 124.6,55.3 117,55.8 113.5,56 112.7,54.7 109.6,53.9 107.2,54.2 105,52.1 106.8,51.8 110.9,51.4 114.3,51.5 117.8,51 113.2,50.4 107.8,50.6 104.3,50.5 103.4,49.5 109.6,48.5 105.8,48.5 101.8,47.8 104.8,45.8 107,44.7 114.3,43.1 116.6,43.6ZM140.7,42.8 137.8,44.5 134.8,42.7 135.7,42.3 139.1,42.2 140.7,42.8ZM209.8,43.6 209.8,44.4 207.2,44.3 204.6,44.2 201.8,44.6 201.1,44.4 198.8,43 199.2,42 200.5,41.8 206,42.1 209.8,43.6ZM184.7,43.5 186,45.2 189,43 195.6,41.9 199,44.7 198.1,46.4 203.2,45.6 205.9,44.6 210.9,45.9 214,47.2 214,48.4 218.8,47.8 220.9,49.5 226.6,50.6 228.5,51.7 230.3,54.2 225.4,55.5 230.9,57.2 234.7,57.8 237.8,60.3 241.7,60.5 240.5,62.4 235.4,65.5 232.5,64.3 229.1,61.8 225.8,62.1 225.1,63.6 227.4,65.2 230.6,66.4 231.5,67.2 232.6,69.8 231.3,71.8 228.2,71 222.3,68.9 225.4,71.2 227.7,72.8 227.9,73.8 221.2,72.7 216,71.1 213.2,69.8 214.3,69.1 210.8,67.7 207.4,66.4 207.3,67.1 199.8,67.6 197.9,66.7 200.1,64.7 204.9,64.6 210.2,64.3 209.6,63.3 210.8,62 214.7,59.3 214.3,58.1 213.6,57.2 210.1,55.9 205.3,55 207.1,54.3 204.9,52.6 202.7,52.5 201,51.5 199.5,52.3 194.8,52.7 185.9,52.1 180.9,51.3 177,50.9 175.2,49.9 178.2,48.7 174.7,48.7 174.8,46 177.5,43.6 180.4,42.4 187,41.7 184.7,43.5ZM151.4,41.6 154.1,42.2 158.6,41.8 158.9,42.6 156.2,43.9 159.5,45.1 158.1,47.5 153.7,48.6 151.4,48.3 150.1,47.3 144.7,45.2 145.1,44.4 150,44.7 147.9,42.9 151.4,41.6ZM751.9,43.3 748.1,43.3 742.9,43 744.2,41.8 747.1,41.6 751.2,42.6 751.9,43.3ZM167.9,44.5 164.6,46.5 161.8,46.4 161.1,44.1 161.6,42.7 163.3,41.6 166,40.8 171.1,40.9 175.6,41.6 171.1,44 167.9,44.5ZM99,48.2 91.8,49.6 91,48.4 86,47 87.2,46.1 90.2,43.8 93.2,42.1 91.6,40.4 100.1,40 103.3,40.5 109.5,40.7 111.5,41.5 113.7,42.6 110.3,43.3 103.4,45.2 99.5,47.1 99,48.2ZM766.5,38.3 764.3,39.3 760.2,39.1 755.1,38 755.2,37.2 759.9,37.6 766.5,38.3ZM169,38.6 167.3,39.6 163.8,39.4 161.1,38.7 162.9,37.5 166.7,36.8 168.5,37.7 169,38.6ZM752,37 751.2,39 742.1,38.9 738.4,39.5 732.6,37.8 732.9,35.9 735.8,35.4 742.3,35.5 752,37ZM158.9,33.9 160.3,35.1 159.8,36.5 157.9,38.5 153.8,38.8 151.3,38.3 152,36.8 147.9,37 148.6,34.9 151.2,35 155.2,34.1 158.6,34.2ZM134.7,35.3 135.3,36.2 137.6,35.8 140.1,35.9 140,37.2 138,38.5 129.5,38.9 122.9,40.1 119.1,40.1 119.2,39.3 124.8,38.1 113.6,38.4 110.4,37.9 114.9,35.3 117.6,34.5 124,35.4 127.6,37 131.8,37.2 129.5,34.6 132.1,33.7 134.5,34 134.7,35.3ZM541.2,50.1 539.8,50.3 531.6,49.9 530.7,48.7 526.1,48 525.4,46.6 527.8,46 527.5,44.5 531.9,42.2 529.6,41.9 534.9,39.5 534,38.3 539.1,36.9 546.8,35.1 554.7,34.6 558.6,33.6 563.3,33.3 565.3,34.3 563.8,35.2 555.6,36.5 548.4,37.8 541.4,40.4 538.4,43 535,45.6 536,47.8 541.2,50.1ZM168.6,32.8 170.9,33.7 175.7,33.7 177.5,34.6 176.6,35.6 179.1,36.2 180.5,36.9 183.7,37 187.2,37.2 191.3,36.6 196.3,36.4 200.2,36.6 202.5,37.6 202.7,38.7 200.9,39.4 197.1,40 194.1,39.7 186.9,40.1 181.9,40.1 178,39.8 171.8,38.9 171.5,37.5 171.7,36.1 169.7,34.9 164.8,34.6 162.3,33.8 163.6,32.7 168.6,32.8ZM117.1,31.4 115.8,33.4 113.5,34.4 111.2,34.5 106.1,35.7 102,36.1 99,35.5 104.1,33.5 109.9,31.7 113.6,31.8 117.1,31.4ZM657.4,33.2 658.6,34.5 660.5,33.8 667.6,33.9 673.7,35.2 676.1,36.2 676.1,37.6 673.8,38.4 668,39.9 666.5,40.7 669.7,41.1 673.6,41.8 675.6,41.3 677.6,43 678.4,42.3 682.1,41.9 690.2,42.3 691.4,43.6 701.9,44 701.1,41.9 706.5,42.4 710.4,42.4 715.1,43.8 717.1,45.5 716.2,46.7 720.3,48.8 724.7,49.9 725.7,47 730.3,48.3 734.2,47.5 739.4,48.4 740.9,47.6 745.1,48 742,45.5 744.7,44.3 767.9,46.1 770.9,47.7 778.6,49.7 788.3,49.2 793.6,49.7 796.3,50.8 797.1,52.8 800.7,53.5 803.7,53 808.1,52.9 813.1,53.4 817.7,53.1 823.5,55.5 826.1,54.7 823,52.9 823.4,51.7 831.8,52.5 836.9,52.3 844.9,53.6 849.2,54.8 855.9,65.6 853.3,66.8 849.9,66.6 853.1,68 855.9,70.2 857.5,70.9 858.5,72.1 858.2,72.8 853.1,72.2 847.1,74.2 845,74.5 842.1,76.4 839.2,78.1 838.9,79.3 834.2,77.5 828.6,79.6 826.9,78.6 825,79.7 821.3,79.4 821.4,81.1 819.6,83.7 820.2,84.8 823.5,85.4 825,89.4 822.6,89.5 822.6,91.7 824.2,92.9 820.2,94.3 820.7,97.4 817,98 817.4,100.8 814.7,103.3 812.9,101.4 810.1,97.5 806,91.5 805.6,87.7 807,86.1 806.6,84.9 810.3,84.2 813.3,80.8 816.4,78.1 819.9,75.9 820,72.1 817,72.3 816.6,74.6 811.6,77.5 807.8,74.2 801.6,75.1 797.4,79.7 800.3,81.3 794.8,82 790.9,82.3 790.2,80.3 786,79.9 783.4,81.3 775.3,80.8 767.1,81.6 760.9,86.9 753.4,93.2 757.7,93.6 759.6,95.3 762.4,95.9 763.6,94.5 766.5,94.7 771.5,97.7 772.5,100 771.4,102.7 772.4,105.9 772.7,110.2 770,114.1 769.8,116 767.1,119.1 764.5,122.2 763.2,123.8 760.1,125.4 758.4,125.4 756.3,124.1 753.2,126.1 753.1,127 752,126.8 751.1,127.8 750.5,128.7 751.2,130.6 749.9,131.2 748.7,132.5 747.1,132.9 746.1,133.7 746.3,134.8 747.2,135.6 749.1,136.7 752.3,139.9 753.4,141.7 754.2,144.8 753.5,146.3 751.1,146.8 749.2,147.9 746.7,148.1 746.1,146.7 746.1,144.7 744.2,141.8 746.2,141.4 743.7,139.1 742.3,138.6 741.3,139.3 740.3,138.5 739.5,138.1 739.9,136.9 740.1,136.1 740.5,134.7 738.5,133.9 737,133.2 733.4,134 731.7,135.2 729,136 730.1,134.7 729.3,133.7 731,131.9 729.2,130.4 727,131.4 724.4,133.3 723.2,135 720.5,135.1 719.4,136.4 721.3,138.2 723.6,138.7 724,139.9 726.4,140.7 729,138.7 731.7,139.8 733.5,139.9 734.2,141.3 730.5,142 729.6,143.5 727.2,144.9 726.2,146.7 729.5,148.2 731.1,150.9 733.3,153.4 735.6,155.4 736,157.4 734.4,158.2 735.3,159.6 737.1,160.5 737.1,162.7 736.8,164.8 735.3,165 733.7,168 732.1,171.5 730,174.7 726.5,177.2 722.9,179.5 719.8,179.8 718.2,181 717.2,180.1 715.7,181.5 712,182.8 709.1,183.2 708.5,186.1 706.9,186.2 705.9,184.3 706.5,183.2 702.6,182.4 701.3,182.8 697.9,185.1 695.8,187.7 695.4,189.5 697.8,192.4 700.8,195.9 703.5,197.6 705.4,199.8 707.1,204.7 707.1,209.5 704.8,211.3 701.7,213 699.5,215.3 696.1,217.8 695,216 695.7,214.2 693.5,212.7 691.1,212.3 689.9,210.9 688.3,208.1 685.7,206.9 683.2,206.9 683.5,204.8 681,204.8 681,207.8 679.7,211.7 678.9,214.1 679.2,216.1 681,216.1 682.3,218.6 682.9,220.9 684.6,222.5 686.3,222.8 687.8,224.2 688.5,224.5 690.2,226.1 691.4,227.9 691.6,229.7 691.4,230.9 691.7,231.9 691.9,233.5 692.9,234.2 694,236.6 694,237.5 692,237.7 689.3,235.7 685.9,233.5 685.5,232.2 683.9,230.4 683.4,228.1 682.4,226.7 682.6,224.7 682,223.5 680.8,222.5 680.3,221.2 678.7,219.6 677.3,218.4 676.9,220 676.3,218.5 676.5,216.8 677.2,214.2 676.8,212.2 677.6,210.1 676.5,208.5 676.6,205.6 675.3,204.2 674.2,200.9 673.4,197.5 672,195.3 670.3,196.6 667.2,198.6 665.6,198.3 663.8,197.7 664.5,194.4 663.7,191.8 661.2,188.7 661.4,187.7 659.8,187.4 657.6,185.2 656.6,183.8 656.3,182.4 655.6,181.1 654.3,179.5 651.7,179.4 652.1,180.5 651.4,182 650.1,181.5 648.9,181.7 647.8,181.4 647.5,182.4 645.6,182.4 642.2,183 642.5,185 641.2,186.6 637.3,188.4 634.4,191.6 632.4,193.3 629.8,195.1 629.8,196.3 628.5,197 626,197.9 624.7,198.1 624,200.1 624.8,203.6 625.1,205.9 624,208.4 624.2,213 622.7,213.2 621.5,215.2 622.4,216.1 619.9,216.9 619,218.7 617.9,219.5 615.1,217 613.6,213.2 612.4,210.5 611.4,209.2 609.8,206.6 608.9,203.2 608.3,201.5 605.5,197.8 604,192.6 602.9,189.1 602.7,185.9 601.9,183.3 598,185 596,184.6 592.1,181.4 593.3,180.4 592.4,179.3 588.9,177 586.8,176.3 585.8,174.4 583.5,172.4 578.4,172.9 573.8,172.9 569.9,173.3 564.6,172.5 561.5,171.9 558.3,171.5 556.9,168.2 555.5,167.7 553.4,168.2 550.7,169.5 547.2,168.6 544.3,166.5 541.5,165.8 539.5,163.2 537.1,159.6 535.7,160 533.8,159.1 532.9,160.2 531.2,160.1 531.9,161.3 532.7,163.9 534,166.2 535.4,166.9 535.9,167.8 537.9,168.9 538.2,170.1 538,171 538.4,171.9 539.2,172.6 539.7,173.5 540.1,174.2 539.8,172.2 540.5,170.8 541.2,170.5 542.1,171.3 542.3,172.9 541.8,174.5 542.4,175.5 543,176.1 545.2,175.7 547.5,175.8 549.2,175.9 551,174 552.9,172.3 554.6,170.7 555.3,169.7 555.5,171.1 555.7,173.7 557.1,175.5 558.7,176.5 560.8,176.9 562.5,177.4 563.9,178.9 564.7,179.8 565.7,180.2 564.9,182.4 564.5,183.1 563.3,184 562.4,185.8 561.1,185.7 560.6,186.3 560.2,187.7 560.6,189.5 559.1,189.8 557.4,190.8 557.2,192.2 556.6,192.7 554.8,192.7 553.8,193.4 553.8,194.5 552.5,195.2 550.9,195 549.1,195.9 547.8,196 545.8,196.8 545.3,198 545.3,198.9 542.5,200 538,201.3 535.6,203.2 534.3,203.3 533.5,203.2 531.9,204.3 530.1,204.8 527.7,205 527,205.1 526.4,205.8 525.7,206 525.3,206.7 523.9,206.7 523,207 521,206.9 520.2,205.3 520.3,203.8 519.8,203 519.2,201 518.3,199.9 518.5,198.6 518.9,198 518.7,196.9 518.3,195.7 517.4,194.9 517.1,193.8 515.7,192.9 514.1,190.6 513.2,188.4 511.2,186.5 509.9,186.1 507.9,183.5 507.5,181.6 507.6,180 505.8,177 504.4,176 502.9,175.4 501.9,173.9 501.2,171.9 500.3,171.3 499.2,169.3 497.3,167.1 495.8,165.2 494.4,165.2 494.8,163.8 494.9,162.8 495.2,161.7 494.3,162.4 493.8,164.5 493.1,165.9 492.5,166.3 491.5,165.5 490.2,164.3 488.1,160.4 489.1,163.5 490.9,166.2 493.2,170.4 494.3,171.9 495.3,173.4 497.9,176.4 497.4,176.9 497.6,178.6 500.9,181 501.4,181.6 502.5,184.2 501.9,184.7 502.4,187.5 503.5,190.7 504.6,191.4 506.2,192.4 508,195.5 508.8,198 510.4,199.3 514.3,201.9 516,203.4 517.5,205 518.5,205.9 519.9,206.7 520.6,207.5 520.5,208.7 518.9,209.3 520.1,210.1 521.1,210.6 521.7,211.7 523,212.8 524.4,212.8 527,212.1 530.1,211.8 532.6,211 534,210.8 535,210.3 536.6,210.2 537.5,210.1 538.8,209.7 540.3,209.5 541.6,208.5 542.6,208.5 542.7,209.3 542.5,210.9 542.6,212.3 542,213.2 541.3,216.2 540,219.2 538.3,222.6 535.9,226.6 533.5,229.6 530.2,233.3 527.4,235.5 523.2,238.2 520.5,240.2 517.4,243.5 516.7,244.9 516.1,245.5 514.1,246.6 513.4,247.7 512.3,247.9 511.9,249.8 511,250.9 510.4,252.7 509.3,253.6 507.9,257 508.1,258.5 509.9,259.5 510,260.2 509.1,261.8 509.3,262.6 509.1,263.9 510.1,265.6 511.2,268.3 512.2,268.9 512.6,270.1 512.4,272.8 512.7,275.1 512.7,279.3 513.2,280.7 512.3,282.6 511.1,284.5 509.3,286.1 506.7,287.2 503.4,288.5 500.2,291.4 499.1,291.9 497,293.8 495.8,294.4 495.5,296.3 496.8,298.4 497.3,300 497.3,300.8 497.6,303.3 497.1,304.5 497.7,305 497.3,306.1 496,307.1 493.7,308 490.3,309.5 489,310.5 489.2,311.6 489.9,311.8 489.6,313.2 488.8,315.2 488.4,317.4 487.6,318.6 485.6,320 483.8,321.8 483,323.1 481.3,325.1 478,327.9 476,329.5 473.9,330.7 470.9,331.8 469.5,331.9 469.1,332.7 467.5,332.3 466.1,332.8 463.1,332.2 461.4,332.6 460.3,332.4 457.4,333.5 455,333.9 453.3,334.9 452,335 450.9,334 450,334 448.8,332.8 448.4,330.9 447.6,329.1 448.5,328.6 448.5,326.5 446.7,324 445.4,321.7 443.5,318.2 441.5,316.1 440.4,314.1 439.9,311.5 439.2,309.6 438.3,305.4 438.3,302.2 438,300.7 436.9,299.6 435.5,297.4 434.1,294.1 433.5,292.4 431.2,289.8 431.1,287.7 430.8,286 431.2,283.6 432.2,281.2 432.4,280 433.3,277.6 434,276.5 435.7,274.7 436.6,273.5 436.9,271.5 436.8,270 435.9,269 435.2,267.4 434.5,265.8 435.5,264.1 434.7,261.5 434.1,259.7 432.7,258 432.6,256.6 431.8,254.6 429.5,251.7 426.6,249 424.7,246.8 423,244 423.1,243.1 423.7,242.2 424.4,240.3 425,238.3 424.4,237.9 425.4,234.8 425.8,232.7 424.7,230.9 423.4,230.5 422.8,229.2 422.1,228.9 422.1,228.1 419.2,229.1 418.1,228.9 417,229.6 414.7,229.5 413.2,227.8 412.3,225.8 410.3,224.1 408.1,224.1 405.6,224.1 403.3,224.4 401,225 396.6,226.6 395,227.5 392.4,228.3 389.9,227.5 388.6,227.5 386.6,227 384.8,227 381.4,227.5 379.5,228.3 376.7,229.3 375.4,229.2 372.4,228 369.9,225.9 367.5,224.4 365.6,222.7 364.8,222.5 362.8,221.4 361.3,219.9 360.8,219 360.5,217 359.2,215.4 358.1,214.3 357.4,214 356.7,213.4 356.4,212.2 356,211.6 355.2,211.2 353.7,210.1 352.5,209.9 351.8,209.1 351,208.1 350.4,205.5 350.7,204.3 349.6,202.2 348.2,201.2 349.5,200.7 350.9,198.8 351.5,197.4 351.3,196 352.1,194.6 352.5,192.1 352.2,189.4 351.9,188.1 352.2,186.8 351.5,185.5 350.1,184.3 350.2,183.2 350.4,181.9 351.5,181.2 352.4,179.8 352.2,178.9 353.2,176.9 354.8,175.2 355.8,174.8 356.6,173.2 356.6,171.8 357.7,170.1 359.6,169.1 361.4,166.4 362.9,165.3 365.5,165 367.7,163.2 369.1,162.4 371.4,160.2 370.8,156.8 371.9,154.5 372.3,153.1 374.1,151.3 376.9,150 378.9,148.9 380.8,146.1 381.7,144.4 383.7,144.5 385.4,145.6 388,145.4 390.8,146 392,146 394.7,144.6 397.6,144.1 399.4,143 402,142.2 406.7,141.7 411.2,141.5 412.6,141.9 415.2,140.8 418.1,140.8 419.2,141.4 421.1,141.2 424.1,140.2 426,140.5 426,141.8 428.3,140.9 427.1,142.7 427.1,143.9 428.1,144.6 427.8,146.9 426,148.3 426.5,149.8 428,149.8 428.7,151.1 429.7,151.5 433,152.5 434.2,152.2 436.5,152.7 440.2,153.9 441.5,156.3 444,156.8 448,157.9 451,159.3 452.3,158.6 453.6,157.3 452.9,155.3 453.7,154 455.7,152.7 457.6,152.3 461.3,152.9 462.3,154.1 463.3,154.1 464.2,154.6 467,154.9 467.7,155.8 471.4,155.7 474.1,156.4 476.9,157.2 478.2,157.7 480.3,156.8 481.4,156 483.8,155.8 485.8,156.1 486.6,157.5 487.2,156.6 489.5,157.2 491.6,157.4 493,156.7 493.7,155.8 494.2,154.4 494.6,152.4 495,151.7 495.9,149.5 497.2,147.6 496.8,145.4 497.4,144.3 496.3,143.1 497.3,142 495.6,142.3 493.3,141.7 491.5,143.2 487.4,143.5 485,142.1 482.1,142 481.5,143.1 479.6,143.4 476.9,142 473.9,142 472.1,139.3 470,137.8 471.3,135.7 469.5,134.4 472.4,131.9 476.5,131.8 477.6,129.7 482.8,130.1 485.9,128.3 489,127.5 493.5,127.5 498.4,129.4 502.4,130.4 505.5,130 507.9,130.3 511,128.9 511.3,127.7 510.4,125.9 508.8,124.9 507.3,124.6 506.2,123.7 502.5,121.4 499.4,120.4 496.9,118.8 498.8,118.4 500.8,116.1 499.2,115.1 503.1,114 500.6,113.8 498.5,114 496.8,114.9 494.3,115.1 492,116.1 492.3,117.7 493.7,118.4 496.4,118.2 496,119.2 493.1,119.7 489.6,121.2 488,120.7 488.5,119.4 485.5,118.6 488.4,117.2 487.6,116.6 483.4,115.9 483.1,114.9 480.6,115.2 479.8,116.7 477.8,118.7 477.9,119.4 476.7,120 475.8,119.7 475.3,123 473.9,124.1 473.1,126 474,127.6 474.4,128.6 476.9,129.5 476.4,130.2 473.2,130.3 472.1,131.1 469.9,132.6 468.9,131.3 467.3,130.7 465.9,130.4 462.6,131.1 464.6,132.7 463.2,133.1 461.7,133.1 460.2,131.7 459.7,132.3 460.4,133.9 461.8,135.2 460.8,135.8 462.4,137 463.8,137.8 463.9,139.3 461.3,138.6 462.2,140 460.5,140.3 461.6,142.7 459.8,142.7 457.5,141.5 456.4,139.4 455.8,137.6 454.7,136.3 453.2,134.8 453,134 452.5,133.2 450.9,132.3 450.6,131 450.8,129.2 451.1,128.4 450.6,127.9 449.3,126.8 448.1,126.3 445.5,125.3 443.9,124.3 441.4,123.5 439,121.5 438.3,120.2 438.2,119.3 436.4,118.9 435.7,120 434.8,119.1 434.9,118.2 435.6,117.9 433.4,117.5 431.2,118.5 431.4,119.8 431.1,120.6 432,122 434.6,123.3 436,125.5 439.1,127.7 441.3,127.7 441.9,128.3 441.2,128.8 443.7,129.8 445.7,130.6 448.1,132 447.9,133.5 446.4,132.3 444,131.8 442.9,133.6 444.9,134.6 444.6,136 443.5,136.1 442.1,138.4 441,138.6 440.9,137.8 441.5,136.4 442,135.8 440.9,134.2 440,132.9 438.9,132.5 438.1,131.4 436.3,130.9 435.1,129.8 433.1,129.6 430.9,128.4 428.4,126.6 426.5,125.1 425.6,122.4 424.2,122.1 422,121.2 420.8,121.6 419.2,122.8 418.1,123 415.7,124.6 410.3,123.8 406.4,124.7 406.1,126.3 406.3,127.9 403.7,129.7 400.2,130.3 400,131.2 398.3,132.7 397.2,134.9 398.3,136.4 396.7,137.6 396.1,139.4 394.1,139.9 392.1,142 388.6,142 386,142 384.3,142.9 383.2,143.9 381.9,143.7 380.9,142.8 380.1,141.3 377.6,140.8 376.4,141.5 375,141.2 373.6,141.5 374,139.3 373.8,137.7 372.6,137.4 371.9,136.4 372.2,134.6 373.3,133.7 373.5,132.6 374.1,130.9 374.1,129.8 373.6,128.8 373.5,127.9 373.6,126 372.5,124.8 376.4,122.9 379.7,123.4 383.4,123.3 386.2,123.8 388.5,123.7 392.9,123.8 394.3,122.1 394.8,116.8 392,113.9 390.1,112.6 386,111.5 385.7,109.6 389.2,109 393.7,109.7 392.8,106.6 395.4,107.8 401.6,105.7 402.4,103.4 404.7,102.9 406.8,102.4 408.2,101.6 410.4,97.7 414,96.5 416.2,96.6 416.7,96 418.9,95.9 419.4,96.5 421.2,95.1 420.6,94.1 420.4,92.6 419.3,91.1 419.2,88.3 419.6,87.6 420.3,86.8 422.6,86.6 423.5,85.9 425.6,85.1 425.5,86.5 424.8,87.4 425.1,88.2 426.6,88.6 425.9,89.6 425.2,89.3 423.3,91.2 424.1,92.5 424.2,93.6 426.8,94.2 426.8,95.2 429.5,94.7 430.9,93.9 434,95 435.2,95.9 437,95.1 441.1,93.8 444.3,92.9 447,93.4 449.8,94 450.3,92.9 453.9,92 453.2,89.7 453.1,87.7 454.3,86 456.7,85.1 458.9,87.1 461,87 461.4,85 461.5,83.4 460.6,83.7 458.9,82.7 458.6,81.2 461.8,80.4 465,80.1 467.9,80.5 470.5,80.4 473.3,78.9 470.5,77.6 465.8,77.9 461.4,78.8 457.2,79.4 455.6,77.9 453,77.1 453.4,74.4 452,72 453.1,70.4 455.3,68.7 460.9,65.8 462.6,65.2 462.2,64.1 458.6,62.8 454.3,63.5 452,65.4 452.5,67.1 448.6,69.3 443.8,71.6 442.1,75.4 444,77.3 446.6,78.8 444.4,81.8 441.7,82.5 441,87 439.6,89.5 436.4,89.3 435,91.4 432,91.5 431,89 428.8,85.9 426.6,82.1 424.8,80.4 419.8,83.6 416.4,84.2 412.7,82.8 411.8,79.9 410.8,73.7 413.2,71.9 419.9,69.7 424.8,66.9 429.3,63.1 435.2,57.9 439.3,55.9 445.9,52.5 451.3,51.3 455.4,51.5 459,49.2 463.6,49.3 468,48.8 476,50.8 472.9,51.5 475.8,53.2 478.2,52.3 482.5,53.9 489.5,54.5 499.4,57.6 501.5,58.9 501.9,60.7 499.3,62.1 495.3,62.8 483.7,60.7 481.9,61.1 486.3,63.1 487.1,67.1 490.5,67.9 492.5,68.6 492.7,67.3 491,66.1 492.5,65.1 498.9,66.8 500.9,66.1 499,64.2 504.5,61.5 506.9,61.7 509.4,62.6 510.6,60.8 508.2,59.1 509.2,57.5 507.1,55.9 514.2,56.7 515.9,58.2 512.8,58.6 513,60.1 515.2,61 519,60.4 519.3,58.7 524.4,57.4 532.7,55.1 534.6,55.2 532.5,56.9 535.6,57.1 537.2,56.2 541.9,56.1 545.4,55 548.6,56.6 551.1,54.9 548.1,53.3 549.2,52.4 556.8,53.2 560.5,54.1 570.3,57.2 571.6,55.7 568.7,54.3 565.4,53.5 566,52.2 564.1,50.1 563.8,49.2 567.8,46.8 568.8,44.3 570.5,43.8 577.2,44.5 578.1,46 576.4,48.2 578.1,49.1 579.4,50.9 579.8,54.6 583,56.3 582.4,58.1 578.5,61.9 581.4,62.3 582.2,61.4 584.8,60.7 585.1,59.3 587,58 585.1,56.5 585.8,54.7 583,54.5 582,53 583.3,50.3 579.4,48.1 583.4,46.3 582.3,44.4 583.5,44.3 585.2,45.8 585,48.4 587.8,48.9 586.1,46.9 589.9,45.9 595,45.7 600,47.3 597.2,45 596,42.1 600.1,41.6 606.1,41.7 611.3,41.4 608.8,40 611.1,38.2 613.8,38.1 618.1,36.8 624.4,36.4 625,35.7 631.3,35.4 633.5,36 638.4,34.6 642.9,34.6 643.1,33.5 644.9,32.3 650.2,31.2 654.7,32.1 651.7,32.8 657.4,33.2ZM531.6,129.5 533.2,131.5 534.5,131.6 535.4,132.3 533.2,132.5 532.9,134.6 532.5,135.6 531.6,136.2 531.8,137.5 532.9,139.5 535.5,140.1 537.5,141.4 541.5,141.9 545.7,141.2 545.2,138.7 545.3,135.8 543.1,134.9 543.6,133.1 541.7,132.9 542.1,130.6 544.7,131.3 547,130.4 544.8,128.8 543.9,127.3 541.8,128 541.7,129.9 540.7,128.2 540.5,127.5 541,126.4 540.4,125.5 537.1,124.5 535.6,122.1 534,121.4 533.8,120.6 536.5,120.8 536.4,118.8 538.6,118.4 541,118.8 541.2,116.2 540.5,114.5 537.8,114.6 535.4,114 532.5,115.2 530,115.7 529,117.3 526.4,117.8 524.1,120.6 526.8,123.1 526.7,124.9 530,128.1 531.6,129.5ZM171,31.7 169.9,31.8 165.4,31.6 165.1,30.8 169.9,30.9 171.4,31.4ZM131.7,31.2 126.9,32 123.7,31.1 126,30.3 129.7,30 132.9,30.4 131.7,31.2ZM457.7,30.8 452.4,31.9 448.1,31.3 449.7,30.6 448.2,29.7 453.1,29.2 454.2,30.2 457.7,30.8ZM134.1,28.8 130.9,29.3 126.9,29.3 130,28.1 131.2,28.2 134.1,28.8ZM166.8,30.2 163,30.8 161.3,30.2 160.7,29.2 160.9,28 164,28.2 165.3,28.3 167.8,29.3 166.8,30.2ZM156.9,29.5 157.4,30.6 153.5,30.3 149.9,29.5 144.6,29.4 147.3,28.6 144.6,27.9 144.9,26.9 149.5,27.3 155.6,28.2 156.9,29.5ZM651.2,29.6 638.1,30.6 641,27.1 642.9,26.8 644.7,26.9 651.5,28.5 651.2,29.6ZM441.7,25.8 449.8,27.8 443.8,28.9 442.6,30.9 440.5,31.4 439.5,33.6 436.6,33.7 431.3,32.1 433.4,31.1 429.8,30.3 425,28.1 423,25.9 429.5,25 430.9,25.9 434.3,25.9 435.1,25 438.6,24.9 441.7,25.8ZM458.7,23.9 463.5,24.8 460.1,26.3 453.2,26.6 446.1,26.2 445.6,25.4 442.2,25.4 439.5,24.1 446.8,23.4 450.3,24 452.6,23.2 458.7,23.9ZM520,23.5 516.8,23.9 514.7,24.1 511.8,25 509.1,24.3 510.3,23.5 504.9,23.4 509.5,22.9 513.1,22.9 513.7,23.6 515,23 517.1,22.5 520.8,23.1 520,23.5ZM638.2,28 633.1,28.4 626.1,27.6 621.7,26.5 619.1,24.6 615.7,24.1 621.2,22.2 626.1,21.6 631.2,23 637.8,25.6 638.2,28ZM189.6,25.9 192.2,26.8 188.6,27.6 183.4,29.6 179.1,29.8 174.2,29.5 172,28.4 172.5,27.4 174.6,26.7 170.2,26.7 167.9,25.8 166.9,24.6 169.1,23.4 171,22.6 173.6,22.4 172.8,21.7 178.3,21.6 180.8,23 184.6,23.6 188.3,24.1 189.6,25.9ZM236.6,16.6 242.9,16.8 247.8,17.2 252,17.9 251.7,18.6 245.6,19.8 239.7,20.3 237.4,20.9 242.5,20.9 236.5,22.6 232.4,23.3 227.6,25.5 222.6,26 220.9,26.5 213.5,26.8 216.7,27.2 214.9,27.6 216.5,29 213.9,29.9 209.9,30.7 208.5,31.7 204.8,32.5 209.1,33 209,33.7 202,35.3 195.9,34.6 188.6,35 185.1,34.7 180.5,34.5 180.7,33.2 185.4,32.6 184.9,30.7 186.4,30.5 192.5,31.6 189.8,29.9 186.1,29.4 188.4,28.4 192.9,27.7 193.9,26.8 190.9,25.7 190.4,24.3 196.9,24.4 198.6,24.7 202.7,23.7 197.4,23.4 189,23.6 185.2,22.7 183.6,21.6 181.1,20.8 181,19.9 184.7,19.4 187.5,19.3 192.3,18.8 196.1,17.8 199,18 201.3,18.7 203.6,17.3 206.9,16.8 211.2,16.5 218.4,16.4 219.6,16.7 226.5,16.3 231.6,16.4 236.6,16.6ZM334.3,15.5 348.8,17.6 344.3,18.7 335.3,18.8 322.5,19.1 323.6,19.5 332.1,19.2 339.1,20.2 343.8,19.3 345.7,20.3 342.9,21.9 349,20.9 360.6,19.8 367.7,20.4 369,21.5 359.2,23.4 357.8,24.1 350.1,24.5 355.6,24.7 352.7,26.6 350.6,28.4 350.4,31.4 353.2,33.1 349.4,33.3 345.4,34.1 349.7,35.5 350.1,37.8 347.5,38.1 350.5,40.4 345,40.6 347.8,41.7 346.9,42.6 343.4,43.1 340,43.1 342.9,44.9 342.8,46.1 338,45 336.7,45.7 340,46.4 343.1,48 343.8,50.2 339.4,50.7 337.5,49.7 334.6,48.1 335.3,50 332.2,51.4 338.8,51.5 342.2,51.7 335.3,54 328.3,56.1 320.9,57.1 318.1,57.1 315.4,58.1 311.5,61 305.9,62.9 304.1,63 300.6,63.6 296.9,64.3 294.5,65.9 294.2,67.8 292.7,69.6 288.2,71.8 288.9,73.9 287.5,76.1 285.8,78.7 282.1,78.9 278.6,76.7 273.5,76.7 271.2,75.2 269.9,72.6 266,69.2 265,67.4 265.1,65 262,62.5 263.3,60.5 261.8,59.6 264.9,56.4 268.9,55.4 270.1,54.3 271,52.2 267.9,53.1 266.5,53.5 264.2,53.9 261.3,53.1 261.5,51.2 262.7,49.8 265.1,49.7 270,50.5 266.1,48.7 264,47.8 261.5,48.2 259.5,47.5 262.8,45 261.5,44 260,42.1 257.6,39.3 254.8,38.2 255,37.1 248.9,35.5 243.8,35.3 237.2,35.4 231.2,35.6 228.7,34.8 224.9,33.1 231.5,32.2 236.4,32.1 226.3,31.4 221.1,30.3 221.8,29.2 231.3,27.9 240.4,26.6 241.6,25.7 235.4,24.7 237.8,23.6 246.6,21.7 250.1,21.4 249.4,20.2 255.2,19.5 262.6,19.1 269.9,19.1 272.3,19.9 278.9,18.4 284.3,19.4 287.6,19.6 292.4,20.5 287,19.1 287.6,17.9 295.8,16.3 304,16.4 307.2,15.4 315.6,15.2 334.3,15.5Z';
function world(){
 const [x,y]=project(points.India);
 let routes='',pins='';
 for(const [c,ds]of byCountry){
  const [u,v]=project(points[c]),home=c==='India',label=c+' · '+ds.length+(ds.length===1?' graduate':' graduates');
  const curve='M'+x+','+y+' Q'+((u+x)/2).toFixed(1)+','+(Math.min(v,y)-Math.min(110,Math.hypot(u-x,v-y)*.30)).toFixed(1)+' '+u+','+v;
  const nearby=Math.min(...[...byCountry.keys()].filter(other=>other!==c).map(other=>{
    const [px,py]=project(points[other]);return Math.hypot(u-px,v-py)
  }));
  const r=home?8:Math.min(7.6,nearby*.44,3.25+Math.sqrt(ds.length)*.8);
  const hit=home?16:Math.min(r+8,nearby*.78);
  if(!home)routes+='<path data-flight="'+esc(c)+'" d="'+curve+'" pathLength="100" class="flight'+(ds.length>=4?' major':'')+'"/>';
  pins+='<a href="'+destination(c)+'" class="map-pin'+(home?' origin':'')+'" data-city="'+esc(c)+'" aria-label="'+esc(label)+'" tabindex="0" transform="translate('+u+' '+v+')"><title>'+esc(label)+'</title><circle r="'+hit+'" class="target"/><circle r="'+r+'" class="point"/>'+(home?'<path d="M-6 8l-19 27h-38" fill="none" stroke="#fbce81" stroke-width="1.6"/><text x="-32" y="57" text-anchor="middle">DSE</text>':'')+'</a>';
 }
 return '<section aria-label="Alumni around the world" class="world">'+
 '<div class="world-head"><span>Alumni around the world</span><button type="button" data-photo="open" class="campus-toggle"><svg width="16" height="16" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.65" fill="none" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M3 18l5-4 3 2 5-6 5 6"/></svg>Campus photos</button></div>'+
 '<a href="#workplaces" class="map-skip">Skip map and choose a country</a>'+
 '<svg class="worldplot" role="group" aria-label="Select a destination to see past and present appointments" viewBox="-68 0 1006 408"><defs><linearGradient id="land" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#34617c"/><stop offset="1" stop-color="#244861"/></linearGradient></defs>'+
 '<path fill="url(#land)" stroke="#6490a8" stroke-width=".72" stroke-linejoin="round" d="'+coastline+'"/><g class="arcs">'+routes+'</g>'+pins+'</svg>'+
 '<div class="world-foot"><span class="map-label" data-default="Past and present appointments">Past and present appointments</span>'+countrySelect()+'</div></section>'
}
document.addEventListener('change',e=>{
 if(e.target.matches?.('.countries')){
  const key=e.target.value;
  location.hash=key?destination(key):'#international'
 }
});
function highlightRoute(e){
 const pin=e.target.closest?.('[data-city]');
 if(!pin)return;
 const plot=pin.closest('.world'),label=plot.querySelector('.map-label');
 const active=e.type==='focusin'||e.type==='pointerover';
 label.textContent=active?pin.getAttribute('aria-label'):label.dataset.default;
 plot.querySelectorAll('[data-flight]').forEach(el=>el.classList.toggle('selected',active&&el.dataset.flight===pin.dataset.city))
}
for(const event of ['pointerover','pointerout','focusin','focusout'])document.addEventListener(event,highlightRoute);

const listState=()=>({q:'',batch:'',field:'',advisor:'',sector:'',kind:'',order:'featured',page:0,extra:false,display:'Grid'});
let directoryState=listState(),careerState={...listState(),order:'az'},instState={q:'',kind:'highlight',page:0},prevRoute='',sourceRoute='graduates',selection=[],sy=0,expanded='',pageSize=20;
for(const d of data)d.search=plain([d.name,d.recordName,d.aliases,d.last,d.notable,d.notableRole,d.area,directoryYear(d),d.international?.label,d.supervisor,d.role,d.thesis,d.city,d.country,d.short,d.workplace,...d.career.flatMap(g=>[g.country,g.org,...g.roles.map(r=>r[1])])].join(' '));
const discoverIcon='<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" aria-hidden="true"><path d="M3 6h2c5 0 9 12 14 12h2m-4-4 4 4-4 4M3 18h2c2 0 3-1.4 5-3.6M14 9c2-2.3 3-3 5-3h2m-4-4 4 4-4 4"/></svg>';
let lastDiscovery='',periodTarget='';
// Keep the same person discoverable with dotted, spaced and joined initials.
const cleanQuery=q=>plain(q).replace(/^(?:dr|doctor|prof|professor)\s+/,'');
const nameKey=q=>cleanQuery(q).replace(/[^a-z0-9]/g,'');
const matches=(x,q)=>cleanQuery(q).split(' ').every(w=>x.includes(w))||
 (!!nameKey(q)&&x.replace(/[^a-z0-9]/g,'').includes(nameKey(q)));
// The register records supervision. Membership of the department is checked separately.
const dseFaculty=new Set(["A. K. Dasgupta", "A. K. Sengupta", "A. L. Nagar", "A. M. Khusro", "Abhijit Banerji", "Aditya Bhattacharjea", "Amartya Sen", "Amit Bhaduri", "Anirban Kar", "Ashwini Deshpande", "B. L. Pandit", "B. N. Ganguli", "Badal Mukherji", "Deepti Goel", "Dharma Kumar", "Dibyendu Maiti", "Farzana Afridi", "G. S. Raychaudhuri", "J. Krishnamurty", "J. V. Meenakshi", "Jagdish Bhagwati", "Jean Drèze", "K. A. Naqvi", "K. L. Krishna", "K. N. Raj", "K. Sundaram", "Kaushik Basu", "M. D. Chaudhuri", "Manmohan Singh", "Mausumi Das", "Om Prakash", "P. K. Pattanaik", "Pami Dua", "Parikshit Ghosh", "Partha Sen", "Pranab K. Bardhan", "Pulin B Nayak", "R. K. Das", "Raj Krishna", "Ram Singh", "Rohini Somanathan", "S. B. Gupta", "Shreekant Gupta", "Sudhir Shah", "Sugata Bag", "Sunil Kanwar", "Surender Kumar", "Suresh D. Tendulkar", "T. C. A. Anant", "Tapan Raychaudhuri", "Uday Bhanu Sinha", "V. K. R. V. Rao", "V. N. Pandit"]);
const allAdvisors=[...new Set(data.flatMap(advisors))];
const advisorList=allAdvisors.filter(n=>dseFaculty.has(n)).sort((a,b)=>a.localeCompare(b));
const advisorKeys=new Map(allAdvisors.map(n=>[nameKey(n),n]));
// The records use several spellings for the same Economics faculty members.
for(const [name,variants] of [
 ['Aditya Bhattacharjea',['Aditya Bhattacharya','Aditya Bhattacharjee']],
 ['Badal Mukherji',['Badal Mukhopadhyay','B. Mukhopadhyaya']],
 ['M. D. Chaudhuri',['Mrinal Datta Chaudhuri','Mrinal K. Datta Chaudhuri','M. K. D. Choudhuri']],
 ['Jagdish Bhagwati',['J. Bhagwati']],
 ['Amartya Sen',['A. K. Sen']],
 ['Pranab K. Bardhan',['Pranab Bardhan']]
]){
 for(const variant of variants)if(!advisorKeys.has(nameKey(variant)))advisorKeys.set(nameKey(variant),name);
}
const personKeys=new Map(data.map(d=>[d,[d.name,d.recordName||'',...(d.aliases||'').split(' · ')].map(nameKey).filter(Boolean)]));
const features=[
 ['current','Current affiliation'],['deceased','In memoriam'],['supervisor','Named advisor'],
 ['thesis','Doctoral thesis'],['personal','Personal website or CV'],['photo','Portrait'],
 ['first','First appointment after the PhD'],['continuing','Appointments spanning the PhD'],
 ['immediate','Postdoctoral fellowships']
];
const featureLabels=Object.fromEntries(features);
// Group by convocation year. Keep the individual ceremonies available when a year has two.
const ceremonies=new Map(data.filter(d=>d.batch).map(d=>[String(d.batch.number),d.batch]));
const batchYears=new Map();
for(const [number,b] of [...ceremonies].sort(([a],[b])=>b-a)){
 const year=String(b.year);
 if(!batchYears.has(year))batchYears.set(year,[]);
 batchYears.get(year).push(number);
}
const batchDetail=b=>String(b.year)+(batchYears.get(String(b.year)).length>1?' · '+b.month:'');
const batchLabel=key=>'Batch '+(ceremonies.has(key)?batchDetail(ceremonies.get(key)):key);
const batchOptions=[['','Recent graduates'],['all','All recorded batches']];
for(const [year,numbers] of batchYears){
 batchOptions.push([year,batchLabel(year)]);
 if(numbers.length>1)for(const n of numbers)batchOptions.push([n,batchLabel(n)]);
}
function batchKey(key){
 if(key==='all'||batchYears.has(key))return key;
 const b=ceremonies.get(key);
 if(!b)return '';
 // Old links use the ceremony number even when only one ceremony was held.
 return batchYears.get(String(b.year)).length===1?String(b.year):key;
}
function batchControl(s){
 return '<div class="batch-control"><label for="batch">Batch</label>'+
  picker('batch','Batch by convocation year',batchOptions,s)+
  '<span>The batch year is the year of the DU convocation.</span></div>';
}
function hasFeature(d,k){
 if(k==='immediate')return [d.immediateRole,...d.career.flatMap(g=>g.roles.map(r=>r[1]))].some(r=>/post[- ]?doctoral\b.*\bfellow/i.test(r||''));
 if(k==='personal')return !!d.personal||!!d.cv||/\bcv\b|vitae/i.test(d.profile?.[0]||'');
 return !!d[k];
}
const optionTypes={
 advisor:['All DSE advisors',advisorList.map(n=>[n,advisorName(n)])],
 field:['All fields',allFields.map(n=>[n,n])],
 sector:['All sectors',allsectors.map(n=>[n,n])],
 kind:['All profiles',features]
};
function profilesIn(y,work,memorial,batch=''){
 const eligible=y===2020&&!memorial&&batch
  ?data.filter(d=>d.batch&&(batch==='all'||String(d.batch.year)===batch||String(d.batch.number)===batch))
  :y?cohort(y):data;
 return eligible.filter(d=>(!work||d.career.length)&&(!memorial||d.deceased));
}
function makePredicate(s){
 const q=cleanQuery(s.q),key=nameKey(q),exact=advisorKeys.get(key);
 const yearQuery=q.match(/^(batch(?: of)? )?(\d{4})$/);
 const searchMatch=yearQuery
  ?d=>(yearQuery[1]?d.batch?.year:directoryYear(d))===Number(yearQuery[2])
  :exact?d=>advisors(d).includes(exact)||personKeys.get(d).includes(key):d=>matches(d.search,q);
 return d=>(!s.field||s.field===d.area)&&(!s.advisor||advisors(d).includes(s.advisor))&&
  (!s.sector||d.sector===s.sector)&&(!s.kind||hasFeature(d,s.kind))&&
  (!q||searchMatch(d));
}
function facetOptions(k,group,s,work,memorial){
 const [title,entries]=optionTypes[k], available=new Set();
 if(k==='kind'){
  for(const [f] of entries)if(group.some(d=>hasFeature(d,f)))available.add(f);
  if(!work)available.delete('deceased');
  if(memorial)available.delete('current');
 }else for(const d of group){
  if(k==='advisor')for(const a of advisors(d))available.add(a);
  else available.add(k==='field'?d.area:d.sector)
 }
 // A retained filter stays visible even if the visitor switches to an empty cohort.
 return [['',title],...entries.filter(([v])=>available.has(v)||v===s[k])];
}
// Each control can change independently. Disable choices excluded by the other filters.
function updateChoices(group,s,work,memorial){
 for(const key of Object.keys(optionTypes)){
  const control=$(key);
  if(!control.options)continue;
  const candidates=group.filter(makePredicate({...s,[key]:''}));
  const values=new Set(facetOptions(key,candidates,s,work,memorial).map(([v])=>v));
  for(const option of control.options)option.disabled=!values.has(option.value);
  control.disabled=control.options.length===1;
 }
}
const institutionVariants=new Map([
 ['St Stephen’s College','St. Stephen’s College'],['Lakshmi Bai College','Lakshmibai College'],
 ['SGTB Khalsa College','Sri Guru Tegh Bahadur Khalsa College'],
 ['NCAER','National Council of Applied Economic Research'],
 ['ICRIER','Indian Council for Research on International Economic Relations'],
 ['UN ESCAP','UN Economic and Social Commission for Asia and the Pacific'],
 ['Asian Development Bank, Manila','Asian Development Bank'],
 ['World Bank, Washington','World Bank'],
 ['Ford Foundation, New Delhi','Ford Foundation'],
 ['Agricultural Economic Research Centre, University of Delhi','Agricultural Economics Research Centre, University of Delhi'],
 ['Agricultural Economics Research Centre, DU','Agricultural Economics Research Centre, University of Delhi'],
 ...['Hindu College','Shivaji College','Miranda House','Kirori Mal College','Ramjas College','Shri Ram College of Commerce'].map(n=>[n+', University of Delhi',n])
]);
const institutionName=n=>institutionVariants.get(n)||n;
const institutionTerms=new Map();
for(const [alias,standard]of institutionVariants)institutionTerms.set(standard,(institutionTerms.get(standard)||'')+' '+alias);
const institutionModes=['highlight','current','last','any','first'];
function selectedRoute(s,y=null,work=false,memorial=false,inst=false){
 const params=new URLSearchParams();
 let route=inst?'institutions':work?'careers':memorial?'in-memoriam':y?'decade':'graduates';
 if(y)route+='/'+y;
 if(s.q)params.set('q',s.q);
 if(!inst){
  if(y===2020&&!memorial&&s.batch)params.set('batch',s.batch);
  if(s.advisor){
   if(route==='graduates')route='advisor/'+encodeURIComponent(s.advisor);
   else params.set('advisor',s.advisor);
  }
  if(s.field){
   if(route==='graduates')route='field/'+encodeURIComponent(s.field);
   else params.set('field',s.field);
  }
  if(s.sector)params.set('sector',s.sector);
  if(s.order!==(work?'az':'featured'))params.set('order',s.order);
  if(!work&&s.display==='List')params.set('view','list');
 }
 if(s.kind&&(!inst||s.kind!=='highlight')&&!(memorial&&s.kind==='current'))params.set('kind',s.kind);
 if(s.page)params.set('page',s.page+1);
 return route+(params.toString()?'?'+params:'');
}
function readFilters(section,key,search){
 const params=new URLSearchParams(search||''),work=section==='careers';
 const q=params.get('q')||'',page=Number(params.get('page'));
 const common={q,page:Number.isSafeInteger(page)&&page>=1&&page<=data.length?page-1:0};
 const kind=params.get('kind');
 if(section==='institutions')return {...common,kind:institutionModes.includes(kind)?kind:'highlight'};
 const s={...listState(),...common};
 if((section==='decade'||work)&&key==='2020')s.batch=batchKey(params.get('batch'));
 let decoded='';try{decoded=decodeURIComponent(key||'')}catch{}
 const teacher=section==='advisor'?decoded:params.get('advisor');
 const area=section==='field'?decoded:params.get('field');
 if(teacher){
  const name=advisorKeys.get(nameKey(teacher));
  if(dseFaculty.has(name))s.advisor=name;
  else if(name&&!s.q)s.q=name;
 }
 if(allFields.includes(area))s.field=area;
 if(allsectors.includes(params.get('sector')))s.sector=params.get('sector');
 if(features.some(([k])=>k===kind)&&(work||kind!=='deceased')&&!(section==='in-memoriam'&&kind==='current'))s.kind=kind;
 const orders=work?['az','recent','old']:['featured','portraits','az','recent','old'];
 s.order=orders.includes(params.get('order'))?params.get('order'):orders[0];
 if(!work&&params.get('view')==='list')s.display='List';
 s.extra=!!(s.advisor||s.sector||s.kind);
 return s;
}
function syncRoute(route){
 if(typeof history==='undefined'||typeof history.replaceState!=='function')return;
 if(location.hash!=='#'+route)history.replaceState(null,'','#'+route);
 prevRoute=route;
}
function periodLinks(y,s,work,memorial){
 const target=v=>'#'+selectedRoute({...s,page:0},v,work,memorial);
 const link=(v,label)=>'<a href="'+esc(target(v))+'" aria-current="'+(!v?!y:v===y)+'">'+label+'</a>';
 const m=selectedRoute({...s,page:0},y,false,!memorial);
 return link(null,'All years')+decades.map(v=>link(v,period(v))).join('')+
  (work?'':'<a class="memorial-link" href="#'+esc(m)+'" aria-current="'+memorial+'" aria-label="'+(memorial?'Clear In memoriam filter':'Show In memoriam profiles')+'">In memoriam'+(memorial?'<span aria-hidden="true">×</span>':'')+'</a>');
}
function scopeText(y,work,memorial,s){
 const active=[s.advisor&&advisorName(s.advisor),s.sector,featureLabels[s.kind],s.field].filter(Boolean);
 const year=y?period(y):'All years';
 if((s.batch||!y)&&!active.length&&!s.q)return '';
 const allYears=selectedRoute({...s,page:0},null,work,memorial);
 const label=(s.batch?active:[year,...active]).map(esc).join(' <span aria-hidden="true">·</span> ');
 return '<span>'+label+'</span>'+(y?'<a href="#'+esc(allYears)+'">Search all years</a>':'');
}

function search(s,placeholder,filters=true,discover=true){
 return '<div class="commands"><label class="search">'+magnify+'<input type="search" id="q" value="'+esc(s.q)+'" placeholder="'+placeholder+'" aria-label="'+placeholder+'"><kbd>/</kbd></label>'+(discover&&s===directoryState?'<button type="button" id="discover" aria-label="Surprise me with a graduate profile" title="Explore a random profile in these results">'+discoverIcon+'<span>Surprise me</span></button>':'')+(filters?'<button class="primary" id="filter" aria-expanded="'+s.extra+'" aria-controls="filters">'+sliders+'Filters</button>':'')+'</div>'
}
function pageControls(s,n){
 const pages=Math.ceil(n/pageSize);
 if(pages<2)return '';
 return '<div class="pager"><button data-move="-1" '+(!s.page?'disabled':'')+'>Previous</button><span>'+(s.page+1)+' of '+pages+'</span><button data-move="1" '+(s.page+1>=pages?'disabled':'')+'>Next</button></div>'
}
function turn(s,draw){
 $('results').onclick=e=>{
  const b=e.target.closest('[data-move]');if(!b)return;
  s.page+=Number(b.dataset.move);expanded='';draw();
  const results = $('results');
  results.tabIndex=-1;
  results.focus({preventScroll:true});
  $('controls').scrollIntoView({block:'start'})
 }
}
function careerRow(d){
 const subhead=d.current?d.area:position(d)||d.area;
 const current=d.current?affiliation(d):
  (employer(d)?'<span class="kicker">'+affiliationLabel(d)+'</span>':'')+esc(employer(d)||d.career.at(-1)?.org);
 return '<details class="career" data-id="'+d.slug+'" '+(expanded===d.slug?'open':'')+'><summary>'+portrait(d)+
  '<div class="label"><strong>'+esc(graduateName(d))+'</strong>'+(subhead?'<span>'+esc(subhead)+'</span>':'')+'</div>'+
  '<div class="employer">'+current+cardLinks(d,employer(d),path(d))+'</div><span class="plus" aria-hidden="true"></span></summary>'+
  '<div class="inside">'+timeline(d)+'<a class="full" href="'+path(d)+'">View full profile </a>'+sources(d)+'</div></details>'
}
// A shared display preference changes only the spacing of the published cards.
const wideGrid = matchMedia('screen and (min-width: 1200px)');
let preferCompact = false;
function viewPicker(withList=false){
 const items = withList ? ['Compact','Grid','List'] : ['Compact','Grid'];
 return '<div class="tabs view-picker" role="group" aria-label="Profile layout">'+
  items.map(name=>'<button type="button" id="'+name+'">'+name+'</button>').join('')+'</div>';
}
function showLayout(){
 const picker = document.querySelector('.view-picker');
 const list = picker && $('List') && directoryState.display === 'List';
 const dense = Boolean(picker && !list && wideGrid.matches && preferCompact);
 $('main').classList.toggle('compact-cards',dense);
 if (!picker) return;
 const chosen = list ? 'List' : dense ? 'Compact' : 'Grid';
 for (const option of picker.querySelectorAll('button')) {
  option.setAttribute('aria-pressed',String(option.id===chosen));
 }
}
wideGrid.addEventListener('change',showLayout);
document.addEventListener('click',event=>{
 const option = event.target.closest('.fr-page .view-picker button');
 if(!option)return;
 preferCompact = option.id==='Compact';
 showLayout();
});
function vivaSection(degree){
 const items=notices.filter(n=>n?.degree===degree && departmentPDF(n.dse_url) &&
  typeof n.name==='string' && n.name.trim() && typeof n.thesis==='string' && n.thesis.trim() &&
  typeof n.date==='string' && /^\d{4}-\d{2}-\d{2}$/.test(n.date) && Number.isFinite(Date.parse(n.date)) &&
  new Date(n.date).toISOString().slice(0,10)===n.date);
 if(!items.length)return '';
 const heading=(degree==='phd'?'PhD':'MPhil')+' viva notices';
 return '<section class="original-roll" aria-label="'+heading+'"><h2>'+heading+'</h2>'+
 items.map(n=>'<p><strong>'+esc(n.name)+'</strong> · Scheduled for '+esc(new Date(n.date).toLocaleDateString('en-IN',{timeZone:'UTC',day:'numeric',month:'long',year:'numeric'}))+'<br>'+esc(n.thesis)+'<br>'+external(n.dse_url,'Department notice ↗','record-link')+'</p>').join('')+
 '<small>A viva notice announces an examination. Only confirmed degrees count towards the alumni total.</small></section>';
}
function listing(y,work=false,memorial=false){
 const s=work?careerState:directoryState;
 const showBatches=y===2020&&!memorial;
 const group=profilesIn(y,work,memorial,s.batch);
 const base=profilesIn(y,false,memorial,s.batch);
 const cohortText=s.batch==='all'?' across all recorded batches':s.batch?' in '+batchLabel(s.batch):y===2020?' in the recent cohort':y?' in the '+period(y):' in the directory';
 const facet=(key,title)=>picker(key,title,facetOptions(key,group,s,work,memorial),s);
 const intro=memorial?'<div class="eyebrow">Doctoral alumni</div><h1>In memoriam</h1>':'';
 $('main').innerHTML=(work||memorial?'':home(y,s.batch,base.length))+'<div class="frame content '+(work?'':memorial?'memorial':'directory')+'">'+intro+(work?'<div class="eyebrow">Doctoral alumni</div><h1>Career histories</h1><p class="coverage">Explore documented appointments, affiliations and project roles for '+group.length+' of the '+base.length+(base.length===1?' graduate':' graduates')+cohortText+'. <a href="'+('#'+esc(selectedRoute({...listState(),batch:s.batch},y)))+'">View all graduates</a></p>':'')+
 search(s,work?'Name, role or institution':'Name, thesis or institution',true,!memorial)+
 '<div id="filters" '+(s.extra?'':'hidden')+'>'+facet('advisor','DSE thesis advisor')+facet('sector','Sector')+facet('kind','Profile features')+'<button class="text" id="reset">Clear filters</button></div>'+
 '<div class="decadelinks" id="periodLinks">'+periodLinks(y,s,work,memorial)+'</div>'+(showBatches?batchControl(s):'')+(showBatches&&!work&&!s.batch?vivaSection('phd'):'')+'<div id="scope" class="filter-scope"></div>'+
 '<div id="controls"><div id="total" role="status"></div><div class="tools">'+facet('field','Broad field of economics')+picker('order','Sort alumni',work?[['az','Name A–Z'],['recent','Newest first'],['old','Earliest first']]:[['featured','Sort by'],['portraits','Portraits first'],['az','Name A–Z'],['recent','Newest first'],['old','Earliest first']],s)+ (work?'':viewPicker(true))+'</div></div><div id="results"></div></div>';
 const draw=()=>{
  const ds=group.filter(makePredicate(s));
  ds.sort((a,b)=>s.order==='featured'?(s.batch?b.batch.year-a.batch.year||abc(a,b):byFeature(a,b)):s.order==='az'?abc(a,b):s.order==='portraits'?Number(!!b.photo)-Number(!!a.photo)||abc(a,b):s.order==='recent'?(listingYear(b)||0)-(listingYear(a)||0)||abc(a,b):(listingYear(a)||3000)-(listingYear(b)||3000)||abc(a,b));
  selection=ds;s.page=Math.max(0,Math.min(s.page,Math.ceil(ds.length/pageSize)-1));
  updateChoices(group,s,work,memorial);
  $('periodLinks').innerHTML=periodLinks(y,s,work,memorial);
  $('scope').innerHTML=scopeText(y,work,memorial,s);
  const part=ds.slice(s.page*pageSize,(s.page+1)*pageSize);
  $('total').innerHTML=ds.length+(ds.length===1?' graduate':' graduates')+(s.q||s.sector||s.kind||s.field||s.advisor?' <button id="clear" class="text">Reset</button>':'');
  $('filter').innerHTML=sliders+'Filters'+(s.sector||s.kind||s.advisor?' · '+[s.sector,s.kind,s.advisor].filter(Boolean).length:'');
  if(!work&&!memorial){
   $('discover').disabled=!ds.length;
   $('discover').onclick=()=>{
    const pool=ds.filter(d=>ds.length===1||d.slug!==lastDiscovery);
    if(!pool.length)return;
    const target=pool[Math.floor(Math.random()*pool.length)];
    lastDiscovery=target.slug;sy=window.scrollY;location.hash=path(target)
   }
  }
  if(!work)showLayout();
  $('results').innerHTML=(!ds.length?(memorial?'<p class="empty-memorial">No memorial profiles match this selection. <a href="#in-memoriam" id="allMemorials">View all memorial profiles</a></p>':'<p>No graduates match this selection. Try another name or reset the filters.</p>'):work?'<div class="rows">'+part.map(careerRow).join('')+'</div>':'<div class="cards '+s.display+'">'+part.map(d=>card(d,'',!s.batch||s.batch==='all',s.display)).join('')+'</div>')+pageControls(s,ds.length);

  if($('clear'))$('clear').onclick=reset
 };
 const refresh=()=>{draw();syncRoute(selectedRoute(s,y,work,memorial))};
 function reset(){
  Object.assign(s,{...listState(),display:s.display,order:work?'az':'featured',extra:s.extra});
  syncRoute(selectedRoute(s,y,work,memorial));listing(y,work,memorial)
 }
 $('filter').onclick=()=>{s.extra=!s.extra;$('filters').hidden=!s.extra;$('filter').setAttribute('aria-expanded',String(s.extra))};
 $('q').oninput=e=>{s.q=e.target.value;s.page=0;refresh()};
 $('reset').onclick=reset;
 if(showBatches)$('batch').onchange=e=>{
  const state={...s,batch:e.target.value,page:0};
  const route=selectedRoute(state,y,work,memorial);
  if(s.extra)periodTarget=route;
  location.hash='#'+route
 };
 for(const key of ['sector','kind','field','advisor','order'])$(key).onchange=e=>{s[key]=e.target.value;s.page=0;refresh()};
 if(!work)for(const t of ['Compact','Grid','List'])$(t).onclick=()=>{
  if(t!=='List')preferCompact=t==='Compact';
  s.display=t==='List'?'List':'Grid';
  refresh()
 };
 turn(s,refresh);draw()
}
function memorialSource(person){
 if(!person.deceased)return '';
 const url=publicLink(person.memorial);
 const citation=url?external(url,(person.memorialLabel||'View source')+' ↗','memorial-source'):esc(person.memorialLabel);
 if(!citation)return '';
 return '<div class="memorial-citation"><span>Memorial source</span> '+citation+'</div>';
}
function profile(d){
 let list=selection.includes(d)?selection:[...data].sort(abc);
 const at=list.indexOf(d),prev=list[at-1],next=list[at+1];
 const facultyEntry=register.people.find(r=>r.alumnus===d.id);
 const links=[
  workEmail(d.email,d.office),
  facultyEntry&&'<a href="#faculty/'+facultyEntry.slug+'">DSE faculty profile</a>',
  d.personal&&external(d.personal[1],d.personal[2]?'Curriculum vitae':'Academic website'),
  d.profile&&external(d.profile[1],d.profile[2]?'Curriculum vitae':d.profile[1].includes('#:~:text=')?'Institutional directory':'Professional profile'),
  d.cv&&external(d.cv,'Curriculum vitae'),
  d.linkedin&&external(d.linkedin,'LinkedIn')
 ].filter(Boolean).join('');
 const thesis=d.thesis?'<section class="research"><div class="eyebrow">Doctoral thesis</div><h2><strong>'+esc(d.thesis)+'</strong></h2>'+advisorLine(d,true)+external(d.sources[d.thesisSource-1][1],'Thesis record ↗','record-link')+'</section>':advisorLine(d,true);
 const journey=d.international?.story?'<section class="journey"><h2>Academic background</h2><p>'+esc(d.international.story)+'</p></section>':'';
 const elsewhere=countryList(d);
 const batchText=d.batch?batchDetail(d.batch):'';
 const prize=d.iera&&d.sources[d.iera.ref-1];
 const award=prize?external(prize[1],'India Exim Bank · '+d.iera.label+', '+d.iera.year):'';
 const facts=[['Path to Delhi',d.international?.kind==='path'?'<a class="country-link" href="#international">'+esc(d.international.label)+'</a>':''],['Work locations',elsewhere.map(c=>'<a class="country-link" href="'+destination(c)+'">'+esc(c)+'</a>').join(' · ')],['Field',d.area?'<a class="fieldlink" href="#field/'+encodeURIComponent(d.area)+'">'+esc(d.area)+'</a>':''],['Batch',d.batch?.ref?external(d.sources[d.batch.ref-1][1],batchText):esc(batchText)],[d.yearType==='Award'?'Year of award':'PhD year',d.year!==d.batch?.year?d.year:''],['Thesis submitted',esc(d.submission)],['Thesis award',award],['Doctoral institution','Delhi School of Economics, University of Delhi'],['First appointment after the PhD',join([d.firstRole,d.first,d.firstYear])],['Postdoctoral fellowship',join([d.immediate,d.immediateRole,d.immediateYear])],['Sector',d.deceased?'':esc(d.sector)]];
 const pic=d.photoPage?'<a class="photolink" href="'+esc(publicLink(d.photoPage))+'" title="Portrait source" aria-label="Portrait source" target="_blank" rel="noopener noreferrer">'+portrait(d,true)+'</a>':portrait(d,true);
 const more=d.decade?cohort(d.decade).filter(a=>a!==d).sort((a,b)=>Number(!!b.photo)-Number(!!a.photo)||abc(a,b)).slice(0,3):[];
 $('main').innerHTML='<div class="frame content bio"><div class="crumb"><a href="#'+esc(sourceRoute)+'" id="return">'+(sourceRoute==='graduates'&&!directoryState.q&&!directoryState.field&&!directoryState.sector&&!directoryState.kind&&!directoryState.advisor?'All graduates':sourceRoute.startsWith('in-memoriam')?'In memoriam':sourceRoute==='international'?'International alumni':'Back to results')+'</a><div>'+(prev?'<a href="'+path(prev)+'">Previous</a>':'')+(next?'<a href="'+path(next)+'">Next</a>':'')+'</div></div>'+
 '<div class="identity">'+pic+'<div><div class="overline">'+(d.deceased?'PhD in Economics · In memoriam':join(['PhD in Economics',d.retired?'Retired':'']))+'</div><h1>'+esc(graduateName(d))+'</h1>'+recordName(d)+affiliation(d,true)+memorialSource(d)+(links?'<div class="links">'+links+'</div>':'')+'</div></div>'+
 '<div class="profilegrid"><div class="story">'+thesis+journey+(d.career.length?'<section><h2>Career history</h2>'+timeline(d)+'</section>':'')+'</div><aside><h2>Academic profile</h2><dl>'+facts.filter(f=>f[1]).map(([k,v])=>'<dt>'+k+'</dt><dd>'+v+'</dd>').join('')+'</dl>'+(d.decade?'<a class="full" href="#decade/'+d.decade+'">Browse '+period(d.decade)+' alumni </a>':'')+'</aside></div>'+
 sources(d)+(more.length?'<section class="related"><h2>'+(d.decade===2020?'More recent alumni':'More alumni from the '+period(d.decade))+'</h2><div class="tiles">'+more.map(a=>'<a href="'+path(a)+'">'+portrait(a)+'<span>'+esc(graduateName(a))+'</span></a>').join('')+'</div></section>':'')+'</div>';
}
const originalList='https://web.archive.org/web/20110424063505/http://www.econdse.org:80/phds.htm';
function byDecade(){
 $('main').innerHTML='<div class="frame content"><div class="eyebrow">Doctoral alumni</div><h1>Alumni by decade</h1><div class="periods">'+decades.map(y=>{
  const ds=cohort(y),faces=ds.filter(d=>d.photo).sort(abc).slice(0,3);
  return '<a href="#decade/'+y+'"><div><h2>'+period(y)+'</h2><span>'+ds.length+' graduates</span></div><div class="stack">'+faces.map(d=>portrait(d)).join('')+'</div></a>'
 }).join('')+'</div><a class="full" href="#graduates">View all '+data.length+' graduates </a><div class="original-roll"><div class="eyebrow">Departmental archive</div><h2>PhD awardees, 1950–2009</h2><p>The Department of Economics listed 176 PhD graduates in its archived register. Each has a profile in this directory.</p>'+external(originalList,'View the list archived on 24 April 2011 ↗','record-link')+'</div>'+albumPreview()+'</div>'
}
function organisationSite(org){
 const current=data.find(d=>d.current&&d.home&&institutionName(employer(d))===org);
 return current?'<div class="organisation-site">'+external(current.home,'Institution website ↗')+'</div>':''
}
function institutions(){
 const s=instState;
 $('main').innerHTML='<div class="frame content"><div class="eyebrow">Professional affiliations</div><h1>Institutions</h1>'+search(s,'Institution or graduate',false)+'<div id="controls"><div id="total" role="status"></div>'+picker('kind','Affiliations',[['highlight','Profile affiliations'],['current','Current affiliations'],['last','Latest documented affiliations'],['any','All appointments'],['first','First appointments']],s)+'</div><div id="results"></div></div>';
 const draw=()=>{
  const groups=new Map();
  for(let d of data){
   const inst=s.kind==='any'?[d.first,d.immediate,d.notable,d.last,...d.career.map(g=>g.org)]:s.kind==='highlight'?[employer(d)]:s.kind==='current'?[d.current?d.last:null]:[d[s.kind]];
   for(const name of new Set(inst.filter(Boolean).map(institutionName))){
    if(!matches(plain([name,institutionTerms.get(name),d.name,d.recordName,d.aliases].join(' ')),s.q))continue;
    if(!groups.has(name))groups.set(name,[]);
    groups.get(name).push(d)
   }
  }
  const arr=[...groups].sort((a,b)=>b[1].length-a[1].length||a[0].localeCompare(b[0]));
  for(const [,ds] of arr)ds.sort(abc);
  s.page=Math.max(0,Math.min(s.page,Math.ceil(arr.length/pageSize)-1));
  selection=[...new Set(arr.flatMap(([n,ds])=>ds))];
  $('total').textContent=arr.length+(arr.length===1?' institution':' institutions');
  $('results').innerHTML='<div class="rows">'+arr.slice(s.page*pageSize,(s.page+1)*pageSize).map(([org,ds])=>'<details class="affil" data-id="'+esc(org)+'" '+(expanded===org?'open':'')+'><summary><strong>'+esc(org)+'</strong><small>'+ds.length+(ds.length===1?' graduate':' graduates')+'</small><span class="plus" aria-hidden="true"></span></summary>'+organisationSite(org)+'<div class="tiles">'+ds.map(d=>'<a href="'+path(d)+'">'+portrait(d)+'<span>'+esc(graduateName(d))+'</span></a>').join('')+'</div></details>').join('')+'</div>'+pageControls(s,arr.length)
 };
 const refresh=()=>{draw();syncRoute(selectedRoute(s,null,false,false,true))};
 for(const k of ['kind','q'])$(k)[k==='q'?'oninput':'onchange']=e=>{s[k]=e.target.value;s.page=0;expanded='';refresh()};
 turn(s,refresh);draw()
}
function international(country=''){
 const chosen=byCountry.has(country);
 const paths=data.filter(d=>d.international).sort((a,b)=>a.decade-b.decade||abc(a,b));
 const others=data.filter(d=>!d.international&&abroad(d)).sort(byFeature);
 selection=chosen?byCountry.get(country):[...paths,...others];
 const grid=(people,title)=>'<section class="world-section">'+(title?'<h2>'+esc(title)+'</h2>':'')+'<div class="cards Grid">'+people.map(d=>{
   let context='';
   if(!chosen&&d.international?.kind==='path')context='Path to Delhi · '+d.international.label;
   if(!chosen&&!d.international&&(!d.country||d.country==='India'))context='Worked in '+countryList(d).filter(c=>c!=='India').join(', ');
   return card(d,context,true,'Grid',chosen?country:'')
 }).join('')+'</div></section>';
 $('main').innerHTML='<div class="frame content international"><div class="eyebrow">'+(chosen?'Past and present appointments':'Department of Economics')+'</div>'+
 '<div class="global-top"><h1>'+esc(chosen?country:'International alumni')+'</h1>'+countrySelect(chosen?country:'','Browse by workplace')+'</div>'+
 (chosen?'<a class="country-return" href="#graduates">← Back to the map</a>'+grid(selection,''):grid(paths,'Paths to Delhi')+grid(others,'Careers abroad'))+
 '<a class="full" href="#graduates">Browse all '+data.length+' graduates </a></div>'
}

const facultyBySlug=new Map(register.people.map(r=>[r.slug,r]));
let facultyReturn='',facultyScroll=0;
const facultyName=r=>advisorName(r.name);
const serviceOptions=[['','All faculty'],['current','Currently serving'],['in-memoriam','In memoriam']];
const facultyDecades=[['','All decades'],...decades.map(y=>[String(y),y===1950?'1949 and the 1950s':y+'s'])];
const facultyState=query=>{
 const p=new URLSearchParams(query||'');
 return {status:serviceOptions.find(([v])=>v===p.get('status'))?.[0]||'',q:p.get('q')||'',decade:facultyDecades.find(a=>a[0]===p.get('decade'))?.[0]||''}
};
const facultyUrl=(s,r)=>{
 const p=new URLSearchParams();
 for(const k of ['status','decade','q'])if(s[k])p.set(k,s[k]);
 return '#faculty'+(r?'/'+r.slug:'')+(p.toString()?'?'+p:'')
};
const inFacultyDecade=(p,y)=>!y||(p.start!=null&&p.start<Number(y)+10&&(p.end??Infinity)>=(Number(y)===1950?1949:Number(y)));
function facultyMatches(r,s){
 if(s.status==='current'&&!r.serving)return false;
 if(s.status==='in-memoriam'&&!r.deceased)return false;
 if(!r.periods.some(p=>inFacultyDecade(p,s.decade)))return false;
 if(!s.q.trim())return true;
 const terms=[r.name,r.alias,r.current,r.currentRole,r.workplace,r.short,r.advisor,r.rank,r.phd?.institution,r.phd?.thesis,...(r.fields||[]),...(r.phd?.guides||[]).map(g=>g[1]),facultyAlum(r)?.supervisor,r.contribution,r.story,...r.periods.map(x=>x.role),...[...r.career,...r.memberships].flatMap(x=>[x.org,x.role])].filter(Boolean);
 return terms.some(v=>matches(plain(v),s.q))||cleanQuery(s.q).split(' ').every(w=>terms.some(v=>plain(v).includes(w)))
}
function facultyIntro(){
 const photo=pictures[1];
 return `<div class="fr-intro">
  <div><div class="fr-kicker">Department of Economics · Delhi School of Economics</div><h1>Regular Faculty</h1>
   <p>Prof. V.K.R.V. Rao founded the Delhi School of Economics in 1949 with B. N. Ganguli and P. N. Dhar among its first teachers. This chronology traces the regular faculty of the Department of Economics from those early years to today.</p>
  </div>
  <figure><img alt="Birla Bhawan at its inauguration in 1956" src="${esc(photo.src)}" data-fallback="figure">
  <figcaption>Birla Bhawan · 1956</figcaption></figure>
 </div>
 <details class="fr-method fr-origin"><summary>The founding years · 1949–1959</summary>
 <div><div><h2>From the barracks to the Arts Faculty</h2>
 <p>The School grew out of the University of Delhi’s Department of Economics. Prof. V.K.R.V. Rao had joined the University in 1942. B. N. Ganguli was a Reader and P. N. Dhar a Lecturer when the School opened in 1949.</p>
 <p>Classes were first held in barracks near the Vice-Chancellor’s office. The Delhi School of Economics Society was registered in 1952 with Jawaharlal Nehru as President. By 1953, teaching had moved to the Arts Faculty building. K. N. Raj joined the department that year.</p></div>
 <div><h2>A home at Birla Bhawan</h2>
 <p>Nehru inaugurated Birla Bhawan in 1956. The following year, the School became part of the University of Delhi and Ganguli succeeded Rao as director.</p>
 <p>Tapan Raychaudhuri, Khaleeq Ahmed Naqvi and Padma Desai joined in 1959. Raychaudhuri taught economic history and Naqvi taught economic development.</p></div></div>
 </details>
 <details class="fr-method"><summary>How to read the faculty records</summary>
 <div><div><h2>Years of service</h2><p>Each person appears once, in order of their earliest documented service at DSE. A decade includes everyone whose recorded service overlaps it. The first decade includes 1949. A dash means that the year of appointment or the final year of service is uncertain.</p></div>
 <div><h2>Historical records</h2><p>A single year can mark an appearance in a staff record. Career histories include research, public service and professional appointments. Dates for a headship or directorship cover that office alone. “Serving” identifies faculty on the current DSE or University of Delhi directory.</p><p><a href="https://naveenkumar-dse.github.io/dse-doctoral-alumni/portraits/faculty/credits.html" target="_blank" rel="noopener noreferrer">Photograph credits</a></p></div></div></details>`
}
const facultyDegree=r=>r.phd?join([r.phd.institution||r.phd.degree,r.phd.year]):'';
const facultyAlum=r=>r.alumnus&&data.find(a=>a.id===r.alumnus);
function facultyPortrait(r,alum,large=false){
 return portrait(r.photo?r:(alum||r),large)
}
function facultyRole(r){
 if(r.rank)return r.rank;
 if(r.slug==='satish-c-wadhawan')return 'Lecturer in Economics';
 const offices={'v-k-r-v-rao':'Founder and first Director','b-n-ganguli':'Professor of International Trade','p-n-dhar':'Reader in Economics','k-l-krishna':'Professor of Economics','mrinal-datta-chaudhuri':'Professor of Economics','om-prakash':'Professor of Economic History','arjun-kumar-sengupta':'Growth theory and international economics','pami-dua':'Senior Professor','khaleeq-ahmed-naqvi':'Professor of Economic Policy','j-v-meenakshi':'Professor of Economics','nira-goyal':'Assistant Professor'};
 if(offices[r.slug])return offices[r.slug];
 const role=r.periods.map(p=>p.role).reverse().find(x=>/^(?:Senior |Associate |Assistant )?(?:Professor|Reader|Lecturer)/.test(x)&&!/Head|Director/.test(x));
 if(!role)return '';
 if(role.includes('later Professor'))return 'Professor';
 return role.replace('Reader (Associate Professor) in Economics','Reader in Economics')
}
const facultyService=r=>r.service.length?'<div class="fr-years">'+r.service.map(([label,v])=>`<div><small>${esc(label)}</small><span${v==='Serving'?' class="fr-serving"':''}>${esc(v)}</span></div>`).join('')+'</div>':'';
function facultyRows(s){
 const rows=register.people.filter(r=>facultyMatches(r,s));
 const groups=new Map();
 for(const r of rows){
  const y=r.periods[0].start;
  const group=s.decade?'':!y?'Further appointments':y<1950?'Founding faculty':Math.floor(y/10)*10+'s';
  if(!groups.has(group))groups.set(group,[]);
  groups.get(group).push(r);
 }
 const card=r=>{
  const role=facultyRole(r),alum=facultyAlum(r);
  const title=role&&(!r.serving||!r.current)?(r.current?'DSE appointment · ':'')+role:'';
  const currentRole=r.serving?role:r.currentRole;
  return `<article class="fr-row">
   <div class="fr-heading">${facultyPortrait(r,alum)}<div class="fr-who"><h3><a class="profile-link" href="${esc(facultyUrl(s,r))}">${cardName(facultyName(r))}</a></h3>${recordName(r)}${title?'<p>'+esc(title)+'</p>':''}</div><span aria-hidden="true" class="fr-arrow">↗</span></div>
   ${r.current?'<p class="fr-degree fr-organisation"><span>Position and affiliation</span>'+(currentRole?'<strong class="role">'+esc(currentRole)+'</strong>':'')+'<b class="organisation">'+esc(r.current)+'</b>'+placeLine(r)+'</p>':''}
   ${r.phd?'<p class="fr-degree"><span>Doctorate</span> '+facultyDegree(r)+'</p>':''}
   ${facultyService(r)}
   ${cardLinks(r,r.current,facultyUrl(s,r))}
  </article>`
 };
 const body=Array.from(groups,([name,members])=>(name?'<h2>'+esc(name)+'</h2>':'')+'<div class="fr-grid">'+members.map(card).join('')+'</div>').join('');
 return `<div class="fr-count"><span role="status" aria-live="polite">${rows.length} ${rows.length===1?'faculty member':'faculty members'}${s.decade?' · '+esc(facultyDecades.find(([v])=>v===s.decade)[1]):''}</span><span>In chronological order</span>${viewPicker()}</div>`+
 (body||'<p class="fr-empty">No matching faculty. Try another name or clear the filters.</p>')
}
function facultyPage(key,query){
 const s=facultyState(query),r=facultyBySlug.get(key);
 if(r)return facultyProfile(r,s);
 $('main').innerHTML=`<div class="frame fr-page">${facultyIntro()}
 <div class="fr-controls"><label>${magnify}<input id="q" aria-label="Search faculty, research areas, advisors or institutions" type="search" placeholder="Name, field, advisor or institution" value="${esc(s.q)}"></label>
 <select id="fr-decade" aria-label="Decade of service">${options(facultyDecades,s.decade)}</select>
 <select id="fr-status" aria-label="Faculty status">${options(serviceOptions,s.status)}</select>
 <button type="button" id="fr-clear">Clear filters</button></div>
 <div class="fr-list" id="fr-list"></div></div>`;
 function update(replace=true){
  $('fr-list').innerHTML=facultyRows(s);
  showLayout();
  $('fr-clear').disabled=!s.decade&&!s.q&&!s.status;
  if(replace){
   const u=facultyUrl(s);history.replaceState(null,'',u);prevRoute=u.slice(1)
  }
 }
 $('q').oninput=e=>{s.q=e.target.value;update()};
 $('fr-status').onchange=e=>{s.status=e.target.value;update()};
 $('fr-decade').onchange=e=>{s.decade=e.target.value;update()};
 $('fr-clear').onclick=()=>{for(const k of ['status','decade','q'])s[k]=$(k==='q'?k:'fr-'+k).value='';update();$('q').focus()};
 update(false)
}
function facultyProfile(r,s){
 const group=register.people.filter(x=>facultyMatches(x,s)),i=group.indexOf(r);
 const alum=facultyAlum(r);
 const posts=jobs=>jobs.map(p=>`<article class="fr-post">${p.label?'<div>'+esc(p.label)+'</div>':''}<div><strong>${esc(p.org||p.role)}</strong>${p.org?'<br>'+esc(p.role):''}</div></article>`).join('');
 const navigate=(x,t)=>x?`<a href="${esc(facultyUrl(s,x))}">${t}</a>`:'';
 const service=[];
 for(const p of r.periods){
  const prev=p.observation&&service.find(a=>a.observation&&a.role===p.role);
  if(prev)prev.label=prev.label.replace(' and ',', ')+', '+p.label;
  else service.push({...p})
 }
 const account=r.story?'<section class="fr-story"><h2>From the archives</h2><p>'+esc(r.story)+'</p></section>':'';
 const ceremony=r.eventPhoto?`<figure class="fr-ceremony"><img src="${esc(r.eventPhoto)}" alt="Manmohan Singh presenting a shawl to ${esc(facultyName(r))}"><figcaption>Manmohan Singh honours ${esc(facultyName(r))} at DSE’s 2015 Annual Day.</figcaption></figure>`:'';
 const note=r.contribution?'<div class="fr-note"><div class="fr-kicker">Notable contribution</div><p>'+esc(r.contribution)+'</p></div>':'';
 const label=r.phd?.batch?'Convocation year · '+r.phd.batch:r.phd?.thesisYear?'Thesis year · '+r.phd.thesisYear:'';
 const areaTitle=r.teaching?'Teaching area'+(r.fields.length===1?'':'s'):'Research areas';
 const areas=r.fields?.length?`<div class="fr-areas"><h2 class="fr-kicker">${areaTitle}</h2><ul>${r.fields.map(item=>'<li>'+esc(item)+'</li>').join('')}</ul></div>`:'';
 const thesis=alum?.thesis||r.phd?.thesis;
 const guides=alum?.supervisor?advisorLine(alum):(r.phd?.guides||[]).map(([label,names])=>
  `<div class="advisor"><span>${esc(label)}</span> <strong>${esc(names)}</strong></div>`).join('');
 const evidence=(r.phd?.evidence||[]).map(([title,url])=>
  `<a href="${esc(publicLink(url))}" target="_blank" rel="noopener noreferrer">${esc(title)} <span aria-hidden="true">↗</span></a>`).join('');
 const institution=r.current?institutionLink(r.current,r.academicSite&&r.staffPage||r.home):'';
 const rank=facultyRole(r);
 const atSchool=rank&&!(r.serving&&r.current)?(r.serving?'':'DSE appointment · ')+esc(rank):'';
 const currentRole=r.serving?rank:r.currentRole;
 const appointment=r.current?'<p class="fr-current"><span class="fr-kicker">Current affiliation</span>'+(currentRole?esc(currentRole)+'<br>':'')+institution+placeLine(r)+'</p>':'';
 const memorial=r.deceased?' · In memoriam':'';
 const cv=r.cv&&r.cvUntil&&r.cvUntil>=new Date().toISOString().slice(0,10)?external(r.cv,'Curriculum vitae ↗','fr-website'):'';
 const advisees=r.showAdvisees&&dseFaculty.has(r.advisor)?data.filter(d=>advisors(d).includes(r.advisor)):[];
 const supervision=advisees.length?'<section><h2>Doctoral supervision</h2><a class="record-link" href="#advisor/'+encodeURIComponent(r.advisor)+'">View '+advisees.length+' doctoral alumni →</a></section>':'';
 const website=r.website?`<a class="fr-website" href="${esc(publicLink(r.website))}" target="_blank" rel="noopener noreferrer">${r.archivedWebsite?'Archived personal website':'Personal website'} <span aria-hidden="true">↗</span></a>`:'';
 const training=r.phd?`<div class="fr-training"><div class="fr-kicker">Doctoral training</div><h2>${facultyDegree(r)}</h2>${label?'<p class="fr-batch">'+esc(label)+'</p>':''}
 ${thesis||guides?'<div class="fr-thesis">'+(thesis?'<strong>'+esc(thesis)+'</strong>':'')+guides+'</div>':''}
 ${evidence?'<div class="fr-evidence">'+evidence+'</div>':''}</div>`:'';
 const earlier=p=>r.phd?.year&&p.end&&p.end<r.phd.year;
 const pre=r.career.filter(earlier),later=r.career.filter(p=>!earlier(p));
 const career=r.career.length?'<section><h2>Career history</h2>'+posts(later)+(pre.length?'<details class="fr-early"'+(later.length?'':' open')+'><summary>Before the doctorate</summary>'+posts(pre)+'</details>':'')+'</section>':'';

 const council = r.serving && Array.isArray(r.council) ? r.council.filter(ref =>
  Array.isArray(ref) && typeof ref[0]==='string' && /^https:\/\/www\.du\.ac\.in\/uploads\/[\w().%/-]+\.pdf#page=[1-9]\d*$/.test(ref[1])
 ).map(([label,url])=>external(url,label+' ↗')).join('') : '';
 const records = council ? '<section><h2>Sources</h2><div class="fr-evidence">'+council+'</div></section>' : '';
 const affiliations=r.memberships.length?'<section><h2>Professional affiliation</h2>'+posts(r.memberships)+'</section>':'';
 $('main').innerHTML=`<div class="frame content fr-profile"><div class="crumb"><a href="${esc(facultyUrl(s))}">← Faculty chronology</a>
 <div>${i>=0?navigate(group[i-1],'Previous')+navigate(group[i+1],'Next'):''}</div></div>
 <div class="fr-person">${facultyPortrait(r,alum,true)}<div><div class="fr-kicker">Regular faculty · Department of Economics${memorial}</div><h1>${esc(facultyName(r))}</h1>${recordName(r)}
 ${atSchool?'<p>'+atSchool+'</p>':''}${appointment}${memorialSource(r)}<div class="fr-contacts">${workEmail(r.email,r.office)}${r.professional?external(r.professional,'Professional profile ↗','fr-website'):''}${website}${cv}</div></div>${facultyService(r)}</div>
 <div class="fr-columns"><div><section><h2>Regular service at DSE</h2>${posts(service)}</section>${account}${career}${affiliations}${supervision}${records}</div>
 ${areas||training||note||ceremony?'<aside>'+areas+training+note+ceremony+'</aside>':''}</div></div>`
}

/* MPhil:start */
function awardReference(label,url,i){
 return ((i===0&&departmentPDF(url))||(i===1&&universityPDF(url)))?external(url,label+' ↗'):esc(label);
}
const mphilMemorial=p=>p.deceased?'<div class="fr-kicker">In memoriam</div>'+memorialSource(p):'';
function mphilPage(query=''){
 const memorial=new URLSearchParams(query).get('status')==='in-memoriam'&&!new URLSearchParams(query).get('alum');
 const students=mphilRecords;
 const el=$;
 const norm=s=>s.normalize('NFD').toLowerCase().replace(/[^a-z0-9]/g,'');
 const hero={src:source+'mphil/library.jpg'};
 el('main').innerHTML=`<div class="frame fr-page mp">
 <div class="fr-intro">
  <div><div class="fr-kicker">Department of Economics · Delhi School of Economics</div><h1>MPhil Alumni</h1>
  <p>The Delhi School of Economics introduced the MPhil in Economics in 1976. This directory traces the research and careers of its graduates, many of whom have taught in the colleges of the University of Delhi.</p></div>
  <figure><img src="${esc(hero.src)}" alt="Ratan Tata Library at the Delhi School of Economics" data-fallback="figure"><figcaption>Reading room · Ratan Tata Library</figcaption></figure>
 </div>
 ${vivaSection('mphil')}
 <details class="fr-method"><summary>About the programme and records</summary>
 <div><div><h2>The MPhil programme</h2><p>The final intake was in 2021–22. The University of Delhi discontinued the programme from 2022–23. Students already enrolled continued to complete their degrees.</p><p>K. L. Krishna’s account of the department records the start of the programme. The Academic Council proceedings and the University’s annual reports document its final years.</p></div>
 <div><h2>Dates and affiliations</h2><p>Each card distinguishes the MPhil award year from dates of study, supervision or submission. The PhD entry identifies the institution that awarded the degree.</p><p>The supervisor filter lists DSE faculty. Profiles also credit documented co-supervisors. The college filter includes former and retired teachers. Where available, the expanded profile gives a public work email or a professional profile. Select an institution’s name to visit its website where a link is available.</p></div></div>
 </details>
 <div class="fr-controls">
 <label>${magnify}<input id="q" type="search" aria-label="Search alumni, dissertations, supervisors or institutions" placeholder="Name, dissertation or institution" autocomplete="off"></label>
 <select id="sup" aria-label="DSE supervisor"><option value="">All supervisors</option></select>
 <select id="college" aria-label="DU college"><option value="">DU college</option><option value="*">Any DU college</option></select>
 <button id="clear" type="button">Clear filters</button></div>
 <div id="results" class="fr-list"></div>
 <article class="mp-detail" id="mp-profile" aria-labelledby="mp-name" hidden><button class="mp-close" type="button" aria-label="Close profile">×</button><div id="mp-bio"></div></article>
 </div>`;
 const controls=['q','sup','college'].map(el);
 const list=el('results'),panel=el('mp-profile'),close=panel.querySelector('button');
 let opener=null;
 const colNames=['Aryabhatta College','Bhagini Nivedita College','College of Vocational Studies','Daulat Ram College','Delhi College of Arts and Commerce','Dyal Singh College','Dyal Singh Evening College','Hansraj College','Hindu College','Indraprastha College for Women','Janki Devi Memorial College','Kalindi College','Kirori Mal College','Lady Shri Ram College for Women','Lakshmibai College','Maitreyi College','Miranda House','P.G.D.A.V. College','Ramjas College','Satyawati College','Shaheed Sukhdev College of Business Studies','Shivaji College','Shri Ram College of Commerce','Shyam Lal College (Evening)','Shyama Prasad Mukherji College','Sri Guru Gobind Singh College of Commerce','Sri Guru Tegh Bahadur Khalsa College','Sri Venkateswara College','St Stephen’s College','Swami Shraddhanand College'];
for(const p of students){
 const orgs=[p.current,p.org,...p.history.map(j=>j[1])].filter(Boolean).map(s=>s.replace('SGTB Khalsa College','Sri Guru Tegh Bahadur Khalsa College').replace('S. P. M. College','Shyama Prasad Mukherji College').replace('Lakshmi Bai College','Lakshmibai College'));
 p.colleges=colNames.filter(c=>orgs.some(s=>norm(s).includes(norm(c))));
 p.search=[p.name,p.recordName,p.title,p.year,p.org,p.current,p.short,p.workplace,p.role,p.area,p.doctorate,p.work,...p.history.map(h=>h.join(' ')),...p.supervisors,...p.supervisors.map(s=>({'B. L. Pandit':'Bansilal Pandit','V. Pandit':'Vishwanath Pandit'}[s]||s)),...p.aliases,...p.colleges].filter(Boolean).map(norm);
}
function options(id,list){
 for(const s of [...new Set(list.filter(Boolean))].sort((a,b)=>a.localeCompare(b,'en-IN')))el(id).add(new Option(s,s));
}
const external=new Set(['Arup Mitra','Indrani Gupta','Urvashi Narain','Deb Kusum Das']);
options('sup',students.flatMap(p=>p.supervisors).filter(s=>!external.has(s)));
options('college',students.flatMap(p=>p.colleges));
 students.sort((a,b)=>a.name.localeCompare(b.name,'en-IN'));
 const date=p=>p.id==='shreya-goel'?'2016–19':p.year;
 const names=people=>people.length<3?people.join(' and '):people.slice(0,-1).join(', ')+' and '+people.at(-1);
 function card(p){
  const part=(label,v)=>v?`<div><small>${esc(label)}</small><span>${esc(v)}</span></div>`:'';
  const fields=part(p.id==='shreya-goel'?'MPhil':p.type,date(p))+part(p.supervisors.length>1?'Supervisors':'Supervisor',names(p.supervisors));
  return `<article class="fr-row mp-card" data-profile="${esc(p.id)}">
   <div class="fr-heading">${portrait(p)}<div class="fr-who"><h3><button type="button" class="mp-toggle" aria-controls="mp-profile" aria-expanded="false">${cardName(p.name)}</button></h3>${recordName(p)}${p.area?'<p>'+esc(p.area)+'</p>':''}</div><span class="fr-arrow" aria-hidden="true">+</span></div>
   ${p.current?'<p class="fr-degree fr-organisation mp-current"><span>Position and affiliation</span>'+(p.role?'<strong class="role">'+esc(p.role)+'</strong>':'')+'<b class="organisation">'+esc(p.current)+'</b>'+placeLine(p)+'</p>':''}
   ${!p.current&&p.org?'<p class="fr-degree"><span>Career</span>'+esc(p.org)+'</p>':''}
   ${p.doctorate?'<p class="fr-degree mp-phd"><span>PhD</span>'+esc(p.doctorate)+'</p>':''}
   ${p.title?'<p class="fr-degree"><span>MPhil dissertation</span><strong>'+esc(p.title)+'</strong></p>':''}
   ${fields?'<div class="fr-years">'+fields+'</div>':''}
   ${cardLinks(p,p.current,'#mphil?alum='+encodeURIComponent(p.id))}</article>`
 }
 function filter(){
  dismiss(false);
  const [q,sup,col]=controls.map(c=>c.value.trim());
  const search=norm(q);
  const rows=students.filter(p=>(!memorial||p.deceased)&&(!sup||p.supervisors.includes(sup))&&
   (!col||(col==='*'?p.colleges.length:p.colleges.includes(col)))&&(!search||p.search.some(t=>t.includes(search))));
  list.innerHTML=`<div class="fr-count"><span role="status" aria-live="polite">${rows.length} ${rows.length===1?'graduate':'graduates'}</span><a class="mp-memorial" href="${memorial?'#mphil':'#mphil?status=in-memoriam'}">${memorial?'All MPhil alumni':'In memoriam'}</a>${viewPicker()}</div>`+
   (rows.length?'<div class="fr-grid">'+rows.map(card).join('')+'</div>':'<p class="fr-empty">No matches. Try a surname or clear the filters.</p>');
  el('clear').disabled=!(q||sup||col||memorial);
  showLayout();
 }
 function place(){
  if(!opener||!list.isConnected)return;
  const grid=opener.parentElement;
  const n=getComputedStyle(grid).gridTemplateColumns.split(' ').length;
  const buttons=Array.from(grid.querySelectorAll('.mp-card'));
  const last=buttons[Math.min(buttons.length,(Math.floor(buttons.indexOf(opener)/n)+1)*n)-1];
  if(panel.previousElementSibling!==last)last.after(panel);
 }
 const resize=new ResizeObserver(place);
 function dismiss(restore=true){
  if(!opener)return;
  const last=opener;
  opener=null;resize.disconnect();
  last.querySelector('.mp-toggle').setAttribute('aria-expanded','false');
  panel.hidden=true;list.after(panel);
  if(restore){last.querySelector('.mp-toggle').focus({preventScroll:true});last.scrollIntoView({block:'nearest'})}
 }
 function show(p,button){
  if(opener===button){dismiss();return}
  dismiss(false);
  opener=button;button.querySelector('.mp-toggle').setAttribute('aria-expanded','true');
  const jobs=p.history.filter(([yr,org,role],i)=>yr||org!==p.current||!p.role||p.history.slice(i+1).some(j=>j[1]===org)||role==='Associate Professor'&&p.role.startsWith('Professor'));
  const positions=jobs.map(([yr,org,role])=>`<div class="fr-post"><div>${esc(yr)}</div><div><strong>${esc(org)}</strong>${role?'<span>'+esc(role)+'</span>':''}</div></div>`).join('');
  const academic=(label,body)=>body?`<section class="fr-training"><div class="fr-kicker">${label}</div>${body}</section>`:'';
  const thesis=(p.title?'<p><strong>'+esc(p.title)+'</strong></p>':'')+(p.supervisors.length?'<p>'+(p.supervisors.length>1?'Supervisors':'Supervisor')+' · '+esc(names(p.supervisors))+'</p>':'');
  const contact=p.email?(p.office?'<span>Office email</span> ':'')+'<a href="mailto:'+esc(p.email)+'">'+esc(p.email)+'</a>':p.contact?'<a href="'+esc(publicLink(p.contact))+'" target="_blank" rel="noopener noreferrer">Professional profile ↗</a>':'';
  const institutionUrl=p.academicSite&&p.staffPage||institutionPage(p);
  const institution=institutionUrl?'<a href="'+esc(publicLink(institutionUrl))+'" target="_blank" rel="noopener noreferrer">'+esc(p.current)+' ↗</a>':esc(p.current);
  const affiliation=p.current?'<p class="mp-appointment"><span class="fr-kicker">Current affiliation</span>'+(p.role?esc(p.role)+'<br>':'')+institution+placeLine(p)+'</p>':'';
  const summary=academic('PhD',p.doctorate?'<p>'+esc(p.doctorate)+'</p>':'')+academic(p.title?'MPhil dissertation':'MPhil supervision',thesis)+academic('Research area',p.area?'<p>'+esc(p.area)+'</p>':'');
  const refs=[...new Set(p.sources)].map((n,i)=>'<li>'+awardReference(n,p.awardLinks?.[i],i)+'</li>').join('');
  el('mp-bio').innerHTML=`<div class="mp-bio-head"><div class="mp-identity" data-portrait="${esc(p.id)}">${portrait(p,true)}<div><h2 id="mp-name">${esc(p.name)}</h2>${recordName(p)}${mphilMemorial(p)}${affiliation}</div></div>${contact?'<div class="mp-contact">'+contact+'</div>':''}</div>
   <div class="fr-columns"><div>${positions?'<section><h3>'+(jobs.some(h=>h[0]||h[2])?'Career history':'Professional affiliations')+'</h3>'+positions+'</section>':''}
   ${!positions?summary:''}${p.work?'<section class="fr-note"><p>'+esc(p.work)+'</p></section>':''}</div>
   ${positions&&summary?'<aside>'+summary+'</aside>':''}</div>
   <details class="mp-source"><summary>Sources</summary><ul>${refs}</ul></details>`;
  place();panel.hidden=false;resize.observe(opener.parentElement);
  close.focus({preventScroll:true});
  if(button.getBoundingClientRect().top<0||panel.getBoundingClientRect().bottom>innerHeight){
   const start=button.offsetHeight+Math.min(panel.offsetHeight,300)+60<innerHeight?button:panel;
   window.scrollBy(0,start.getBoundingClientRect().top-16)
  }
 }
 controls.forEach(c=>c.addEventListener(c.id==='q'?'input':'change',filter));
 el('clear').onclick=()=>{if(memorial){location.hash='mphil';return}controls.forEach(c=>c.value='');filter();el('q').focus()};
 close.onclick=()=>dismiss();
 list.addEventListener('keydown',e=>{if(e.key==='Escape'&&opener){e.preventDefault();dismiss()}});
 list.addEventListener('click',e=>{
  const b=e.target.closest('.mp-card');
  if(!b)return;
  const link=e.target.closest('a');
  if(link){
   if(!link.hasAttribute('data-directory')||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
   e.preventDefault();
   if(opener===b){close.focus();return}
  }
  show(students.find(p=>p.id===b.dataset.profile),b)
 });
 filter();
 const id=new URLSearchParams(query).get('alum');
 const saved=id&&students.find(p=>p.id===id);
 if(saved)requestAnimationFrame(()=>{if(list.isConnected)show(saved,list.querySelector('[data-profile="'+CSS.escape(id)+'"]'))});
 return ()=>resize.disconnect()
}
/* MPhil:end */
const toggleMenu = $('menu-toggle');
const jumpSearch = $('find');
const compact = window.matchMedia('(max-width: 760px)');
function showMenu(open) {
 toggleMenu.setAttribute('aria-expanded', String(open));
}
function focusSearch(){
 const input = $('q');
 if (!input) return;
 showMenu(false);
 input.focus({preventScroll:true});
 input.closest('.commands, .fr-controls, label')?.scrollIntoView({block:'start'});
}
toggleMenu.hidden = false;
toggleMenu.addEventListener('click', () => showMenu(toggleMenu.getAttribute('aria-expanded') !== 'true'));
jumpSearch.addEventListener('click', focusSearch);
compact.addEventListener('change', () => showMenu(false));
document.addEventListener('keydown', event => {
 if (event.key === 'Escape' && toggleMenu.getAttribute('aria-expanded') === 'true') {
  showMenu(false);
  toggleMenu.focus();
 }
});
for (const type of ['click','focusin']) {
 document.addEventListener(type, event => {
  if (!event.target.closest('.mast')) showMenu(false);
 });
}
let releaseMPhil;
function render(){
 showMenu(false);
 if(releaseMPhil){releaseMPhil();releaseMPhil=null}
 if($('album')?.open)$('album').close();
 let route=location.hash.slice(1)||'graduates';
 const [pathPart,query]=route.split('?');
 let [section,key]=pathPart.split('/');
 const d=section==='alumni'&&data.find(d=>d.slug===key);
 if(!d&&!['graduates','decade','careers','decades','institutions','international','country','advisor','field','in-memoriam','faculty','mphil'].includes(section)){route='graduates';section='graduates'}
 const y=decades.includes(Number(key))?Number(key):null;
 const back=prevRoute.startsWith('alumni/')&&sourceRoute===route;
 if(d&&prevRoute&&!prevRoute.startsWith('alumni/'))sourceRoute=prevRoute;
 if(!d&&!back){
  if(section==='careers')careerState=readFilters(section,key,query);
  if(section==='institutions')instState=readFilters(section,key,query);
  if(['graduates','decade','in-memoriam','field','advisor'].includes(section))directoryState=readFilters(section,key,query)
  if(periodTarget===route)(section==='careers'?careerState:directoryState).extra=true;
 }
 periodTarget='';
 const current=section==='country'||(d&&(sourceRoute==='international'||sourceRoute.startsWith('country/')))?'international':Object.hasOwn(menu,section)?section:section==='decade'?'decades':'graduates';
 $('nav').innerHTML=Object.entries(menu).map(([k,v])=>'<a href="#'+k+'" aria-current="'+(current===k)+'">'+v+'</a>').join('');
 if(d)profile(d);
 else if(section==='in-memoriam'){
  if(directoryState.kind==='current')directoryState.kind='';
  listing(y,false,true)
 }
 else if(section==='faculty')facultyPage(key,query);
 else if(section==='mphil')releaseMPhil=mphilPage(query);
 else if(section==='decades')byDecade();
 else if(section==='careers')listing(y,true);
 else if(section==='institutions')institutions();
 else if(section==='international')international();
 else if(section==='country'){
  let name='';try{name=decodeURIComponent(key||'')}catch{}
  international(byCountry.has(name)?name:'')
 }
 else listing(y);
 jumpSearch.hidden = !$('q');
 showLayout();
 document.title=(d?graduateName(d):section==='mphil'?'MPhil Alumni in Economics':section==='faculty'&&facultyBySlug.has(key)?facultyName(facultyBySlug.get(key)):section==='in-memoriam'?'In memoriam':y?period(y)+' alumni':menu[current])+' · DSE Alumni Project';
 const listingLink=['advisor','field'].includes(section)||(['graduates','decade'].includes(section)&&(query||prevRoute.startsWith('decade/')));
 const facultyBack=prevRoute.startsWith('faculty/')&&route===facultyReturn;
 window.scrollTo(0,back?sy:facultyBack?facultyScroll:0);
 if(!back&&listingLink)document.querySelector?.('.commands')?.scrollIntoView({block:'start'});
 prevRoute=route
}
document.addEventListener('click',e=>{
 const a=e.target.closest('a');
 if(!a||e.metaKey||e.ctrlKey||e.shiftKey)return;
 if(a.matches('.map-skip')){e.preventDefault();a.closest('.world').querySelector('.countries').focus();return}
 if(a.matches('.skip')){e.preventDefault();$('main').focus();return}
 if(a.matches('.fr-row .profile-link,.fr-row a[data-directory][href^="#faculty/"]')){facultyReturn=prevRoute;facultyScroll=window.scrollY}
 if(a.matches('header a'))facultyReturn='';
 if(a.hash.startsWith('#alumni/')&&!prevRoute.startsWith('alumni/')){
  sy=window.scrollY;expanded=a.closest('details[data-id]')?.dataset.id||''
 }
 if(a.matches('header a,.periods a,.profilegrid a.full,.content>a.full,.coverage a,.country-return')){
  sourceRoute='graduates';sy=0;expanded='';
  if(a.hash.slice(1)===prevRoute){e.preventDefault();render()}
 }
 if(a.closest('.decadelinks,.filter-scope')){
  expanded='';
  if(a.hash.slice(1)===prevRoute)e.preventDefault();
  else if(!$('filters').hidden)periodTarget=a.hash.slice(1)
 }

});
document.addEventListener('keydown',e=>{if(e.key==='/'&&!document.querySelector('dialog[open]')&&$('q')&&!e.altKey&&!e.metaKey&&!e.ctrlKey&&!['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName)){e.preventDefault();focusSearch()}});
if('scrollRestoration' in history)history.scrollRestoration='manual';
window.addEventListener('hashchange',render);render();

}
