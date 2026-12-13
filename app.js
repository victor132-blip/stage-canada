{
'use strict';
/* ---------- helpers ---------- */
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm=s=>String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim();
const TZ='America/Toronto';
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const fmtKm=m=>m<1000?Math.round(m)+' m':(m/1000).toFixed(m<10000?2:1).replace('.',',')+' km';
const fmtMin=min=>{min=Math.round(min);if(min<60)return min+' min';const h=Math.floor(min/60),r=min%60;return h+' h '+(r?String(r).padStart(2,'0'):'')};
const money=(v,c='CAD')=>new Intl.NumberFormat('fr-FR',{style:'currency',currency:c,maximumFractionDigits:v<100?2:0}).format(v||0);
const tTime=d=>new Intl.DateTimeFormat('fr-FR',{timeZone:TZ,hour:'2-digit',minute:'2-digit'}).format(d);
const toast=(t,ms=2600)=>{const e=$('#toast');e.textContent=t;e.hidden=false;clearTimeout(toast.t);toast.t=setTimeout(()=>e.hidden=true,ms)};
const haversine=(a,b)=>{const R=6371e3,r=Math.PI/180,dl=(b.lat-a.lat)*r,dn=(b.lon-a.lon)*r;const x=Math.sin(dl/2)**2+Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin(dn/2)**2;return 2*R*Math.asin(Math.sqrt(x))};
const ymd=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const parseDay=s=>{const [y,m,d]=s.split('-').map(Number);return new Date(y,m-1,d)};
const dayFmt=(s,o={weekday:'short',day:'numeric',month:'short'})=>new Intl.DateTimeFormat('fr-FR',o).format(parseDay(s));
async function fetchJSON(url,opt={},ms=15000){const c=new AbortController();const t=setTimeout(()=>c.abort(),ms);try{const r=await fetch(url,{...opt,signal:c.signal});if(!r.ok)throw new Error('HTTP '+r.status);return await r.json()}finally{clearTimeout(t)}}

/* ---------- storage ---------- */
const KEY='sc.v1',PKEY='sc.p';
const load=(k,d)=>{try{const v=localStorage.getItem(k);return v?JSON.parse(v):d}catch(e){return d}};
const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(S))}catch(e){toast('Impossible d\'enregistrer sur cet appareil')}};
let S=load(KEY,null), P=load(PKEY,null);

/* ---------- lock (decrypt personal data) ---------- */
const b64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
async function decrypt(code){
  const enc=await fetchJSON('data.enc.json?'+Date.now()).catch(()=>fetchJSON('data.enc.json'));
  const km=await crypto.subtle.importKey('raw',new TextEncoder().encode(code),'PBKDF2',false,['deriveKey']);
  const key=await crypto.subtle.deriveKey({name:'PBKDF2',salt:b64(enc.salt),iterations:enc.iter,hash:'SHA-256'},km,{name:'AES-GCM',length:256},false,['decrypt']);
  const pt=await crypto.subtle.decrypt({name:'AES-GCM',iv:b64(enc.iv)},key,b64(enc.ct));
  return JSON.parse(new TextDecoder().decode(pt));
}
$('#lockform').addEventListener('submit',async e=>{
  e.preventDefault();const b=e.submitter||$('#lockform button');b.disabled=true;$('#lockerr').hidden=true;
  try{P=await decrypt($('#code').value.trim());localStorage.setItem(PKEY,JSON.stringify(P));start()}
  catch(err){$('#lockerr').hidden=false;$('#lockerr').textContent=navigator.onLine?'Code incorrect, réessaie.':'Pas de connexion : il faut internet la première fois.'}
  b.disabled=false;
});

/* ---------- default state ---------- */
function defaults(){
  return {
    v:1,
    places:[
      {id:'office',pinned:1,name:P.office.name,addr:P.office.addr,lat:P.office.lat,lon:P.office.lon,cat:'Travail',lvl:3,color:'#c8102e',note:P.office.note||''},
      {id:'home',pinned:1,name:P.home.name,addr:P.home.addr,lat:P.home.lat,lon:P.home.lon,cat:'Logement',lvl:3,color:'#16181d',note:P.home.note||''}
    ],
    routes:[{id:'r1',a:'home',b:'office',name:'Logement → Bureau'}],
    events:[],checks:{},extraChecks:{},hiddenChecks:{},
    pay:{rate:24,hours:40,netPct:80},
    plan:{Loyer:0,Courses:500,Transports:150,'Téléphone':40,Sorties:300,Autre:150},
    expenses:[],contacts:[]
  };
}

/* ---------- static content ---------- */
const BASE_EVENTS=[
 {d:'2026-12-22',t:'Relevé bancaire avec au moins 2 500 CAD',p:'À imprimer la semaine du départ, avec les autres documents.'},
 {d:'2026-12-28',t:'Préparer le sac cabine',p:'Passeport, lettre IRCC IMM 5812, lettre d\'offre signée, attestation d\'assurance, relevé bancaire, itinéraire. Rien de tout ça en soute.'},
 {d:'2026-12-29',t:'Vol Air Canada Paris CDG → Toronto YYZ',p:'Le permis de travail est délivré au guichet de l\'immigration à l\'arrivée.',k:1,flight:'out'},
 {d:'2026-12-29',t:'Premier logement à Toronto (jusqu\'au 1er janvier)',p:'Ajoute son adresse dans la carte (Mes lieux) pour l\'avoir sous la main.'},
 {d:'2026-12-30',t:'Demander le NAS (numéro d\'assurance sociale)',p:'Obligatoire pour être payé. En ligne ou dans un Centre Service Canada, avec passeport et permis de travail. Les 30 et 31 décembre sont ouvrés.'},
 {d:'2027-01-01',t:'Installation à Mississauga',p:'Jour férié : transports en horaire réduit. Logement jusqu\'au 28 février.',k:1,home:1},
 {d:'2027-01-03',t:'Repérer le trajet logement → bureau',p:'Fais-le une fois à l\'avance pour connaître le bus et le temps réel.'},
 {d:'2027-01-04',tm:'08:00',t:'Premier jour de stage',p:'',k:1,first:1},
 {d:'2027-02-15',t:'Family Day, jour férié en Ontario',p:'Bureaux et beaucoup de commerces fermés, bus en horaire du dimanche.'},
 {d:'2027-02-26',t:'Dernier jour de stage',p:'Pense à faire signer ton attestation de fin de stage.',k:1},
 {d:'2027-02-27',t:'Vol retour Air Canada Toronto YYZ → Paris CDG',p:'',k:1,flight:'back'}
];
const LISTS={
 'Avant le départ':['Passeport (valide après le 27 février)','Lettre IRCC IMM 5812 imprimée','Lettre d\'offre signée imprimée','Attestation d\'assurance 29/12 → 27/02 imprimée','Relevé bancaire avec 2 500 CAD minimum','Itinéraire de vol imprimé','eSIM data installée et testée','Carte bancaire sans frais à l\'étranger','Adaptateur prise type A/B (120 V)','Doudoune, bonnet, gants, chaussures imperméables','Copie de tous les documents sur le téléphone'],
 'À l\'aéroport de Toronto':['Déclaration à la borne (ou en ligne avant d\'atterrir)','Aller au guichet Immigration, pas directement vers la sortie','Montrer passeport, IMM 5812, offre, assurance et relevé','Relire le permis de travail avant de quitter le guichet','Rejoindre le logement (UP Express vers Union ou taxi)'],
 'Première semaine':['Obtenir le NAS (numéro d\'assurance sociale)','Donner le NAS aux RH','Carte PRESTO ou paiement sans contact pour le bus','Courses de base','SIM canadienne prépayée si besoin','Demander aux RH comment la paie est versée','Enregistrer les contacts du stage'],
 'Avant le retour':['Attestation de fin de stage signée','Rendre les clés à l\'hôte','Dernière fiche de paie récupérée','Résilier la SIM canadienne','Bagages et documents vérifiés']
};
// Ontario supermarket price tiers (by brand name)
const TIERS=[
 ['cheap',/no ?frills|freshco|food basics|walmart|giant tiger|superstore|costco|btrust|iqbal|oceans|dollarama|adonis|sunny/i],
 ['exp',/longo|whole foods|farm ?boy|pusateri|summerhill|mcewan|highland farms|eataly|loblaws/i],
 ['mid',/metro|sobeys|zehrs|fortinos|foodland|t ?& ?t|galleria|h ?mart|nations|freshway|food town|valu-mart|your independent/i]
];
const tierOf=n=>{for(const [t,re] of TIERS)if(re.test(n||''))return t;return ''};
const TIERLBL={cheap:'Pas cher',mid:'Prix moyens',exp:'Cher'};
// category presets: overpass selectors
const PRESETS=[
 {id:'sm_cheap',l:'Supermarché pas cher',k:'supermarche pas cher discount bon marche economique low cost courses',f:['shop~"supermarket|department_store|wholesale|grocery"'],tier:['cheap']},
 {id:'sm_exp',l:'Supermarché cher (haut de gamme)',k:'supermarche cher haut de gamme bio premium luxe',f:['shop~"supermarket|grocery"'],tier:['exp','mid']},
 {id:'sm',l:'Supermarché',k:'supermarche courses epicerie grocery magasin alimentation',f:['shop~"supermarket|grocery"','shop=department_store][name~"Walmart",i'],tier:null},
 {id:'workout',l:'Street workout (barres extérieures)',k:'street workout calisthenics barre traction musculation exterieur fitness parc',f:['leisure=fitness_station','sport=calisthenics','leisure=pitch][sport~"fitness|calisthenics"']},
 {id:'gym',l:'Salle de sport',k:'salle de sport gym fitness musculation crossfit',f:['leisure=fitness_centre','leisure=sports_centre][sport~"fitness"']},
 {id:'park',l:'Parc',k:'parc jardin espace vert nature',f:['leisure=park']},
 {id:'run',l:'Piste de course / sentier',k:'piste course running footing sentier trail jogging',f:['leisure=track','highway=footway][name~"trail",i','route=hiking']},
 {id:'pool',l:'Piscine',k:'piscine natation swim',f:['leisure=swimming_pool][access!=private','leisure=sports_centre][sport~"swimming"']},
 {id:'rink',l:'Patinoire',k:'patinoire patin glace hockey',f:['leisure=ice_rink']},
 {id:'cafe',l:'Café',k:'cafe coffee starbucks salon de the',f:['amenity=cafe']},
 {id:'tims',l:'Tim Hortons',k:'tim hortons timmies',f:['name~"Tim Hortons",i']},
 {id:'resto',l:'Restaurant',k:'restaurant resto manger diner dejeuner',f:['amenity=restaurant']},
 {id:'fast',l:'Fast-food',k:'fast food burger pizza rapide mcdo kebab shawarma',f:['amenity=fast_food']},
 {id:'bar',l:'Bar / pub',k:'bar pub biere sortie verre',f:['amenity~"bar|pub"']},
 {id:'bakery',l:'Boulangerie',k:'boulangerie pain patisserie bakery',f:['shop~"bakery|pastry"']},
 {id:'conv',l:'Dépanneur (supérette)',k:'depanneur superette convenience petit magasin',f:['shop=convenience']},
 {id:'dollar',l:'Magasin à petits prix (Dollarama)',k:'dollarama dollar store pas cher bazar',f:['shop=variety_store','name~"Dollarama|Dollar Tree",i']},
 {id:'lcbo',l:'Alcool (LCBO, Beer Store)',k:'alcool lcbo vin biere beer store',f:['shop~"alcohol|wine|beverages"']},
 {id:'mall',l:'Centre commercial',k:'centre commercial mall shopping galerie',f:['shop=mall']},
 {id:'clothes',l:'Vêtements',k:'vetements habits manteau mode clothes',f:['shop~"clothes|shoes"']},
 {id:'phone',l:'Téléphonie (SIM)',k:'sim telephone forfait mobile operateur phone fizz freedom',f:['shop=mobile_phone']},
 {id:'pharma',l:'Pharmacie',k:'pharmacie medicament shoppers drug mart rexall',f:['amenity=pharmacy','shop=chemist']},
 {id:'clinic',l:'Clinique sans rendez-vous / médecin',k:'clinique medecin walk-in docteur sante sans rendez vous',f:['amenity~"clinic|doctors"']},
 {id:'hosp',l:'Hôpital (urgences)',k:'hopital urgences hospital',f:['amenity=hospital']},
 {id:'bank',l:'Banque',k:'banque bank rbc td scotiabank bmo cibc',f:['amenity=bank']},
 {id:'atm',l:'Distributeur (DAB)',k:'distributeur dab atm retrait argent cash',f:['amenity=atm']},
 {id:'bus',l:'Arrêt de bus',k:'arret de bus bus miway station',f:['highway=bus_stop']},
 {id:'go',l:'Gare (GO Transit, train)',k:'gare train go transit station rail',f:['railway=station']},
 {id:'laundry',l:'Laverie',k:'laverie laundry lavomatic linge',f:['shop~"laundry|dry_cleaning"']},
 {id:'library',l:'Bibliothèque',k:'bibliotheque library wifi travailler',f:['amenity=library']},
 {id:'post',l:'Bureau de poste',k:'poste courrier canada post colis',f:['amenity=post_office']},
 {id:'cinema',l:'Cinéma',k:'cinema film',f:['amenity=cinema']},
 {id:'museum',l:'Musée / attraction',k:'musee attraction visite tourisme',f:['tourism~"museum|attraction|gallery"']},
 {id:'hair',l:'Coiffeur',k:'coiffeur barbier barber',f:['shop~"hairdresser|barber"']},
 {id:'fuel',l:'Station-service',k:'station essence carburant',f:['amenity=fuel']},
 {id:'gov',l:'Service Canada (NAS)',k:'service canada nas sin numero assurance sociale gouvernement',f:['office=government][name~"Service Canada",i','name~"Service Canada",i']},
 {id:'church',l:'Lieu de culte',k:'eglise mosquee temple culte',f:['amenity=place_of_worship']},
 {id:'hotel',l:'Hôtel',k:'hotel logement nuit',f:['tourism~"hotel|motel"']},
 {id:'wc',l:'Toilettes publiques',k:'toilettes wc',f:['amenity=toilets']}
];
const CHIPS=['sm_cheap','sm_exp','workout','gym','cafe','pharma','bus','atm','park'];
// French → English words to help free-text search
const FR2EN={boulangerie:'bakery',piscine:'swimming pool',gare:'station',hopital:'hospital',pharmacie:'pharmacy',banque:'bank',cinema:'cinema',musee:'museum',parc:'park',bibliotheque:'library',laverie:'laundry',coiffeur:'hairdresser',plage:'beach',lac:'lake',aeroport:'airport',universite:'university',ecole:'school',eglise:'church',patinoire:'ice rink',marche:'market',boucherie:'butcher',poissonnerie:'seafood',velo:'bicycle',vetements:'clothes',chaussures:'shoes',librairie:'books',jouets:'toys',sushi:'sushi',pizza:'pizza'};
const CATS=['Courses','Sport','Resto / café','Transport','Santé','Sortie','Travail','Logement','Démarches','Autre'];
const COLORS=['#c8102e','#16181d','#1a73e8','#188038','#e37400','#8e24aa','#00897b','#d81b60','#5f6368'];
const LVL={1:'Normal',2:'Important',3:'Essentiel'};

