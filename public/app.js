'use strict';
const $=id=>document.getElementById(id);
let currentUser=null,appConfig=null,selectedOffice=null,selectedForm=null,formCache=[],historyRows=[];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const today=()=>{const d=new Date();return new Date(d-d.getTimezoneOffset()*60000).toISOString().slice(0,10)};
async function api(url,opts={}){const r=await fetch(url,{credentials:'same-origin',headers:{'Content-Type':'application/json',...(opts.headers||{})},...opts});let d={};try{d=await r.json()}catch{}if(!r.ok)throw Error(d.error||'Une erreur est survenue.');return d}
function toast(msg,isErr=false){$('toast').textContent=msg;$('toast').classList.remove('hidden');$('toast').style.background=isErr?'#a52c35':'#12345A';setTimeout(()=>$('toast').classList.add('hidden'),3500)}
function showAuth(setup){$('authView').classList.remove('hidden');$('appView').classList.add('hidden');$('logoutBtn').classList.add('hidden');$('loginForm').classList.toggle('hidden',setup);$('setupForm').classList.toggle('hidden',!setup);$('authTitle').textContent=setup?'Créer l’accès administrateur':'Connexion';$('authText').textContent=setup?'Première utilisation : créez le compte administrateur.':'Sélectionnez votre nom et saisissez votre mot de passe.';if(!setup)loadLoginOptions()}
async function loadLoginOptions(){try{const d=await api('/api/login-options');$('loginUser').innerHTML='<option value="">Sélectionner votre nom</option>'+d.users.map(u=>`<option value="${esc(u.username)}">${esc(u.display_name)}</option>`).join('')}catch(e){$('authError').textContent=e.message}}
async function boot(){try{const s=await api('/api/setup-status');if(s.setup){showAuth(true);return}const me=await api('/api/me');if(me.user){currentUser=me.user;await showApp()}else showAuth(false)}catch(e){showAuth(false);$('authError').textContent=e.message}}
async function showApp(){$('authView').classList.add('hidden');$('appView').classList.remove('hidden');$('logoutBtn').classList.remove('hidden');$('userLabel').textContent=currentUser.displayName+' · '+(currentUser.role==='admin'?'Administrateur':'Agent');document.querySelectorAll('.admin-only').forEach(x=>x.classList.toggle('hidden',currentUser.role!=='admin'));$('selectedDate').value=today();await loadConfig();renderOfficeChoices();}
async function loadConfig(){appConfig=await api('/api/config');$('siteKicker').textContent=appConfig.siteName.toUpperCase()+' · SUIVI ENTRETIEN DES OFFICES';if(currentUser.role==='admin'){$('officeFilterWrap').classList.remove('hidden');$('officeFilter').innerHTML='<option value="">Tous les offices</option>'+appConfig.offices.map(o=>`<option value="${esc(o.id)}">${esc(o.name)}</option>`).join('');$('statsOffice').innerHTML='<option value="">Tous les offices</option>'+appConfig.offices.map(o=>`<option value="${esc(o.id)}">${esc(o.name)}</option>`).join('');$('siteNameInput').value=appConfig.siteName;await loadUsers();}}
function renderOfficeChoices(){$('officeGrid').innerHTML=appConfig.offices.map(o=>`<button class="office-choice" data-office="${esc(o.id)}"><span>${esc(o.floor)}</span><strong>${esc(o.sector)}</strong><small>${esc(o.name)}</small></button>`).join('');document.querySelectorAll('[data-office]').forEach(b=>b.addEventListener('click',()=>selectOffice(b.dataset.office)));}
async function selectOffice(id){selectedOffice=appConfig.offices.find(o=>o.id===id);if(!selectedOffice)return;$('officeChooser').classList.add('hidden');$('officeWorkspace').classList.remove('hidden');$('officeTitle').textContent=selectedOffice.name;document.querySelectorAll('.tab').forEach(b=>b.classList.toggle('active',b.dataset.view==='dashboard'));document.querySelectorAll('.view').forEach(v=>v.classList.add('hidden'));$('dashboardView').classList.remove('hidden');$('selectedDate').value=today();await loadOfficeData();}
$('changeOfficeBtn').onclick=()=>{selectedOffice=null;$('officeWorkspace').classList.add('hidden');$('officeChooser').classList.remove('hidden')};
$('loginForm').addEventListener('submit',async e=>{e.preventDefault();$('authError').textContent='';try{const d=await api('/api/login',{method:'POST',body:JSON.stringify({username:$('loginUser').value,password:$('loginPass').value})});currentUser=d.user;await showApp()}catch(x){$('authError').textContent=x.message}});
$('setupForm').addEventListener('submit',async e=>{e.preventDefault();$('authError').textContent='';try{const d=await api('/api/setup',{method:'POST',body:JSON.stringify({siteName:$('setupSite').value,displayName:$('setupName').value,username:$('setupUser').value,password:$('setupPass').value})});currentUser=d.user;await showApp()}catch(x){$('authError').textContent=x.message}});
$('logoutBtn').onclick=async()=>{await api('/api/logout',{method:'POST'});currentUser=null;selectedOffice=null;showAuth(false)};
async function loadOfficeData(){if(!selectedOffice)return;const d=await api('/api/tasks?date='+encodeURIComponent($('selectedDate').value)+'&officeId='+encodeURIComponent(selectedOffice.id));formCache=d.forms;renderDashboard(d);renderFormGroups();}
function statusPill(result){const cls=result==='Non conforme'?'bad':result==='À surveiller'?'warn':'ok';return `<span class="pill ${cls}">${esc(result||'Aucun relevé')}</span>`}
function renderDashboard(d){
  const date=$('selectedDate').value;
  const dash=api('/api/dashboard?officeId='+encodeURIComponent(selectedOffice.id)+'&date='+encodeURIComponent(date));

  dash.then(x=>{
    $('statTotal').textContent=x.total;
    $('statNc').textContent=x.nc;
    $('statWarn').textContent=x.warn;
    $('statForms').textContent=formCache.length;
    $('dayLabel').textContent=new Date(date+'T12:00:00').toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long',year:'numeric'})+' · '+selectedOffice.name;
    renderDashboardSummary();
  }).catch(e=>toast(e.message,true));
}
function renderDashboardSummary(){
  $('dashboardGroups').innerHTML=formCache.map(f=>{
    const n=f.summary?.n||0;
    const nc=f.summary?.nc||0;
    return `
      <article class="summary-card">
        <div>
          <h3>${esc(f.name)}</h3>
          <p>${esc(f.frequency||'')}</p>
        </div>
        <div class="summary-result">
          <span>${n} relevé(s)</span>
          <span class="pill ${nc?'bad':n?'ok':''}">${nc?nc+' non-conformité(s)':n?'Enregistré':'En attente'}</span>
        </div>
      </article>
    `;
  }).join('')||'<div class="empty">Aucun entretien disponible.</div>';
}
function groupForms(forms,summary){const groups={};forms.forEach(f=>(groups[f.group||'Autres']??=[]).push(f));return Object.entries(groups).map(([g,items])=>`<section class="group-block"><div class="group-title"><h2>${esc(g)}</h2><span class="muted">${items.length} entretien(s)</span></div><div class="form-grid">${items.map(f=>`<article class="form-card"><div><h3>${esc(f.name)}</h3><p>${esc(f.frequency||'')}</p><div class="meta">${esc(f.target||f.sheet||'')}</div></div><div class="bottom">${summary?`<span class="pill ${f.summary?.nc?'bad':f.summary?.n?'ok':''}">${f.summary?.n||0} relevé(s) · ${f.summary?.nc||0} NC</span>`:'<span class="meta">Ouvrir la fiche</span>'}<button class="btn btn-primary btn-small" data-open-form="${esc(f.id)}">Ouvrir</button></div></article>`).join('')}</div></section>`).join('')||'<div class="empty">Aucune fiche activée pour cet office. L’administrateur peut les activer dans Administration.</div>'}
function renderFormGroups(){
  $('formGroups').innerHTML=formCache.map(f=>`
    <article class="inline-form-card" data-inline-form="${esc(f.id)}">
      <div class="inline-form-head">
        <div>
          <h3>${esc(f.name)}</h3>
          <p>${esc(f.frequency||'')}</p>
        </div>
      </div>

      <div class="inline-fields">
        ${f.fields.map(field=>renderInlineField(field)).join('')}
      </div>

      <p class="inline-error" data-form-error></p>

      <div class="inline-actions">
        <button type="button" class="btn btn-primary" data-save-form="${esc(f.id)}">
          Enregistrer
        </button>
      </div>
    </article>
  `).join('')||'<div class="empty">Aucun entretien disponible pour cet office.</div>';

  document.querySelectorAll('[data-status-key]').forEach(btn=>{
    btn.onclick=()=>{
      const card=btn.closest('[data-inline-form]');
      const key=btn.dataset.statusKey;
      const hidden=card.querySelector(`[data-field-value="${key}"]`);
      hidden.value=btn.dataset.statusValue;
      card.querySelectorAll(`[data-status-key="${key}"]`).forEach(b=>{
        b.classList.toggle('selected',b===btn);
      });
    };
  });

  document.querySelectorAll('[data-save-form]').forEach(btn=>{
    btn.onclick=()=>saveInlineForm(btn.dataset.saveForm);
  });
}
function renderInlineField(f){
  const statusOptions=['Fait','Non fait','Anomalie','Non concerné'];

  if(f.type==='select'&&(f.options||[]).some(o=>statusOptions.includes(o))){
    return `
      <div class="inline-field">
        <strong>${esc(f.label)}</strong>
        <input type="hidden" data-field-value="${esc(f.key)}" value="">
        <div class="status-buttons">
          ${(f.options||[]).map(o=>`
            <button type="button"
              class="status-choice ${o==='Fait'?'status-done':o==='Non fait'?'status-notdone':o==='Anomalie'?'status-anomaly':'status-neutral'}"
              data-status-key="${esc(f.key)}"
              data-status-value="${esc(o)}">${esc(o)}</button>
          `).join('')}
        </div>
      </div>
    `;
  }

  if(f.type==='textarea'){
    return `
      <label class="inline-field">
        <strong>${esc(f.label)}</strong>
        <textarea data-field-value="${esc(f.key)}" rows="2" placeholder="Commentaire ou anomalie..."></textarea>
      </label>
    `;
  }

  return `
    <label class="inline-field">
      <strong>${esc(f.label)}</strong>
      <input data-field-value="${esc(f.key)}" type="text">
    </label>
  `;
}

