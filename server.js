'use strict';
const express = require('express');
const session = require('express-session');
const helmet = require('helmet');
const bcrypt = require('bcryptjs');
const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

const app = express();
app.set('trust proxy', 1);
const PORT = process.env.PORT || 3000;
const dbPath = process.env.DB_PATH || path.join(__dirname, 'data', 'hygiene.sqlite');
fs.mkdirSync(path.dirname(dbPath), { recursive: true });
const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// Les 8 offices sont indépendants : chaque fiche et chaque relevé est isolé par office.
const OFFICES = [
  {id:'2-est',name:'2e étage — Est',floor:'2e étage',sector:'Est'},
  {id:'2-ouest',name:'2e étage — Ouest',floor:'2e étage',sector:'Ouest'},
  {id:'3-est',name:'3e étage — Est',floor:'3e étage',sector:'Est'},
  {id:'3-ouest',name:'3e étage — Ouest',floor:'3e étage',sector:'Ouest'},
  {id:'4-est',name:'4e étage — Est',floor:'4e étage',sector:'Est'},
  {id:'4-ouest',name:'4e étage — Ouest',floor:'4e étage',sector:'Ouest'},
  {id:'5-est',name:'5e étage — Est',floor:'5e étage',sector:'Est'},
  {id:'5-ouest',name:'5e étage — Ouest',floor:'5e étage',sector:'Ouest'}
];

const F = (key,label,type='text',required=true,help='',options=[]) => ({key,label,type,required,help,options});
const FORMS = [
 {
  id:'coffee',
  name:'Entretien machine à café',
  group:'Entretien des équipements',
  frequency:'2 fois par semaine',
  kind:'maintenance',
  fields:[
   F('smallClean','Petit nettoyage','select',true,'',['Fait','Non fait','Anomalie']),
   F('deepClean','Grand nettoyage avec pastille','select',true,'',['Fait','Non fait','Anomalie']),
   F('comment','Commentaire / anomalie','textarea',false)
  ]
 },
 {
  id:'dish-weekly',
  name:'Entretien lave-vaisselle hebdomadaire',
  group:'Entretien des équipements',
  frequency:'1 fois par semaine',
  kind:'maintenance',
  fields:[
   F('deepClean','Grand nettoyage hebdomadaire','select',true,'',['Fait','Non fait','Anomalie']),
   F('comment','Commentaire / anomalie','textarea',false)
  ]
 },
 {
  id:'dish-daily',
  name:'Lave-vaisselle quotidien',
  group:'Entretien des équipements',
  frequency:'Tous les jours',
  kind:'maintenance',
  fields:[
   F('drain','Vidange','select',true,'',['Fait','Non fait','Anomalie']),
   F('clean','Petit nettoyage','select',true,'',['Fait','Non fait','Anomalie']),
   F('comment','Commentaire / anomalie','textarea',false)
  ]
 },
 {
  id:'fridge-clean',
  name:'Entretien des réfrigérateurs',
  group:'Entretien des équipements',
  frequency:'1 fois par semaine',
  kind:'maintenance',
  fields:[
   F('clean','Nettoyage du réfrigérateur','select',true,'',['Fait','Non fait','Anomalie']),
   F('dates','Vérification des dates de péremption','select',true,'',['Fait','Non fait','Anomalie']),
   F('comment','Commentaire / anomalie','textarea',false)
  ]
 },
 {
  id:'microwave',
  name:'Entretien des fours micro-ondes',
  group:'Entretien des équipements',
  frequency:'Tous les jours',
  kind:'maintenance',
  fields:[
   F('clean','Nettoyage intérieur, plateau et porte','select',true,'',['Fait','Non fait','Anomalie']),
   F('comment','Commentaire / anomalie','textarea',false)
  ]
 },
 {
  id:'office-clean',
  name:'Entretien des offices alimentaires',
  group:'Entretien des offices',
  frequency:'Quotidien et selon besoin',
  kind:'maintenance',
  fields:[
   F('worktop','Plan de travail','select',true,'',['Fait','Non fait','Anomalie']),
   F('sink','Évier','select',true,'',['Fait','Non fait','Anomalie']),
   F('cupboards','Portes des placards','select',true,'',['Fait','Non fait','Anomalie','Non concerné']),
   F('drawers','Façades des tiroirs','select',true,'',['Fait','Non fait','Anomalie','Non concerné']),
   F('comment','Commentaire / anomalie','textarea',false)
  ]
 }
];