/* ---------- start ---------- */
function start(){
  if(!S)S=defaults();
  // keep pinned places in sync with personal data
  for(const id of ['office','home']){const p=S.places.find(x=>x.id===id),src=P[id];if(p&&src){p.lat=src.lat;p.lon=src.lon;p.addr=src.addr}}
  save();
  $('#lock').hidden=true;$('#app').hidden=false;
  renderHome();renderPlanning();renderBudget();renderGuide();
  const h=location.hash.slice(1);show(['accueil','carte','planning','budget','guide'].includes(h)?h:'accueil');
  setInterval(renderClock,20000);
}
$$('#tabs button').forEach(b=>b.addEventListener('click',()=>show(b.dataset.tab)));
function show(t){
  $$('#tabs button').forEach(b=>b.classList.toggle('on',b.dataset.tab===t));
  $$('.view').forEach(v=>v.classList.toggle('on',v.id==='v-'+t));
  if(location.hash.slice(1)!==t)history.replaceState(null,'','#'+t);
  if(t==='carte')initMap();
}
window.addEventListener('hashchange',()=>{const h=location.hash.slice(1);if($('#v-'+h))show(h)});

/* ---------- HOME ---------- */
const D=s=>parseDay(s);
function renderHome(){
  const now=new Date(),today=D(ymd(now));
  const dep=D('2026-12-29'),first=D('2027-01-04'),last=D('2027-02-26'),back=D('2027-02-27');
  const days=(a,b)=>Math.round((b-a)/864e5);
  let k='Stage chez '+(P.companyShort||'ASSA ABLOY')+' · Mississauga',t,s;
  if(today<dep){const n=days(today,dep);t=n===1?'Départ demain':'J-'+n+' avant le départ';s='Vol Air Canada Paris CDG → Toronto le mardi 29 décembre. Stage du 4 janvier au 26 février.'}
  else if(today<first){const n=days(today,first);t='Bienvenue au Canada';s='Premier jour de stage '+(n===1?'demain':'dans '+n+' jours')+' : lundi 4 janvier, arrivée entre 8 h et 8 h 30, accueil par '+(P.tutor||'ton tuteur')+'.'}
  else if(today<=last){let wd=0,left=0;for(let d=new Date(first);d<=last;d.setDate(d.getDate()+1)){const w=d.getDay();if(w&&w<6){if(d<=today)wd++;else left++}}t='Jour '+wd+' de stage';s=left?left+' jours ouvrés restants. Fin du stage le vendredi 26 février.':'Dernier jour de stage, bravo !'}
  else if(today<=back){t='Retour demain';s='Vol Air Canada Toronto → Paris le samedi 27 février.';if(+today===+back)t='Jour du retour'}
  else{t='Stage terminé';s='Bon retour en France.'}
  $('#h-kicker').textContent=k;$('#h-title').textContent=t;$('#h-sub').textContent=s;
  const pct=Math.max(0,Math.min(100,(now-dep)/(back-dep)*100));
  requestAnimationFrame(()=>$('#h-bar').style.width=pct+'%');
  // next events
  const evs=allEvents().filter(e=>e.d>=ymd(now)).slice(0,4);
  $('#c-next').innerHTML='<h3>Prochaines étapes</h3>'+(evs.length?evs.map(e=>`<div class="ev" style="grid-template-columns:74px 1fr"><div class="d">${esc(dayFmt(e.d,{day:'numeric',month:'short'}))}<small>${esc(dayFmt(e.d,{weekday:'long'}))}</small></div><div><b>${esc(e.t)}</b>${e.p?`<p>${esc(e.p)}</p>`:''}</div></div>`).join(''):'<p class="muted">Plus rien de prévu.</p>')+'<p><button class="btn sm ghost" data-go="planning">Tout le planning</button></p>';
  renderClock();
  $('#c-quick').innerHTML=`<h3>Raccourcis</h3><div class="quick">
   <button class="btn primary" data-act="route-work">Trajet logement → bureau</button>
   <button class="btn" data-act="cat:sm_cheap">Supermarché pas cher</button>
   <button class="btn" data-act="cat:workout">Street workout</button>
   <button class="btn" data-go="guide" data-sec="arrivee">Arrivée à l'aéroport</button>
   <button class="btn" data-go="guide" data-sec="contacts">Contacts</button>
   <button class="btn" data-go="guide" data-sec="urgences">Urgences</button></div>`;
  loadWeather();loadFx();
}
document.addEventListener('click',e=>{
  const g=e.target.closest('[data-go]');if(g){show(g.dataset.go);if(g.dataset.sec)setTimeout(()=>document.getElementById('g-'+g.dataset.sec)?.scrollIntoView({behavior:'smooth'}),50);return}
  const a=e.target.closest('[data-act]');if(!a)return;const act=a.dataset.act;
  if(act==='route-work'){show('carte');setTimeout(()=>{routeState.a='home';routeState.b='office';sheetTab('trajet');renderRoute();computeRoute()},200)}
  else if(act.startsWith('cat:')){show('carte');setTimeout(()=>runPreset(PRESETS.find(p=>p.id===act.slice(4))),200)}
});
function renderClock(){
  const now=new Date();const f=tz=>new Intl.DateTimeFormat('fr-FR',{timeZone:tz,hour:'2-digit',minute:'2-digit'}).format(now);
  const fd=tz=>new Intl.DateTimeFormat('fr-FR',{timeZone:tz,weekday:'long',day:'numeric',month:'short'}).format(now);
  $('#c-clock').innerHTML=`<h3>Heure</h3><div class="clocks"><div><small>Mississauga</small><span class="big">${f(TZ)}</span><small>${fd(TZ)}</small></div><div><small>Paris</small><span class="big">${f('Europe/Paris')}</span><small>${fd('Europe/Paris')}</small></div></div><p class="note">Toronto a 6 h de retard sur la France. Quand il est 9 h au bureau, il est 15 h à Paris.</p>`;
}
const WMO={0:'Ciel dégagé',1:'Plutôt dégagé',2:'Partiellement nuageux',3:'Couvert',45:'Brouillard',48:'Brouillard givrant',51:'Bruine',53:'Bruine',55:'Bruine forte',56:'Bruine verglaçante',57:'Bruine verglaçante',61:'Pluie faible',63:'Pluie',65:'Forte pluie',66:'Pluie verglaçante',67:'Pluie verglaçante',71:'Neige faible',73:'Neige',75:'Forte neige',77:'Grains de neige',80:'Averses',81:'Averses',82:'Fortes averses',85:'Averses de neige',86:'Fortes averses de neige',95:'Orage',96:'Orage et grêle',99:'Orage et grêle'};
async function loadWeather(){
  const box=$('#c-weather');
  try{
    const u=`https://api.open-meteo.com/v1/forecast?latitude=${P.home.lat}&longitude=${P.home.lon}&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,snowfall_sum&timezone=America%2FToronto&forecast_days=5`;
    const w=await fetchJSON(u);localStorage.setItem('sc.wx',JSON.stringify(w));drawW(w)
  }catch(e){const w=load('sc.wx',null);if(w)drawW(w,1);else box.innerHTML='<h3>Météo à Mississauga</h3><p class="muted">Météo indisponible hors connexion.</p>'}
  function drawW(w,old){
    const c=w.current,d=w.daily;
    box.innerHTML=`<h3>Météo à Mississauga</h3><div class="wxnow"><span class="big">${Math.round(c.temperature_2m)}°</span><div><b>${esc(WMO[c.weather_code]||'')}</b><div class="muted">Ressenti ${Math.round(c.apparent_temperature)}° · vent ${Math.round(c.wind_speed_10m)} km/h</div></div></div>
    <div class="wx">${d.time.map((t,i)=>`<div><span class="muted">${esc(dayFmt(t,{weekday:'short'}))}</span><b>${Math.round(d.temperature_2m_max[i])}°</b><span class="muted">${Math.round(d.temperature_2m_min[i])}°</span>${d.snowfall_sum[i]>=0.5?`<div>❄ ${Math.round(d.snowfall_sum[i])} cm</div>`:''}</div>`).join('')}</div>${old?'<p class="note">Dernière météo enregistrée.</p>':''}`;
  }
}
let FX=load('sc.fx',{rate:0.66,date:''});
async function loadFx(){
  try{const r=await fetchJSON('https://api.frankfurter.dev/v1/latest?base=CAD&symbols=EUR');FX={rate:r.rates.EUR,date:r.date};localStorage.setItem('sc.fx',JSON.stringify(FX))}catch(e){}
  const box=$('#c-fx');
  box.innerHTML=`<h3>Convertisseur</h3><div class="fx"><input id="fx-c" type="number" inputmode="decimal" value="100" aria-label="Dollars canadiens"><span>CAD =</span><input id="fx-e" type="number" inputmode="decimal" aria-label="Euros"></div><p class="note">1 CAD = ${FX.rate.toFixed(4).replace('.',',')} €${FX.date?' (taux du '+esc(FX.date)+')':' (taux approximatif)'}. Ton salaire de 24 CAD/h ≈ ${(24*FX.rate).toFixed(2).replace('.',',')} €/h. Les prix affichés au Canada sont hors taxes : ajoute 13 % en Ontario.</p>`;
  const c=$('#fx-c'),e=$('#fx-e');const up=()=>e.value=(c.value*FX.rate).toFixed(2);up();
  c.addEventListener('input',up);e.addEventListener('input',()=>c.value=(e.value/FX.rate).toFixed(2));
  renderBudget();
}