async function saveInlineForm(id){
  const form=formCache.find(f=>f.id===id);
  const card=document.querySelector(`[data-inline-form="${id}"]`);
  if(!form||!card||!selectedOffice)return;

  const data={};
  const error=card.querySelector('[data-form-error]');
  error.textContent='';

  for(const field of form.fields){
    const el=card.querySelector(`[data-field-value="${field.key}"]`);
    data[field.key]=el?el.value:'';
  }

  try{
    const d=await api('/api/entries',{
      method:'POST',
      body:JSON.stringify({
        formId:form.id,
        officeId:selectedOffice.id,
        date:$('selectedDate').value,
        data
      })
    });

    await loadOfficeData();
    toast('Entretien enregistré : '+d.result,d.result==='Non conforme');
  }catch(e){
    error.textContent=e.message;
  }
}

function bindOpenForms(){document.querySelectorAll('[data-open-form]').forEach(b=>b.addEventListener('click',()=>openForm(b.dataset.openForm)));}
function openForm(id){selectedForm=formCache.find(f=>f.id===id);if(!selectedForm)return;$('formGroupLabel').textContent=selectedForm.group||'Fiche de suivi';$('formModalTitle').textContent=selectedForm.name;$('formModalHelp').textContent=[selectedForm.frequency,selectedForm.target?'Objectif : '+selectedForm.target:''].filter(Boolean).join(' · ');$('formError').textContent='';$('generalComment').value='';$('dynamicFields').innerHTML=selectedForm.fields.map(f=>renderField(f)).join('');$('formModal').classList.remove('hidden');}
function renderField(f){const req=f.required?'required':'';const full=f.type==='textarea'?'full':'';let input='';if(f.type==='select'){input=`<select id="field_${esc(f.key)}" ${req}><option value="">Sélectionner…</option>${(f.options||[]).map(o=>`<option>${esc(o)}</option>`).join('')}</select>`}else if(f.type==='textarea'){input=`<textarea id="field_${esc(f.key)}" rows="2" ${req}></textarea>`}else{input=`<input id="field_${esc(f.key)}" type="${esc(f.type==='number'?'number':f.type)}" ${f.type==='number'?'step="0.1"':''} ${req}>`}return `<label class="${full}">${esc(f.label)}${input}${f.help?`<small class="muted">${esc(f.help)}</small>`:''}</label>`;}
function closeForm(){ $('formModal').classList.add('hidden');selectedForm=null;}$('closeFormModal').onclick=closeForm;$('cancelFormModal').onclick=closeForm;
$('dynamicForm').addEventListener('submit',async e=>{e.preventDefault();if(!selectedForm||!selectedOffice)return;const data={};for(const f of selectedForm.fields){const el=$('field_'+f.key);data[f.key]=el?el.value:'';if(f.required&&!String(data[f.key]).trim()){$('formError').textContent='Champ obligatoire : '+f.label;el?.focus();return;}}if($('generalComment').value.trim())data.generalComment=$('generalComment').value.trim();try{const d=await api('/api/entries',{method:'POST',body:JSON.stringify({formId:selectedForm.id,officeId:selectedOffice.id,date:$('selectedDate').value,data})});closeForm();await loadOfficeData();toast('Relevé enregistré : '+d.result+(d.detail?' — '+d.detail:''),d.result==='Non conforme')}catch(x){$('formError').textContent=x.message;}});
$('selectedDate').addEventListener('change',()=>loadOfficeData());$('printBtn').onclick=()=>window.print();
document.querySelectorAll('.tab').forEach(b=>b.addEventListener('click',async()=>{if(b.dataset.view==='admin'&&currentUser.role!=='admin')return;document.querySelectorAll('.tab').forEach(x=>x.classList.toggle('active',x===b));document.querySelectorAll('.view').forEach(x=>x.classList.add('hidden'));$(b.dataset.view+'View').classList.remove('hidden');if(b.dataset.view==='history')await loadHistory();
if(b.dataset.view==='admin')await loadAdminSettings();
if(b.dataset.view==='statistics'){
  if(!$('statsFrom').value)initStatisticsDates();
  await loadStatistics();
}}));
function initStatisticsDates(){
  const end = new Date();
  const start = new Date();
  start.setDate(start.getDate()-29);

  $('statsTo').value = today();
  $('statsFrom').value = new Date(start.getTime()-start.getTimezoneOffset()*60000).toISOString().slice(0,10);
}

