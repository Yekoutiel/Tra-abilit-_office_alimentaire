const express = require('express');
const session = require('express-session');
const helmet = require('helmet');
const bcrypt = require('bcryptjs');
const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3000;
const dbPath = process.env.DB_PATH || path.join(__dirname, 'data', 'hygiene.sqlite');
fs.mkdirSync(path.dirname(dbPath), { recursive: true });
const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.exec(`
CREATE TABLE IF NOT EXISTS users (
 id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE NOT NULL,
 display_name TEXT NOT NULL, password_hash TEXT NOT NULL,
 role TEXT NOT NULL DEFAULT 'agent', active INTEGER NOT NULL DEFAULT 1,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS records (
 id INTEGER PRIMARY KEY AUTOINCREMENT, task_id TEXT NOT NULL, task_label TEXT NOT NULL,
 area TEXT NOT NULL, operation_date TEXT NOT NULL, agent_name TEXT NOT NULL,
 result TEXT NOT NULL, observation TEXT DEFAULT '', expiry_checked INTEGER DEFAULT 0,
 expiry_details TEXT DEFAULT '', created_by INTEGER, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT, FOREIGN KEY(created_by) REFERENCES users(id)
);
CREATE INDEX IF NOT EXISTS idx_records_date ON records(operation_date);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`);
const defaults = {
 siteName: 'GHNE Saclay',
 schedule: { coffeeSmallDay: 1, coffeeDeepDay: 4, dishwasherDeepDay: 5, fridgeDay: 3, officeMonthlyDay: 1 },
 tasks: [
  {id:'coffee-small',area:'Machine à café',label:'Petit nettoyage',frequency:'2 fois par semaine au total : un petit nettoyage et un grand nettoyage',detail:'Nettoyage courant de la machine et des éléments accessibles.',kind:'weekly',scheduleKey:'coffeeSmallDay'},
  {id:'coffee-deep',area:'Machine à café',label:'Grand nettoyage avec pastille',frequency:'1 fois par semaine (2 entretiens par semaine au total)',detail:'Effectuer le cycle de nettoyage avec une pastille adaptée et vérifier le rinçage.',kind:'weekly',scheduleKey:'coffeeDeepDay'},
  {id:'dish-daily',area:'Lave-vaisselle',label:'Vidange et petit nettoyage',frequency:'Quotidien',detail:'Effectuer la vidange, le nettoyage courant et le rinçage des filtres.',kind:'daily'},
  {id:'dish-deep',area:'Lave-vaisselle',label:'Grand nettoyage hebdomadaire',frequency:'1 fois par semaine',detail:'Effectuer le nettoyage approfondi de l’appareil et de ses éléments.',kind:'weekly',scheduleKey:'dishwasherDeepDay'},
  {id:'fridge',area:'Réfrigérateur',label:'Nettoyage et vérification des dates',frequency:'1 fois par semaine',detail:'Nettoyer le réfrigérateur et vérifier les dates de péremption des produits stockés.',kind:'weekly',scheduleKey:'fridgeDay',expiry:true},
  {id:'micro',area:'Micro-ondes',label:'Nettoyage quotidien',frequency:'Quotidien',detail:'Nettoyer l’intérieur, le plateau, la porte et les surfaces extérieures si nécessaire.',kind:'daily'},
  {id:'office-worktop',area:'Office alimentaire',label:'Plan de travail',frequency:'Avant et après chaque utilisation (minimum 1 fois par jour)',detail:'Nettoyer le plan de travail avant et après chaque utilisation.',kind:'daily'},
  {id:'office-sink',area:'Office alimentaire',label:'Évier',frequency:'Quotidien',detail:'Nettoyer l’évier et la robinetterie.',kind:'daily'},
  {id:'office-cabinets',area:'Office alimentaire',label:'Portes de placards et façades de tiroirs',frequency:'Si nécessaire au quotidien · nettoyage approfondi mensuel',detail:'Retirer les traces et salissures visibles si nécessaire. Un nettoyage approfondi est à planifier chaque mois.',kind:'daily',optional:true},
  {id:'office-cabinets-monthly',area:'Office alimentaire',label:'Nettoyage approfondi placards et tiroirs',frequency:'Mensuel',detail:'Nettoyer les portes de placards et les façades de tiroirs.',kind:'monthly',scheduleKey:'officeMonthlyDay'}
 ]
};
function getSetting(k, fallback) { const row = db.prepare('SELECT value FROM settings WHERE key=?').get(k); if (!row) return fallback; try { return JSON.parse(row.value); } catch { return fallback; } }
function setSetting(k,v) { db.prepare('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(k, JSON.stringify(v)); }
if (!getSetting('config', null)) setSetting('config', defaults);
const config = () => ({...defaults, ...getSetting('config', defaults)});
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({limit:'1mb'}));
app.use(session({ secret: process.env.SESSION_SECRET || 'change-this-session-secret-before-production', resave:false, saveUninitialized:false, cookie:{httpOnly:true,sameSite:'lax',secure:process.env.NODE_ENV==='production',maxAge:8*60*60*1000} }));
app.use(express.static(path.join(__dirname,'public')));
const requireAuth=(req,res,next)=>req.session.user?next():res.status(401).json({error:'Connexion requise.'});
const requireAdmin=(req,res,next)=>req.session.user?.role==='admin'?next():res.status(403).json({error:'Accès réservé à l’administrateur.'});
app.get('/api/health',(req,res)=>res.json({ok:true}));
app.get('/api/setup-status',(req,res)=>res.json({setup:db.prepare('SELECT COUNT(*) n FROM users').get().n===0}));
app.post('/api/setup',async(req,res)=>{
 if(db.prepare('SELECT COUNT(*) n FROM users').get().n!==0)return res.status(409).json({error:'Le compte administrateur existe déjà.'});
 const {username,displayName,password,siteName}=req.body||{};
 if(!username||!displayName||!password||String(password).length<10)return res.status(400).json({error:'Renseignez tous les champs. Le mot de passe doit contenir au moins 10 caractères.'});
 const hash=await bcrypt.hash(password,12);const info=db.prepare('INSERT INTO users(username,display_name,password_hash,role) VALUES(?,?,? ,\'admin\')').run(String(username).trim().toLowerCase(),String(displayName).trim(),hash);
 const c=config();c.siteName=String(siteName||c.siteName).trim();setSetting('config',c);req.session.user={id:info.lastInsertRowid,username:String(username).trim().toLowerCase(),displayName:String(displayName).trim(),role:'admin'};res.json({ok:true,user:req.session.user});
});
app.post('/api/login',async(req,res)=>{const u=db.prepare('SELECT * FROM users WHERE username=? AND active=1').get(String(req.body?.username||'').trim().toLowerCase());if(!u||!await bcrypt.compare(String(req.body?.password||''),u.password_hash))return res.status(401).json({error:'Identifiant ou mot de passe incorrect.'});req.session.user={id:u.id,username:u.username,displayName:u.display_name,role:u.role};res.json({ok:true,user:req.session.user});});
app.post('/api/logout',(req,res)=>req.session.destroy(()=>res.json({ok:true})));
app.get('/api/me',(req,res)=>res.json({user:req.session.user||null}));
function ymd(s){return /^\d{4}-\d{2}-\d{2}$/.test(String(s||''));}
app.get('/api/config',requireAuth,(req,res)=>{const c=config();res.json({siteName:c.siteName,schedule:c.schedule,tasks:c.tasks,user:req.session.user});});
app.put('/api/config',requireAuth,requireAdmin,(req,res)=>{const c=config();if(req.body.siteName)c.siteName=String(req.body.siteName).trim();if(req.body.schedule)c.schedule={...c.schedule,...req.body.schedule};setSetting('config',c);res.json({ok:true,config:c});});
app.get('/api/tasks',requireAuth,(req,res)=>{
 const date=req.query.date;if(!ymd(date))return res.status(400).json({error:'Date invalide.'});const day=new Date(date+'T12:00:00').getDay();const dayOfMonth=new Date(date+'T12:00:00').getDate();const c=config();
 const tasks=c.tasks.filter(t=>t.kind==='daily'||(t.kind==='weekly'&&Number(c.schedule[t.scheduleKey])===day)||(t.kind==='monthly'&&dayOfMonth<=7&&day===Number(c.schedule[t.scheduleKey]??1)));
 const rows=db.prepare('SELECT * FROM records WHERE operation_date=?').all(date);const map=new Map(rows.map(r=>[r.task_id,r]));
 res.json({date,tasks:tasks.map(t=>({...t,record:map.get(t.id)||null})),siteName:c.siteName});
});
app.post('/api/records',requireAuth,(req,res)=>{
 const {taskId,date,agentName,result,observation,expiryChecked,expiryDetails}=req.body||{};if(!ymd(date)||!taskId||!String(agentName||'').trim()||!['Conforme','Non conforme'].includes(result))return res.status(400).json({error:'Informations obligatoires manquantes.'});
 const t=config().tasks.find(x=>x.id===taskId);if(!t)return res.status(400).json({error:'Opération inconnue.'});if(t.expiry&&!expiryChecked)return res.status(400).json({error:'Veuillez confirmer la vérification des dates de péremption.'});
 const existing=db.prepare('SELECT id FROM records WHERE task_id=? AND operation_date=?').get(taskId,date);
 if(existing){db.prepare(`UPDATE records SET task_label=?,area=?,agent_name=?,result=?,observation=?,expiry_checked=?,expiry_details=?,updated_at=CURRENT_TIMESTAMP,created_by=? WHERE id=?`).run(t.label,t.area,String(agentName).trim(),result,String(observation||''),expiryChecked?1:0,String(expiryDetails||''),req.session.user.id,existing.id);}
 else db.prepare(`INSERT INTO records(task_id,task_label,area,operation_date,agent_name,result,observation,expiry_checked,expiry_details,created_by) VALUES(?,?,?,?,?,?,?,?,?,?)`).run(t.id,t.label,t.area,date,String(agentName).trim(),result,String(observation||''),expiryChecked?1:0,String(expiryDetails||''),req.session.user.id);
 res.json({ok:true});
});
app.get('/api/records',requireAuth,(req,res)=>{let sql='SELECT * FROM records WHERE 1=1',args=[];if(ymd(req.query.from)){sql+=' AND operation_date>=?';args.push(req.query.from)}if(ymd(req.query.to)){sql+=' AND operation_date<=?';args.push(req.query.to)}if(req.query.area){sql+=' AND area=?';args.push(req.query.area)}sql+=' ORDER BY operation_date DESC,created_at DESC LIMIT 2000';res.json({records:db.prepare(sql).all(...args)});});
app.delete('/api/records/:id',requireAuth,requireAdmin,(req,res)=>{db.prepare('DELETE FROM records WHERE id=?').run(Number(req.params.id));res.json({ok:true});});
app.get('/api/users',requireAuth,requireAdmin,(req,res)=>res.json({users:db.prepare('SELECT id,username,display_name,role,active,created_at FROM users ORDER BY display_name').all()}));
app.post('/api/users',requireAuth,requireAdmin,async(req,res)=>{const {username,displayName,password,role}=req.body||{};if(!username||!displayName||!password||String(password).length<10||!['admin','agent'].includes(role))return res.status(400).json({error:'Vérifiez les champs. Mot de passe : 10 caractères minimum.'});try{const hash=await bcrypt.hash(password,12);db.prepare('INSERT INTO users(username,display_name,password_hash,role) VALUES(?,?,?,?)').run(String(username).trim().toLowerCase(),String(displayName).trim(),hash,role);res.json({ok:true})}catch(e){res.status(409).json({error:'Cet identifiant existe déjà.'})}});
app.patch('/api/users/:id',requireAuth,requireAdmin,(req,res)=>{if(Number(req.params.id)===req.session.user.id&&req.body.active===false)return res.status(400).json({error:'Vous ne pouvez pas désactiver votre propre compte.'});db.prepare('UPDATE users SET active=? WHERE id=?').run(req.body.active?1:0,Number(req.params.id));res.json({ok:true})});
app.get('*',(req,res)=>res.sendFile(path.join(__dirname,'public','index.html')));
app.listen(PORT,()=>console.log(`Application démarrée sur le port ${PORT}`));