/* ---------- MAP ---------- */
let map,layers={},markers={},resLayer,routeLayer,meMarker,me=null,tempPt=null,lastResults=[];
const routeState={a:'home',b:'office',when:''};
function pinIcon(p){
  const ch=(p.id==='office'?'B':p.id==='home'?'L':(p.name||'?').trim()[0]||'?').toUpperCase();
  const sz={1:30,2:36,3:44}[p.lvl||1];
  return L.divIcon({className:'',html:`<div class="pinm l${p.lvl||1}" style="background:${esc(p.color||'#c8102e')}"><span>${esc(ch)}</span></div>`,iconSize:[sz,sz],iconAnchor:[sz/2*0.3,sz*1.05],popupAnchor:[sz*0.2,-sz]});
}
function initMap(){
  if(map){setTimeout(()=>map.invalidateSize(),50);return}
  if(!window.L){$('#map').innerHTML='<p style="padding:90px 20px">La carte a besoin d\'internet pour se charger la première fois.</p>';return}
  map=L.map('map',{zoomControl:false,attributionControl:true,tap:true}).setView([P.home.lat,P.home.lon],14);
  const ESRI='https://server.arcgisonline.com/ArcGIS/rest/services/';
  const plan=L.tileLayer(ESRI+'World_Street_Map/MapServer/tile/{z}/{y}/{x}',{maxZoom:20,maxNativeZoom:19,attribution:'Tiles © Esri, HERE, Garmin, © OpenStreetMap'}).addTo(map);
  const sat=L.layerGroup([L.tileLayer(ESRI+'World_Imagery/MapServer/tile/{z}/{y}/{x}',{maxZoom:20,maxNativeZoom:19,attribution:'Imagery © Esri'}),L.tileLayer(ESRI+'Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',{maxZoom:20,maxNativeZoom:19})]);
  L.control.layers({'Plan':plan,'Satellite':sat},null,{position:'bottomleft'}).addTo(map);
  resLayer=L.layerGroup().addTo(map);routeLayer=L.layerGroup().addTo(map);layers.places=L.layerGroup().addTo(map);
  drawPlaces();fitPinned();
  map.on('contextmenu',e=>pickPoint(e.latlng));
  let pressT;map.on('mousedown',e=>{if(e.originalEvent.button===0){clearTimeout(pressT)}});
  $('#b-home').onclick=fitPinned;
  $('#b-locate').onclick=locate;
  $('#b-route').onclick=()=>{sheetTab('trajet');sheetSize(2)};
  $('#chips').innerHTML=CHIPS.map(id=>{const p=PRESETS.find(x=>x.id===id);return `<button data-p="${id}">${esc(p.l.replace(' (barres extérieures)','').replace(' (haut de gamme)',''))}</button>`}).join('');
  $('#chips').onclick=e=>{const b=e.target.closest('[data-p]');if(b)runPreset(PRESETS.find(p=>p.id===b.dataset.p))};
  $('#grab').onclick=()=>sheetSize((sheetLvl+1)%3);
  $$('.sheet-tabs button').forEach(b=>b.onclick=()=>sheetTab(b.dataset.st));
  sheetSize(0);renderPlacesList();renderRoute();loadPois();
  setTimeout(()=>map.invalidateSize(),100);
}
function fit(pts,maxZoom=16){const wide=innerWidth>=900;const sh=parseInt(getComputedStyle($('#v-carte')).getPropertyValue('--sheeth'))||170;map.fitBounds(pts,{paddingTopLeft:[40,wide?90:130],paddingBottomRight:wide?[450,40]:[40,sh+30],maxZoom})}
function fitPinned(){fit(S.places.filter(p=>p.pinned).map(p=>[p.lat,p.lon]),15)}
let sheetLvl=0;
function sheetSize(l){sheetLvl=l;const h=[170,Math.round(innerHeight*0.5),Math.round(innerHeight*0.82)][l];$('#v-carte').style.setProperty('--sheeth',h+'px')}
function sheetTab(t){$$('.sheet-tabs button').forEach(b=>b.classList.toggle('on',b.dataset.st===t));$$('.st').forEach(s=>s.classList.toggle('on',s.id==='st-'+t));if(sheetLvl===0&&innerWidth<900)sheetSize(1)}
function drawPlaces(){
  layers.places.clearLayers();markers={};
  for(const p of [...S.places].sort((a,b)=>(a.lvl||1)-(b.lvl||1))){
    const m=L.marker([p.lat,p.lon],{icon:pinIcon(p),zIndexOffset:(p.lvl||1)*1000,title:p.name}).addTo(layers.places);
    m.bindPopup(()=>placePopup(p));markers[p.id]=m;
  }
}
function placePopup(p){
  const d=document.createElement('div');d.className='pop';
  d.innerHTML=`<b>${esc(p.name)}</b><span class="stars">${'★'.repeat((p.lvl||1)-1)}</span><div class="muted">${esc(p.addr||'')}</div>${p.note?`<div>${esc(p.note)}</div>`:''}
  <div class="row"><button class="btn sm primary" data-r="b">Y aller</button><button class="btn sm" data-r="a">Partir d'ici</button>${p.pinned?'':'<button class="btn sm ghost" data-r="e">Modifier</button>'}<a class="btn sm ghost" target="_blank" rel="noopener" href="${gmaps(p)}">Google Maps</a></div>`;
  d.onclick=e=>{const r=e.target.dataset.r;if(!r)return;map.closePopup();if(r==='e')editPlace(p);else{routeState[r]=p.id;if(r==='b'&&routeState.a===p.id)routeState.a='home';if(r==='a'&&routeState.b===p.id)routeState.b='office';sheetTab('trajet');renderRoute();computeRoute()}};
  return d;
}
const gmaps=p=>`https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lon}`;
function placeById(id){if(id==='me')return me&&{id:'me',name:'Ma position',lat:me.lat,lon:me.lon};if(id==='tmp')return tempPt;return S.places.find(p=>p.id===id)}
function renderPlacesList(){
  const box=$('#st-lieux');const f=renderPlacesList.f||{cat:'',lvl:''};
  const home=S.places.find(p=>p.id==='home');
  const list=S.places.filter(p=>(!f.cat||p.cat===f.cat)&&(!f.lvl||(p.lvl||1)>=+f.lvl)).sort((a,b)=>(b.pinned||0)-(a.pinned||0)||(b.lvl||1)-(a.lvl||1)||a.name.localeCompare(b.name));
  const cats=[...new Set(S.places.map(p=>p.cat))];
  box.innerHTML=`<div class="filters"><select id="fl-cat" aria-label="Catégorie"><option value="">Toutes catégories</option>${cats.map(c=>`<option ${c===f.cat?'selected':''}>${esc(c)}</option>`).join('')}</select><select id="fl-lvl" aria-label="Importance"><option value="">Toute importance</option><option value="2" ${f.lvl==='2'?'selected':''}>Importants et +</option><option value="3" ${f.lvl==='3'?'selected':''}>Essentiels</option></select><button class="btn sm primary" id="addp">Ajouter</button></div>
  ${list.map(p=>`<div class="place" data-id="${esc(p.id)}"><div class="dot" style="background:${esc(p.color)}">${esc((p.id==='office'?'B':p.id==='home'?'L':p.name[0]||'?').toUpperCase())}</div><div><b>${esc(p.name)} <span class="stars">${'★'.repeat((p.lvl||1)-1)}</span></b><small>${esc(p.cat)}${home&&p.id!=='home'?' · '+fmtKm(haversine(home,p))+' du logement':''}</small><small>${esc(p.addr||'')}</small>${p.note?`<small>${esc(p.note)}</small>`:''}</div><div class="act"><button class="ico" data-go-r="${esc(p.id)}" title="Itinéraire vers ce lieu" aria-label="Itinéraire">➜</button>${p.pinned?'':`<button class="ico" data-edit="${esc(p.id)}" title="Modifier" aria-label="Modifier">✎</button>`}</div></div>`).join('')}
  <p class="note">Astuce : appui long (ou clic droit) sur la carte pour ajouter n'importe quel point.</p>`;
  $('#fl-cat').onchange=e=>{renderPlacesList.f={...f,cat:e.target.value};renderPlacesList()};
  $('#fl-lvl').onchange=e=>{renderPlacesList.f={...f,lvl:e.target.value};renderPlacesList()};
  $('#addp').onclick=()=>{$('#q').focus();toast('Tape une adresse ou un lieu, ou fais un appui long sur la carte')};
  box.onclick=e=>{
    const r=e.target.closest('[data-go-r]');if(r){routeState.b=r.dataset.goR;if(routeState.a===routeState.b)routeState.a=routeState.b==='home'?'office':'home';sheetTab('trajet');renderRoute();computeRoute();return}
    const ed=e.target.closest('[data-edit]');if(ed){editPlace(S.places.find(p=>p.id===ed.dataset.edit));return}
    const pl=e.target.closest('.place');if(pl){const p=S.places.find(x=>x.id===pl.dataset.id);map.flyTo([p.lat,p.lon],16);markers[p.id]?.openPopup();if(innerWidth<900)sheetSize(0)}
  };
}
// add / edit place modal
function editPlace(p,isNew){
  const st={lvl:p.lvl||1,color:p.color||COLORS[2]};
  modal(`<h3>${isNew?'Enregistrer ce lieu':'Modifier le lieu'}</h3><form id="pf">
  <label for="pn">Nom</label><input id="pn" value="${esc(p.name)}" required>
  <label>Adresse</label><div class="muted">${esc(p.addr||'Point sur la carte')}</div>
  <label for="pc">Catégorie</label><select id="pc">${CATS.map(c=>`<option ${c===(p.cat||'Autre')?'selected':''}>${c}</option>`).join('')}</select>
  <label>Importance</label><div class="seg" id="plvl">${[1,2,3].map(l=>`<button type="button" data-l="${l}" class="${l===st.lvl?'on':''}">${LVL[l]}${l>1?' '+'★'.repeat(l-1):''}</button>`).join('')}</div>
  <label>Couleur</label><div class="colors" id="pcol">${COLORS.map(c=>`<button type="button" data-c="${c}" style="background:${c}" class="${c===st.color?'on':''}" aria-label="Couleur"></button>`).join('')}</div>
  <label for="pnote">Note</label><textarea id="pnote" rows="2" placeholder="Horaires, prix, avis…">${esc(p.note||'')}</textarea>
  <div class="row"><button class="btn primary">Enregistrer</button><button type="button" class="btn ghost" id="pcancel">Annuler</button>${isNew?'':'<button type="button" class="btn ghost err" id="pdel" style="margin-left:auto">Supprimer</button>'}</div></form>`);
  $('#plvl').onclick=e=>{const b=e.target.closest('[data-l]');if(!b)return;st.lvl=+b.dataset.l;$$('#plvl button').forEach(x=>x.classList.toggle('on',x===b))};
  $('#pcol').onclick=e=>{const b=e.target.closest('[data-c]');if(!b)return;st.color=b.dataset.c;$$('#pcol button').forEach(x=>x.classList.toggle('on',x===b))};
  $('#pcancel').onclick=closeModal;
  $('#pdel')&&($('#pdel').onclick=()=>{const i=S.places.indexOf(p);S.places.splice(i,1);save();drawPlaces();renderPlacesList();closeModal();toast('Lieu supprimé',4000);undo.place={p,i}});
  $('#pf').onsubmit=e=>{e.preventDefault();Object.assign(p,{name:$('#pn').value.trim()||'Lieu',cat:$('#pc').value,lvl:st.lvl,color:st.color,note:$('#pnote').value.trim()});if(isNew){p.id=uid();S.places.push(p)}save();drawPlaces();renderPlacesList();renderRoute();closeModal();toast(isNew?'Lieu enregistré':'Modifications enregistrées');sheetTab('lieux')};
}
const undo={};
function modal(html){$('#mbody').innerHTML=html;$('#modal').hidden=false;setTimeout(()=>$('#mbody input,#mbody button')?.focus(),50)}
function closeModal(){$('#modal').hidden=true}
$('#modal').addEventListener('click',e=>{if(e.target.id==='modal')closeModal()});
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeModal()});

