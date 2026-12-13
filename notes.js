/* DAR ERP Notes & Enquiries. Shared Firebase records; existing CRM and document modules remain the source of truth. */
(function(){
 'use strict';
 const $=id=>document.getElementById(id);
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const arr=v=>Array.isArray(v)?v:[];
 let enquiries=[],todos=[];
 let notesAuthUnsubscribe=null, notesEnquiryRef=null, notesTodoRef=null, notesStarted=false;
 function stopNotesListeners(){
  if(notesEnquiryRef){notesEnquiryRef.off();notesEnquiryRef=null;}
  if(notesTodoRef){notesTodoRef.off();notesTodoRef=null;}
  notesStarted=false;
 }
 function load(){
  if(!db||!window.firebase?.auth)return;
  if(notesAuthUnsubscribe)notesAuthUnsubscribe();
  notesAuthUnsubscribe=firebase.auth().onAuthStateChanged(async user=>{
   stopNotesListeners();
   if(!user||!user.emailVerified)return;
   const adminUids=new Set(['DOoTyjTlQQWpW5Q4p6bZfgcyDYr2','6J0fXWZkvpgIfw9lj4KH1D5Bh4u2']);
   try{
    if(!adminUids.has(user.uid)){
     const approval=await db.ref('approvals/'+user.uid).once('value');
     if(approval.val()!==true)return;
    }
    if(firebase.auth().currentUser?.uid!==user.uid)return;
    notesEnquiryRef=db.ref('serviceEnquiries');
    notesTodoRef=db.ref('sharedTodos');
    notesStarted=true;
    notesEnquiryRef.on('value',s=>{const v=s.val()||{};enquiries=Object.keys(v).map(id=>({id,...v[id]})).sort((a,b)=>String(b.createdAt||'').localeCompare(String(a.createdAt||'')));darRenderNotes();},e=>{console.error('Service enquiries read failed',{code:e?.code,message:e?.message,uid:user.uid});const rows=$('notes-enquiry-rows');if(rows)rows.innerHTML='<tr><td colspan="5">Unable to load enquiries ('+esc(e?.code||'database error')+'). Check your account approval and Firebase rules deployment.</td></tr>';});
    notesTodoRef.on('value',s=>{const v=s.val()||{};todos=Object.keys(v).map(id=>({id,...v[id]})).sort((a,b)=>String(a.dueDate||'9999').localeCompare(String(b.dueDate||'9999')));darRenderNotes();},e=>console.error('Shared To Do read failed',{code:e?.code,message:e?.message,uid:user.uid}));
   }catch(error){console.error('DAR Notes access check failed',{code:error?.code,message:error?.message,uid:user.uid});}
  });
 }
 window.darNotesTab=function(tab){document.querySelectorAll('[data-notes-tab]').forEach(b=>b.classList.toggle('active',b.dataset.notesTab===tab));$('notes-enquiries-panel').hidden=tab!=='enquiries';$('notes-todo-panel').hidden=tab!=='todo';};
 window.darRenderNotes=function(){
  const q=($('notes-enquiry-search')?.value||'').toLowerCase();
  if($('notes-enquiry-count'))$('notes-enquiry-count').textContent=enquiries.length+' enquiries';
  if($('notes-todo-count'))$('notes-todo-count').textContent=todos.filter(t=>!t.done).length+' open tasks';
  const rows=$('notes-enquiry-rows');if(rows){const filtered=enquiries.filter(e=>(e.name+' '+e.service+' '+e.remarks).toLowerCase().includes(q));rows.innerHTML=filtered.length?filtered.map(e=>{const cancelled=String(e.status||'').toLowerCase()==='cancelled';return '<tr><td>'+esc(e.enquiryDate||'')+'</td><td><strong>'+esc(e.name)+'</strong><small class="notes-subline">'+esc(e.contact||'')+'</small></td><td>'+esc(e.service)+'</td><td><span class="notes-status">'+esc(e.status||'New')+'</span></td><td><div class="notes-enquiry-actions">'+(cancelled?'':'<button class="btn btn-secondary btn-sm" type="button" onclick="darOpenConvert(\\''+esc(e.id)+'\\')">Continue / Convert</button>')+'<button class="btn btn-secondary btn-sm" type="button" '+(cancelled?'disabled':'')+' onclick="darCancelEnquiry(\\''+esc(e.id)+'\\')">Cancel</button><button class="btn btn-secondary btn-sm" type="button" onclick="darDeleteEnquiry(\\''+esc(e.id)+'\\')">Delete</button></div></td></tr>';}).join(''):'<tr><td colspan="5">No enquiries found.</td></tr>'}
  const todoRoot=$('notes-todo-rows');if(todoRoot)todoRoot.innerHTML=todos.length?todos.map(t=>'<div class="notes-todo-row '+(t.done?'is-done':'')+'"><label><input type="checkbox" '+(t.done?'checked':'')+' onchange="darToggleTodo(\''+esc(t.id)+'\',this.checked)"> <span>'+esc(t.text)+'</span></label><small>'+(t.dueDate?'Due '+esc(t.dueDate):'No due date')+' · Shared team task</small><button type="button" class="btn btn-secondary btn-sm" onclick="darDeleteTodo(\''+esc(t.id)+'\')">Delete</button></div>').join(''):'<p>No shared tasks yet.</p>';
  const service=$('notes-service');if(service&&state?.services){const current=service.value;const catalog=arr(state.services).filter(s=>s&&s.id&&String(s.title||'').trim()).slice().sort((a,b)=>String(a.title).localeCompare(String(b.title)));service.innerHTML='<option value="">Select service</option>'+catalog.map(s=>'<option value="'+esc(s.id)+'">'+esc(s.title)+'</option>').join('');if(current&&catalog.some(s=>s.id===current))service.value=current;}
 };
 window.darSaveEnquiry=async function(){
  const name=$('notes-enquirer')?.value.trim()||'';
  const serviceId=$('notes-service')?.value||'';
  const serviceRecord=arr(state.services).find(s=>s.id===serviceId);
  const service=String(serviceRecord?.title||'').trim();
  const contact=$('notes-contact')?.value.trim()||'';
  const remarks=$('notes-remarks')?.value.trim()||'';
  if(!name||!serviceId||!serviceRecord){showCustomModal('Required details','Enter the enquirer name and select a valid service from the service catalogue.');return;}
  if(!db||!window.firebase?.apps?.length){showCustomModal('Connection unavailable','Firebase is not initialized. Enquiry was not saved.');return;}
  const user=firebase.auth().currentUser;
  if(!user){showCustomModal('Sign-in required','Your session is not signed in. Sign in again before saving this enquiry.');return;}
  if(!user.emailVerified){showCustomModal('Email verification required','Verify your email address and sign in again before saving.');return;}
  const adminUids=new Set(['DOoTyjTlQQWpW5Q4p6bZfgcyDYr2','6J0fXWZkvpgIfw9lj4KH1D5Bh4u2']);
  try{
   if(!adminUids.has(user.uid)){
    const approval=await db.ref('approvals/'+user.uid).once('value');
    if(approval.val()!==true){showCustomModal('Administrator approval required','This account is verified but has not been approved for DAR ERP data access. Ask an administrator to approve it.');return;}
   }
   const ref=db.ref('serviceEnquiries').push();
   const now=new Date().toISOString();
   const record={name,contact,service,serviceId,remarks,followUpDate:$('notes-followup')?.value||'',status:'New',enquiryDate:now.slice(0,10),createdAt:now,updatedAt:now,createdBy:user.uid};
   await ref.set(record);
   $('notes-enquirer').value='';$('notes-contact').value='';$('notes-service').value='';$('notes-remarks').value='';$('notes-followup').value='';
   showCustomModal('Enquiry saved','The enquiry was saved successfully.');
  }catch(error){
   console.error('DAR enquiry save failed:',{code:error?.code,message:error?.message,uid:user.uid});
   const code=String(error?.code||'unknown');
   const detail=code==='PERMISSION_DENIED'||code==='database/permission-denied'
    ?'Firebase denied this write. Confirm the latest database rules are deployed to project dar-al-shams and that this account is an administrator or has approvals/'+user.uid+' = true.'
    :'Firebase could not save the enquiry: '+(error?.message||code);
   showCustomModal('Save failed',detail+' [ '+code+' ]');
  }
 };
 window.darCancelEnquiry=async function(id){const e=enquiries.find(x=>x.id===id);if(!e||String(e.status||'').toLowerCase()==='cancelled')return;if(!confirm('Cancel this service enquiry? It will remain in the table for your records.'))return;try{const user=firebase.auth().currentUser;if(!user)throw new Error('Sign-in required');const now=new Date().toISOString();await db.ref('serviceEnquiries/'+id).update({status:'Cancelled',cancelledAt:now,cancelledBy:user.uid,updatedAt:now});}catch(error){console.error('DAR enquiry cancellation failed:',error);showCustomModal('Cancel failed','The enquiry could not be cancelled. Check your account approval and Firebase connection. '+(error?.code||error?.message||''));}};
 window.darDeleteEnquiry=async function(id){const e=enquiries.find(x=>x.id===id);if(!e)return;if(!confirm('Permanently delete this enquiry for '+(e.name||'this customer')+'? This cannot be undone.'))return;try{if(!firebase.auth().currentUser)throw new Error('Sign-in required');await db.ref('serviceEnquiries/'+id).remove();}catch(error){console.error('DAR enquiry deletion failed:',error);showCustomModal('Delete failed','The enquiry could not be deleted. Check your account approval and Firebase connection. '+(error?.code||error?.message||''));}};
 window.darSaveTodo=function(){const text=$('notes-todo-text').value.trim();if(!text){showCustomModal('Task required','Write a task or reminder first.');return;}if(!db){showCustomModal('Connection unavailable','Firebase is not connected. Task was not saved.');return;}const user=window.firebase?.auth?.().currentUser;db.ref('sharedTodos').push().set({text,dueDate:$('notes-todo-due').value||'',done:false,createdAt:new Date().toISOString(),createdBy:user?.uid||'unknown',createdByName:user?.displayName||user?.email||'ERP user'},e=>{if(e)showCustomModal('Save failed','Task could not be saved. Check Firebase permissions.');else{$('notes-todo-text').value='';$('notes-todo-due').value='';}});};
 window.darToggleTodo=function(id,done){db.ref('sharedTodos/'+id).update({done:!!done,updatedAt:new Date().toISOString()});};
 window.darDeleteTodo=function(id){if(confirm('Delete this shared task?'))db.ref('sharedTodos/'+id).remove();};
 window.darOpenConvert=function(id){const e=enquiries.find(x=>x.id===id);if(!e)return;$('notes-convert-id').value=id;$('notes-company-select').innerHTML='<option value="">Select company</option>'+arr(state.clients).filter(c=>c.companyName).map(c=>'<option value="'+esc(c.id)+'">'+esc(c.companyName)+'</option>').join('');$('notes-staff-select').innerHTML='<option value="">No staff selected</option>'; $('notes-staff-select').dataset.company='';$('notes-customer-type').value='existing-company';$('notes-new-company').value='';$('notes-new-contact').value='';$('notes-convert-modal').style.display='flex';darToggleCustomerFields();};
 window.darToggleCustomerFields=function(){const type=$('notes-customer-type').value;$('notes-existing-company-wrap').hidden=type!=='existing-company';$('notes-new-company-wrap').hidden=type!=='new-company';$('notes-staff-wrap').hidden=type==='direct-client';};
 $('notes-company-select')?.addEventListener('change',function(){const id=this.value,staff=arr(state.staff).filter(s=>String(s.companyId||'')===String(id));$('notes-staff-select').innerHTML='<option value="">No staff selected</option>'+staff.map(s=>'<option value="'+esc(s.id)+'">'+esc(s.fullName||s.name||s.staffCode||'Staff')+'</option>').join('');});
 window.darAddStaffToCompany=async function(){let companyId='',companyName='';const mode=$('notes-customer-type').value;if(mode==='direct-client'){showCustomModal('Staff not applicable','Direct individual clients do not require a company staff record.');return;}if(mode==='new-company'){companyName=$('notes-new-company').value.trim();if(!companyName){showCustomModal('Company name required','Enter the company name before adding staff.');return;}const duplicate=arr(state.clients).find(c=>(c.companyName||'').trim().toLowerCase()===companyName.toLowerCase());if(duplicate){companyId=duplicate.id;companyName=duplicate.companyName;}else{companyId=db.ref('clients').push().key;const company={companyName,contactPerson:$('notes-new-contact').value.trim(),createdDate:new Date().toISOString().slice(0,10),updatedAt:new Date().toISOString()};await db.ref('clients/'+companyId).set(company);state.clients.push({id:companyId,...company});} $('notes-customer-type').value='existing-company';$('notes-company-select').innerHTML='<option value="">Select company</option>'+arr(state.clients).filter(c=>c.companyName).map(c=>'<option value="'+esc(c.id)+'">'+esc(c.companyName)+'</option>').join('');$('notes-company-select').value=companyId;darToggleCustomerFields();}else{companyId=$('notes-company-select').value;const company=arr(state.clients).find(c=>c.id===companyId);companyName=company?.companyName||'';}if(!companyId||!companyName){showCustomModal('Select company','Select or create a company before adding staff.');return;}if(typeof window.openStaffModal==='function'){window.openStaffModal('',{companyId,companyName});}else{showCustomModal('Staff form unavailable','The existing Company Staff form is not available.');}};
 window.darCloseConvert=function(){$('notes-convert-modal').style.display='none';};
 window.darConvertEnquiry=async function(type){const id=$('notes-convert-id').value,e=enquiries.find(x=>x.id===id);if(!e)return;const mode=$('notes-customer-type').value;let companyId='',companyName='',staffId='';if(mode==='existing-company'){companyId=$('notes-company-select').value;const c=arr(state.clients).find(x=>x.id===companyId);if(!c){showCustomModal('Select company','Choose an existing company.');return;}companyName=c.companyName;}else if(mode==='new-company'){companyName=$('notes-new-company').value.trim();if(!companyName){showCustomModal('Company name required','Enter the new company name.');return;}const dup=arr(state.clients).find(c=>(c.companyName||'').trim().toLowerCase()===companyName.toLowerCase());if(dup){showCustomModal('Company already exists','This company is already in CRM. Select Existing Company instead.');return;}companyId=db.ref('clients').push().key;await db.ref('clients/'+companyId).set({companyName,contactPerson:$('notes-new-contact').value.trim(),createdDate:new Date().toISOString().slice(0,10),updatedAt:new Date().toISOString()});}else{companyName=e.name;}
  if(mode!=='direct-client')staffId=$('notes-staff-select').value||'';
  const patch={status:type==='Quotation'?'Quotation Started':'Invoice Started',conversionType:type,companyId,companyName,staffId,convertedAt:new Date().toISOString()};
  await db.ref('serviceEnquiries/'+id).update(patch);
  window.darCloseConvert();
  if(mode==='direct-client'){state.selectedCompanyClientId='';state.activeStudioClientName=e.name;}else{state.selectedCompanyClientId=companyId;state.activeStudioClientName=companyName;}
  if(typeof window.openStudio==='function'){window.openStudio(type);state.selectedCompanyClientId=companyId;state.selectedStudioStaffId=staffId;const clientSel=document.getElementById('st-client-selector');if(clientSel&&mode!=='direct-client')clientSel.value=companyName;const companyInput=document.getElementById('st-company-name');if(companyInput)companyInput.value=mode==='direct-client'?'':companyName;const clientInput=document.getElementById('st-client-name');if(clientInput)clientInput.value=mode==='direct-client'?e.name:companyName;const contactInput=document.getElementById('st-contact-person');if(contactInput&&mode==='new-company')contactInput.value=$('notes-new-contact').value.trim();const branch=document.getElementById('st-branch-tag');if(branch)branch.value=staffId?'staff':'company';const serviceSelect=document.getElementById('st-service-injector');if(serviceSelect){const catalog=arr(state.services).filter(s=>s&&s.id);let selected=catalog.find(s=>e.serviceId&&s.id===e.serviceId);if(!selected){const normalize=v=>String(v||'').trim().toLocaleLowerCase().replace(/\s+/g,' ');selected=catalog.find(s=>normalize(s.title)===normalize(e.service));}if(selected){serviceSelect.value=selected.id;if(typeof window.injectServicePresetToItems==='function')window.injectServicePresetToItems();}else{serviceSelect.value='';console.warn('Enquiry service preset was not found in the current catalogue:',e.serviceId||e.service);}}const notesInput=document.getElementById('st-notes');if(notesInput)notesInput.value=[e.remarks,'Enquiry reference: '+id].filter(Boolean).join('\\n');showCustomModal('Enquiry linked', 'Customer and optional staff have been preselected. Verify service, charges and customer details in the existing '+type+' studio before saving. Enquiry reference: '+id+'.');}
 };
 document.addEventListener('DOMContentLoaded',load);
 if(document.readyState!=='loading')load();
})();