async function loadStatistics(){
  if(currentUser?.role!=='admin')return;

  const q = new URLSearchParams({
    from:$('statsFrom').value,
    to:$('statsTo').value,
    officeId:$('statsOffice').value,
    period:$('statsPeriod').value
  });

  try{
    const d = await api('/api/statistics?'+q);

    $('statsExpected').textContent=d.expected;
    $('statsCompleted').textContent=d.completed;
    $('statsRemaining').textContent=d.remaining;
    $('statsRate').textContent=d.rate+' %';

    $('statsConformes').textContent=d.conformes;
    $('statsSurveillance').textContent=d.surveillance;
    $('statsNonConformes').textContent=d.nonConformes;

    $('statsOfficeBody').innerHTML=d.offices.map(o=>`
      <tr>
        <td>${esc(o.office)}</td>
        <td>${o.expected}</td>
        <td>${o.completed}</td>
        <td>${o.conformes}</td>
        <td>${o.surveillance}</td>
        <td>${o.nonConformes}</td>
      </tr>
    `).join('');

    $('statsTrendBody').innerHTML=d.trends.map(t=>`
      <tr>
        <td>${esc(t.label)}</td>
        <td>${t.total}</td>
        <td>${t.conformes}</td>
        <td>${t.surveillance}</td>
        <td>${t.nonConformes}</td>
      </tr>
    `).join('') || '<tr><td colspan="5">Aucun relevé sur cette période.</td></tr>';

  }catch(e){
    toast(e.message,true);
  }
}
async function loadHistory(){const selectedFormFilter=$('formFilter').value;const q=new URLSearchParams();if($('fromDate').value)q.set('from',$('fromDate').value);if($('toDate').value)q.set('to',$('toDate').value);if($('formFilter').value)q.set('formId',$('formFilter').value);if($('resultFilter').value)q.set('result',$('resultFilter').value);if(currentUser.role==='admin'){if($('officeFilter').value)q.set('officeId',$('officeFilter').value);}else if(selectedOffice)q.set('officeId',selectedOffice.id);const d=await api('/api/entries?'+q);historyRows=d.entries;$('formFilter').innerHTML='<option value="">Toutes les fiches</option>'+appConfig.forms.map(f=>`<option value="${esc(f.id)}">${esc(f.name)}</option>`).join('');$('formFilter').value=selectedFormFilter;$('historyBody').innerHTML=d.entries.map(r=>`<tr><td>${esc(r.operation_date)}</td><td>${esc(r.office)}</td><td>${esc(r.form)}</td><td>${esc(r.agent_name)}</td><td>${statusPill(r.result)}</td><td>${esc(entrySummary(r))}</td><td>${currentUser.role==='admin'?`<button class="btn btn-danger btn-small" data-delete-entry="${r.id}">Supprimer</button>`:''}</td></tr>`).join('');$('historyEmpty').classList.toggle('hidden',d.entries.length>0);document.querySelectorAll('[data-delete-entry]').forEach(b=>b.onclick=async()=>{if(confirm('Supprimer définitivement ce relevé ?')){await api('/api/entries/'+b.dataset.deleteEntry,{method:'DELETE'});await loadHistory();toast('Relevé supprimé.')}});if(currentUser.role==='admin'){const l=await api('/api/legacy-records');$('legacySection').classList.toggle('hidden',!l.records.length);$('legacyBody').innerHTML=l.records.map(r=>`<tr><td>${esc(r.operation_date)}</td><td>${esc(r.task_label)}</td><td>${esc(r.agent_name)}</td><td>${statusPill(r.result)}</td><td>${esc(r.observation||r.expiry_details||'')}</td></tr>`).join('');}}
function entrySummary(r){const data=r.data||{};const values=Object.entries(data).filter(([k,v])=>v!==''&&v!==null&&k!=='generalComment').slice(0,4).map(([k,v])=>String(v));if(data.generalComment)values.push(String(data.generalComment));if(r.result_detail)values.push(String(r.result_detail));return values.join(' · ')||'—'}
$('filterBtn').onclick=loadHistory;
$('csvBtn').onclick=()=>{const rows=historyRows;const cols=['Date','Office','Fiche','Agent','Résultat','Détail','Données'];const data=[cols,...rows.map(r=>[r.operation_date,r.office,r.form,r.agent_name,r.result,r.result_detail,JSON.stringify(r.data)])];const csv=data.map(row=>row.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(';')).join('\r\n');const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'}));a.download='historique-entretien-offices.csv';a.click();URL.revokeObjectURL(a.href)};
async function loadAdminSettings(){await loadConfig();const active=new Map(appConfig.enabled.filter(x=>x.office_id===selectedOffice.id).map(x=>[x.form_id,!!x.enabled]));$('officeFormsSettings').innerHTML=appConfig.forms.map(f=>`<label class="office-form-row"><input type="checkbox" data-office-form="${esc(f.id)}" ${active.get(f.id)!==false?'checked':''}><span><b>${esc(f.name)}</b><small class="muted"> — ${esc(f.group||'')}</small></span></label>`).join('');}
$('saveOfficeForms').onclick=async()=>{const forms=[...document.querySelectorAll('[data-office-form]')].map(x=>({id:x.dataset.officeForm,enabled:x.checked}));try{await api('/api/office-forms/'+selectedOffice.id,{method:'PUT',body:JSON.stringify({forms})});await loadOfficeData();toast('Entretiens de cet office mis à jour.')}catch(e){toast(e.message,true)}};
$('settingsForm').addEventListener('submit',async e=>{e.preventDefault();try{await api('/api/config',{method:'PUT',body:JSON.stringify({siteName:$('siteNameInput').value})});await loadConfig();toast('Paramètres enregistrés.')}catch(x){toast(x.message,true)}});
async function loadUsers(){const d=await api('/api/users');$('usersList').innerHTML=d.users.map(u=>`<div class="user-row"><div><strong>${esc(u.display_name)}</strong><small>${esc(u.username)} · ${u.role==='admin'?'Administrateur':'Agent'} · ${u.active?'Actif':'Désactivé'}</small></div><button class="btn btn-outline btn-small" data-toggle-user="${u.id}" data-active="${u.active?0:1}" ${u.id===currentUser.id?'disabled':''}>${u.active?'Désactiver':'Réactiver'}</button></div>`).join('');document.querySelectorAll('[data-toggle-user]').forEach(b=>b.onclick=async()=>{await api('/api/users/'+b.dataset.toggleUser,{method:'PATCH',body:JSON.stringify({active:b.dataset.active==='1'})});await loadUsers();toast('Accès utilisateur mis à jour.')})}
$('userForm').addEventListener('submit',async e=>{e.preventDefault();try{await api('/api/users',{method:'POST',body:JSON.stringify({displayName:$('newDisplayName').value,username:$('newUsername').value,password:$('newPassword').value,role:$('newRole').value})});$('userForm').reset();await loadUsers();toast('Compte utilisateur créé.')}catch(x){toast(x.message,true)}});
$('statsRefresh').onclick=loadStatistics;
$('statsFrom').addEventListener('change',loadStatistics);
$('statsTo').addEventListener('change',loadStatistics);
$('statsOffice').addEventListener('change',loadStatistics);
$('statsPeriod').addEventListener('change',loadStatistics);
boot();