// pick a point (long press)
async function pickPoint(ll){
  const pt={id:'tmp',name:'Point choisi',lat:ll.lat,lon:ll.lng,addr:''};tempPt=pt;
  const pop=L.popup().setLatLng(ll).setContent('<span class="spin"></span>Adresse…').openOn(map);
  try{const r=await fetchJSON(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${ll.lat}&lon=${ll.lng}&zoom=18&accept-language=fr`);const a=r.address||{};pt.addr=[a.house_number,a.road].filter(Boolean).join(' ')+(a.city||a.town?', '+(a.city||a.town):'');pt.name=r.name||pt.addr||'Point choisi'}catch(e){}
  resultPopup(pt,pop);
}
function resultPopup(pt,pop){
  const d=document.createElement('div');d.className='pop';
  const t=pt.tier?`<span class="tag ${pt.tier}">${TIERLBL[pt.tier]}</span>`:'';
  d.innerHTML=`<b>${esc(pt.name)}</b>${t}<div class="muted">${esc(pt.addr||'')}</div>${pt.hours?`<div class="muted">Horaires : ${esc(pt.hours)}</div>`:''}<div class="row"><button class="btn sm primary" data-r="save">Enregistrer</button><button class="btn sm" data-r="b">Y aller</button><button class="btn sm" data-r="a">Partir d'ici</button><a class="btn sm ghost" target="_blank" rel="noopener" href="${gmaps(pt)}">Google Maps</a></div>`;
  d.onclick=e=>{const r=e.target.dataset.r;if(!r)return;map.closePopup();
    if(r==='save')editPlace({name:pt.name,addr:pt.addr,lat:pt.lat,lon:pt.lon,cat:pt.cat||'Autre',lvl:1,color:COLORS[2]},true);
    else{tempPt={...pt,id:'tmp'};routeState[r]='tmp';sheetTab('trajet');renderRoute();computeRoute()}};
  (pop||L.popup()).setLatLng([pt.lat,pt.lon]).setContent(d).openOn(map);
}
function locate(){
  if(!navigator.geolocation){toast('Localisation indisponible');return}
  toast('Recherche de ta position…');
  navigator.geolocation.getCurrentPosition(pos=>{
    me={lat:pos.coords.latitude,lon:pos.coords.longitude};
    if(meMarker)meMarker.setLatLng([me.lat,me.lon]);else meMarker=L.marker([me.lat,me.lon],{icon:L.divIcon({className:'',html:'<div class="me"></div>',iconSize:[18,18]}),zIndexOffset:5000}).addTo(map);
    map.flyTo([me.lat,me.lon],15);renderRoute();
  },()=>toast('Position refusée ou introuvable'),{enableHighAccuracy:true,timeout:12000});
}

/* search */
const q=$('#q'),sugg=$('#sugg');let sT,sSeq=0;
q.addEventListener('input',()=>{$('#qclear').hidden=!q.value;clearTimeout(sT);sT=setTimeout(suggest,250)});
q.addEventListener('focus',()=>{if(q.value)suggest()});
$('#qclear').onclick=()=>{q.value='';sugg.hidden=true;$('#qclear').hidden=true;resLayer.clearLayers();q.focus()};
q.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();const f=sugg.querySelector('button');if(f)f.click();else freeSearch(q.value)}if(e.key==='Escape'){sugg.hidden=true;q.blur()}});
document.addEventListener('click',e=>{if(!e.target.closest('.mapui'))sugg.hidden=true});
function matchPresets(t){
  const n=norm(t);if(!n)return [];const words=n.split(/\s+/);
  return PRESETS.map(p=>{const hay=norm(p.l)+' '+p.k;let s=0;for(const w of words){if(hay.includes(w))s+=w.length;else if(w.length>2)s-=3}
    if(norm(p.l).startsWith(n))s+=10;return {p,s}}).filter(x=>x.s>1).sort((a,b)=>b.s-a.s).slice(0,4).map(x=>x.p);
}
function translateQ(t){return norm(t).split(/\s+/).map(w=>FR2EN[w]||w).join(' ')}
async function suggest(){
  const t=q.value.trim();if(t.length<2){sugg.hidden=true;return}
  const seq=++sSeq;const pr=matchPresets(t);
  const saved=S.places.filter(p=>norm(p.name).includes(norm(t))).slice(0,3);
  const draw=(ph)=>{
    let h='';
    if(saved.length)h+='<div class="hd">Mes lieux</div>'+saved.map(p=>`<button data-saved="${esc(p.id)}"><span class="si" style="background:${esc(p.color)}">★</span><span>${esc(p.name)}<small>${esc(p.addr||'')}</small></span></button>`).join('');
    if(pr.length)h+='<div class="hd">Chercher à proximité</div>'+pr.map(p=>`<button data-preset="${p.id}"><span class="si cat">⌕</span><span>${esc(p.l)}<small>Autour du ${esc(refLabel())}</small></span></button>`).join('');
    if(ph===null)h+='<div class="hd"><span class="spin"></span>Adresses et lieux…</div>';
    else if(ph.length)h+='<div class="hd">Adresses et lieux</div>'+ph.map((f,i)=>`<button data-ph="${i}"><span class="si">${esc((f.name||'?')[0].toUpperCase())}</span><span>${esc(f.name)}<small>${esc(f.sub)}</small></span></button>`).join('');
    h+=`<button data-free="1"><span class="si cat">⌕</span><span>Chercher « ${esc(t)} » à proximité<small>Tous les lieux dont le nom ou le type correspond</small></span></button>`;
    sugg.innerHTML=h;sugg.hidden=false;
    sugg.onclick=e=>{const b=e.target.closest('button');if(!b)return;sugg.hidden=true;q.blur();
      if(b.dataset.saved){const p=S.places.find(x=>x.id===b.dataset.saved);map.flyTo([p.lat,p.lon],16);markers[p.id]?.openPopup()}
      else if(b.dataset.preset)runPreset(PRESETS.find(p=>p.id===b.dataset.preset));
      else if(b.dataset.ph){const f=ph[+b.dataset.ph];map.flyTo([f.lat,f.lon],16);showResults([f],'« '+t+' »',false);resultPopup(f)}
      else freeSearch(t)};
  };
  draw(null);
  const ph=await photon(t).catch(()=>[]);if(seq===sSeq)draw(ph);
}
async function photon(t,limit=6){
  const c=refPoint();
  const qs=t.match(/\d/)?t:translateQ(t);
  const r=await fetchJSON(`https://photon.komoot.io/api/?q=${encodeURIComponent(qs)}&lat=${c.lat}&lon=${c.lon}&limit=${limit}&bbox=-80.6,43.0,-78.6,44.3`);
  return r.features.map(f=>{const p=f.properties;const [lon,lat]=f.geometry.coordinates;const addr=[p.housenumber,p.street].filter(Boolean).join(' ');
    return {name:p.name||addr||p.city,sub:[addr&&p.name?addr:'',p.district||'',p.city||''].filter(Boolean).join(', '),addr:[addr,p.city].filter(Boolean).join(', '),lat,lon,tier:p.osm_key==='shop'?tierOf(p.name):''}});
}
// reference point for "nearby"
let refMode=load('sc.ref','home'),radius=load('sc.rad',3000);
function refPoint(){if(refMode==='office')return P.office;if(refMode==='center'&&map){const c=map.getCenter();return {lat:c.lat,lon:c.lng}}if(refMode==='me'&&me)return me;return P.home}
function refLabel(){return {home:'logement',office:'bureau',center:'centre de la carte',me:'ma position'}[refMode]||'logement'}
const OVERPASS=['https://overpass-api.de/api/interpreter','https://maps.mail.ru/osm/tools/overpass/api/interpreter','https://z.overpass-api.de/api/interpreter','https://overpass.private.coffee/api/interpreter'];
// ask every mirror at once, keep the first valid answer; cache answers on the device
async function overpass(body){
  const ck='sc.ov.'+body.length+'.'+[...body].reduce((h,c)=>(h*31+c.charCodeAt(0))|0,0);
  try{const c=JSON.parse(localStorage.getItem(ck)||'null');if(c&&Date.now()-c.t<7*864e5)return c.r}catch(e){}
  const ctrls=OVERPASS.map(()=>new AbortController());
  const one=(u,i)=>new Promise((ok,ko)=>{const t=setTimeout(()=>ctrls[i].abort(),30000);
    fetch(u,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:'data='+encodeURIComponent(body),signal:ctrls[i].signal})
     .then(r=>r.ok?r.json():Promise.reject(r.status)).then(j=>{if(!Array.isArray(j.elements)||(j.remark&&/error/i.test(j.remark)&&!j.elements.length))throw 0;ok(j)}).catch(ko).finally(()=>clearTimeout(t))});
  const r=await Promise.any(OVERPASS.map(one));ctrls.forEach(c=>c.abort());
  try{localStorage.setItem(ck,JSON.stringify({t:Date.now(),r}))}catch(e){try{Object.keys(localStorage).filter(k=>k.startsWith('sc.ov.')).forEach(k=>localStorage.removeItem(k))}catch(_){}}
  return r;
}
function osmToPt(el,cat){
  const t=el.tags||{};const lat=el.lat??el.center?.lat,lon=el.lon??el.center?.lon;
  const name=t.name||t.brand||t.operator||(cat?cat.l:'Lieu');
  const addr=[t['addr:housenumber'],t['addr:street']].filter(Boolean).join(' ')+(t['addr:city']?', '+t['addr:city']:'');
  return {name,addr,lat,lon,hours:t.opening_hours||'',tier:/shop/.test(Object.keys(t).join())||cat?.tier?tierOf(name+' '+(t.brand||'')):'',cat:catFor(cat)};
}
function catFor(c){if(!c)return 'Autre';const id=c.id;if(/^sm|conv|bakery|lcbo|dollar/.test(id))return 'Courses';if(/workout|gym|park|run|pool|rink/.test(id))return 'Sport';if(/cafe|tims|resto|fast|bar/.test(id))return 'Resto / café';if(/bus|go|fuel/.test(id))return 'Transport';if(/pharma|clinic|hosp/.test(id))return 'Santé';if(/gov|bank|atm|post/.test(id))return 'Démarches';if(/cinema|museum|mall/.test(id))return 'Sortie';return 'Autre'}
let POIS=null,searchSeq=0;
async function loadPois(){if(POIS)return POIS;try{POIS=await fetchJSON('pois.json?v=20261213d',{},30000)}catch(e){POIS=[]}return POIS}
const LOCAL_BOX={s:43.43,n:43.65,w:-79.86,e:-79.55};
const inBox=c=>c.lat>LOCAL_BOX.s&&c.lat<LOCAL_BOX.n&&c.lon>LOCAL_BOX.w&&c.lon<LOCAL_BOX.e;
const localKey=id=>id.startsWith('sm')?'sm':id==='tims'?'cafe':id;
function localPts(p,c,R){
  const key=localKey(p.id);
  return POIS.filter(x=>x[3]===key&&(p.id!=='tims'||/tim hortons/i.test(x[0]))).map(x=>({name:x[0],lat:x[1],lon:x[2],addr:x[4],tier:key==='sm'||key==='dollar'?tierOf(x[0]):'',cat:catFor(p)})).filter(x=>haversine(c,x)<=R);
}
async function runPreset(p){
  if(!p)return;const seq=++searchSeq;q.value=p.l;$('#qclear').hidden=false;sugg.hidden=true;
  const c=refPoint();let R=radius;
  showResults(null,p.l);
  await loadPois();if(seq!==searchSeq)return;
  const hasLocal=inBox(c)&&POIS.some(x=>x[3]===localKey(p.id));
  let pts=[],note='';
  if(hasLocal){
    pts=localPts(p,c,R);
    if(p.tier)pts=pts.filter(x=>p.tier.includes(x.tier));
    if(pts.length<3&&R<10000){R=10000;pts=localPts(p,c,R);if(p.tier)pts=pts.filter(x=>p.tier.includes(x.tier));if(pts.length)note='Peu de résultats dans ton rayon : recherche élargie à 10 km.'}
  }else{
    const sel=p.f.map(f=>`nwr[${f}](around:${R},${c.lat},${c.lon});`).join('');
    try{const r=await overpass(`[out:json][timeout:25];(${sel});out center tags 200;`);pts=r.elements.map(el=>osmToPt(el,p)).filter(x=>x.lat);if(p.tier)pts=pts.filter(x=>p.tier.includes(x.tier))}
    catch(e){if(seq!==searchSeq)return;showResults([],p.l,true,'Le service de recherche ne répond pas. Réessaie dans un instant.');return}
  }
  if(seq!==searchSeq)return;
  const seen=new Set();pts=pts.filter(x=>{const k=norm(x.name)+Math.round(x.lat*2000)+Math.round(x.lon*2000);if(seen.has(k))return false;seen.add(k);return true});
  if(p.id==='workout'&&!pts.length){toast('Pas de barres de street workout répertoriées près d\'ici : je te montre les parcs');return runPreset(PRESETS.find(x=>x.id==='park'))}
  showResults(pts,p.l,true,note,true);
}
async function freeSearch(t){
  t=t.trim();if(!t)return;const seq=++searchSeq;sugg.hidden=true;q.blur();showResults(null,'« '+t+' »');
  const c=refPoint();await loadPois();const nt=norm(t);
  const loc=POIS.filter(x=>norm(x[0]).includes(nt)).map(x=>({name:x[0],lat:x[1],lon:x[2],addr:x[4],tier:x[3]==='sm'?tierOf(x[0]):''})).filter(x=>haversine(c,x)<20000);
  const [ph,ov]=await Promise.all([photon(t,15).catch(()=>[]),
    (loc.length>=5?Promise.resolve([]):overpass(`[out:json][timeout:20];nwr["name"~"${t.replace(/["\\]/g,'')}",i](around:${Math.max(radius,5000)},${c.lat},${c.lon});out center tags 60;`).then(r=>r.elements.map(el=>osmToPt(el)).filter(x=>x.lat))).catch(()=>[])]);
  if(seq!==searchSeq)return;const all=[...loc,...ov,...ph];const seen=new Set();
  showResults(all.filter(x=>{const k=norm(x.name)+Math.round(x.lat*1000)+Math.round(x.lon*1000);if(seen.has(k))return false;seen.add(k);return true}),'« '+t+' »',true);
}
function showResults(pts,title,sort,err,info){
  sheetTab('resultats');if(innerWidth<900)sheetSize(1);
  const box=$('#st-resultats');resLayer.clearLayers();
  const ctrl=`<div class="filters"><select id="rf-ref" aria-label="Autour de"><option value="home">Autour du logement</option><option value="office">Autour du bureau</option><option value="center">Autour du centre de la carte</option><option value="me">Autour de ma position</option></select><select id="rf-rad" aria-label="Rayon">${[1000,2000,3000,5000,10000].map(r=>`<option value="${r}" ${r===radius?'selected':''}>${r/1000} km</option>`).join('')}</select></div>`;
  if(pts===null){box.innerHTML=`<h3>${esc(title)}</h3>${ctrl}<p><span class="spin"></span>Recherche…</p>`;bindRf(title);return}
  const c=refPoint();
  pts.forEach(p=>p.dist=haversine(c,p));if(sort)pts.sort((a,b)=>(a._o??0)-(b._o??0)||a.dist-b.dist);
  if(title.startsWith('Supermarché'))pts.sort((a,b)=>a.dist-b.dist);
  lastResults=pts.slice(0,80);
  box.innerHTML=`<h3>${esc(title)} <small class="muted">${lastResults.length} résultat${lastResults.length>1?'s':''}</small></h3>${ctrl}${err?`<p class="${info?'note':'err'}">${esc(err)}</p>`:''}${!lastResults.length&&!err?'<p class="muted">Rien trouvé dans ce rayon. Agrandis le rayon ou déplace la carte puis choisis « centre de la carte ».</p>':''}
  ${lastResults.map((p,i)=>`<div class="place" data-i="${i}"><div class="dot" style="background:${p.tier==='cheap'?'#188038':p.tier==='exp'?'#d93025':p.tier==='mid'?'#e8a300':'#1a73e8'}">${i+1}</div><div><b>${esc(p.name)}</b><small>${p.tier?`<span class="tag ${p.tier}">${TIERLBL[p.tier]}</span>`:''}${fmtKm(p.dist)} · ${esc(p.addr||'')}</small>${p.hours?`<small>${esc(p.hours)}</small>`:''}</div><div class="act"><button class="ico" data-sv="${i}" title="Enregistrer" aria-label="Enregistrer">☆</button><button class="ico" data-rt="${i}" title="Itinéraire" aria-label="Itinéraire">➜</button></div></div>`).join('')}`;
  bindRf(title);
  const b=[];
  lastResults.forEach((p,i)=>{const m=L.marker([p.lat,p.lon],{icon:L.divIcon({className:'',html:`<div class="resm ${p.tier||''}"></div>`,iconSize:[14,14]})}).addTo(resLayer);m.on('click',()=>resultPopup(p));b.push([p.lat,p.lon])});
  if(b.length&&map)fit([...b.slice(0,25),[c.lat,c.lon]]);
  box.onclick=e=>{const sv=e.target.closest('[data-sv]'),rt=e.target.closest('[data-rt]'),pl=e.target.closest('.place');
    if(sv){const p=lastResults[+sv.dataset.sv];editPlace({name:p.name,addr:p.addr,lat:p.lat,lon:p.lon,cat:p.cat||'Autre',lvl:1,color:p.tier==='cheap'?'#188038':COLORS[2],note:p.hours?'Horaires : '+p.hours:''},true);return}
    if(rt){const p=lastResults[+rt.dataset.rt];tempPt={...p,id:'tmp'};routeState.b='tmp';if(routeState.a==='tmp')routeState.a='home';sheetTab('trajet');renderRoute();computeRoute();return}
    if(pl){const p=lastResults[+pl.dataset.i];map.flyTo([p.lat,p.lon],17);resultPopup(p);if(innerWidth<900)sheetSize(0)}};
}
function bindRf(title){
  const rf=$('#rf-ref');rf.value=refMode;
  rf.onchange=()=>{refMode=rf.value;if(refMode==='me'&&!me){locate()}localStorage.setItem('sc.ref',JSON.stringify(refMode));rerun(title)};
  $('#rf-rad').onchange=e=>{radius=+e.target.value;localStorage.setItem('sc.rad',radius);rerun(title)};
}
function rerun(title){const p=PRESETS.find(x=>x.l===title);if(p)runPreset(p);else if(title.startsWith('« '))freeSearch(title.slice(2,-2))}