// Schéma existant conservé : aucune suppression des comptes ou des anciennes fiches.
db.exec(`
CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE NOT NULL, display_name TEXT NOT NULL, password_hash TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'agent', active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS records (id INTEGER PRIMARY KEY AUTOINCREMENT, task_id TEXT NOT NULL, task_label TEXT NOT NULL, area TEXT NOT NULL, operation_date TEXT NOT NULL, agent_name TEXT NOT NULL, result TEXT NOT NULL, observation TEXT DEFAULT '', expiry_checked INTEGER DEFAULT 0, expiry_details TEXT DEFAULT '', created_by INTEGER, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT, FOREIGN KEY(created_by) REFERENCES users(id));
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS hygiene_entries (id INTEGER PRIMARY KEY AUTOINCREMENT, form_id TEXT NOT NULL, office_id TEXT NOT NULL, operation_date TEXT NOT NULL, agent_id INTEGER, agent_name TEXT NOT NULL, data_json TEXT NOT NULL, result TEXT NOT NULL, result_detail TEXT DEFAULT '', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT, FOREIGN KEY(agent_id) REFERENCES users(id));
CREATE TABLE IF NOT EXISTS office_forms (office_id TEXT NOT NULL, form_id TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 1, PRIMARY KEY(office_id,form_id));
CREATE INDEX IF NOT EXISTS idx_hygiene_entries_office_date ON hygiene_entries(office_id,operation_date);
CREATE INDEX IF NOT EXISTS idx_hygiene_entries_form_date ON hygiene_entries(form_id,operation_date);
`);
function hasColumn(table,column){return db.prepare(`PRAGMA table_info(${table})`).all().some(c=>c.name===column);}
if(!hasColumn('records','office_id')) db.exec("ALTER TABLE records ADD COLUMN office_id TEXT NOT NULL DEFAULT 'legacy'");
db.exec('CREATE INDEX IF NOT EXISTS idx_records_date ON records(operation_date); CREATE INDEX IF NOT EXISTS idx_records_office_date ON records(office_id,operation_date);');
const seedForms=db.transaction(()=>{
  const q=db.prepare(`
    INSERT INTO office_forms(office_id,form_id,enabled)
    VALUES(?,?,1)
    ON CONFLICT(office_id,form_id) DO NOTHING
  `);
  for(const o of OFFICES){
    for(const f of FORMS){
      q.run(o.id,f.id);
    }
  }
});
seedForms();
function getSetting(k,fallback){const r=db.prepare('SELECT value FROM settings WHERE key=?').get(k);if(!r)return fallback;try{return JSON.parse(r.value)}catch{return fallback}}
function setSetting(k,v){db.prepare('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(k,JSON.stringify(v));}
const defaults={siteName:'GHNE Saclay'};if(!getSetting('config',null))setSetting('config',defaults);
const config=()=>({...defaults,...getSetting('config',defaults)});
const validOffice=id=>OFFICES.some(o=>o.id===id);
const ymd=s=>/^\d{4}-\d{2}-\d{2}$/.test(String(s||''));
const requireAuth=(req,res,next)=>req.session.user?next():res.status(401).json({error:'Connexion requise.'});
const requireAdmin=(req,res,next)=>req.session.user?.role==='admin'?next():res.status(403).json({error:'Accès réservé à l’administrateur.'});
app.use(helmet({contentSecurityPolicy:false}));app.use(express.json({limit:'1mb'}));
app.use(session({secret:process.env.SESSION_SECRET||'change-this-session-secret-before-production',resave:false,saveUninitialized:false,cookie:{httpOnly:true,sameSite:'lax',secure:'auto',maxAge:8*60*60*1000}}));
app.use(express.static(path.join(__dirname,'public')));
app.get('/api/health',(req,res)=>res.json({ok:true}));
app.get('/api/setup-status',(req,res)=>res.json({setup:db.prepare('SELECT COUNT(*) n FROM users').get().n===0}));
app.get('/api/login-options',(req,res)=>res.json({users:db.prepare('SELECT username,display_name FROM users WHERE active=1 ORDER BY display_name COLLATE NOCASE').all()}));
app.post('/api/setup',async(req,res)=>{if(db.prepare('SELECT COUNT(*) n FROM users').get().n!==0)return res.status(409).json({error:'Le compte administrateur existe déjà.'});const {username,displayName,password,siteName}=req.body||{};if(!username||!displayName||!password||String(password).length<10)return res.status(400).json({error:'Renseignez tous les champs. Mot de passe : 10 caractères minimum.'});const uname=String(username).trim().toLowerCase(),display=String(displayName).trim(),hash=await bcrypt.hash(String(password),12);const info=db.prepare("INSERT INTO users(username,display_name,password_hash,role) VALUES(?,?,?,'admin')").run(uname,display,hash);const c=config();c.siteName=String(siteName||c.siteName).trim();setSetting('config',c);req.session.user={id:info.lastInsertRowid,username:uname,displayName:display,role:'admin'};res.json({ok:true,user:req.session.user});});
app.post('/api/login',async(req,res)=>{const username=String(req.body?.username||'').trim().toLowerCase(),password=String(req.body?.password||'');const u=db.prepare('SELECT * FROM users WHERE username=? AND active=1').get(username);if(!u||!await bcrypt.compare(password,u.password_hash))return res.status(401).json({error:'Nom ou mot de passe incorrect.'});req.session.user={id:u.id,username:u.username,displayName:u.display_name,role:u.role};res.json({ok:true,user:req.session.user});});
app.post('/api/logout',(req,res)=>req.session.destroy(()=>res.json({ok:true})));app.get('/api/me',(req,res)=>res.json({user:req.session.user||null}));
app.get('/api/config',requireAuth,(req,res)=>{const enabled=db.prepare('SELECT office_id,form_id,enabled FROM office_forms').all();res.json({siteName:config().siteName,offices:OFFICES,forms:FORMS,enabled,user:req.session.user});});
app.put('/api/config',requireAuth,requireAdmin,(req,res)=>{const c=config();if(req.body.siteName)c.siteName=String(req.body.siteName).trim();setSetting('config',c);res.json({ok:true});});
app.put('/api/office-forms/:officeId',requireAuth,requireAdmin,(req,res)=>{const id=req.params.officeId;if(!validOffice(id))return res.status(400).json({error:'Office invalide.'});const changes=Array.isArray(req.body.forms)?req.body.forms:[];const q=db.prepare('INSERT INTO office_forms(office_id,form_id,enabled) VALUES(?,?,?) ON CONFLICT(office_id,form_id) DO UPDATE SET enabled=excluded.enabled');const tx=db.transaction(()=>{for(const x of changes)if(FORMS.some(f=>f.id===x.id))q.run(id,x.id,x.enabled?1:0)});tx();res.json({ok:true});});
app.get('/api/tasks',requireAuth,(req,res)=>{const officeId=String(req.query.officeId||'');if(!validOffice(officeId))return res.status(400).json({error:'Veuillez sélectionner un office valide.'});const enabled=db.prepare('SELECT form_id,enabled FROM office_forms WHERE office_id=?').all(officeId);const set=new Set(enabled.filter(x=>x.enabled).map(x=>x.form_id));const forms=FORMS.filter(f=>set.has(f.id));const date=ymd(req.query.date)?req.query.date:new Date().toISOString().slice(0,10);const entries=db.prepare("SELECT form_id,COUNT(*) n,MAX(created_at) last_at,SUM(CASE WHEN result='Non conforme' THEN 1 ELSE 0 END) nc FROM hygiene_entries WHERE office_id=? AND operation_date=? GROUP BY form_id").all(officeId,date);const map=new Map(entries.map(x=>[x.form_id,x]));res.json({date,forms:forms.map(f=>({...f,summary:map.get(f.id)||{n:0,nc:0}})),siteName:config().siteName,office:OFFICES.find(o=>o.id===officeId)});});
function durationMinutes(a,b){if(!a||!b)return null;const p=a.split(':').map(Number),q=b.split(':').map(Number);if(p.length!==2||q.length!==2||p.some(Number.isNaN)||q.some(Number.isNaN))return null;let n=q[0]*60+q[1]-(p[0]*60+p[1]);if(n<0)n+=1440;return n;}
function assess(form,data,officeId,date){let result='Conforme',detail='';const num=k=>Number(data[k]);
 if(form.kind==='temperature'||form.kind==='temperature-range'){
  const t=num('temperature');if(!Number.isFinite(t))return {result:'À compléter',detail:'Température manquante'};
  if(form.kind==='temperature-range'){if(t<form.min||t>form.max){result='À surveiller';detail=`Cible attendue : ${form.target}. Vérifier le local et appliquer les consignes internes.`;}}
  else if(form.max!==undefined&&t<=form.max&&t>=(form.min??-Infinity)){}
  else if(form.max===undefined&&t<=form.max){}
  else if(form.max!==undefined&&t>form.max&&t<=form.warningMax){
    const prev=new Date(date+'T12:00:00');prev.setDate(prev.getDate()-1);const prevDate=prev.toISOString().slice(0,10);
    const priorRows=db.prepare('SELECT data_json FROM hygiene_entries WHERE office_id=? AND form_id=? AND operation_date=? ORDER BY created_at DESC').all(officeId,form.id,prevDate);
    const prior=priorRows.map(x=>JSON.parse(x.data_json)).find(x=>String(x.equipment||'')===String(data.equipment||'')&&String(x.period||'')===String(data.period||''));
    const priorTemp=prior?Number(prior.temperature):NaN;
    const repeated=Number.isFinite(priorTemp)&&priorTemp>form.max&&(form.twoDayAny||priorTemp<=form.warningMax);
    if(repeated){result='Non conforme';detail=`Dépassement de la zone cible deux jours consécutifs. Cible : ${form.target}.`;}else{result='À surveiller';detail=`Valeur dans la zone d'alerte. Si elle se répète demain, une non-conformité sera déclenchée. Cible : ${form.target}.`;}
  } else if(form.max!==undefined&&t>form.warningMax){result='Non conforme';detail=`Dépassement critique. Cible : ${form.target}.`}
  else if(form.max===undefined&&t>form.warningMax){result='Non conforme';detail=`Dépassement critique. Cible : ${form.target}.`}
  else if(form.min!==undefined&&t<form.min){result='À surveiller';detail=`Température sous la plage cible : ${form.target}.`}
 } else if(form.kind==='hot'){
  const t=num('temperature');if(!Number.isFinite(t))return {result:'À compléter',detail:'Température manquante'};if(t<55){result='Non conforme';detail:'Température inférieure à +55 °C : appliquer les corrections prévues par le protocole.'}else if(t<63){result='À surveiller';detail:'Température entre +55 °C et moins de +63 °C : correction produit / process à tracer.'}
 } else if(form.kind==='takeaway'){
  const t=num('temperature');if(!Number.isFinite(t))return {result:'À compléter',detail:'Température manquante'};if(t>6){result='Non conforme';detail:'Température vitrine supérieure à +6 °C.'}else if(t>3){const previousRows=db.prepare('SELECT data_json FROM hygiene_entries WHERE office_id=? AND form_id=? AND operation_date=? ORDER BY created_at DESC').all(officeId,form.id,date);const previous=previousRows.map(x=>JSON.parse(x.data_json)).find(x=>String(x.equipment||'')===String(data.equipment||''));const mins=previous?durationMinutes(previous.time,data.time):null;if(mins!==null&&mins>360){result='Non conforme';detail:'Température entre +3 °C et +6 °C maintenue au-delà de 6 heures.'}else{result='À surveiller';detail:'Température entre +3 °C et +6 °C : suivre la durée, maximum 6 heures.'}}
 } else if(form.kind==='cooling'||form.kind==='cool-reheat'){
  const t1=num('entryTemp'),t2=num('exitTemp'),mins=durationMinutes(data.cookEnd,data.exitTime);if(Number.isFinite(t1)&&Number.isFinite(t2)&&mins!==null){if(t1<63||t2>10){result='Non conforme';detail='Le refroidissement ne respecte pas le passage de +63 °C à +10 °C.'}else if(mins>180){result='Non conforme';detail='Durée de refroidissement supérieure à 3 heures.'}else if(mins>120){result='À surveiller';detail='Durée comprise entre 2 et 3 heures : action corrective à tracer.'}else detail=`Refroidissement en ${mins} minutes (objectif ≤ 120 minutes).`}
  if(form.kind==='cool-reheat'&&(data.coolConclusion==='Non conforme'||data.reheatConclusion==='Non conforme')){result='Non conforme';detail='Conclusion de refroidissement ou de remise en température déclarée non conforme.'}
 } else if(form.kind==='dlc'){
  if(data.expired==='Oui'){result='Non conforme';detail='DLC / DDM dépassée : produit à retirer et à jeter selon la fiche.'}else if(data.short==='Oui'){result='À surveiller';detail='DLC / DDM courte : préciser le traitement du produit.'}
 } else if(form.kind==='nonconformity') {result='Non conforme';detail='Fiche de suivi de non-conformité.'}
else if(form.kind==='maintenance'){
  const vals=form.fields
    .filter(field => field.type === 'select')
    .map(field => data[field.key])
    .filter(value => String(value ?? '').trim() !== '');

  if(vals.some(value => value === 'Anomalie')){
    result='Non conforme';
    detail='Une anomalie a été signalée sur un entretien.';
  }else if(vals.some(value => ['Non','Non fait'].includes(value))){
    result='Non conforme';
    detail='Au moins un entretien n’a pas été réalisé.';
  }
}
 return {result,detail};}

app.post('/api/entries',requireAuth,(req,res)=>{
  const {formId,officeId,date,data}=req.body||{};

  if(!validOffice(String(officeId||''))||!ymd(date)||!data||typeof data!=='object'){
    return res.status(400).json({error:'Informations obligatoires manquantes.'});
  }

  const form=FORMS.find(f=>f.id===formId);
  if(!form)return res.status(400).json({error:'Fiche inconnue.'});

  const enabled=db.prepare('SELECT enabled FROM office_forms WHERE office_id=? AND form_id=?').get(officeId,formId);
  if(!enabled||!enabled.enabled){
    return res.status(403).json({error:'Cette fiche est désactivée pour cet office.'});
  }

  // Les réponses aux opérations d'entretien sont facultatives.
  // Les autres champs obligatoires restent contrôlés.
const optionalMaintenanceFields = form.fields
  .filter(field => field.type === 'select')
  .map(field => field.key);

  for(const field of form.fields){
    const value=data[field.key];

    if(
      field.required &&
      !optionalMaintenanceFields.includes(field.key) &&
      !String(value??'').trim()
    ){
      return res.status(400).json({error:`Champ obligatoire : ${field.label}`});
    }
  }

  const assessed=assess(form,data,officeId,date);

  if(form.kind==='dlc'&&data.expired==='Oui'&&(!String(data.product||'').trim()||!String(data.action||'').trim())){
    return res.status(400).json({error:'Pour une DLC / DDM dépassée, indiquez le produit et son action corrective (mise au rebut).'});
  }

  if(assessed.result==='Non conforme'&&!['comment','action','generalComment'].some(k=>String(data[k]||'').trim())){
    return res.status(400).json({error:'Une non-conformité est détectée : renseignez la correction ou l’action corrective.'});
  }

  const info=db.prepare('INSERT INTO hygiene_entries(form_id,office_id,operation_date,agent_id,agent_name,data_json,result,result_detail) VALUES(?,?,?,?,?,?,?,?)')
    .run(formId,officeId,date,req.session.user.id,req.session.user.displayName,JSON.stringify(data),assessed.result,assessed.detail);

  res.json({ok:true,id:info.lastInsertRowid,result:assessed.result,detail:assessed.detail});
});
 
app.get('/api/entries',requireAuth,(req,res)=>{let sql=`SELECT e.*,u.display_name AS agent FROM hygiene_entries e LEFT JOIN users u ON u.id=e.agent_id WHERE 1=1`,args=[];if(req.query.officeId){if(!validOffice(req.query.officeId))return res.status(400).json({error:'Office invalide.'});sql+=' AND e.office_id=?';args.push(req.query.officeId);}if(req.query.from&&ymd(req.query.from)){sql+=' AND e.operation_date>=?';args.push(req.query.from);}if(req.query.to&&ymd(req.query.to)){sql+=' AND e.operation_date<=?';args.push(req.query.to);}if(req.query.formId){sql+=' AND e.form_id=?';args.push(req.query.formId);}if(req.query.result){sql+=' AND e.result=?';args.push(req.query.result);}sql+=' ORDER BY e.operation_date DESC,e.created_at DESC LIMIT 3000';res.json({entries:db.prepare(sql).all(...args).map(e=>({...e,data:JSON.parse(e.data_json),form:FORMS.find(f=>f.id===e.form_id)?.name||e.form_id,office:OFFICES.find(o=>o.id===e.office_id)?.name||e.office_id}))});});
app.get('/api/dashboard',requireAuth,(req,res)=>{
  const officeId=String(req.query.officeId||'');
  if(!validOffice(officeId))return res.status(400).json({error:'Office invalide.'});
  const date=ymd(req.query.date)?req.query.date:new Date().toISOString().slice(0,10);

  const totals=db.prepare("SELECT COUNT(*) total,SUM(CASE WHEN result='Non conforme' THEN 1 ELSE 0 END) nc,SUM(CASE WHEN result='À surveiller' THEN 1 ELSE 0 END) warn FROM hygiene_entries WHERE office_id=? AND operation_date=?").get(officeId,date);

  const recent=db.prepare('SELECT form_id,result,created_at FROM hygiene_entries WHERE office_id=? AND operation_date=? ORDER BY created_at DESC LIMIT 10').all(officeId,date);

  res.json({
    date,
    total:totals.total||0,
    nc:totals.nc||0,
    warn:totals.warn||0,
    recent:recent.map(x=>({...x,form:FORMS.find(f=>f.id===x.form_id)?.name||x.form_id}))
  });
});
app.get('/api/legacy-records',requireAuth,requireAdmin,(req,res)=>{const rows=db.prepare("SELECT * FROM records WHERE office_id='legacy' ORDER BY operation_date DESC,created_at DESC LIMIT 3000").all();res.json({records:rows});});
app.delete('/api/entries/:id',requireAuth,requireAdmin,(req,res)=>{db.prepare('DELETE FROM hygiene_entries WHERE id=?').run(Number(req.params.id));res.json({ok:true});});
app.get('/api/users',requireAuth,requireAdmin,(req,res)=>res.json({users:db.prepare('SELECT id,username,display_name,role,active,created_at FROM users ORDER BY display_name').all()}));
app.post('/api/users',requireAuth,requireAdmin,async(req,res)=>{const {username,displayName,password,role}=req.body||{};if(!username||!displayName||!password||String(password).length<10||!['admin','agent'].includes(role))return res.status(400).json({error:'Vérifiez les champs. Mot de passe : 10 caractères minimum.'});try{const hash=await bcrypt.hash(String(password),12);db.prepare('INSERT INTO users(username,display_name,password_hash,role) VALUES(?,?,?,?)').run(String(username).trim().toLowerCase(),String(displayName).trim(),hash,role);res.json({ok:true});}catch(e){res.status(409).json({error:'Cet identifiant existe déjà.'});}});
app.patch('/api/users/:id',requireAuth,requireAdmin,(req,res)=>{if(Number(req.params.id)===req.session.user.id&&req.body.active===false)return res.status(400).json({error:'Vous ne pouvez pas désactiver votre propre compte.'});db.prepare('UPDATE users SET active=? WHERE id=?').run(req.body.active?1:0,Number(req.params.id));res.json({ok:true});});
// =====================================
// STATISTIQUES — ADMINISTRATEUR UNIQUEMENT
// =====================================

function dateRangeDays(from, to) {
  const days = [];
  const start = new Date(from + 'T00:00:00Z');
  const end = new Date(to + 'T00:00:00Z');

  for (let d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
    days.push(d.toISOString().slice(0, 10));
  }
  return days;
}

function isoWeekKey(date) {
  const d = new Date(date + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
  return `${d.getUTCFullYear()}-S${String(week).padStart(2, '0')}`;
}

function expectedFormCount(form, days) {
  if (form.frequency.includes('2 fois par semaine')) {
    return new Set(days.map(isoWeekKey)).size * 2;
  }

  if (form.frequency.includes('1 fois par semaine')) {
    return new Set(days.map(isoWeekKey)).size;
  }

  return days.length;
}

app.get('/api/statistics', requireAuth, requireAdmin, (req, res) => {
  const now = new Date();
  const defaultTo = now.toISOString().slice(0, 10);
  const defaultFromDate = new Date(now);
  defaultFromDate.setUTCDate(defaultFromDate.getUTCDate() - 29);
  const defaultFrom = defaultFromDate.toISOString().slice(0, 10);

  const from = ymd(req.query.from) ? req.query.from : defaultFrom;
  const to = ymd(req.query.to) ? req.query.to : defaultTo;
  const officeId = String(req.query.officeId || '');
  const period = ['day', 'week', 'month'].includes(req.query.period)
    ? req.query.period
    : 'day';

  if (from > to) {
    return res.status(400).json({ error: 'La date de début doit précéder la date de fin.' });
  }

  if (officeId && !validOffice(officeId)) {
    return res.status(400).json({ error: 'Office invalide.' });
  }

  const days = dateRangeDays(from, to);
  const offices = officeId
    ? OFFICES.filter(o => o.id === officeId)
    : OFFICES;

  const enabledRows = db.prepare(
    'SELECT office_id, form_id FROM office_forms WHERE enabled = 1'
  ).all();

  const enabledSet = new Set(
    enabledRows.map(x => `${x.office_id}|${x.form_id}`)
  );

  let expected = 0;
  const officeStats = offices.map(office => {
    const officeForms = FORMS.filter(form =>
      enabledSet.has(`${office.id}|${form.id}`)
    );

    const officeExpected = officeForms.reduce(
      (sum, form) => sum + expectedFormCount(form, days),
      0
    );

    expected += officeExpected;

    return {
      officeId: office.id,
      office: office.name,
      expected: officeExpected,
      completed: 0,
      conformes: 0,
      surveillance: 0,
      nonConformes: 0
    };
  });

  const sql = `
    SELECT office_id, form_id, operation_date, result
    FROM hygiene_entries
    WHERE operation_date >= ? AND operation_date <= ?
    ${officeId ? 'AND office_id = ?' : ''}
    ORDER BY operation_date
  `;

  const args = officeId ? [from, to, officeId] : [from, to];
  const entries = db.prepare(sql).all(...args);

  const completedKeys = new Set();
  const trendMap = new Map();

  let conformes = 0;
  let surveillance = 0;
  let nonConformes = 0;

  function trendKey(date) {
    if (period === 'month') return date.slice(0, 7);
    if (period === 'week') return isoWeekKey(date);
    return date;
  }

  for (const entry of entries) {
    const key = `${entry.office_id}|${entry.form_id}|${entry.operation_date}`;
    completedKeys.add(key);

    const office = officeStats.find(o => o.officeId === entry.office_id);
    if (office) office.completed = 0;

    if (entry.result === 'Conforme') {
      conformes++;
      if (office) office.conformes++;
    } else if (entry.result === 'À surveiller') {
      surveillance++;
      if (office) office.surveillance++;
    } else if (entry.result === 'Non conforme') {
      nonConformes++;
      if (office) office.nonConformes++;
    }

    const label = trendKey(entry.operation_date);
    if (!trendMap.has(label)) {
      trendMap.set(label, {
        label,
        total: 0,
        conformes: 0,
        surveillance: 0,
        nonConformes: 0
      });
    }

    const point = trendMap.get(label);
    point.total++;
    if (entry.result === 'Conforme') point.conformes++;
    if (entry.result === 'À surveiller') point.surveillance++;
    if (entry.result === 'Non conforme') point.nonConformes++;
  }

  for (const office of officeStats) {
    office.completed = [...completedKeys].filter(key =>
      key.startsWith(`${office.officeId}|`)
    ).length;
  }

  const completed = completedKeys.size;
  const remaining = Math.max(0, expected - completed);
  const rate = expected ? Math.round((completed / expected) * 100) : 0;

  res.json({
    from,
    to,
    period,
    expected,
    completed,
    remaining,
    rate,
    totalEntries: entries.length,
    conformes,
    surveillance,
    nonConformes,
    offices: officeStats,
    trends: [...trendMap.values()]
  });
});
app.get('*',(req,res)=>res.sendFile(path.join(__dirname,'public','index.html')));
app.listen(PORT,()=>console.log(`Application démarrée sur le port ${PORT}`));
