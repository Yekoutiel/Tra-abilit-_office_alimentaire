const $ = id => document.getElementById(id);
let currentUser = null, appConfig = null, selectedTask = null, taskCache = [], selectedOffice = null;
const dayNames = ['Dimanche','Lundi','Mardi','Mercredi','Jeudi','Vendredi','Samedi'];
const esc = s => String(s ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const today = () => { const d=new Date(); return new Date(d-d.getTimezoneOffset()*60000).toISOString().slice(0,10); };

async function api(url, opts={}) {
 const r=await fetch(url,{credentials:'same-origin',headers:{'Content-Type':'application/json',...(opts.headers||{})},...opts});
 let data={}; try{data=await r.json()}catch{}
 if(!r.ok) throw new Error(data.error||'Une erreur est survenue.');
 return data;
}
function toast(msg,isErr=false) {
 $('toast').textContent=msg; $('toast').classList.remove('hidden','error-toast');
 if(isErr) $('toast').classList.add('error-toast');
 setTimeout(()=>$('toast').classList.add('hidden'),3500);
}
function showAuth(setup) {
 $('authView').classList.remove('hidden'); $('appView').classList.add('hidden');
 $('logoutBtn').classList.add('hidden');
 $('loginForm').classList.toggle('hidden',setup); $('setupForm').classList.toggle('hidden',!setup);
 $('authTitle').textContent=setup?'Créer l’accès administrateur':'Connexion';
 $('authText').textContent=setup?'Première utilisation : créez le compte administrateur.':'Sélectionnez votre nom et saisissez votre mot de passe.';
 if(!setup) loadLoginOptions();
}
async function loadLoginOptions() {
 try {
  const d=await api('/api/login-options');
  $('loginUser').innerHTML='<option value="">Sélectionner votre nom</option>'+d.users.map(u=>`<option value="${esc(u.username)}">${esc(u.display_name)}</option>`).join('');
 } catch(e) { $('authError').textContent=e.message; }
}
async function boot() {
 try {
  const status=await api('/api/setup-status');
  if(status.setup){showAuth(true);return;}
  const me=await api('/api/me');
  if(me.user){currentUser=me.user;await showApp();}
  else showAuth(false);
 } catch(e){showAuth(false);$('authError').textContent=e.message;}
}
async function showApp() {
 $('authView').classList.add('hidden'); $('appView').classList.remove('hidden');
 $('logoutBtn').classList.remove('hidden');
 $('userLabel').textContent=currentUser.displayName+' · '+(currentUser.role==='admin'?'Administrateur':'Agent');
 document.querySelectorAll('.admin-only').forEach(x=>x.classList.toggle('hidden',currentUser.role!=='admin'));
 $('officeChooser').classList.remove('hidden'); $('officeWorkspace').classList.add('hidden');
 $('selectedDate').value=today();
 await loadConfig(); renderOfficeChoices();
}
async function loadConfig() {
 appConfig=await api('/api/config');
 $('siteKicker').textContent=appConfig.siteName.toUpperCase()+' · HYGIÈNE ALIMENTAIRE';
 if(currentUser.role==='admin') {
  $('officeFilterWrap').classList.remove('hidden');
  $('officeFilter').innerHTML='<option value="">Tous les offices</option><option value="legacy">Anciennes données / Non attribuées</option>'+appConfig.offices.map(o=>`<option value="${esc(o.id)}">${esc(o.name)}</option>`).join('');
  $('siteNameInput').value=appConfig.siteName; fillDays();
  Object.entries(appConfig.schedule).forEach(([k,v])=>{if($(k))$(k).value=String(v);});
  await loadUsers();
 }
}
function fillDays() {
 ['coffeeSmallDay','coffeeDeepDay','dishwasherDeepDay','fridgeDay','officeMonthlyDay'].forEach(id=>{
  $(id).innerHTML=dayNames.map((d,i)=>`<option value="${i}">${d}</option>`).join('');
 });
}
function renderOfficeChoices() {
 const offices=appConfig.offices||[];
 $('officeGrid').innerHTML=offices.map(o=>`<button class="office-choice" data-office="${esc(o.id)}"><span>${esc(o.floor)}</span><strong>${esc(o.sector)}</strong><small>${esc(o.name)}</small></button>`).join('');
 document.querySelectorAll('[data-office]').forEach(b=>b.addEventListener('click',()=>selectOffice(b.dataset.office)));
}
async function selectOffice(id) {
 selectedOffice=(appConfig.offices||[]).find(o=>o.id===id);
 if(!selectedOffice)return;
 $('officeChooser').classList.add('hidden'); $('officeWorkspace').classList.remove('hidden');
 $('officeTitle').textContent=selectedOffice.name;
 document.querySelectorAll('.tab').forEach(b=>b.classList.toggle('active',b.dataset.view==='dashboard'));
 document.querySelectorAll('.view').forEach(v=>v.classList.add('hidden'));
 $('dashboardView').classList.remove('hidden');
 await loadTasks();
}
$('changeOfficeBtn').addEventListener('click',()=>{
 selectedOffice=null; $('officeWorkspace').classList.add('hidden'); $('officeChooser').classList.remove('hidden');
});
$('loginForm').addEventListener('submit',async e=>{
 e.preventDefault(); $('authError').textContent='';
 try {
  const d=await api('/api/login',{method:'POST',body:JSON.stringify({username:$('loginUser').value,password:$('loginPass').value})});
  currentUser=d.user; await showApp();
 } catch(err){$('authError').textContent=err.message;}
});
$('setupForm').addEventListener('submit',async e=>{
 e.preventDefault(); $('authError').textContent='';
 try {
  const d=await api('/api/setup',{method:'POST',body:JSON.stringify({siteName:$('setupSite').value,displayName:$('setupName').value,username:$('setupUser').value,password:$('setupPass').value})});
  currentUser=d.user; await showApp();
 } catch(err){$('authError').textContent=err.message;}
});
$('logoutBtn').addEventListener('click',async()=>{
 await api('/api/logout',{method:'POST'}); currentUser=null; selectedOffice=null; showAuth(false);
});
async function loadTasks() {
 if(!selectedOffice)return;
 const date=$('selectedDate').value;
 const d=await api('/api/tasks?date='+encodeURIComponent(date)+'&officeId='+encodeURIComponent(selectedOffice.id));
 taskCache=d.tasks;
 $('dayLabel').textContent=new Date(date+'T12:00:00').toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long',year:'numeric'})+' · '+d.siteName;
 const done=d.tasks.filter(t=>t.record).length;
 $('statTotal').textContent=d.tasks.length; $('statDone').textContent=done;
 $('statTodo').textContent=d.tasks.length-done;
 $('statRate').textContent=(d.tasks.length?Math.round(done/d.tasks.length*100):0)+'%';
 $('taskList').innerHTML=d.tasks.map(t=>{
  const r=t.record;
  return `<article class="task-card">
   <div><h3>${esc(t.area)} — ${esc(t.label)}</h3><p>${esc(t.detail)}</p><span class="task-meta">${esc(t.frequency)}</span>
   ${r?`<p class="record-line"><b>${esc(r.agent_name)}</b> · ${esc(r.result)} · ${esc(r.created_at?.slice(11,16)||'')}</p>${r.observation?`<p>Observation : ${esc(r.observation)}</p>`:''}${t.expiry?`<p>Contrôle DLC : ${r.expiry_checked?'confirmé':'non confirmé'} ${r.expiry_details?'· '+esc(r.expiry_details):''}</p>`:''}`:''}</div>
   <div class="task-side"><span class="status ${r?(r.result==='Conforme'?'done':'bad'):'todo'}">${r?(r.result==='Conforme'?'Réalisé':'Non conforme'):'À effectuer'}</span>
   <button class="btn ${r?'btn-outline':'btn-primary'}" data-task="${esc(t.id)}">${r?'Modifier':'Valider'}</button></div></article>`;
 }).join('')||'<div class="empty">Aucune opération prévue pour cette date.</div>';
 document.querySelectorAll('[data-task]').forEach(b=>b.addEventListener('click',()=>openRecord(b.dataset.task)));
}
function openRecord(id) {
 selectedTask=taskCache.find(t=>t.id===id); if(!selectedTask)return;
 const r=selectedTask.record;
 $('modalTitle').textContent=selectedTask.area+' — '+selectedTask.label;
 $('modalDetail').textContent=selectedTask.detail;
 $('agentName').value=currentUser.displayName;
 $('recordResult').value=r?.result||'Conforme';
 $('observation').value=r?.observation||'';
 $('expiryBox').classList.toggle('hidden',!selectedTask.expiry);
 $('expiryChecked').checked=!!r?.expiry_checked;
 $('expiryDetails').value=r?.expiry_details||'';
 $('confirmDone').checked=!!r;
 $('recordError').textContent=''; $('modal').classList.remove('hidden');
}
function closeModal(){ $('modal').classList.add('hidden'); selectedTask=null; }
$('closeModal').onclick=closeModal; $('cancelModal').onclick=closeModal;
$('selectedDate').addEventListener('change',()=>loadTasks());
$('printBtn').onclick=()=>window.print();
$('recordForm').addEventListener('submit',async e=>{
 e.preventDefault(); if(!selectedTask||!selectedOffice)return;
 if(!$('confirmDone').checked){$('recordError').textContent='Veuillez confirmer l’enregistrement.';return;}
 if(selectedTask.expiry&&!$('expiryChecked').checked){$('recordError').textContent='Veuillez confirmer la vérification des dates de péremption.';return;}
 try {
  await api('/api/records',{method:'POST',body:JSON.stringify({
   taskId:selectedTask.id,date:$('selectedDate').value,officeId:selectedOffice.id,
   result:$('recordResult').value,observation:$('observation').value,
   expiryChecked:$('expiryChecked').checked,expiryDetails:$('expiryDetails').value
  })});
  closeModal(); await loadTasks(); toast('Opération enregistrée.');
 } catch(err){$('recordError').textContent=err.message;}
});
document.querySelectorAll('.tab').forEach(b=>b.addEventListener('click',async()=>{
 if(b.dataset.view==='admin'&&currentUser.role!=='admin')return;
 document.querySelectorAll('.tab').forEach(x=>x.classList.toggle('active',x===b));
 document.querySelectorAll('.view').forEach(x=>x.classList.add('hidden'));
 $(b.dataset.view+'View').classList.remove('hidden');
 if(b.dataset.view==='history')await loadHistory();
 if(b.dataset.view==='admin')await loadConfig();
}));
async function loadHistory() {
 const q=new URLSearchParams();
 if($('fromDate').value)q.set('from',$('fromDate').value);
 if($('toDate').value)q.set('to',$('toDate').value);
 if($('areaFilter').value)q.set('area',$('areaFilter').value);
 if($('floorFilter').value)q.set('floor',$('floorFilter').value);
 if($('sectorFilter').value)q.set('sector',$('sectorFilter').value);
 if(currentUser.role==='admin') { if($('officeFilter').value)q.set('officeId',$('officeFilter').value); }
 else if(selectedOffice)q.set('officeId',selectedOffice.id);
 const d=await api('/api/records?'+q); window.historyRows=d.records;
 $('historyBody').innerHTML=d.records.map(r=>`<tr>
  <td>${esc(r.operation_date)}</td><td>${esc(r.office_name||'—')}</td><td>${esc(r.area)}</td><td>${esc(r.task_label)}</td>
  <td>${esc(r.agent_name)}</td><td><span class="status ${r.result==='Conforme'?'done':'bad'}">${esc(r.result)}</span></td>
  <td>${esc(r.observation||r.expiry_details||'—')}</td>
  <td>${currentUser.role==='admin'?`<button class="btn btn-danger btn-small" data-delete="${r.id}">Supprimer</button>`:''}</td>
 </tr>`).join('');
 $('historyEmpty').classList.toggle('hidden',d.records.length>0);
 document.querySelectorAll('[data-delete]').forEach(b=>b.addEventListener('click',async()=>{
  if(confirm('Supprimer définitivement cet enregistrement ?')){
   await api('/api/records/'+b.dataset.delete,{method:'DELETE'}); await loadHistory(); toast('Enregistrement supprimé.');
  }
 }));
}
$('filterBtn').onclick=loadHistory;
$('csvBtn').onclick=()=>{
 const rows=window.historyRows||[];
 const cols=['Date','Office','Zone','Opération','Agent','Résultat','Observation','Contrôle des dates','Détails dates'];
 const data=[cols,...rows.map(r=>[r.operation_date,r.office_name,r.area,r.task_label,r.agent_name,r.result,r.observation,r.expiry_checked?'Oui':'Non',r.expiry_details])];
 const csv=data.map(row=>row.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(';')).join('\r\n');
 const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'}));
 a.download='historique-offices-alimentaires.csv'; a.click(); URL.revokeObjectURL(a.href);
};
$('settingsForm').addEventListener('submit',async e=>{
 e.preventDefault();
 try {
  const schedule={}; ['coffeeSmallDay','coffeeDeepDay','dishwasherDeepDay','fridgeDay','officeMonthlyDay'].forEach(k=>schedule[k]=Number($(k).value));
  await api('/api/config',{method:'PUT',body:JSON.stringify({siteName:$('siteNameInput').value,schedule})});
  await loadConfig(); if(selectedOffice)await loadTasks(); toast('Paramètres enregistrés.');
 } catch(err){toast(err.message,true);}
});
$('userForm').addEventListener('submit',async e=>{
 e.preventDefault();
 try {
  await api('/api/users',{method:'POST',body:JSON.stringify({displayName:$('newDisplayName').value,username:$('newUsername').value,password:$('newPassword').value,role:$('newRole').value})});
  $('userForm').reset(); await loadUsers(); toast('Compte utilisateur créé.');
 } catch(err){toast(err.message,true);}
});
async function loadUsers() {
 const d=await api('/api/users');
 $('usersList').innerHTML=d.users.map(u=>`<div class="user-row"><div><strong>${esc(u.display_name)}</strong><small>${esc(u.username)} · ${u.role==='admin'?'Administrateur':'Agent'} · ${u.active?'Actif':'Désactivé'}</small></div>
 <button class="btn btn-outline btn-small" data-toggle-user="${u.id}" data-active="${u.active?0:1}" ${u.id===currentUser.id?'disabled':''}>${u.active?'Désactiver':'Réactiver'}</button></div>`).join('');
 document.querySelectorAll('[data-toggle-user]').forEach(b=>b.addEventListener('click',async()=>{
  await api('/api/users/'+b.dataset.toggleUser,{method:'PATCH',body:JSON.stringify({active:b.dataset.active==='1'})});
  await loadUsers(); toast('Accès utilisateur mis à jour.');
 }));
}
boot();