/* routing */
function placeOptions(sel){
  const opts=[...S.places].sort((a,b)=>(b.pinned||0)-(a.pinned||0)||(b.lvl||1)-(a.lvl||1)||a.name.localeCompare(b.name));
  return `${tempPt?`<option value="tmp" ${sel==='tmp'?'selected':''}>📍 ${esc(tempPt.name)}</option>`:''}<option value="me" ${sel==='me'?'selected':''}>Ma position</option>${opts.map(p=>`<option value="${esc(p.id)}" ${p.id===sel?'selected':''}>${esc(p.name)}</option>`).join('')}`;
}
function renderRoute(res){
  const box=$('#st-trajet');
  box.innerHTML=`<div class="rt"><div class="ab"><span class="pin" style="background:#188038">A</span><select id="ra" aria-label="Départ">${placeOptions(routeState.a)}</select><button class="ico" id="rswap" title="Inverser" aria-label="Inverser">⇅</button></div>
  <div class="ab"><span class="pin" style="background:#c8102e">B</span><select id="rb" aria-label="Arrivée">${placeOptions(routeState.b)}</select><span></span></div>
  <div class="row"><label for="rwhen" style="flex:none">Départ</label><input id="rwhen" type="datetime-local" value="${esc(routeState.when)}" style="flex:1"><button class="btn primary" id="rgo">Calculer</button></div>
  <div id="rres">${res||''}</div>
  <h3 style="margin-top:16px">Trajets enregistrés</h3>${S.routes.map(r=>{const a=placeById(r.a),b=placeById(r.b);return a&&b?`<div class="place" data-rr="${esc(r.id)}"><div class="dot" style="background:#1a73e8">➜</div><div><b>${esc(a.name)} → ${esc(b.name)}</b></div><div class="act"><button class="ico" data-rdel="${esc(r.id)}" aria-label="Supprimer">✕</button></div></div>`:''}).join('')||'<p class="muted">Aucun.</p>'}</div>`;
  $('#ra').onchange=e=>{routeState.a=e.target.value;if(e.target.value==='me'&&!me)locate()};
  $('#rb').onchange=e=>{routeState.b=e.target.value;if(e.target.value==='me'&&!me)locate()};
  $('#rwhen').onchange=e=>routeState.when=e.target.value;
  $('#rswap').onclick=()=>{[routeState.a,routeState.b]=[routeState.b,routeState.a];renderRoute();computeRoute()};
  $('#rgo').onclick=computeRoute;
  box.querySelectorAll('[data-rr]').forEach(el=>el.onclick=e=>{if(e.target.closest('[data-rdel]')){S.routes=S.routes.filter(r=>r.id!==e.target.closest('[data-rdel]').dataset.rdel);save();renderRoute();return}const r=S.routes.find(x=>x.id===el.dataset.rr);routeState.a=r.a;routeState.b=r.b;renderRoute();computeRoute()});
}
function decodePoly(str,prec=5){let i=0,lat=0,lng=0,out=[],f=10**prec;while(i<str.length){for(const k of [0,1]){let b,s=0,r=0;do{b=str.charCodeAt(i++)-63;r|=(b&31)<<s;s+=5}while(b>=32);const d=r&1?~(r>>1):r>>1;if(k)lng+=d;else lat+=d}out.push([lat/f,lng/f])}return out}
let rSeq=0;
async function computeRoute(){
  const a=placeById(routeState.a),b=placeById(routeState.b);
  if(!a||!b){toast(routeState.a==='me'||routeState.b==='me'?'Active ta position d\'abord':'Choisis un départ et une arrivée');if(routeState.a==='me'||routeState.b==='me')locate();return}
  if(a.lat===b.lat&&a.lon===b.lon){toast('Départ et arrivée identiques');return}
  const seq=++rSeq;sheetTab('trajet');if(innerWidth<900)sheetSize(2);
  const out=$('#rres');out.innerHTML='<p><span class="spin"></span>Calcul de l\'itinéraire…</p>';
  routeLayer.clearLayers();
  L.marker([a.lat,a.lon],{icon:L.divIcon({className:'',html:'<div class="pinm" style="background:#188038"><span>A</span></div>',iconSize:[30,30],iconAnchor:[9,31]})}).addTo(routeLayer);
  L.marker([b.lat,b.lon],{icon:L.divIcon({className:'',html:'<div class="pinm" style="background:#c8102e"><span>B</span></div>',iconSize:[30,30],iconAnchor:[9,31]})}).addTo(routeLayer);
  setTimeout(()=>fit([[a.lat,a.lon],[b.lat,b.lon]]),300);
  const crow=haversine(a,b);
  const walkP=fetchJSON(`https://routing.openstreetmap.de/routed-foot/route/v1/foot/${a.lon},${a.lat};${b.lon},${b.lat}?overview=full&geometries=geojson`).then(r=>r.routes[0]).catch(()=>null);
  let when=routeState.when?new Date(routeState.when):new Date();
  const trP=transit(a,b,when);
  const walk=await walkP;if(seq!==rSeq)return;
  const dist=walk?walk.distance:crow*1.3;
  const walkMin=dist/1000*12; // 5 km/h
  const runMin=dist/1000*6;   // 6 min/km
  let walkLine=null;if(walk){walkLine=L.geoJSON(walk.geometry,{style:{color:'#5f6368',weight:5,dashArray:'2 8',lineCap:'round'}}).addTo(routeLayer)}
  const head=`<div class="kv"><span>Distance (à pied)</span><b>${fmtKm(dist)}</b><span>À vol d'oiseau</span><b>${fmtKm(crow)}</b></div>`;
  const modes=t=>`<div class="modes"><div class="mode"><small>Transports</small><b>${t}</b></div><div class="mode"><small>À pied</small><b>${fmtMin(walkMin)}</b></div><div class="mode"><small>En courant</small><b>${fmtMin(runMin)}</b><small>6 min/km</small></div></div>`;
  const gm=`https://www.google.com/maps/dir/?api=1&origin=${a.lat},${a.lon}&destination=${b.lat},${b.lon}&travelmode=transit`;
  const foot=`<div class="row"><button class="btn sm" id="rsave">Enregistrer ce trajet</button><a class="btn sm ghost" href="${gm}" target="_blank" rel="noopener">Vérifier dans Google Maps</a></div>`;
  out.innerHTML=head+modes('<span class="spin"></span>')+'<p class="muted">Recherche des bus et trains…</p>'+foot;bindSave();
  const tr=await trP;if(seq!==rSeq)return;
  let html='';
  if(tr.its.length){
    const best=Math.min(...tr.its.map(i=>i.duration));
    html=modes(fmtMin(best/60))+(tr.note?`<p class="note">${esc(tr.note)}</p>`:'')+tr.its.map((it,i)=>`<div class="itin ${i?'':'on'}" data-it="${i}"><div class="row" style="justify-content:space-between"><b>${tTime(new Date(it.startTime))} → ${tTime(new Date(it.endTime))}</b><b>${fmtMin(it.duration/60)}</b></div><div class="legs">${it.legs.map(l=>l.mode==='WALK'?`<span class="leg">à pied ${Math.max(1,Math.round(l.duration/60))} min</span>`:`<span class="leg bus" style="${l.routeColor?`background:#${esc(l.routeColor)};color:#${esc(l.routeTextColor||'fff')}`:''}">${esc(modeName(l.mode))} ${esc(l.routeShortName||l.displayName||'')}</span>`).join('<span class="muted">›</span>')}</div><small class="muted">${esc(it.legs.filter(l=>l.mode!=='WALK').map(l=>'Monter à '+l.from.name+(l.headsign?' (direction '+l.headsign+')':'')).join(' · '))}</small></div>`).join('');
  }else{
    html=modes('—')+`<p class="note">${esc(tr.note||'Pas de trajet en bus trouvé (trop court ou pas de service à cette heure). Vérifie dans Google Maps.')}</p>`;
  }
  out.innerHTML=head+html+foot;bindSave();
  const drawIt=i=>{routeLayer.eachLayer(l=>{if(l._isTr)routeLayer.removeLayer(l)});const it=tr.its[i];if(!it)return;
    for(const l of it.legs){if(!l.legGeometry)continue;const pts=decodePoly(l.legGeometry.points,l.legGeometry.precision||6);const pl=L.polyline(pts,{color:l.mode==='WALK'?'#1a73e8':'#'+(l.routeColor||'1a73e8'),weight:l.mode==='WALK'?4:7,dashArray:l.mode==='WALK'?'1 8':null,opacity:.9});pl._isTr=1;pl.addTo(routeLayer)}};
  if(tr.its.length){drawIt(0);if(walkLine)walkLine.setStyle({opacity:.35})}
  out.querySelectorAll('[data-it]').forEach(el=>el.onclick=()=>{out.querySelectorAll('.itin').forEach(x=>x.classList.toggle('on',x===el));drawIt(+el.dataset.it)});
  function bindSave(){const s=$('#rsave');if(!s)return;s.onclick=()=>{if(routeState.a==='tmp'||routeState.b==='tmp'||routeState.a==='me'||routeState.b==='me'){toast('Enregistre d\'abord les deux lieux dans Mes lieux');return}if(S.routes.some(r=>r.a===routeState.a&&r.b===routeState.b)){toast('Déjà enregistré');return}S.routes.push({id:uid(),a:routeState.a,b:routeState.b});save();toast('Trajet enregistré');const keep=$('#rres').innerHTML;renderRoute(keep)}}
}
const modeName=m=>({BUS:'Bus',SUBWAY:'Métro',RAIL:'Train',REGIONAL_RAIL:'Train GO',SUBURBAN:'Train',TRAM:'Tram',COACH:'Car',FERRY:'Ferry'}[m]||'Transport');
async function transit(a,b,when){
  const call=async d=>{const r=await fetchJSON(`https://api.transitous.org/api/v6/plan?fromPlace=${a.lat},${a.lon}&toPlace=${b.lat},${b.lon}&time=${d.toISOString()}&numItineraries=5`,{},20000);return (r.itineraries||[]).filter(i=>i.legs.some(l=>l.mode!=='WALK'))};
  try{
    let its=await call(when),note='';
    if(!its.length&&when-new Date()>2*864e5){ // future timetable not published yet: same weekday/time this week
      const d=new Date();d.setHours(when.getHours(),when.getMinutes(),0,0);while(d.getDay()!==when.getDay()||d<new Date())d.setDate(d.getDate()+1);
      its=await call(d);if(its.length)note='Les horaires de cette date ne sont pas encore publiés : calcul fait pour '+new Intl.DateTimeFormat('fr-FR',{weekday:'long',day:'numeric',month:'long'}).format(d)+' à la même heure.'}
    return {its:its.slice(0,5),note};
  }catch(e){return {its:[],note:'Le service des horaires de bus ne répond pas. Vérifie dans Google Maps.'}}
}

/* ---------- PLANNING ---------- */
function allEvents(){
  const base=[...BASE_EVENTS,...(P.events||[])].map((e,i)=>{const x={...e,id:'b'+i};
    if(e.flight&&P.flight)x.p=(e.flight==='out'?'Le permis de travail est délivré au guichet de l\'immigration à l\'arrivée. ':'')+(P.flight.code?'Réservation '+P.flight.code+'.':'');
    if(e.first)x.p='Arrivée entre 8 h et 8 h 30 au '+P.office.addr+'. Accueil par '+(P.tutor||'ton tuteur')+'.';
    if(e.home)x.p='Logement : '+P.home.addr+(P.host?' (hôte '+P.host+')':'')+'. Jour férié : transports en horaire réduit. Logement jusqu\'au 28 février.';
    return x});
  return [...base,...S.events].sort((a,b)=>(a.d+(a.tm||'')).localeCompare(b.d+(b.tm||'')));
}
function renderPlanning(){
  const today=ymd(new Date());const evs=allEvents();let nowSet=false;
  $('#timeline').innerHTML=evs.map(e=>{let cls=e.d<today?'past':'';if(!nowSet&&e.d>=today){cls='now';nowSet=true}
    return `<div class="ev ${cls}"><div class="d">${esc(dayFmt(e.d,{day:'numeric',month:'short'}))}<small>${esc(dayFmt(e.d,{weekday:'long'}))}${e.tm?' · '+esc(e.tm):''}</small></div><div><b>${e.k?'<span class="k"></span>':''}${esc(e.t)}</b>${e.p?`<p>${esc(e.p)}</p>`:''}</div>${e.id.startsWith('b')?'<span></span>':`<button class="ico" data-evdel="${esc(e.id)}" aria-label="Supprimer">✕</button>`}</div>`}).join('');
  $('#timeline').onclick=e=>{const b=e.target.closest('[data-evdel]');if(b){S.events=S.events.filter(x=>x.id!==b.dataset.evdel);save();renderPlanning();renderHome()}};
  // lists
  $('#lists').innerHTML=Object.keys(LISTS).map((name,li)=>{
    const base=li===0?[...LISTS[name],...(P.checks||[])]:LISTS[name];const items=[...base.map((t,i)=>({id:li+'-'+i,t})).filter(x=>!S.hiddenChecks[x.id]),...(S.extraChecks[name]||[])];
    const done=items.filter(x=>S.checks[x.id]).length;
    return `<div class="card list"><h3>${esc(name)} <small>${done}/${items.length}</small></h3><div class="bar"><i style="width:${items.length?done/items.length*100:0}%"></i></div>
    ${items.map(x=>`<label class="chk ${S.checks[x.id]?'done':''}"><input type="checkbox" data-ck="${esc(x.id)}" ${S.checks[x.id]?'checked':''}><span>${esc(x.t)}</span><button type="button" class="ico" data-ckdel="${esc(x.id)}" data-list="${esc(name)}" aria-label="Retirer">✕</button></label>`).join('')}
    <form class="row" data-addck="${esc(name)}" style="margin-top:10px"><input placeholder="Ajouter un élément" aria-label="Ajouter un élément"><button class="btn sm">Ajouter</button></form></div>`}).join('');
}
$('#lists').addEventListener('change',e=>{const c=e.target.dataset.ck;if(!c)return;S.checks[c]=e.target.checked;save();renderPlanning()});
$('#lists').addEventListener('click',e=>{const b=e.target.closest('[data-ckdel]');if(!b)return;e.preventDefault();const id=b.dataset.ckdel,n=b.dataset.list;
  if(/^\d+-\d+$/.test(id))S.hiddenChecks[id]=1;else S.extraChecks[n]=(S.extraChecks[n]||[]).filter(x=>x.id!==id);save();renderPlanning()});
$('#lists').addEventListener('submit',e=>{e.preventDefault();const f=e.target,n=f.dataset.addck,v=f.querySelector('input').value.trim();if(!v)return;(S.extraChecks[n]=S.extraChecks[n]||[]).push({id:uid(),t:v});save();renderPlanning()});
$('#evform').addEventListener('submit',e=>{e.preventDefault();S.events.push({id:uid(),d:$('#evdate').value,tm:$('#evtime').value,t:$('#evtxt').value.trim(),p:''});save();e.target.reset();renderPlanning();renderHome();toast('Événement ajouté')});

/* ---------- BUDGET ---------- */
const WORKDAYS=(()=>{let n=0;for(let d=new Date(2027,0,4);d<=new Date(2027,1,26);d.setDate(d.getDate()+1)){const w=d.getDay();if(w&&w<6)n++}return n})(); // 40
function renderBudget(){
  if(!S)return;const p=S.pay;
  const week=p.rate*p.hours,gross=week*WORKDAYS/5,net=gross*p.netPct/100;
  $('#pay').innerHTML=`<h3>Ton salaire</h3><div class="row"><label style="flex:1">Taux horaire (CAD)<input id="pr" type="number" step="0.5" value="${p.rate}"></label><label style="flex:1">Heures / semaine<input id="ph" type="number" value="${p.hours}"></label></div>
  <div class="kv"><span>Par semaine (brut)</span><b>${money(week)}</b><span>Stage complet, ${WORKDAYS} jours ouvrés (brut)</span><b>${money(gross)}</b><span>Net estimé (${p.netPct} %)</span><b>${money(net)}</b><span>Net estimé en euros</span><b>${money(net*FX.rate,'EUR')}</b></div>
  <label>Part nette estimée : <b id="npv">${p.netPct} %</b><input id="pn2" type="range" min="65" max="95" value="${p.netPct}" style="padding:0;border:0"></label>
  <p class="note">Estimation : sur ta paie seront retenus l'impôt fédéral et de l'Ontario, le RPC (retraite, environ 6 %) et l'assurance-emploi (environ 1,6 %), soit à peu près 20 % au total. Ta première fiche de paie donnera le vrai chiffre. Comme tu ne gagnes que deux mois au Canada, une déclaration d'impôts canadienne au printemps 2028 peut te faire rembourser une partie de l'impôt retenu.</p>`;
  $('#pr').onchange=e=>{p.rate=+e.target.value||0;save();renderBudget()};$('#ph').onchange=e=>{p.hours=+e.target.value||0;save();renderBudget()};
  $('#pn2').oninput=e=>{$('#npv').textContent=e.target.value+' %'};$('#pn2').onchange=e=>{p.netPct=+e.target.value;save();renderBudget()};
  // planned budget
  const plan=S.plan,spentBy={};S.expenses.forEach(x=>spentBy[x.cat]=(spentBy[x.cat]||0)+x.amt);
  const tPlan=Object.values(plan).reduce((a,b)=>a+b,0),tSpent=S.expenses.reduce((a,b)=>a+b.amt,0);
  $('#spend').innerHTML=`<h3>Budget prévu sur 2 mois</h3><p class="note">Modifie les montants (en CAD) selon ton loyer et tes habitudes.</p>
  <div class="cats">${Object.keys(plan).map(c=>{const sp=spentBy[c]||0,pc=plan[c]?Math.min(100,sp/plan[c]*100):0;return `<div class="cat"><span>${esc(c)}</span><div class="bar"><i style="width:${pc}%;background:${sp>plan[c]?'#d93025':'var(--red)'}"></i></div><input data-plan="${esc(c)}" type="number" value="${plan[c]}" style="width:96px;min-height:36px;padding:4px 8px" aria-label="Budget ${esc(c)}"></div>`}).join('')}</div>
  <div class="kv"><span>Total prévu</span><b>${money(tPlan)}</b><span>Déjà dépensé</span><b>${money(tSpent)}</b><span>Reste sur le net estimé</span><b style="color:${net-tSpent<0?'#d93025':'inherit'}">${money(net-tSpent)}</b></div>`;
  $$('#spend [data-plan]').forEach(i=>i.onchange=()=>{plan[i.dataset.plan]=+i.value||0;save();renderBudget()});
  // expenses
  const rows=[...S.expenses].sort((a,b)=>b.d.localeCompare(a.d));
  $('#exp').innerHTML=`<h3>Mes dépenses</h3><form id="xf" class="row"><input id="xd" type="date" value="${ymd(new Date())}" required aria-label="Date" style="flex:0 1 160px"><input id="xl" placeholder="Quoi ?" required aria-label="Libellé"><select id="xc" aria-label="Catégorie" style="flex:0 1 150px">${Object.keys(plan).map(c=>`<option>${esc(c)}</option>`).join('')}</select><input id="xa" type="number" step="0.01" inputmode="decimal" placeholder="Montant CAD" required aria-label="Montant en CAD" style="flex:0 1 140px"><button class="btn primary">Ajouter</button></form>
  ${rows.length?`<div class="scroll"><table><thead><tr><th>Date</th><th>Dépense</th><th>Catégorie</th><th class="n">CAD</th><th class="n">€</th><th></th></tr></thead><tbody>${rows.map(x=>`<tr><td>${esc(dayFmt(x.d,{day:'numeric',month:'short'}))}</td><td>${esc(x.l)}</td><td>${esc(x.cat)}</td><td class="n">${money(x.amt)}</td><td class="n">${money(x.amt*FX.rate,'EUR')}</td><td><button class="ico" data-xdel="${esc(x.id)}" aria-label="Supprimer">✕</button></td></tr>`).join('')}</tbody></table></div>`:'<p class="muted">Aucune dépense pour l\'instant. Pense à ajouter les 13 % de taxe au prix affiché.</p>'}`;
  $('#xf').onsubmit=e=>{e.preventDefault();S.expenses.push({id:uid(),d:$('#xd').value,l:$('#xl').value.trim(),cat:$('#xc').value,amt:+$('#xa').value});save();renderBudget();toast('Dépense ajoutée')};
  $('#exp').onclick=e=>{const b=e.target.closest('[data-xdel]');if(b){S.expenses=S.expenses.filter(x=>x.id!==b.dataset.xdel);save();renderBudget()}};
}

/* ---------- GUIDE ---------- */
function telLink(n){return 'tel:'+n.replace(/[^\d+]/g,'')}
function renderGuide(){
  const secs=[['stage','Mon stage'],['arrivee','Arrivée'],['urgences','Urgences'],['contacts','Contacts'],['documents','Documents'],['transports','Se déplacer'],['pratique','Vie pratique'],['appli','Installer l\'appli'],['reglages','Sauvegarde']];
  $('#gnav').innerHTML=secs.map(([id,l])=>`<a href="#g-${id}" data-sec="${id}">${esc(l)}</a>`).join('');
  $('#gnav').onclick=e=>{const a=e.target.closest('[data-sec]');if(!a)return;e.preventDefault();document.getElementById('g-'+a.dataset.sec).scrollIntoView({behavior:'smooth'})};
  const J=P.job||{};
  const contacts=[...(P.contacts||[]),...S.contacts];
  $('#guide').innerHTML=`
  <section class="gsec" id="g-stage"><h2>Mon stage</h2><div class="grid2">
   <div class="card"><h3>${esc(J.title||'')}</h3><div class="kv"><span>Entreprise</span><b>${esc(P.company||'')}</b><span>Dates</span><b>4 janv. → 26 févr. 2027</b><span>Horaires</span><b>${esc(J.hours||'40 h / semaine')}</b><span>Salaire</span><b>${esc(J.pay||'')}</b><span>Tuteur</span><b>${esc(P.tutor||'')}</b><span>1er jour</span><b>Lundi 4 janv., 8 h – 8 h 30</b></div><p class="muted">${esc(P.office.addr)}</p><button class="btn sm primary" data-act="route-work">Itinéraire depuis le logement</button></div>
   <div class="card"><h3>Missions</h3><ul>${(J.missions||[]).map(m=>`<li>${esc(m)}</li>`).join('')}</ul><p class="note">Permis : ${esc(J.permit||'Permis de travail EIC (Stage coop)')}</p></div></div></section>

  <section class="gsec" id="g-arrivee"><h2>Arrivée à l'aéroport de Toronto</h2><div class="steps">
   <div class="step"><div><b>Dans l'avion ou à la borne : la déclaration</b><p>Tu remplis la déclaration douanière aux bornes de l'aéroport (ou en ligne avant d'atterrir).</p></div></div>
   <div class="step"><div><b>Va au guichet Immigration</b><p>Ne sors pas directement : ton permis de travail n'existe pas encore. Suis les panneaux vers l'immigration / les agents de l'ASFC.</p></div></div>
   <div class="step"><div><b>Montre tes documents</b><p>Passeport, lettre IRCC IMM 5812 (lettre d'introduction), lettre d'offre signée, attestation d'assurance couvrant tout le séjour, relevé bancaire avec au moins 2 500 CAD.</p></div></div>
   <div class="step"><div><b>Relis ton permis avant de partir</b><p>Nom et prénom comme sur le passeport, date de fin (au moins le 26 février), employeur. Une erreur se corrige beaucoup plus facilement sur place.</p></div></div>
   <div class="step"><div><b>Rejoins Toronto</b><p>Train UP Express jusqu'à Union Station (environ 25 min, 12,35 $ en 2026) ou taxi / VTC.</p></div></div>
   <div class="step"><div><b>Demande ton NAS dans les jours qui suivent</b><p>Numéro d'assurance sociale, obligatoire pour être payé : en ligne ou dans un Centre Service Canada avec passeport et permis. Donne-le ensuite aux RH.</p></div></div>
  </div></section>

  <section class="gsec" id="g-urgences"><h2>Urgences</h2><div class="urg">
   <div><b><a href="tel:911">911</a></b>Police, pompiers, ambulance</div>
   <div><b><a href="tel:811">811</a></b>Health811 : conseils santé d'une infirmière, 24 h/24 en Ontario</div>
   <div><b><a href="tel:+14168471900">416-847-1900</a></b>Consulat général de France à Toronto, 2 Bloor St E, bureau 2200</div>
   <div><b><a href="tel:+14165742126">416-574-2126</a></b>Urgence consulaire hors horaires (décès, arrestation, accident grave)</div>
  </div><p class="note">Garde ton attestation d'assurance sur le téléphone : à l'hôpital, sans couverture de l'Ontario, on te demandera de payer ou de prouver ton assurance.</p></section>

  <section class="gsec" id="g-contacts"><h2>Contacts</h2><div class="card">${contacts.map((c,i)=>`<div class="contact"><div><b>${esc(c.name)}</b><small>${esc(c.role||'')}</small>${c.note?`<small>${esc(c.note)}</small>`:''}</div><div class="links">${c.tel?`<a class="btn sm" href="${telLink(c.tel)}">${esc(c.tel)}</a>`:''}${c.wa?`<a class="btn sm" href="https://wa.me/${esc(c.wa.replace(/\D/g,''))}" target="_blank" rel="noopener">WhatsApp</a>`:''}${c.email?`<a class="btn sm ghost" href="mailto:${esc(c.email)}">${esc(c.email)}</a>`:''}${c.user?`<button class="ico" data-cdel="${esc(c.id)}" aria-label="Supprimer">✕</button>`:''}</div></div>`).join('')}
   <details class="add" style="margin-top:12px"><summary>Ajouter un contact</summary><form id="cf" class="row" style="margin-top:10px"><input id="cn" placeholder="Nom" required><input id="cr" placeholder="Rôle"><input id="ct" placeholder="Téléphone" type="tel"><input id="ce" placeholder="E-mail" type="email"><button class="btn primary">Ajouter</button></form></details></div></section>

  <section class="gsec" id="g-documents"><h2>Documents à garder sur toi</h2><div class="tips">
   ${[['Passeport','Le seul passeport valable pour le permis. Garde une photo dans le téléphone.'],['Lettre IRCC IMM 5812','Lettre d\'introduction du 8 décembre 2026, à montrer à l\'immigration.'],['Permis de travail','Délivré à l\'aéroport. Garde-le avec le passeport jusqu\'au retour.'],['Lettre d\'offre signée','Poste, dates, salaire : demandée à l\'immigration.'],['Assurance','Attestation couvrant du 29 décembre au 27 février.'],['Relevé bancaire','Au moins 2 500 CAD, daté de la semaine du départ.'],['Réservation des vols',P.flight&&P.flight.code?'Air Canada, réservation '+P.flight.code+'.':'Air Canada.'],['Convention de stage','Signée par l\'école et l\'entreprise.']].map(([t,p])=>`<div class="card"><b>${esc(t)}</b><p>${esc(p)}</p></div>`).join('')}
  </div></section>

  <section class="gsec" id="g-transports"><h2>Se déplacer</h2><div class="tips">
   <div class="card"><b>Bus MiWay (Mississauga)</b><p>Tarifs 2026 : 3,50 $ avec PRESTO, 4,50 $ en espèces (prix exact). Abonnement mensuel PRESTO 145 $. Les tarifs peuvent changer au 1er janvier.</p></div>
   <div class="card"><b>Carte PRESTO</b><p>La carte de transport de la région de Toronto (bus MiWay, métro TTC, trains GO, UP Express). En vente en pharmacie Shoppers Drug Mart et dans les gares.</p></div>
   <div class="card"><b>UP Express</b><p>Train de l'aéroport Pearson à Union Station (centre de Toronto), environ 25 min.</p></div>
   <div class="card"><b>Trains GO</b><p>Les gares Clarkson GO et Streetsville GO relient Mississauga à Union Station. Pratique le week-end pour Toronto.</p></div>
   <div class="card"><b>Dans l'appli</b><p>L'onglet Carte calcule les trajets en bus avec les vrais horaires MiWay, à pied et en courant (6 min/km).</p></div>
  </div></section>

  <section class="gsec" id="g-pratique"><h2>Vie pratique</h2><div class="tips">
   <div class="card"><b>Taxes</b><p>Les prix affichés sont hors taxes : on ajoute 13 % (TVH de l'Ontario) en caisse.</p></div>
   <div class="card"><b>Pourboire</b><p>15 à 20 % au restaurant, au bar, chez le coiffeur et en taxi. Pas en fast-food.</p></div>
   <div class="card"><b>Grand froid</b><p>En janvier à Mississauga, il fait souvent entre −15 et 0 °C, avec du vent qui fait baisser le ressenti. Couches, bonnet, gants, chaussures imperméables.</p></div>
   <div class="card"><b>Électricité</b><p>Prises de type A/B, 120 V. Un adaptateur suffit pour les chargeurs de téléphone et d'ordinateur.</p></div>
   <div class="card"><b>Téléphone</b><p>eSIM data pour commencer. Si besoin d'un numéro canadien : SIM prépayée chez Fizz, Lucky Mobile, Public Mobile ou chatr, souvent moins chères que les grands opérateurs.</p></div>
   <div class="card"><b>Argent</b><p>La carte bancaire sans contact marche presque partout, y compris dans les bus. Vérifie les frais de ta banque à l'étranger.</p></div>
   <div class="card"><b>Au travail</b><p>Arrive 5 minutes en avance, prévois des chaussures d'intérieur l'hiver (on enlève souvent les bottes mouillées) et un repas : les déjeuners sont courts, souvent 30 minutes.</p></div>
  </div></section>

  <section class="gsec" id="g-appli"><h2>Installer l'appli</h2><div class="grid2">
   <div class="card"><h3>Sur iPhone</h3><ol><li>Ouvre ce site dans <b>Safari</b>.</li><li>Touche le bouton Partager (carré avec une flèche).</li><li>Choisis <b>Sur l'écran d'accueil</b>, puis Ajouter.</li></ol><p class="note">L'icône ouvre l'appli en plein écran. Tes données restent dans l'appli de cet appareil.</p></div>
   <div class="card"><h3>Sur Mac</h3><ol><li>Ouvre ce site dans <b>Safari</b>.</li><li>Menu <b>Fichier → Ajouter au Dock</b>.</li></ol><p class="note">Avec Chrome : icône d'installation à droite de la barre d'adresse. Les données ne passent pas d'un appareil à l'autre : utilise la sauvegarde ci-dessous pour les copier.</p></div>
  </div></section>

  <section class="gsec" id="g-reglages"><h2>Sauvegarde</h2><div class="card"><p>Tes lieux, trajets, listes et dépenses sont enregistrés sur cet appareil. Pour les copier sur un autre appareil : exporte ici, puis importe là-bas.</p>
   <div class="row"><button class="btn primary" id="exp1">Copier la sauvegarde</button><button class="btn" id="exp2">Télécharger la sauvegarde</button><label class="btn ghost" style="display:inline-flex;align-items:center">Importer un fichier<input type="file" id="imp" accept=".json,application/json" hidden></label></div>
   <details class="add" style="margin-top:12px"><summary>Coller une sauvegarde</summary><textarea id="impt" rows="4" placeholder="Colle ici le texte copié" style="margin-top:8px"></textarea><button class="btn sm" id="impb" style="margin-top:8px">Importer</button></details>
   <p style="margin-top:16px"><button class="btn sm ghost" id="lockbtn">Verrouiller l'appli sur cet appareil</button></p></div></section>`;
  $('#cf').onsubmit=e=>{e.preventDefault();S.contacts.push({id:uid(),user:1,name:$('#cn').value.trim(),role:$('#cr').value.trim(),tel:$('#ct').value.trim(),email:$('#ce').value.trim()});save();renderGuide();toast('Contact ajouté')};
  $('#guide').onclick=e=>{const b=e.target.closest('[data-cdel]');if(b){S.contacts=S.contacts.filter(c=>c.id!==b.dataset.cdel);save();renderGuide()}};
  const dump=()=>JSON.stringify({app:'stage-canada',at:new Date().toISOString(),data:S});
  $('#exp1').onclick=async()=>{try{await navigator.clipboard.writeText(dump());toast('Sauvegarde copiée')}catch(e){$('#impt').value=dump();$('#impt').closest('details').open=true;toast('Copie le texte affiché')}};
  $('#exp2').onclick=()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([dump()],{type:'application/json'}));a.download='stage-canada-sauvegarde-'+ymd(new Date())+'.json';a.click()};
  const imp=txt=>{try{const o=JSON.parse(txt);if(o.app!=='stage-canada'||!o.data||!Array.isArray(o.data.places))throw 0;S={...defaults(),...o.data};save();start();toast('Sauvegarde importée')}catch(e){toast('Fichier de sauvegarde invalide')}};
  $('#imp').onchange=async e=>{const f=e.target.files[0];if(f)imp(await f.text())};
  $('#impb').onclick=()=>imp($('#impt').value);
  $('#lockbtn').onclick=()=>{localStorage.removeItem(PKEY);location.reload()};
}

/* ---------- boot ---------- */
if(P&&P.office)start();else{$('#lock').hidden=false;setTimeout(()=>$('#code').focus(),100)}
if('serviceWorker' in navigator&&location.protocol==='https:'){
  navigator.serviceWorker.register('sw.js').then(reg=>{reg.addEventListener('updatefound',()=>{const w=reg.installing;w&&w.addEventListener('statechange',()=>{if(w.state==='installed'&&navigator.serviceWorker.controller)toast('Nouvelle version installée : elle sera active à la prochaine ouverture',5000)})})}).catch(()=>{});
}
}
