/* in-memory stand-in for supabase-js used in browser tests; mirrors the server triggers in simplified form */
(function(){
  var KEY='__mockdb', st;
  try { st = JSON.parse(sessionStorage.getItem(KEY)||'null'); } catch(e) {}
  st = st || { t:{}, seq:{lead:0,pr:0}, n:0 };
  function save(){ sessionStorage.setItem(KEY, JSON.stringify(st)); }
  window.__mock = st; window.__save = save;
  var T = function(n){ return st.t[n] || (st.t[n]=[]); };
  if (!st.t.pr_settings) { st.t.pr_settings=[{id:1,approval_limit:5000,approvers:['Parth','Mayank']}];
    st.t.hr_settings=[{id:1,office_start:'09:00:00',grace_time:'09:15:00',late_limit:'09:30:00',late_allowed:2,office_end:'17:45:00',ot_min_minutes:30,comp_hours_per_day:8,sl_quota:3,cl_quota:3,pl_quota:3,weekly_off:[0],day_basis:'calendar',company_name:'Microhub',company_address:'Vadodara, Gujarat, India'}]; save(); }
  if (!st.t.rework_settings) { st.t.rework_settings=[{id:1,approvers:['Mayank']}];
    st.t.rework_master=[]; ['Design error / incorrect drawing','Design improvement','Assembly error','Tool issue','Customer change / revised requirement'].forEach(function(n,i){ st.t.rework_master.push({id:'rm'+i,kind:'reason',name:n,active:true,sort:i*10}); });
    ['Ajinkiya','Meet','Dhruv','Parth','Naresh','Hiren','Ajay'].forEach(function(n,i){ st.t.rework_master.push({id:'rp'+i,kind:'person',name:n,active:true,sort:i*10}); });
    st.t.rework_master.push({id:'rq1',kind:'process',name:'CNC router',active:true,sort:10}); st.seq.rw=0; st.files={}; save(); }
  if (!st.t.mail_accounts) { st.t.mail_accounts = window.__noacc ? [] : [{id:'acc1',label:'Sales',from_name:'Microhub',email:'sales@mh.in',is_default:true,active:true,removed:false,pass_set:true}]; save(); }
  if (!st.t.pm_settings) { st.t.pm_settings=[{id:1,project_prefix:'MH',project_next:1,project_pad:4,quote_prefix:'QT-',quote_next:1,quote_pad:4}]; st.t.pm_projects=[]; st.t.pm_updates=[]; st.t.pm_team=[]; st.t.crm_quotations=[];
    st.t.pm_lists=[]; [['status',['PO received','Design','Design approval','Procurement','Machining','Assembly','Wiring','Testing','Ready for dispatch','Dispatched','On hold','Cancelled']],['work',['Design','Assembly','Machine','Manufacturing','Wiring','Testing','Other']],['role',['Engineer','Designer','Assembly','Machinist']]].forEach(function(k){ k[1].forEach(function(n,i){ st.t.pm_lists.push({id:k[0]+i,kind:k[0],name:n,active:true,sort:i+1,closed:n==='Dispatched'||n==='Cancelled'}); }); }); save(); }
  if (!st.t.pm_templates) { st.t.pm_templates=[{id:'tpl1',name:'Standard fixture',is_default:true,active:true,sort:10},{id:'tpl2',name:'Simple fixture',is_default:false,active:true,sort:20}];
    st.t.pm_template_stages=[]; ['On-table trial','Customer approval','Design','Design approval','Procurement','Machining','Assembly','Testing','Dispatch'].forEach(function(n,i){ st.t.pm_template_stages.push({id:'ts'+i,template_id:'tpl1',seq:i+1,name:n,days:[2,2,4,2,5,4,3,2,1][i]}); });
    ['Design','Machining','Assembly','Dispatch'].forEach(function(n,i){ st.t.pm_template_stages.push({id:'tt'+i,template_id:'tpl2',seq:i+1,name:n,days:[3,3,2,1][i]}); });
    st.t.pm_stages=[]; st.t.pm_money=[];
    ['Waiting for customer input','Payment pending'].forEach(function(n,i){ st.t.pm_lists.push({id:'h'+i,kind:'hold',name:n,active:true,sort:10}); });
    ['Waiting for customer','Waiting for material','Design change'].forEach(function(n,i){ st.t.pm_lists.push({id:'k'+i,kind:'stuck',name:n,active:true,sort:10}); }); save(); }
  if (!st.t.mail_messages) { st.t.mail_messages=[]; st.t.mail_contacts=[]; st.t.mail_compose=[]; st.t.agent_actions=[]; save(); }
  if (!st.t.cnc_settings) { st.t.cnc_settings=[{id:1,prog_users:['programmer@x.com'],cut_users:['operator@x.com','programmer@x.com'],shift_hours:8,sheet_change_min:15,lookahead_days:10,base_min:5,min_per_dm2_mm:0.6}];
    st.t.cnc_machines=[{id:'mc1',name:'CNC-1',bed:'',loaded_sheet:'',active:true,sort:10},{id:'mc2',name:'CNC-2',bed:'',loaded_sheet:'',active:true,sort:20}];
    st.t.cnc_lists=[]; [['material',['FR4','G10','Bakelite','Acrylic','Delrin (POM)']],['thickness',['1.6','3','5','6','8','10','12']],['problem',['Wrong file cut','Drawing / dimension mistake','Program mistake (tool path, offset)','Wrong material or thickness','Machine problem']],['category',['Base plate','Top plate','Pressure plate','Probe plate','Spacer']]].forEach(function(g){ g[1].forEach(function(n,i){ st.t.cnc_lists.push({id:'cl'+g[0]+i,kind:g[0],name:n,active:true,sort:i*10}); }); });
    st.t.cnc_std=[]; st.t.cnc_sheets=[]; st.t.cnc_sheet_moves=[]; st.t.cnc_uploads=[]; st.t.cnc_jobs=[]; st.t.cnc_events=[]; st.seq.stk=0; st.seq.ev=0; save(); }
  function uid(){ return 'id'+(++st.n)+'-'+Math.random().toString(36).slice(2,6); }
  function err(m){ return {data:null, error:{message:m}}; }
  var me = function(){ return window.__email || 'a@x.com'; };
  function pad(n,l){ n=String(n); while(n.length<l) n='0'+n; return n; }
  var hooks = {
    crm_leads: { bi: function(r){ leadCust(r); if(!r.lead_no) r.lead_no='L-'+pad(++st.seq.lead,4); if(r.product_id){ var p=T('crm_products').find(x=>x.id===r.product_id); if(p) r.product_name=p.name; } r.stage=r.stage||'New'; r.lead_date=r.lead_date||new Date().toISOString().slice(0,10); },
                 bu: function(n){ leadCust(n); if(n.product_id){ var p=T('crm_products').find(x=>x.id===n.product_id); if(p) n.product_name=p.name; } } },
    crm_lead_updates: { bi: function(r){ r.at=new Date().toISOString(); }, ai: function(r){ var l=T('crm_leads').find(x=>x.id===r.lead_id); if(l){ if(r.stage) l.stage=r.stage; if(r.temperature) l.temperature=r.temperature; if(r.next_followup) l.next_followup=r.next_followup; } } },
    pr_requests: { bi: function(r){ var s=T('pr_settings')[0]; r.pr_no='PR-'+pad(++st.seq.pr,4); r.project_code=String(r.project_code).toUpperCase(); r.approval_status=+r.value>s.approval_limit?'Pending':'Not needed'; r.status=r.status||'Open'; r.pr_date=r.pr_date||new Date().toISOString().slice(0,10); ['po_number','reason','link','party_name','person_name','inward_person','verification','approved_by','approval_note','reason_note','inward_note','purpose'].forEach(k=>{ if(r[k]==null) r[k]=''; }); r.priority=r.priority||'Normal'; r.unit=r.unit||'Nos'; },
      bu: function(n,o){ var s=T('pr_settings')[0];
        if(n.approval_status!==o.approval_status){ if(n.approval_status==='Approved'||n.approval_status==='Rejected'){ if((window.__role||'admin')!=='admin') throw 'Only an approver can approve or reject a PR.'; if(s.approvers.indexOf(n.approved_by)<0) throw 'Choose who approved it.'; n.approved_at=new Date().toISOString(); } else n.approval_status=o.approval_status; }
        if(['Ordered','Inward','Closed'].indexOf(n.status)>=0 && ['Pending','Rejected'].indexOf(n.approval_status)>=0) throw 'This PR is above Rs. 5000 and must be approved (Parth / Mayank) first.';
        if(n.status==='Ordered' && !n.ordered_at) n.ordered_at=new Date().toISOString().slice(0,10);
        if(n.status==='Closed' && o.status!=='Closed'){ var ls=T('pr_lines').filter(l=>l.pr_id===n.id&&!l.dropped), pd=ls.filter(l=>+l.recv_qty< +l.qty).length; if(pd) throw 'Cannot close: '+pd+' of '+ls.length+' line item(s) not fully received yet.'; if(!n.invoice_received) throw 'Cannot close: invoice not received yet.'; }
        n.closed_at = n.status==='Closed' ? (o.closed_at||new Date().toISOString()) : null;
        if(n.inward_qty!=null && !n.inward_date) n.inward_date=new Date().toISOString().slice(0,10); } },
    inv_items: { bi: function(r){ r.prefix=r.prefix?String(r.prefix).toUpperCase().replace(/[^A-Z0-9]/g,''):null; if(r.prefix && !/^[A-Z0-9]{2,4}$/.test(r.prefix)) throw 'The prefix must be 2 to 4 letters or digits.'; if(!r.code && r.prefix){ var mx=0; T('inv_items').forEach(function(x){ var m=new RegExp('^'+r.prefix+'-(\\d+)$','i').exec(x.code||''); if(m) mx=Math.max(mx,+m[1]); }); r.code=r.prefix+'-'+String(mx+1).padStart(3,'0'); } r.created_at=r.created_at||new Date().toISOString(); },
                 ai: function(r){ var q=+r.qty||0; r.qty=0; if(q>0){ r.qty=q; T('inv_movements').push({id:uid(),item_id:r.id,ts:new Date().toISOString(),type:'in',qty:q,reference:'Opening stock',by_name:'Admin',by_email:me(),notes:'',balance_after:q}); } },
                 bu: function(n,o){ if(o.code) n.code=o.code; if(o.prefix) n.prefix=o.prefix; if(+n.qty!==+o.qty && !window.__internal) throw 'Quantity can only change through Stock In / Out.'; } },
    inv_movements: { bi: function(r){ var i=T('inv_items').find(x=>x.id===r.item_id); if(!i) throw 'Item not found.'; var nq=+i.qty+(r.type==='in'?+r.qty:-r.qty); if(nq<0) throw 'Only '+i.qty+' in stock.'; i.qty=nq; r.balance_after=nq; r.ts=new Date().toISOString(); r.by_email=me(); },
                     ad: function(o){ var i=T('inv_items').find(x=>x.id===o.item_id); if(!i) return; var nq=+i.qty-(o.type==='in'?+o.qty:-o.qty); if(nq<0) throw 'Cannot remove this entry: stock would go below zero.'; i.qty=nq; } },
    rework_requests: { bi: function(r){ var adm=(window.__role||'admin')==='admin'&&!window.__tabs; if(!(r.reasons||[]).length && !r.other_reason) throw 'Tick at least one reason.'; if(!(r.photos||[]).length && !(r.photo_links||[]).length) throw 'A photo is compulsory.'; r.rw_no='RW-'+pad(++st.seq.rw,4); if(!adm || ['Approved','Completed'].indexOf(r.status)<0) { r.status='Pending'; r.approved_by=''; } ['other_reason','approved_by','approval_note','material_details','prevention','responsible','design_person','rework_by','machine_process'].forEach(k=>{ if(r[k]==null) r[k]=''; }); r.photos=r.photos||[]; r.photo_links=r.photo_links||[]; mins(r); },
      bu: function(n,o){ var adm=(window.__role||'admin')==='admin'; var s=T('rework_settings')[0];
        if(n.status!==o.status){ if(n.status==='Approved'||n.status==='Rejected'){ if(!adm) throw 'Only an approver can approve or reject.'; if(s.approvers.indexOf(n.approved_by)<0) throw 'Choose who approved it.'; n.approved_at=new Date().toISOString(); n.approved_email=me(); }
          else if(n.status==='Completed'){ if(o.status!=='Approved') throw 'Rework can be marked done only after approval.'; n.completed_at=new Date().toISOString(); }
          else if(n.status==='Pending' && o.status!=='Rejected') n.status=o.status; }
        else if(o.status==='Rejected'){ n.status='Pending'; n.approved_by=''; n.approval_note=''; }
        else if(!adm && o.status!=='Pending' && ['work_required','reasons','project_code'].some(k=>JSON.stringify(n[k])!==JSON.stringify(o[k]))) throw 'This rework is already approved; only an admin can change it.';
        mins(n); } },
    card_leads: { bi: function(r){ r.lead_no='CL-'+pad(++st.seq.cl||(st.seq.cl=1),4); r.emails=(r.emails||[]).map(x=>x.toLowerCase().trim()).filter(x=>/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x)); r.mobiles=r.mobiles||[]; r.phones=r.phones||[]; r.lead_status=r.lead_status||'New'; ['company','contact_name','designation','city','event','products','notes','website','address','state','country','pincode','gst','raw_text'].forEach(k=>{ if(r[k]==null) r[k]=''; }); if(!r.company&&!r.contact_name) throw 'Enter at least the company or the person name.'; },
                  bu: function(n,o){ n.lead_no=o.lead_no; n.emails=(n.emails||[]).map(x=>x.toLowerCase()); if(!n.company&&!n.contact_name) throw 'Enter at least the company or the person name.'; } },
    card_mail_log: { bi: function(r){ var l=T('card_leads').find(x=>x.id===r.lead_id), d=T('card_drafts').find(x=>x.id===r.draft_id); if(!l) throw 'Lead not found.'; if(!d) throw 'Choose a saved draft.'; if(!T('mail_accounts').some(a=>a.id===r.account_id)) throw 'Choose an email account that is set up in Administration > Integrations.'; r.lead_no=l.lead_no; r.lead_name=l.contact_name; r.company=l.company; r.to_emails=l.emails; r.subject=d.subject; r.status=l.emails.length?'Queued':'No email'; r.error=l.emails.length?'':'No email ID on this lead'; } },
    crm_quotations: { bi: function(r){ var c=T('pm_settings')[0]; r.quote_no=c.quote_prefix+pad(c.quote_next++,c.quote_pad)+String(c.quote_suffix||'').replace('{FY}','26-27'); r.quote_date=null; r.status='Draft'; r.po_number=''; r.project_code=''; qt(r); },
      bu: function(n,o){ if(o.status==='Won') throw 'This quotation is won (project '+o.project_code+') and can no longer be changed.'; if(n.status==='Won'&&!window.__qwin) throw 'Use "PO received" to mark a quotation as won.'; qt(n); } },
    customers: { bi: function(r){ cust(r); }, bu: function(n,o){ cust(n); if(n.prefix!==o.prefix && !window.__portalAdmin) throw 'Only the admin can change a customer prefix.'; if(n.prefix!==o.prefix||n.company_name!==o.company_name){ T('crm_leads').filter(l=>l.customer_id===n.id).forEach(l=>{ l.customer_prefix=n.prefix; l.company=n.company_name; }); T('pm_projects').filter(p=>p.customer_id===n.id).forEach(p=>{ p.customer=n.prefix; }); } } },
    pm_projects: { bu: function(n){ projCust(n); }, bi: function(r){ projCust(r); if(!r.project_code){ var c=T('pm_settings')[0]; r.project_code=c.project_prefix+pad(c.project_next++,c.project_pad); } r.status=r.status||'PO received'; r.priority=r.priority||'Normal'; r.team=r.team||[]; r.progress=r.progress||0; r.start_date=r.start_date||new Date().toISOString().slice(0,10); } },
    pm_updates: { ai: function(r){ var p=T('pm_projects').find(x=>x.id===r.project_id); if(!p) return; if(r.status){ p.status=r.status; if(r.status==='Dispatched'){ p.progress=100; p.delivered_date=p.delivered_date||r.u_date; } } if(r.progress!=null) p.progress=r.progress; } },
    hr_payroll: { bu: function(n,o){ if(o.status==='Final'&&n.status==='Final') throw 'This payslip is final. Reopen it first.';
        if(n.status==='Final'){ var rem=+n.loan_deduction, alloc={}; T('hr_loans').filter(l=>l.employee_id===n.employee_id&&l.start_month<=n.month).forEach(l=>{ if(rem<=0) return; var b=bal(l.id,n.id); if(b<=0) return; var t=Math.min(b,rem); alloc[l.id]=t; rem-=t; }); if(rem>0.005) throw 'Loan deduction is more than the outstanding loan balance.'; n.loan_alloc=alloc; } else n.loan_alloc={}; },
                  bi: function(r){ r.status=r.status||'Draft'; r.loan_alloc={}; } }
  };
  function cust(r){ r.prefix=String(r.prefix||'').toUpperCase().trim(); if(!/^[A-Z]{2,4}$/.test(r.prefix)) throw 'new row violates check constraint "customers_prefix_chk"'; r.company_name=String(r.company_name||'').trim(); r.status=r.status||'Active'; r.currency=r.currency||'INR';
    if(T('customers').some(x=>x.id!==r.id && x.prefix===r.prefix)) throw 'duplicate key value violates unique constraint "customers_prefix_uq"';
    if(T('customers').some(x=>x.id!==r.id && x.company_name.toLowerCase()===r.company_name.toLowerCase())) throw 'duplicate key value violates unique constraint "customers_company_uq"'; }
  function leadCust(r){ if(r.customer_id){ var c=T('customers').find(x=>x.id===r.customer_id); if(c){ r.company=c.company_name; r.customer_prefix=c.prefix; } } else r.customer_prefix=null; }
  function projCust(r){ if(r.customer_id){ var c=T('customers').find(x=>x.id===r.customer_id); if(c) r.customer=c.prefix; } }
  function mins(r){ if(r.start_time&&r.end_time&&!(+r.total_minutes>0)){ var a=r.start_time.split(':'),b=r.end_time.split(':'); var m=(+b[0]*60+ +b[1])-(+a[0]*60+ +a[1]); if(m>0) r.total_minutes=m; } }
  function qt(r){ var sm=a=>(a||[]).reduce((s,x)=>s+(+x.qty||1)*(+x.cost||0),0); if(r.line_mode==='single'){ r.codes_total=(+r.single_qty||0)*(+r.single_rate||0); r.mech_total=0; r.elec_total=0; r.total=r.codes_total; } else { r.codes_total=sm(r.lines); r.mech_total=sm(r.mech_lines); r.elec_total=sm(r.elec_lines); r.total=r.codes_total; } if(!r.quote_date) r.quote_date=new Date().toISOString().slice(0,10); if((r.fixture_type==='Semi automatic'||r.fixture_type==='Full automatic')&&!r.wiring) r.wiring='Wired';  var dv=+r.discount_value||0; r.discount_type=r.discount_type||'pct'; r.discount_amount=dv>0?Math.round((r.discount_type==='amt'?Math.min(dv,r.codes_total):r.codes_total*Math.min(dv,100)/100)*100)/100:0; r.total=Math.round((r.codes_total-r.discount_amount)*100)/100; if(r.discount_show===undefined) r.discount_show=true; }
  function bal(lid, exceptPay){ var l=T('hr_loans').find(x=>x.id===lid); var p=T('hr_loan_payments').filter(x=>x.loan_id===lid).reduce((s,x)=>s+ +x.amount,0); var q=T('hr_payroll').filter(x=>x.status==='Final'&&x.id!==exceptPay&&x.loan_alloc&&x.loan_alloc[lid]).reduce((s,x)=>s+ +x.loan_alloc[lid],0); return +l.amount-p-q; }
  var UNIQ = { crm_products:['name'], hr_attendance:['employee_id','a_date'], hr_payroll:['month','employee_id'], hr_pay:['employee_id'], hr_holidays:['h_date'], inv_items:['name'] };
  function Q(t){ this.t=t; this.f=[]; this.op='select'; this.ret=false; }
  Q.prototype.select=function(s){ if(this.op==='select') this.sel=s||'*'; else this.ret=true; return this; };
  Q.prototype.eq=function(k,v){ this.f.push(r=>String(r[k])===String(v)); return this; };
  Q.prototype.gte=function(k,v){ this.f.push(r=>r[k]!=null&&String(r[k])>=String(v)); return this; };
  Q.prototype.lte=function(k,v){ this.f.push(r=>r[k]!=null&&String(r[k]).slice(0,String(v).length)<=String(v)); return this; };
  Q.prototype.lt=function(k,v){ this.f.push(r=>String(r[k])<String(v)); return this; };
  Q.prototype.in=function(k,v){ this.f.push(r=>v.indexOf(r[k])>=0); return this; };
  Q.prototype.order=function(k,o){ this.ord=[k,o&&o.ascending===false?-1:1]; return this; };
  Q.prototype.range=function(a,b){ this.rng=[a,b]; return this; };
  Q.prototype.limit=function(n){ this.rng=[0,n-1]; return this; };
  Q.prototype.neq=function(k,v){ this.f.push(r=>String(r[k])!==String(v)); return this; };
  Q.prototype.is=function(k,v){ this.f.push(r=>r[k]==v); return this; };
  Q.prototype.or=function(){ return this; };
  Q.prototype.insert=function(o){ this.op='insert'; this.payload=o; return this; };
  Q.prototype.update=function(o){ this.op='update'; this.payload=o; return this; };
  Q.prototype.delete=function(){ this.op='delete'; return this; };
  Q.prototype.upsert=function(rows,o){ this.op='upsert'; this.payload=rows; this.conf=(o&&o.onConflict||'id').split(','); return this; };
  Q.prototype.single=function(){ this.one=true; return this; };
  Q.prototype.maybeSingle=function(){ this.one=true; return this; };
  Q.prototype.then=function(res,rej){ var r; try { r=this.run(); save(); } catch(e){ r=err(typeof e==='string'?e:e.message); } window.__nreq=(window.__nreq||0)+1; (window.__reqs=window.__reqs||[]).push(this.t); var L=window.__lat||0; return (L?new Promise(function(ok){ setTimeout(function(){ ok(r); },L); }):Promise.resolve(r)).then(res,rej); };
  function clone(x){ return JSON.parse(JSON.stringify(x)); }
  function dupCheck(t,r){ var u=UNIQ[t]; if(!u) return; var hit=T(t).find(x=>x.id!==r.id && u.every(k=>String(x[k]).toLowerCase()===String(r[k]).toLowerCase())); if(hit) throw 'duplicate key value violates unique constraint'; }
  Q.prototype.run=function(){
    var t=this.t, rows=T(t), self=this, h=hooks[t]||{};
    var match=rows.filter(r=>self.f.every(f=>f(r)));
    if(this.op==='select'){
      var out=clone(match);
      if(this.sel && this.sel.indexOf('item:inv_items')>=0) out.forEach(m=>{ var i=T('inv_items').find(x=>x.id===m.item_id); m.item=i?{name:i.name,code:i.code,unit:i.unit,department:i.department}:null; });
      if(this.ord){ var k=this.ord[0], d=this.ord[1]; out.sort((a,b)=> (a[k]>b[k]?1:a[k]<b[k]?-1:0)*d); }
      if(this.rng) out=out.slice(this.rng[0], this.rng[1]+1);
      if(this.one) return {data:out[0]||null,error:null};
      return {data:out,error:null};
    }
    if(this.op==='insert'){
      var list=Array.isArray(this.payload)?this.payload:[this.payload], made=[];
      list.forEach(p=>{ var r=Object.assign({id:uid(),created_at:new Date().toISOString(),created_by:me(),updated_at:new Date().toISOString()},clone(p)); if(['inv_items','crm_products','hr_employees','rework_master','crm_people','pm_team'].indexOf(t)>=0){ r.active=r.active!==false; } if(h.bi) h.bi(r); dupCheck(t,r); rows.push(r); if(h.ai) h.ai(r); made.push(r); });
      return {data: this.ret ? (this.one?{id:made[0].id}:made.map(r=>({id:r.id}))) : null, error:null};
    }
    if(this.op==='update'){
      var p=this.payload; match.forEach(r=>{ var o=clone(r), n=Object.assign(clone(r),p); if(h.bu) h.bu(n,o); dupCheck(t,n); Object.assign(r,n,{updated_at:new Date().toISOString()}); });
      return {data:match.map(r=>({id:r.id})),error:null};
    }
    if(this.op==='delete'){
      match.forEach(r=>{ if(h.ad) h.ad(r); });
      st.t[t]=rows.filter(r=>match.indexOf(r)<0);
      if(t==='inv_items') st.t.inv_movements=T('inv_movements').filter(m=>match.every(r=>r.id!==m.item_id));
      return {data:match.map(r=>({id:r.id})),error:null};
    }
    if(this.op==='upsert'){
      var conf=this.conf; (Array.isArray(this.payload)?this.payload:[this.payload]).forEach(p=>{
        var ex=rows.find(r=>conf.every(k=>String(r[k])===String(p[k])));
        if(ex){ var o=clone(ex), n=Object.assign(clone(ex),clone(p)); if(h.bu) h.bu(n,o); Object.assign(ex,n); }
        else { var r=Object.assign({id:uid(),created_at:new Date().toISOString(),created_by:me()},clone(p)); if(h.bi) h.bi(r); rows.push(r); if(h.ai) h.ai(r); }
      });
      return {data:null,error:null};
    }
  };

  function pmRpc(n,a){
    var role=window.__role||'admin', who=window.__name||'Admin User', S=T('pm_stages'), PR=T('pm_projects'), U=T('pm_updates');
    var adm=role==='admin'&&!window.__tabs, write=role==='admin'||role==='editor', mgr=write&&(!window.__tabs||window.__tabs.indexOf('projects')>=0);
    var now=function(){ return new Date().toISOString(); }, td=function(){ return new Date().toISOString().slice(0,10); };
    var addD=function(d,n){ var x=new Date(d+'T00:00:00Z'); x.setUTCDate(x.getUTCDate()+n); return x.toISOString().slice(0,10); };
    var refresh=function(pid){ var p=PR.find(x=>x.id===pid), ss=S.filter(x=>x.project_id===pid).sort((a,b)=>a.seq-b.seq), tot=ss.filter(x=>x.status!=='Skipped').length, dn=ss.filter(x=>x.status==='Done').length;
      var c=ss.find(x=>x.status==='Working'||x.status==='Stuck')||ss.find(x=>x.status==='Pending'); p.progress=tot?Math.round(dn*100/tot):p.progress;
      p.status=p.state==='Completed'?'Dispatched':p.state==='Cancelled'?'Cancelled':p.state==='On hold'?'On hold':(c?c.name:(tot&&dn===tot?'Ready for dispatch':p.status)); };
    var apply=function(pid,tid,days){ var p=PR.find(x=>x.id===pid); for(var i=S.length-1;i>=0;i--) if(S[i].project_id===pid&&S[i].status==='Pending') S.splice(i,1);
      var ts=T('pm_template_stages').filter(x=>x.template_id===tid).sort((a,b)=>a.seq-b.seq), H=function(x){return x.hours!=null&&x.hours!==''?+x.hours:(+x.days||1)*8;}, tot=ts.reduce((a,x)=>a+H(x),0), d0=p.po_date||td(), d=d0, cum=0;
      ts.forEach(function(t){ cum+=H(t); var e=days&&tot?addD(d0,Math.ceil(cum*days/tot)):addD(d0,Math.ceil(cum/8)); S.push({id:uid(),project_id:pid,seq:t.seq,name:t.name,days:H(t)/8,plan_hours:H(t),plan_start:d,plan_end:e,owners:p.engineer?[p.engineer]:[],status:'Pending',created_at:now()}); d=e; });
      p.template_id=tid; if(days) p.committed_days=days; refresh(pid); };
    var log=function(pid,sid,kind,h,note,d){ U.unshift({id:uid(),project_id:pid,stage_id:sid||null,person:who,person_email:window.__email||'a@x.com',work_type:'x',hours:h||0,note:note,kind:kind,u_date:d||td(),created_at:now()}); };
    if(n==='pm_people') return {data:['Admin User','Parth','Meet','Yash'].map(x=>({name:x,email:x.toLowerCase()+'@x.com'})),error:null};
    if(n==='pm_is_admin') return {data:adm,error:null};
    if(n==='pm_customer_names') return {data:(T('customers')||[]).map(c=>({prefix:c.prefix,company_name:c.company_name})),error:null};
    if(n==='pm_values') return {data:adm?T('pm_money'):[],error:null};
    if(n==='pm_project_save'){ var p=a.p; if(!mgr) throw 'You do not have the right to add or change projects.'; if(!p.title) throw 'Enter the project name.'; if(!p.engineer) throw 'Choose the project owner.';
      var days=+p.committed_days||null, pod=p.po_date||td(), c=(T('customers')||[]).find(x=>x.id===p.customer_id), pr;
      if(!p.id){ var cs=T('pm_settings')[0], pc=(p.project_code||'').trim().toUpperCase(); if(pc&&PR.some(x=>x.project_code===pc)) throw 'Project code '+pc+' is already used.'; pr={id:uid(),project_code:pc||cs.project_prefix+pad(cs.project_next++,cs.project_pad),title:p.title,customer_id:c?c.id:null,customer:c?c.prefix:(p.customer||''),po_number:p.po_number||'',po_date:pod,engineer:p.engineer,team:[p.engineer],priority:p.priority||'Normal',start_date:pod,target_date:days?addD(pod,days):null,committed_days:days,state:'Active',status:'PO received',progress:0,created_at:now()}; PR.push(pr); apply(pr.id,p.template_id||'tpl1',days); }
      else { pr=PR.find(x=>x.id===p.id); Object.assign(pr,{title:p.title,engineer:p.engineer,po_number:p.po_number,po_date:pod,priority:p.priority,committed_days:days,target_date:days?addD(pod,days):pr.target_date}); if(c){pr.customer_id=c.id;pr.customer=c.prefix;} if(p.template_id&&p.template_id!==pr.template_id) apply(pr.id,p.template_id,days); }
      if(adm&&('po_value' in p)){ var m=T('pm_money').find(x=>x.project_id===pr.id); if(!m){ m={project_id:pr.id}; T('pm_money').push(m); } m.po_value=+p.po_value||0; m.po_currency=p.po_currency||'INR'; }
      log(pr.id,null,'event',0,p.id?'Project details changed':'Project created'); save(); return {data:{id:pr.id,project_code:pr.project_code},error:null}; }
    if(n==='pm_project_state'){ if(!write) throw 'You do not have the right to change the project state.'; if(a.p_state==='On hold'&&!a.p_reason) throw 'Write why the project is on hold.';
      var pr=PR.find(x=>x.id===a.p_project); pr.state=a.p_state; pr.hold_reason=a.p_state==='On hold'?a.p_reason:null; if(a.p_state==='Completed') pr.delivered_date=td(); log(pr.id,null,a.p_state==='On hold'?'hold':'event',0,a.p_state+(a.p_reason?' – '+a.p_reason:'')); refresh(pr.id); save(); return {data:null,error:null}; }
    if(n==='pm_stage_act'){ var s=S.find(x=>x.id===a.p_stage), pr=PR.find(x=>x.id===s.project_id), x=a.p||{};
      if(!(mgr||(write&&((s.owners||[]).indexOf(who)>=0||pr.engineer===who)))) throw 'Only the stage owner(s), the project owner or management can change this stage.';
      if(pr.state!=='Active'&&['start','done','stuck'].indexOf(a.p_action)>=0) throw 'Project '+pr.project_code+' is '+pr.state.toLowerCase()+'. Resume it first.';
      var ac=a.p_action;
      if(ac==='start'){ s.status='Working'; s.started_at=s.started_at||now(); }
      else if(ac==='done'){ s.status='Done'; s.started_at=s.started_at||now(); s.done_at=now(); s.done_by=who; s.stuck_reason=null; if(x.reason){ s.delay_reason=x.reason; s.delay_at=now(); log(pr.id,s.id,'delay',0,'Late: '+x.reason); } }
      else if(ac==='delay'){ if(!x.reason) throw 'Write why it is late.'; s.delay_reason=x.reason; s.delay_at=now(); log(pr.id,s.id,'delay',0,'Late: '+x.reason); }
      else if(ac==='stuck'){ if(!x.reason) throw 'Write why it is stuck.'; s.status='Stuck'; s.stuck_reason=x.reason; s.stuck_since=now(); log(pr.id,s.id,'stuck',0,x.reason); }
      else if(ac==='unstuck'){ s.status='Working'; s.stuck_reason=null; }
      else if(ac==='skip'){ if(!mgr) throw 'Only management can skip a stage.'; s.status='Skipped'; }
      else if(ac==='reopen'){ if(!mgr) throw 'Only management can reopen a stage.'; s.status='Pending'; s.done_at=null; }
      else if(ac==='owners'){ s.owners=(x.owners||[]).slice(); }
      else if(ac==='plan'){ if(x.plan_end) s.plan_end=x.plan_end; if(x.plan_start) s.plan_start=x.plan_start; if(x.plan_hours!=null&&x.plan_hours!=='') s.plan_hours=+x.plan_hours; }
      if(['start','done','unstuck','skip','reopen'].indexOf(ac)>=0) log(pr.id,s.id,'event',0,s.name+': '+ac);
      refresh(pr.id); save(); return {data:null,error:null}; }
    if(n==='pm_log'){ var p=a.p; if(!write) throw 'You do not have the right to add work.'; var s=S.find(x=>x.id===p.stage_id); if(!s) throw 'Choose the project and the stage.';
      var h=+p.hours||0; if(h<0||h>16) throw 'Hours must be between 0 and 16.'; if(!h&&!p.done&&!p.stuck) throw 'Write the hours you worked.'; if(!p.note) throw 'Write in one line what you did.';
      log(s.project_id,s.id,'work',h,p.note,p.u_date); if(s.status==='Pending'){ s.status='Working'; s.started_at=now(); } if((s.owners||[]).indexOf(who)<0) s.owners.push(who);
      save(); if(p.stuck) return pmRpc('pm_stage_act',{p_stage:s.id,p_action:'stuck',p:{reason:p.stuck}}); if(p.done) return pmRpc('pm_stage_act',{p_stage:s.id,p_action:'done'}); refresh(s.project_id); save(); return {data:null,error:null}; }
    if(n==='pm_template_save'){ var p=a.p; if(!adm) throw 'Only management can change templates.'; if(!p.name) throw 'Enter the template name.'; var st2=(p.stages||[]).filter(x=>String(x.name||'').trim()); if(!st2.length) throw 'Add at least one stage.';
      var t=p.id?T('pm_templates').find(x=>x.id===p.id):null; if(!t){ t={id:uid(),name:p.name,active:true,sort:100,is_default:false}; T('pm_templates').push(t); } t.name=p.name; t.active=p.active!==false; if(p.is_default) T('pm_templates').forEach(x=>x.is_default=x.id===t.id);
      var TS=T('pm_template_stages'); for(var i=TS.length-1;i>=0;i--) if(TS[i].template_id===t.id) TS.splice(i,1); st2.forEach(function(x,i){ TS.push({id:uid(),template_id:t.id,seq:i+1,name:x.name.trim(),hours:x.hours!=null&&x.hours!==''?+x.hours:(+x.days||1)*8,days:0}); }); save(); return {data:t.id,error:null}; }
    if(n==='pm_stage_edit'){ var pr=PR.find(x=>x.id===a.p_project), x=a.p||{}, ss=S.filter(y=>y.project_id===pr.id).sort((p1,p2)=>p1.seq-p2.seq), st=ss.find(y=>y.id===x.stage_id), nm=String(x.name||'').trim();
      if(!(mgr||(write&&pr.engineer===who))) throw 'Only management or the project owner can change the stages of '+pr.project_code+'.';
      if(a.p_action==='add'){ if(!nm) throw 'Enter the stage name.'; if(ss.some(y=>y.name.toLowerCase()===nm.toLowerCase())) throw 'Stage “'+nm+'” is already in '+pr.project_code+'.'; var k=x.after_seq===''||x.after_seq==null?(ss.length?ss[ss.length-1].seq:0):+x.after_seq; ss.forEach(y=>{ if(y.seq>k) y.seq++; }); S.push({id:uid(),project_id:pr.id,seq:k+1,name:nm,days:1,plan_hours:x.hours!=null&&x.hours!==''?+x.hours:(+x.days||1)*8,plan_start:td(),plan_end:x.plan_end||td(),owners:pr.engineer?[pr.engineer]:[],status:'Pending'}); }
      else if(a.p_action==='rename'){ if(!nm) throw 'Enter the stage name.'; st.name=nm; }
      else if(a.p_action==='up'||a.p_action==='down'){ var i=ss.indexOf(st), j=a.p_action==='up'?i-1:i+1; if(j>=0&&j<ss.length){ var t0=st.seq; st.seq=ss[j].seq; ss[j].seq=t0; } }
      else if(a.p_action==='remove'){ if(st.status!=='Pending') throw 'Stage “'+st.name+'” has started or has hours – it cannot be removed. Use Skip instead.'; S.splice(S.indexOf(st),1); ss.forEach(y=>{ if(y.seq>st.seq) y.seq--; }); }
      refresh(pr.id); save(); return {data:null,error:null}; }
    if(n==='pm_stage_purge'){ if(!adm) throw 'Only the admin can delete a stage from every project.'; var nm2=String(a.p_name||'').trim().toLowerCase(), np=0, nt=0;
      PR.forEach(function(p){ if(a.p_template&&p.template_id!==a.p_template) return; var hit=S.filter(y=>y.project_id===p.id&&y.name.toLowerCase()===nm2); if(!hit.length) return;
        hit.forEach(function(y){ S.splice(S.indexOf(y),1); }); S.filter(y=>y.project_id===p.id).sort((q1,q2)=>q1.seq-q2.seq).forEach(function(y,i){ y.seq=i+1; }); log(p.id,null,'event',0,'Stage deleted by admin (all projects): '+a.p_name); refresh(p.id); np++; });
      if(a.p_templates!==false){ var TS2=T('pm_template_stages'), tids={}; for(var i=TS2.length-1;i>=0;i--) if(TS2[i].name.toLowerCase()===nm2){ tids[TS2[i].template_id]=1; TS2.splice(i,1); }
        Object.keys(tids).forEach(function(tid){ TS2.filter(y=>y.template_id===tid).sort((q1,q2)=>q1.seq-q2.seq).forEach(function(y,i){ y.seq=i+1; }); nt++; }); }
      save(); return {data:{projects:np,templates:nt},error:null}; }
    if(n==='pm_project_template'){ apply(a.p_project,a.p_template,a.p_days); save(); return {data:null,error:null}; }
    return null;
  }
  function cncRpc(n,a){
    var role=window.__role||'admin', who=window.__name||'Admin User', J=T('cnc_jobs'), U=T('cnc_uploads');
    var need=function(rs){ if(role!=='admin' && rs.indexOf(role)<0) throw 'Your role ('+role+') cannot do this. Allowed: '+rs.join(', ')+'.'; };
    var canMark=function(k){ var S0=T('cnc_settings')[0]; return role==='admin' || ((k==='prog'?S0.prog_users:S0.cut_users)||[]).indexOf(me().toLowerCase())>=0; };
    var S=T('cnc_settings')[0], est=function(x,y,t,q){ x=+x; y=+y; t=+t; return x>0&&y>0&&t>0 ? Math.round((+q||1)*(S.base_min+x*y/10000*t*S.min_per_dm2_mm)) : null; };
    var log=function(j,act,f,note){ T('cnc_events').push({id:++st.seq.ev,job_id:j?j.id:null,upload_id:j?j.upload_id:null,job_no:j?j.job_no:null,at:new Date().toISOString(),by_email:me(),by_name:who,action:act,status:j?j.status:null,rev:j?j.rev:null,file:f||null,machine:j?j.machine||null:null,note:note||null}); };
    var ulog=function(u,act,f,note,jid){ T('cnc_events').push({id:++st.seq.ev,job_id:jid||null,upload_id:u.id,job_no:u.upload_no,at:new Date().toISOString(),by_email:me(),by_name:who,action:act,rev:u.version,file:f||null,note:note||null}); };
    var mcOk=function(nm){ return T('cnc_machines').find(x=>x.name===nm&&x.active); };
    try {
    if(n==='cnc_projects') return {data:T('pm_projects').filter(p=>['Dispatched','Cancelled'].indexOf(p.status)<0).map(p=>Object.assign({},p,{customer:null,engineer:null})),error:null};
    if(n==='cnc_upload'){ need(['designer','programmer']); var p=a.p, u, code;
      if(!p.rows||!p.rows.length) throw 'Enter at least one plate (material and thickness).';
      if(p.upload_id){ u=U.find(x=>x.id===p.upload_id); code=u.project_code; }
      else { code=String(p.project_code||'').toUpperCase().trim(); if(!code) throw 'Choose the project code.'; if((!p.file_name||!p.file_path) && p.rows.some(r=>!r.file_path)) throw 'Choose the file (one file for all plates, or a file on every plate).'; who=p.designer||who;
        if(!T('cnc_lists').some(x=>x.kind==='designer'&&x.name.toLowerCase()===who.toLowerCase())) T('cnc_lists').push({id:uid(),kind:'designer',name:who,active:true,sort:100});
        var pr=code==='STOCK'?null:T('pm_projects').find(x=>x.project_code===code); if(code!=='STOCK'&&!pr) throw 'Project '+code+' is not in Project Management.';
        u={id:uid(),upload_no:code+'-F'+(U.filter(x=>x.project_code===code).reduce((m,x)=>Math.max(m,+String(x.upload_no).split('-F').pop()||0),0)+1),project_id:pr?pr.id:null,project_code:code,project_title:pr?pr.title:'Standard parts (stock)',file_name:p.file_name||null,file_path:p.file_path||null,file_size:p.file_size||null,version:1,
          priority:p.priority||(pr&&['High','Urgent'].indexOf(pr.priority)>=0?pr.priority:'Normal'),need_by:p.need_by||(pr?pr.target_date:null),notes:p.notes||null,uploaded_by:who,uploaded_email:me(),created_at:new Date().toISOString(),seq:U.reduce((m,x)=>Math.max(m,+x.seq||0),0)+1};
        U.unshift(u); ulog(u,'File uploaded',u.file_name,u.notes); }
      var k=J.filter(x=>x.upload_id===u.id).length, out=[];
      p.rows.forEach(function(r){ if(!r.material) throw 'Choose the material for every plate.'; if(!(+r.thickness>0)) throw 'Choose the thickness for every plate.'; k++;
        var jn=code+'-'+pad(J.filter(x=>x.project_code===code).length+1,2);
        var j={id:uid(),job_no:jn,upload_id:u.id,project_id:u.project_id,project_code:code,project_title:u.project_title,is_standard:code==='STOCK',part_name:r.part_name||('Plate '+k),material:r.material,thickness:+r.thickness,size_x:r.size_x?+r.size_x:null,size_y:r.size_y?+r.size_y:null,qty:+r.qty||1,
          est_min:r.est_min!==''&&r.est_min!=null?+r.est_min:est(r.size_x,r.size_y,r.thickness,r.qty),priority:u.priority,need_by:u.need_by,designer:u.uploaded_by,status:'Waiting',rev:u.version,design_file:r.file_name||u.file_name,design_path:r.file_path||u.file_path,qty_scrap:0,recuts:0,created_at:new Date().toISOString()};
        if(!j.design_path) throw 'Choose the file for plate '+k+'.'; J.push(j); log(j,'Plate added',j.design_file); out.push(jn); });
      save(); return {data:{upload_id:u.id,upload_no:u.upload_no,plates:out},error:null}; }
    if(n==='cnc_upload_file'){ need(['designer','programmer']); var u=U.find(x=>x.id===a.p_upload); if(!a.p_file||!a.p_path) throw 'Choose the new file.';
      var oldp=u.file_path; u.programmed_at=null; u.programmed_by=null; u.file_name=a.p_file; u.file_path=a.p_path; u.file_size=a.p_size; u.version++; ulog(u,'New file version',u.file_name,a.p_note);
      var olds=[oldp]; J.filter(x=>x.upload_id===u.id&&x.status!=='Done'&&(!oldp||!x.design_path||x.design_path===oldp||x.rework_at)).forEach(function(j){ olds.push(j.design_path); j.design_file=u.file_name; j.design_path=u.file_path; j.rev=u.version; log(j,'New file version',u.file_name,a.p_note); });
      olds.forEach(function(op){ if(op&&op!==u.file_path&&!J.some(x=>x.design_path===op&&x.status!=='Done')&&!T('cnc_old_files').some(x=>x.path===op)) T('cnc_old_files').push({path:op,file_name:'old',upload_id:u.id,replaced_by:u.file_name,why:'New version',at:new Date().toISOString()}); }); save(); return {data:u,error:null}; }
    if(n==='cnc_upload_set'){ need(['designer','programmer']); var u=U.find(x=>x.id===a.p_upload); if('need_by' in a.p && (a.p.need_by||null)!==(u.need_by||null) && role!=='admin' && String(u.uploaded_email||'').toLowerCase()!==me().toLowerCase()) throw 'Only the designer who uploaded '+u.upload_no+' ('+u.uploaded_by+'), or the admin, can change the need-by date.'; if('priority' in a.p) u.priority=a.p.priority; if('need_by' in a.p) u.need_by=a.p.need_by||null;
      J.filter(x=>x.upload_id===u.id&&x.status!=='Done').forEach(function(j){ j.priority=u.priority; j.need_by=u.need_by; }); ulog(u,'Changed'); save(); return {data:u,error:null}; }
    if(n==='cnc_upload_delete'){ need(['designer','programmer']); var js=J.filter(x=>x.upload_id===a.p_upload); if(role!=='admin'&&js.some(x=>x.status==='Done'||x.status==='Cutting')) throw 'Some plates of this file are already cut. Only the admin can delete it.';
      st.t.cnc_uploads=U.filter(x=>x.id!==a.p_upload); st.t.cnc_jobs=J.filter(x=>x.upload_id!==a.p_upload); save(); return {data:null,error:null}; }
    if(n==='cnc_std_save'){ need(['designer','programmer']); var p=a.p, SD=T('cnc_std'); if(!p.name) throw 'Enter the part name.'; if(!p.material) throw 'Choose the material.'; if(!(+p.thickness>0)) throw 'Choose the thickness.';
      var sd; if(p.id){ sd=SD.find(x=>x.id===p.id); Object.assign(sd,{name:p.name,category:p.category||null,material:p.material,thickness:+p.thickness,size_x:p.size_x?+p.size_x:null,size_y:p.size_y?+p.size_y:null,qty:+p.qty||1,est_min:p.est_min?+p.est_min:null,notes:p.notes||null,min_qty:+p.min_qty||0,active:p.active!==false}); if(p.file_path){ sd.file_path=p.file_path; sd.file_name=p.file_name; } }
      else { if(!p.file_path) throw 'Choose the cutting file of the part.'; st.seq.std=(st.seq.std||0)+1; sd={id:uid(),code:'STD-'+pad(st.seq.std,3),category:p.category||null,name:p.name,material:p.material,thickness:+p.thickness,size_x:p.size_x?+p.size_x:null,size_y:p.size_y?+p.size_y:null,qty:+p.qty||1,est_min:p.est_min?+p.est_min:null,notes:p.notes||null,file_name:p.file_name,file_path:p.file_path,stock_qty:+p.stock_qty||0,min_qty:+p.min_qty||0,active:true}; SD.push(sd); }
      if(!Array.isArray(p.checkpoints)) throw 'Write the check points, or tick “No check points”.';
      if(!p.id && !p.drawing_path) throw 'Upload the drawing file of the part.';
      sd.checkpoints=p.checkpoints.slice(); if(p.drawing_path){ sd.drawing_name=p.drawing_name; sd.drawing_path=p.drawing_path; }
      if(sd.active!==false && (!sd.file_path||!sd.drawing_path)) throw 'Upload both files of the part: the drawing and the program.';
      sd.checkpoints.forEach(function(x){ if(!T('cnc_lists').some(y=>y.kind==='checkpoint'&&y.name.toLowerCase()===x.toLowerCase())) T('cnc_lists').push({id:uid(),kind:'checkpoint',name:x,active:true,sort:100}); });
      save(); return {data:sd,error:null}; }
    if(n==='cnc_std_to_queue'){ need(['designer','programmer']); var sd0=T('cnc_std').find(x=>x.id===a.p_std); if(!sd0.file_path||!sd0.drawing_path) throw 'Upload both files of '+sd0.name+' first – drawing and program (Edit).'; if(!sd0.checkpoints) throw 'Write the check points of '+sd0.name+' first, or tick “No check points” (Edit).'; var sd=sd0, q=a.p_qty||sd.qty, no='STOCK-F'+(U.filter(x=>x.project_code==='STOCK').length+1);
      var u={id:uid(),upload_no:no,project_code:'STOCK',project_title:'Standard part · '+sd.code+' '+sd.name,file_name:sd.file_name,file_path:sd.file_path,version:1,priority:a.p_priority||'Normal',need_by:a.p_need||null,uploaded_by:who,uploaded_email:me(),created_at:new Date().toISOString(),seq:U.reduce((m,x)=>Math.max(m,+x.seq||0),0)+1,programmed_at:new Date().toISOString(),programmed_by:who+' (standard file)',std_id:sd.id};
      U.push(u); var j={id:uid(),job_no:'STK-'+pad(++st.seq.stk,4),upload_id:u.id,project_code:'STOCK',project_title:u.project_title,is_standard:true,part_name:sd.code+' '+sd.name,material:sd.material,thickness:sd.thickness,size_x:sd.size_x,size_y:sd.size_y,qty:q,est_min:sd.est_min?Math.round(sd.est_min*q/sd.qty):est(sd.size_x,sd.size_y,sd.thickness,q),priority:u.priority,need_by:u.need_by,designer:who,status:'Waiting',rev:1,design_file:sd.file_name,design_path:sd.file_path,qty_scrap:0,recuts:0,created_at:new Date().toISOString()};
      j.checkpoints=sd.checkpoints; J.push(j); save(); return {data:{upload_no:no,job_no:j.job_no},error:null}; }
    if(n==='cnc_std_stock'){ var sd=T('cnc_std').find(x=>x.id===a.p_std), d=a.p_kind==='Out'?-a.p_qty:a.p_qty-sd.stock_qty; sd.stock_qty+=d; T('cnc_std_moves').push({id:++st.seq.ev,std_id:sd.id,at:new Date().toISOString(),by_name:who,kind:a.p_kind,qty:d,balance:sd.stock_qty,note:a.p_note||null}); save(); return {data:sd,error:null}; }
    if(n==='cnc_sheet_save'){ var p=a.p, SH=T('cnc_sheets'); if(!p.material) throw 'Choose the material.'; if(!(+p.thickness>0)) throw 'Choose the thickness.'; if(!(+p.size_x>0)||!(+p.size_y>0)) throw 'Enter the sheet size (mm x mm).';
      var sh; if(p.id){ sh=SH.find(x=>x.id===p.id); Object.assign(sh,{material:p.material,thickness:+p.thickness,size_x:+p.size_x,size_y:+p.size_y,min_qty:+p.min_qty||0,notes:p.notes||null,active:p.active!==false}); }
      else { sh={id:uid(),material:p.material,thickness:+p.thickness,size_x:+p.size_x,size_y:+p.size_y,qty:+p.qty||0,min_qty:+p.min_qty||0,notes:p.notes||null,active:true,created_at:new Date().toISOString()}; SH.push(sh); T('cnc_sheet_moves').push({id:++st.seq.ev,sheet_id:sh.id,at:new Date().toISOString(),by_name:who,kind:'Added',qty:sh.qty,balance:sh.qty}); }
      save(); return {data:sh,error:null}; }
    if(n==='cnc_sheet_move'){ var sh=T('cnc_sheets').find(x=>x.id===a.p_sheet); var d=a.p_kind==='In'?a.p_qty:a.p_kind==='Out'?-a.p_qty:a.p_qty-sh.qty; sh.qty=Math.round((sh.qty+d)*1000)/1000;
      T('cnc_sheet_moves').push({id:++st.seq.ev,sheet_id:sh.id,at:new Date().toISOString(),by_name:who,kind:a.p_kind,qty:d,balance:sh.qty,note:a.p_note||null}); save(); return {data:sh,error:null}; }
    if(n==='cnc_upload_program'){ if(a.p_done!==false && !canMark('prog')) throw 'You do not have the right to mark Programming done. Ask the admin (CNC → 👤 Rights).'; if(a.p_done===false && role!=='admin') throw 'Only the admin can remove the “programming done” mark.'; var u=U.find(x=>x.id===a.p_upload); if(a.p_done!==false){ if(u.programmed_at) throw 'The program of '+u.upload_no+' is already marked done.'; u.programmed_at=new Date().toISOString(); u.programmed_by=who; } else { u.programmed_at=null; u.programmed_by=null; }
      ulog(u,a.p_done!==false?'Programming done':'Programming mark removed',u.file_name); save(); return {data:u,error:null}; }
    if(n==='cnc_queue_order'){ need(['designer','programmer']); a.p_ids.forEach(function(id,i){ var u=U.find(x=>x.id===id); if(u) u.seq=i+1; }); T('cnc_events').push({id:++st.seq.ev,at:new Date().toISOString(),by_name:who,action:'Queue order changed'}); save(); return {data:a.p_ids.length,error:null}; }
    if(n==='cnc_upload_status'){ if(!canMark('cut')) throw 'You do not have the right to mark Cutting. Ask the admin (CNC → 👤 Rights).'; var u=U.find(x=>x.id===a.p_upload), c=0, js=J.filter(x=>x.upload_id===u.id);
      if((a.p_status==='Done'||a.p_status==='Cutting')&&!u.programmed_at) throw 'Programming of '+u.upload_no+' is not done yet. First mark Programming, then Cutting.';
      if(a.p_status==='Cutting'){ js.filter(x=>x.status==='Waiting').forEach(function(j){ j.status='Cutting'; j.started_at=new Date().toISOString(); j.started_by=who; log(j,'Cutting started',j.design_file); c++; }); if(!c) throw 'Nothing left to cut in '+u.upload_no+'.'; }
      else if(a.p_status==='Done'){ js.filter(x=>x.status==='Waiting'||x.status==='Cutting').forEach(function(j){ var m=j.started_at?Math.round((Date.now()-Date.parse(j.started_at))/60000):(j.est_min||0); j.status='Done'; j.done_at=new Date().toISOString(); j.done_by=who; j.started_by=j.started_by||who; j.actual_min=(j.actual_min||0)+m; j.qty_done=j.qty; j._now=1; log(j,'Cut done',j.design_file,j.qty+' ok, 0 scrap, '+m+' min'+(a.p_note?' · '+a.p_note:'')); c++; }); if(!c) throw 'Nothing left to cut in '+u.upload_no+'.';
        var g={}; js.filter(x=>x._now).forEach(function(j){ delete j._now; var k=j.material.toLowerCase()+'|'+(+j.thickness); g[k]=(g[k]||0)+(j.size_x&&j.size_y?j.size_x*j.size_y*j.qty/1e6:0); });
        if(u.std_id){ var sd=T('cnc_std').find(x=>x.id===u.std_id), qq=js.reduce((m,x)=>m+(x.status==='Done'?x.qty:0),0); sd.stock_qty+=qq; T('cnc_std_moves').push({id:++st.seq.ev,std_id:sd.id,at:new Date().toISOString(),by_name:who,kind:'Cut',qty:qq,balance:sd.stock_qty}); }
        Object.keys(g).forEach(function(k){ if(!g[k]) return; var p=k.split('|'), sh=T('cnc_sheets').filter(x=>x.active!==false&&x.material.toLowerCase()===p[0]&&+x.thickness===+p[1]).sort((a,b)=>b.qty-a.qty)[0]; if(!sh) return;
          var used=Math.round(g[k]/(sh.size_x*sh.size_y/1e6)*1000)/1000; sh.qty=Math.round((sh.qty-used)*1000)/1000; T('cnc_sheet_moves').push({id:++st.seq.ev,sheet_id:sh.id,at:new Date().toISOString(),by_name:who,kind:'Used',qty:-used,balance:sh.qty,area_m2:-g[k],upload_id:u.id,note:u.upload_no}); }); }
      else { if(js.some(x=>x.status==='Done')&&!String(a.p_note||'').trim()) throw 'Write why it must be cut again.'; js.filter(x=>x.status==='Cutting'||x.status==='Done').forEach(function(j){ if(j.status==='Done') j.recuts++; j.status='Waiting'; j.started_at=null; j.done_at=null; log(j,a.p_note?'To cut again':'Start cancelled',j.design_file,a.p_note); c++; }); }
      save(); return {data:c,error:null}; }
    if(n==='cnc_upload_checks'){ need(['designer','programmer']); var u=U.find(x=>x.id===a.p_upload); var c=[]; (a.p_checks||[]).forEach(function(x){ x=String(x).trim(); if(x&&c.indexOf(x)<0) c.push(x); }); u.checkpoints=c;
      c.forEach(function(x){ if(!T('cnc_lists').some(y=>y.kind==='checkpoint'&&y.name.toLowerCase()===x.toLowerCase())) T('cnc_lists').push({id:uid(),kind:'checkpoint',name:x,active:true,sort:100}); }); ulog(u,'Check points',null,c.join(' · ')||'none'); save(); return {data:u,error:null}; }
    if(n==='cnc_job_checks'){ need(['designer','programmer']); var c2=0; (a.p_items||[]).forEach(function(it){ if(!Array.isArray(it.checks)) throw 'Write the check points of every plate, or tick “No check points”.'; var j=J.find(x=>it.id?x.id===it.id:x.job_no===it.job_no); if(!j) throw 'Plate '+(it.job_no||it.id)+' not found. Refresh the page.';
      var c=[]; it.checks.forEach(function(x){ x=String(x).trim(); if(x&&!c.some(y=>y.toLowerCase()===x.toLowerCase())) c.push(x); }); j.checkpoints=c;
      log(j,'Check points',j.design_file,c.join(' · ')||'no check points'); c2++; }); save(); return {data:c2,error:null}; }
    if(n==='cnc_project_add'&&(a.p.kind||'cutting')!=='cutting') throw 'Project codes are added by management in Project Management. In CNC you can only make a Cutting code.';
    if(n==='cnc_project_add'){ need(['designer','programmer']); var p=a.p, PP=T('pm_projects'), code=p.kind==='cutting'?'':String(p.project_code||'').trim().toUpperCase(); if(!String(p.title||'').trim()) throw 'Enter the name (what is it for).';
      if(p.kind!=='cutting'&&!code) throw 'Write the project code (e.g. MH0123) – or choose “Cutting code” if there is no project code yet.';
      if(code&&!/^[A-Z0-9][A-Z0-9\/_-]{1,19}$/.test(code)) throw 'Project code: 2–20 letters / numbers (e.g. MH0123), or leave it empty for the next number.'; if(code==='STOCK') throw 'STOCK is used for standard parts – choose another code.';
      if(code&&PP.some(x=>x.project_code===code)) throw 'Project '+code+' already exists – search for it in the list.';
      if(!code){ var k=PP.filter(x=>/^CUT-\d+$/.test(x.project_code)).reduce((m,x)=>Math.max(m,+x.project_code.slice(4)),0)+1; code='CUT-'+pad(k,4); }
      var pr={id:uid(),project_code:code,title:p.title.trim(),customer:p.customer||'',target_date:p.target_date||null,priority:p.priority||'Normal',status:p.kind==='cutting'?'CNC cutting':'PO received',engineer:''}; PP.push(pr); save(); return {data:pr,error:null}; }
    if(n==='cnc_rights'){ if(role!=='admin') throw 'Only the admin can see the rights.'; var S1=T('cnc_settings')[0]; return {data:['admin','designer','programmer','operator','viewer'].map(function(r){ var e=r+'@x.com'; return {email:e,name:r[0].toUpperCase()+r.slice(1),role:r,prog:S1.prog_users.indexOf(e)>=0,cut:S1.cut_users.indexOf(e)>=0}; }),error:null}; }
    if(n==='cnc_rights_set'){ if(role!=='admin') throw 'Only the admin can change the rights.'; var S2=T('cnc_settings')[0]; S2.prog_users=(a.p_prog||[]).map(x=>x.toLowerCase()); S2.cut_users=(a.p_cut||[]).map(x=>x.toLowerCase()); save(); return {data:S2,error:null}; }
    if(n==='cnc_checks_master_add'){ need(['designer','programmer']); var k2=0; (a.p_names||[]).forEach(function(x){ x=String(x).trim().replace(/\s+/g,' '); if(!x) return; var e=T('cnc_lists').find(y=>y.kind==='checkpoint'&&y.name.toLowerCase()===x.toLowerCase()); if(e) e.active=true; else T('cnc_lists').push({id:uid(),kind:'checkpoint',name:x,active:true,sort:100}); k2++; }); save(); return {data:k2,error:null}; }
    if(n==='cnc_rework'){ need(['designer','programmer']); var u=U.find(x=>x.id===a.p_upload);
      if(!String(a.p_reason||'').trim()) throw 'Write the reason for the rework.'; if(!a.p_file||!a.p_path) throw 'Upload the new file for the rework.'; if(!(a.p_jobs||[]).length) throw 'Tick the plate(s) that need rework.';
      var js=J.filter(x=>a.p_jobs.indexOf(x.id)>=0&&x.upload_id===u.id); var nd=js.find(x=>x.status!=='Done'); if(nd) throw 'Plate '+nd.job_no+' ('+nd.part_name+') is not cut yet – rework is only for cut plates.';
      var olds=[], nos=[], OF=T('cnc_old_files'), lock=function(pth,nm){ if(!pth||J.some(x=>x.design_path===pth&&x.status!=='Done')||OF.some(x=>x.path===pth)) return; OF.push({path:pth,file_name:nm,upload_id:u.id,replaced_by:a.p_file,why:'Rework: '+a.p_reason,by_name:who,at:new Date().toISOString()}); };
      js.forEach(function(j){ olds.push([j.design_path,j.design_file]); j.status='Waiting'; j.recuts=(j.recuts||0)+1; j.started_at=null; j.done_at=null; j.done_by=null; j.rework_from=j.design_file; j.design_file=a.p_file; j.design_path=a.p_path; j.rev++; j.rework_reason=a.p_reason.trim(); j.rework_at=new Date().toISOString(); j.rework_by=who; log(j,'Rework',j.design_file,a.p_reason); nos.push(j.job_no+' '+j.part_name); });
      u.programmed_at=null; u.programmed_by=null; ulog(u,'Rework',a.p_file,nos.join(', ')+' · '+a.p_reason);
      olds.forEach(function(o){ lock(o[0],o[1]); }); lock(u.file_path,u.file_name);
      if(a.p_checks) { u.checkpoints=a.p_checks.slice(); }
      save(); return {data:{upload_no:u.upload_no,plates:nos},error:null}; }
    if(n==='cnc_log_download'){ var u=U.find(x=>x.id===a.p_upload); if(u) ulog(u,'Downloaded',u.file_name,null,a.p_job); save(); return {data:null,error:null}; }
    if(n==='cnc_plan'){ need(['programmer']); a.p_items.forEach(function(x){ var j=J.find(y=>y.id===x.id); if(!j||j.status!=='Waiting') return; var mc=x.machine||null; if(j.machine!==mc){ j.machine=mc; log(j,'Planned',null,mc?'on '+mc:'removed'); } j.seq=x.seq===''?null:x.seq; j.plan_date=x.plan_date||null; }); save(); return {data:a.p_items.length,error:null}; }
    if(n==='cnc_add_std'){ need(['programmer']); var s=T('cnc_std').find(x=>x.id===a.p_std); var q=a.p_qty||s.qty;
      var j={id:uid(),job_no:'STK-'+pad(++st.seq.stk,4),project_code:'STOCK',project_title:'Standard parts (stock)',is_standard:true,part_name:s.name,material:s.material,thickness:+s.thickness,size_x:s.size_x,size_y:s.size_y,qty:q,est_min:s.est_min?Math.round(s.est_min*q/s.qty):est(s.size_x,s.size_y,s.thickness,q),
        designer:who,status:'Waiting',rev:1,design_file:s.program_file,qty_scrap:0,recuts:0,created_at:new Date().toISOString()}; J.push(j); log(j,'Plate added (standard part)',s.program_file); save(); return {data:j,error:null}; }
    if(n==='cnc_act'&&(a.p_action==='done'||a.p_action==='start')&&!canMark('cut')) throw 'You do not have the right to mark Cutting. Ask the admin (CNC → 👤 Rights).';
    if(n==='cnc_act'){ var j=J.find(x=>x.id===a.p_id), p=a.p||{}, o=JSON.parse(JSON.stringify(j||{})), act=a.p_action;
      if(!j) throw 'This plate was not found (maybe deleted). Refresh the page.';
      if(act==='start'){ need(['operator','programmer']); if(j.status!=='Waiting') throw j.job_no+' is '+j.status+'; it cannot be started.';
        var mc=p.machine||j.machine, m=mcOk(mc); if(!m) throw 'Choose the machine.'; var busy=J.find(x=>x.status==='Cutting'&&x.machine===mc&&x.id!==j.id); if(busy) throw mc+' is already cutting '+busy.job_no+'. Mark it done first.';
        j.machine=mc; j.status='Cutting'; j.started_at=new Date().toISOString(); j.started_by=who; m.loaded_sheet=j.material+' '+(+j.thickness)+' mm'; log(j,'Cutting started',j.design_file); }
      else if(act==='done'){ need(['operator','programmer']); if(['Waiting','Cutting'].indexOf(j.status)<0) throw j.job_no+' is '+j.status+'.';
        if(j.status==='Waiting'){ var m2=mcOk(p.machine||j.machine); if(!m2) throw 'Choose the machine it was cut on.'; j.machine=m2.name; m2.loaded_sheet=j.material+' '+(+j.thickness)+' mm'; }
        var mins=p.actual_min!==''&&p.actual_min!=null?+p.actual_min:(j.started_at?Math.round((Date.now()-Date.parse(j.started_at))/60000):(j.est_min||0));
        j.status='Done'; j.done_at=new Date().toISOString(); j.done_by=who; j.started_by=j.started_by||who; j.actual_min=(j.actual_min||0)+mins; j.qty_done=p.qty_done!==''&&p.qty_done!=null?+p.qty_done:j.qty; j.qty_scrap+=(+p.qty_scrap||0);
        log(j,'Cut done',j.design_file,j.qty_done+' ok, '+(+p.qty_scrap||0)+' scrap, '+mins+' min'); }
      else if(act==='undo'){ need(['operator','programmer']); if(j.status==='Cutting'){ j.status='Waiting'; j.started_at=null; j.started_by=null; log(j,'Start cancelled'); }
        else if(j.status==='Done'){ if(!String(p.note||'').trim()) throw 'Write why it must be cut again.'; j.status='Waiting'; j.recuts++; j.started_at=null; j.done_at=null; log(j,'To cut again',j.design_file,p.note); } else throw j.job_no+' is '+j.status+'.'; }
      else if(act==='hold'){ need(['designer','programmer']); if(j.status!=='Waiting') throw 'Only plates waiting to be cut can be put on hold.'; if(!String(p.note||'').trim()) throw 'Write why it is on hold.'; j.status='Hold'; j.hold_reason=p.note; log(j,'On hold',null,p.note); }
      else if(act==='unhold'){ need(['designer','programmer']); j.status='Waiting'; j.hold_reason=null; log(j,'Hold removed'); }
      else if(act==='set'){ need(['designer','programmer']); if('priority' in p) j.priority=p.priority; if('need_by' in p) j.need_by=p.need_by||null; if('notes' in p) j.notes=p.notes||null; log(j,'Changed'); }
      else if(act==='edit'){ need(['designer','programmer']); if(['Waiting','Hold'].indexOf(j.status)<0) throw 'Only plates not cut yet can be edited.'; if(!p.material||!(+p.thickness>0)) throw 'Material and thickness are needed.';
        j.part_name=p.part_name||j.part_name; j.material=p.material; j.thickness=+p.thickness; j.size_x=p.size_x?+p.size_x:null; j.size_y=p.size_y?+p.size_y:null; j.qty=+p.qty||1; j.est_min=p.est_min!==''&&p.est_min!=null?+p.est_min:est(j.size_x,j.size_y,j.thickness,j.qty); log(j,'Edited'); }
      else if(act==='delete'){ need(['designer','programmer']); if(j.status==='Cutting') throw j.job_no+' is being cut now.'; if(role!=='admin'&&j.status==='Done') throw 'Only the admin can delete a plate that was already cut.'; st.t.cnc_jobs=J.filter(x=>x.id!==j.id); save(); return {data:o,error:null}; }
      else throw 'Unknown action '+act;
      save(); return {data:j,error:null}; }
    } catch(e){ return err(typeof e==='string'?e:e.message); }
    return err('unknown rpc '+n);
  }
  function prRpc(n,a){
    var S=T('pr_settings')[0]; S.people=S.people||['Mehul','Parth','Kiran'];
    if(n==='pr_people_edit'){ var v=String(a.p_name||'').trim(); if(!v) throw 'Enter a name.'; S.people=a.p_add?Array.from(new Set(S.people.concat([v]))).sort():S.people.filter(x=>x!==v); save(); return {data:S.people,error:null}; }
    if(n==='pr_ref_check'){ var r=String(a.p_ref||'').trim().toLowerCase(), d=T('pr_requests').find(x=>r&&String(x.link||'').toLowerCase()===r&&x.status!=='Cancelled'&&x.id!==a.p_id); return {data:d?{pr_no:d.pr_no,pr_person:d.pr_person,status:d.status,project_code:d.project_code}:null,error:null}; }
    if(n==='pr_save'){
      var h=a.p_head, L=a.p_lines||[]; if(!L.length) throw 'Add at least one line item.';
      var link=String(h.link||'').trim(); if(!link) throw 'Quotation no. / link / reference is compulsory.';
      var dup=T('pr_requests').find(x=>String(x.link||'').toLowerCase()===link.toLowerCase()&&x.status!=='Cancelled'&&x.id!==a.p_id);
      if(dup) throw 'This reference ('+link+') is already used in '+dup.pr_no+' (raised by '+dup.pr_person+', '+dup.status+'). Add your items to that PR instead of making a new one.';
      var tot=L.reduce((s,l)=>s+ +l.qty* +l.rate,0), it=L[0].item+(L.length>1?' + '+(L.length-1)+' more':'');
      var head={pr_date:h.pr_date||new Date().toISOString().slice(0,10),pr_person:h.pr_person,project_code:h.project_code,person_name:h.person_name||'',purpose:h.purpose||'',link:link,ref_type:h.ref_type||'Quotation no.',party_name:h.party_name||'',expected_date:h.expected_date||null,priority:h.priority||'Normal',item:it,qty:L.length,unit:'lines',value:Math.round(tot*100)/100};
      var row, id=a.p_id;
      if(!id){ row=Object.assign({id:uid(),status:'Open',created_at:new Date().toISOString(),created_by:me(),invoice_received:false,invoice_no:''},head); hooks.pr_requests.bi(row); T('pr_requests').unshift(row); id=row.id; }
      else { row=T('pr_requests').find(x=>x.id===id); var o=Object.assign({},row); Object.assign(row,head); var s2=S; if(+row.value>s2.approval_limit && +row.value!==+o.value && row.approval_status!=='Pending'){ row.approval_status='Pending'; row.approved_by=''; } }
      var keep=[]; L.forEach(function(l,i){ var x=l.id&&T('pr_lines').find(y=>y.id===l.id); if(!x){ x={id:uid(),pr_id:id,recv_qty:0,dropped:false}; T('pr_lines').push(x); } Object.assign(x,{sno:i+1,item:l.item,qty:+l.qty,unit:l.unit||'Nos',rate:+l.rate,dropped:false}); keep.push(x.id); });
      T('pr_lines').forEach(x=>{ if(x.pr_id===id && keep.indexOf(x.id)<0) x.dropped=true; });
      save(); return {data:id,error:null};
    }
    if(n==='pr_inward'){
      var p=T('pr_requests').find(x=>x.id===a.p_pr); if(['Ordered','Inward'].indexOf(p.status)<0) throw 'Inward is possible only after PO.';
      var got=[]; (a.p_lines||[]).forEach(function(l){ var q=+l.qty||0; if(!q) return; var x=T('pr_lines').find(y=>y.id===l.id); if(+x.recv_qty+q> +x.qty) throw x.item+' : ordered '+x.qty+', already received '+x.recv_qty+', so only '+(x.qty-x.recv_qty)+' more can come in.'; x.recv_qty=+x.recv_qty+q; got.push({id:x.id,item:x.item,qty:q,unit:x.unit}); });
      if(!got.length && !a.p_invoice && !String(a.p_invoice_no||'').trim()) throw 'Enter received qty for at least one line, or the invoice.';
      T('pr_inwards').push({id:uid(),pr_id:p.id,inward_date:a.p_date,person:window.__name||'Admin User',lines:got,invoice_no:a.p_invoice_no||'',invoice_received:!!a.p_invoice,note:a.p_note||'',created_at:new Date().toISOString()});
      var ls=T('pr_lines').filter(x=>x.pr_id===p.id&&!x.dropped), pend=ls.filter(x=>+x.recv_qty< +x.qty).length;
      p.invoice_received=p.invoice_received||!!a.p_invoice; if(a.p_invoice_no) p.invoice_no=p.invoice_no?p.invoice_no+', '+a.p_invoice_no:a.p_invoice_no;
      p.inward_date=a.p_date; p.verification=pend?'Partial':'As per PR'; p.status='Inward';
      if(a.p_close){ if(pend||!p.invoice_received){ save(); throw pend?'Cannot close: '+pend+' line item(s) not fully received yet.':'Cannot close: invoice not received yet.'; } p.status='Closed'; p.closed_at=new Date().toISOString(); save(); return {data:'closed',error:null}; }
      save(); return {data:(!pend&&p.invoice_received)?'complete':'open',error:null};
    }
    return null;
  }
  function rpc(n,a){
    if(n==='crm_my_lead_status'){ var tb=window.__tabs; if(tb&&tb.indexOf('myleads')<0) return {data:[],error:null}; return {data:T('crm_leads').filter(l=>l.created_by===me()).map(function(l){ var q=T('crm_quotations').filter(x=>x.lead_id===l.id&&x.status!=='Draft'); return {lead_id:l.id,sent:q.length>0,po:q.some(x=>x.status==='Won'),first_sent:q.length?q.map(x=>String(x.sent_at||x.created_at).slice(0,10)).sort()[0]:null}; }),error:null}; }
    if(n.indexOf('pr_')===0){ try { var pr=prRpc(n,a); if(pr) return pr; } catch(e){ return err(typeof e==='string'?e:e.message); } }
    if(n.indexOf('cnc_')===0) return cncRpc(n,a);
    if(n.indexOf('pm_')===0){ try { var rr=pmRpc(n,a); if(rr) return rr; } catch(e){ return err(typeof e==='string'?e:e.message); } }
    if(n==='inv_next_code'){ var pf=String(a.p_prefix||'').toUpperCase(), mx=0; T('inv_items').forEach(function(i){ var m=new RegExp('^'+pf+'-(\\d+)$').exec(i.code||''); if(m) mx=Math.max(mx,+m[1]); }); return {data:/^[A-Z0-9]{2,4}$/.test(pf)?pf+'-'+pad(mx+1,3):null,error:null}; }
    if(n==='my_access_as'){ if((window.__role||'admin')!=='admin') return err('Only the administrator can view as another user.'); window.__lastRpcOpts=arguments[2]; return {data:{email:a.p_email,name:window.__vaName||'Dhruv',is_admin:false,role:window.__vaRole||'editor',tabs:null,view_as:true,values:!!window.__vaValues},error:null}; }
    if(n==='my_access'){ if(window.__deny) return err('NOT_AUTHORISED:'+me()); return {data:{email:me(),name:window.__name||'Admin User',is_admin:(window.__role||'admin')==='admin'&&!window.__tabs,role:window.__role||'admin',tabs:window.__tabs||null,module:a.p_module,values:window.__values!==undefined?window.__values:((window.__role||'admin')==='admin'&&!window.__tabs)},error:null}; }
    if(n==='hr_loan_summary') return {data:T('hr_loans').map(l=>{ var pm=T('hr_loan_payments').filter(x=>x.loan_id===l.id).reduce((s,x)=>s+ +x.amount,0); var pp=T('hr_payroll').filter(x=>x.status==='Final'&&x.loan_alloc&&x.loan_alloc[l.id]).reduce((s,x)=>s+ +x.loan_alloc[l.id],0); return {loan_id:l.id,paid_manual:pm,paid_payroll:pp,balance:+l.amount-pm-pp}; }),error:null};
    if(n==='hr_loan_history') return {data:T('hr_loan_payments').filter(x=>x.loan_id===a.p_loan).map(x=>({month:x.month,amount:x.amount,source:'Manual',note:x.note})).concat(T('hr_payroll').filter(x=>x.status==='Final'&&x.loan_alloc&&x.loan_alloc[a.p_loan]).map(x=>({month:x.month,amount:x.loan_alloc[a.p_loan],source:'Payroll',note:''}))),error:null};
    if(n==='crm_quote_to_project'){ var q=T('crm_quotations').find(x=>x.id===a.p_quote); if(!q) return err('Quotation not found.'); if(q.status==='Won') return err('This quotation already has project '+q.project_code+'.'); if(!a.p_po) return err('Enter the PO number.'); if(a.p_owner===undefined||!String(a.p_owner).trim()) return err('Choose the project owner.');
      var l=T('crm_leads').find(x=>x.id===q.lead_id), c=T('pm_settings')[0], code=c.project_prefix+pad(c.project_next++,c.project_pad);
      q.status='Won'; q.po_number=a.p_po; q.po_date=a.p_po_date; q.project_code=code; T('crm_quotations').forEach(x=>{ if(x.lead_id===q.lead_id&&x.id!==q.id&&(x.status==='Draft'||x.status==='Sent')) x.status='Lost'; }); l.stage='Won';
      T('pm_projects').push({id:uid(),project_code:code,title:(q.model+' '+q.fixture_type+' fixture').trim(),customer:l.customer_prefix||l.company,customer_id:l.customer_id||null,lead_id:l.id,quotation_id:q.id,po_number:a.p_po,po_date:a.p_po_date,po_value:q.total,po_currency:q.currency||'INR',model:q.model,fixture_type:q.fixture_type,engineer:(a.p_owner||l.handled_by),team:(a.p_owner||l.handled_by)?[a.p_owner||l.handled_by]:[],status:'PO received',priority:'Normal',start_date:new Date().toISOString().slice(0,10),target_date:a.p_target,progress:0,notes:'',created_at:new Date().toISOString()});
      save(); return {data:code,error:null}; }
    if(n.indexOf('share_')===0){
      var now=function(){ return new Date().toISOString(); };
      var me2=window.__name||'Admin User', R=(T('share_rules')[0]||{}).rules||{pool_pct:10,overhead_pct:15,owner_pct:15,help_pct:20,ontime_pct:10,late_pct:10,rework_pct:3,cap_pct:120,default_rate:300,usd_rate:85,period:'quarter',show_pool:false,max_adjust:25,teams:{'Owner / Sales':1,'Assembly':1,'Other':1}};
      if(!T('share_rules').length) T('share_rules').push({id:1,rules:R});
      var calc=function(){ var ps=(T('pm_projects')||[]).filter(p=>p.state==='Completed'), out={totals:{pool:0,owner_part:0,team_pot:0,points:0,projects:ps.length},projects:[],people:[]};
        var per={}; ps.forEach(p=>{ var m=(T('pm_money')||[]).find(x=>x.project_id===p.id)||{}, sp=(T('share_projects')||[]).find(x=>x.project_id===p.id)||{}, v=+m.po_value||0;
          var ups=(T('pm_updates')||[]).filter(u=>u.project_id===p.id&&u.kind==='work'), lab=ups.reduce((a,u)=>a+(+u.hours)*300,0), net=v-(+sp.material||0)-(+sp.bought_out||0)-(+sp.other_cost||0)-lab-v*0.15, pool=Math.max(net,0)*0.1, own=p.engineer?pool*0.15:0;
          var pp={}; ups.forEach(u=>{ pp[u.person]=(pp[u.person]||0)+(+u.hours); per[u.person]=(per[u.person]||0)+(+u.hours); });
          out.projects.push({id:p.id,code:p.project_code,title:p.title,owner:p.engineer,value:v,material:+sp.material||0,bought_out:+sp.bought_out||0,other:0,labour:lab,overhead:v*0.15,net:net,quality:1,rework:0,pool:pool,owner_amt:own,paid:!!sp.paid,people:Object.keys(pp).map(k=>({person:k,hours:pp[k],help_hours:0,points:pp[k]}))});
          out.totals.pool+=pool; out.totals.owner_part+=own; });
        out.totals.team_pot=out.totals.pool-out.totals.owner_part; var tp=Object.values(per).reduce((a,b)=>a+b,0); out.totals.points=tp; out.totals.rate=tp?Math.round(out.totals.team_pot/tp*100)/100:0;
        out.people=Object.keys(per).map(k=>{ var ta=tp?out.totals.team_pot*per[k]/tp:0, oa=out.projects.filter(p=>p.owner===k).reduce((a,p)=>a+p.owner_amt,0);
          var prj=out.projects.filter(p=>p.people.some(x=>x.person===k)).map(p=>{ var h=p.people.find(x=>x.person===k).hours; return {id:p.id,code:p.code,hours:h,help_hours:0,points:h,amount:out.totals.rate*h}; });
          return {person:k,hours:per[k],help_hours:0,points:per[k],team_amt:ta,owner_amt:oa,total:ta+oa,projects:prj,owned:out.projects.filter(p=>p.owner===k).map(p=>({id:p.id,code:p.code,amount:p.owner_amt}))}; });
        return out; };
      if(n==='share_my_hours'){ var pr=(T('pm_projects')||[]).find(p=>p.id===a.p_project)||{}; return {data:{code:pr.project_code,title:pr.title,help_pct:20,rows:(T('pm_updates')||[]).filter(u=>u.project_id===a.p_project&&u.person===me2).map(u=>({date:u.u_date,stage:u.work_type,hours:u.hours,note:u.note,help:false})),adjust:null},error:null}; }
      if(n==='share_people') return {data:['Meet','Parth','Vishwas','Ramesh'].map(x=>({name:x})),error:null};
      if(n==='share_my'){ var c=calc(), mine=c.people.find(x=>x.person===me2)||{person:me2,points:0,hours:0,total:0,team_amt:0,owner_amt:0,projects:[],owned:[]};
        return {data:{me:me2,from:a.p_from,approved:!!(T('share_periods')||[]).find(x=>x.p_from===a.p_from),rules:R,period:mine,period_totals:{points:c.totals.points,rate:c.totals.rate},waiting:{points:0,total:0,projects:[]},history:[],running:[],entries:(T('pm_updates')||[]).filter(u=>u.person===me2).map(u=>({date:u.u_date,code:'MH',stage:u.work_type,hours:u.hours,note:u.note,by_other:false})),flags:(T('share_flags')||[]).filter(f=>f.person===me2)},error:null}; }
      if(n==='share_admin'){ if((window.__role||'admin')!=='admin') return err('Only the admin can see this.'); var c2=calc(); return {data:{from:a.p_from,approved:!!(T('share_periods')||[]).find(x=>x.p_from===a.p_from&&x.status==='Approved'),calc:c2,waiting:{totals:{pool:0,projects:0},projects:[],people:[]},periods:(T('share_periods')||[]).map(x=>({from:x.p_from,pool:0,at:x.approved_at,status:x.status})),flags:(T('share_flags')||[]).filter(f=>f.status==='Open')},error:null}; }
      if(n==='share_approve'){ var P=T('share_periods'), x=P.find(y=>y.p_from===a.p_from); if(a.p_approve){ if(x){x.status='Approved';} else P.push({p_from:a.p_from,status:'Approved',approved_at:now(),approved_by:me2}); } else if(x) x.status='Reopened'; save(); return {data:null,error:null}; }
      if(n==='share_help_list') return {data:{me:me2,to_me:(T('share_help')||[]).filter(h=>h.person===me2),by_me:(T('share_help')||[]).filter(h=>h.asked_by===me2)},error:null};
      if(n==='share_help_ask'){ var p=a.p; if(!p.stage_id) return err('Choose the project and the stage.'); if(!p.person) return err('Choose who should help.'); T('share_help').push({id:uid(),code:'MH',stage:'x',asked_by:me2,person:p.person,hours:p.hours,note:p.note,status:'Asked',created_at:now()}); save(); return {data:'x',error:null}; }
      if(n==='share_help_answer'){ var h=T('share_help').find(x=>x.id===a.p_id); if(!h) return err('Request not found.'); if(h.person===me2){ if(!a.p_accept&&!a.p_note) return err('Write in one line why you cannot help now (e.g. busy until Friday).'); h.status=a.p_accept?'Accepted':'Declined'; h.answer_note=a.p_note; } else h.status='Cancelled'; save(); return {data:null,error:null}; }
      if(n==='share_flag'){ if(!a.p.note) return err('Write what is not right.'); T('share_flags').push({id:uid(),person:me2,note:a.p.note,status:'Open',created_at:now()}); save(); return {data:null,error:null}; }
      if(n==='share_flag_answer'){ var f=T('share_flags').find(x=>x.id===a.p_id); f.status='Answered'; f.answer=a.p_answer; save(); return {data:null,error:null}; }
      if(n==='share_log_for'){ var p2=a.p; if(!p2.person) return err('Choose the person.'); if(!(+p2.hours>0)) return err('Hours must be between 0 and 16.'); var s2=T('pm_stages').find(x=>x.id===p2.stage_id); T('pm_updates').push({id:uid(),project_id:s2.project_id,stage_id:s2.id,person:p2.person,hours:+p2.hours,note:p2.note+' (written by '+me2+')',kind:'work',u_date:p2.u_date,work_type:s2.name}); save(); return {data:null,error:null}; }
      if(n==='share_badge') return {data:{last:0,asks:(T('share_help')||[]).filter(h=>h.person===me2&&h.status==='Asked').length},error:null};
    }
    if(n==='crm_project_owners') return {data:(window.__owners||['Meet','Parth','Yash']).map(n=>({name:n})),error:null};
    if(n==='mail_setup') return {data:{ai:!window.__noai,accounts:window.__noacc?[]:[{id:'acc1',label:'Sales',email:'sales@mh.in',is_default:true}],pending:T('mail_messages').filter(m=>m.ai_status==='pending').length},error:null};
    if(n==='cards_setup') return {data:{ai:!window.__noai,model:'gpt-4o-mini',accounts:T('mail_accounts').length},error:null};
    if(n==='rework_pending_count') return {data:T('rework_requests').filter(x=>x.status==='Pending').length,error:null};
    return err('unknown rpc '+n);
  }
  window.supabase={createClient:function(){ return { from:function(t){ return new Q(t); }, rpc:function(n,a,o){ (window.__rpcOpts=window.__rpcOpts||[]).push([n,o||null]); window.__nreq=(window.__nreq||0)+1; (window.__reqs=window.__reqs||[]).push('rpc:'+n); var r=rpc(n,a||{}), L=window.__lat||0; return L?new Promise(function(ok){ setTimeout(function(){ ok(r); },L); }):Promise.resolve(r); },
    functions:{ invoke:function(name,o){ var b=o.body; (window.__fn=window.__fn||[]).push({name:name,action:b.action,n:(b.log_ids||[]).length,back:!!b.back});
      return new Promise(function(res){ setTimeout(function(){
        if(window.__fnfail) return res({data:null,error:{message:'Edge Function returned a non-2xx status code',context:{json:function(){ return Promise.resolve({error:window.__fnfail}); }}}});
        if(name==='mailbox'&&b.action==='sync'){ var mm=T('mail_messages'); if(!mm.length){ var d0=Date.now();
            [['inbox','buyer@acme.in','Rahul Mehta','Quotation for ICT fixture','Please send your best price for 2 ICT fixtures for our PCB.'],['inbox','info@newsletter.com','Newsletter','Weekly deals','Big sale'],
             ['inbox','ops@tata.in','Priya','PO 4521 attached','Please find our PO for the vacuum fixture.'],['sent','sales@mh.in','Microhub','Re: Quotation for ICT fixture','Thanks, we will send the quote.']].forEach(function(x,i){
              mm.push({id:'m'+i,account_id:'acc1',folder:x[0],uid:i+1,message_id:'<m'+i+'@x>',thread_key:x[3].replace(/^re: /i,'').toLowerCase()+'|'+(x[0]==='sent'?'buyer@acme.in':x[1]),from_email:x[1],from_name:x[2],to_emails:x[0]==='sent'?['buyer@acme.in']:['sales@mh.in'],cc_emails:[],
                subject:x[3],sent_at:new Date(d0-(5-i)*3600000).toISOString(),snippet:x[4],body_text:x[4]+'\n\nRegards\n'+x[2]+'\nPurchase Manager',attachments:i===2?[{part:'2',name:'PO-4521.pdf',size:20480,type:'application/pdf'}]:[],is_read:x[0]==='sent',starred:false,done:false,
                ai_status:x[0]==='inbox'?'pending':'skipped',category:'',summary:'',lead_score:null,next_action:'',contact:{},sent_by:''}); }); save(); }
          return res({data:{ok:true,more:false,accounts:[{account:'sales@mh.in',inbox:3,sent:1}]},error:null}); }
        if(name==='mail-ai'&&b.action==='classify'){ var map={'buyer@acme.in':['Quotation request',75,'Rahul wants a price for 2 ICT fixtures.'],'info@newsletter.com':['Other',null,'Promotional newsletter.'],'ops@tata.in':['Purchase order',90,'Tata sent PO 4521 for a vacuum fixture.']};
          T('mail_messages').filter(m=>m.ai_status==='pending').forEach(function(m){ var x=map[m.from_email]||['Other',null,'']; m.ai_status='done'; m.category=x[0]; m.lead_score=x[1]; m.summary=x[2]; m.next_action='Reply today'; m.contact={name:m.from_name,designation:'Purchase Manager',company:m.from_email.split('@')[1]};
            if(!T('mail_contacts').some(c=>c.email===m.from_email)) T('mail_contacts').push({email:m.from_email,name:m.from_name,designation:'Purchase Manager',company:m.from_email.split('@')[1],phone:'',mobile:'98250 11111',website:'',address:'',category:x[0],lead_score:x[1],mails_in:1,mails_out:0,last_seen:m.sent_at,notes:''}); });
          save(); return res({data:{ok:true,processed:3,pending:0},error:null}); }
        if(name==='mail-ai'&&b.action==='draft') return res({data:{subject:'Re: test',body:'Dear Rahul,\nThank you. '+(b.instruction||'')+'\nRegards,'},error:null});
        if(name==='mail-ai'&&b.action==='chat') return res({data:{reply:'You have **1 quotation request**:\n- Rahul Mehta (Acme) wants 2 ICT fixtures',drafts:[{to:['buyer@acme.in'],cc:[],subject:'Re: Quotation for ICT fixture',body:'Dear Rahul,\nWe will share the price by Friday.\nRegards,',reply_to:'m0'}],refs:['m0']},error:null});
        if(name==='mailbox'&&b.action==='send'){ window.__sent=(window.__sent||[]).concat([b]); T('mail_messages').unshift({id:'s'+Date.now(),account_id:b.account_id,folder:'sent',uid:null,message_id:'',thread_key:'',from_email:'sales@mh.in',from_name:'Microhub',to_emails:b.to,cc_emails:b.cc||[],subject:b.subject,sent_at:new Date().toISOString(),snippet:b.body.slice(0,100),body_text:b.body,attachments:b.attachments||[],is_read:true,starred:false,done:false,ai_status:'skipped',category:'',summary:'',lead_score:null,next_action:'',contact:{},sent_by:'a@x.com'});
          if(b.draft_id) st.t.mail_compose=T('mail_compose').filter(d=>d.id!==b.draft_id); save(); return res({data:{ok:true},error:null}); }
        if(name==='mailbox'&&b.action==='attachment') return res({data:new Blob(['%PDF-1.4 fake']),error:null});
        if(name==='micro-agent'){ var q=(b.messages[b.messages.length-1]||{}).content||''; window.__agentModule=b.module;
          if(/weather|capital|cricket/i.test(q)) return res({data:{reply:'Sorry, this is outside my scope of work. I can only help with Microhub\'s portal data.',proposals:[]},error:null});
          if(/location/i.test(q)){ var it=T('inv_items')[0]||{id:'none',location:''}; return res({data:{reply:'I found the item. The change is **waiting for your approval**.',proposals:[{id:'p1',table:'inv_items',module:'inventory',module_name:'Inventory',action:'update',key_column:'id',key_value:it.id,values:{location:'Rack Z9'},before:{location:it.location},summary:'Move item to Rack Z9'}]},error:null}); }
          return res({data:{reply:'| Item | Qty |\n|---|---|\n| Resistor | 50 |\n\nThat is all.',proposals:[]},error:null}); }
        if(name==='cards-ai'&&b.action==='ocr') return res({data:{card:{company:'Acme Electronics Pvt Ltd',contact_name:'Rahul Mehta',designation:'Purchase Manager',mobiles:['+91 98250 11111'],phones:['0265 2345678'],emails:['Rahul@Acme.in'],website:'www.acme.in',address:'12 GIDC, Makarpura, Vadodara 390010',city:'Vadodara',state:'Gujarat',country:'India',pincode:'390010',gst:'24ABCDE1234F1Z5',products:'SMT assembly, PCB testing',raw_text:'ACME ... | back side'}},error:null});
        if(name==='cards-ai'&&b.action==='draft') return res({data:{subject:'Great meeting you, {{name}}',body:'Dear {{name}},\n\nThank you for visiting us. '+b.instruction+'\n\nRegards'},error:null});
        if(name==='cards-mail'&&b.action==='send'){ var out=[]; (b.log_ids||[]).forEach(function(id){ var r=T('card_mail_log').find(x=>x.id===id); if(!r||['Queued','Failed'].indexOf(r.status)<0) return; var f=r.to_emails.some(e=>/fail/.test(e)); r.status=f?'Failed':'Sent'; r.error=f?'Mailbox not found':''; r.sent_at=f?null:new Date().toISOString(); out.push({id:id,status:r.status,error:r.error}); }); save(); return res({data:{ok:true,results:out},error:null}); }
        res({data:{ok:true,model:'gpt-4o-mini'},error:null}); }, 60); }); } },
    storage:{ from:function(b){ return {
      upload:function(path,blob){ window.__uploads=(window.__uploads||0)+1; return new Promise(function(res){ var fr=new FileReader(); fr.onload=function(){ st.files=st.files||{}; st.files[path]=fr.result; save(); res({data:{path:path},error:null}); }; fr.readAsDataURL(blob); }); },
      createSignedUrls:function(paths){ var lk=function(p){ return (window.__role||'admin')!=='admin' && (st.t.cnc_old_files||[]).some(x=>x.path===p); }; return Promise.resolve({data:paths.map(function(p){ return {path:p, signedUrl:lk(p)?null:(st.files||{})[p]||null, error:lk(p)?'Object not found':null}; }),error:null}); } }; } },
    auth:{ getSession:function(){ return Promise.resolve({data:{session:window.__nosession?null:{}}}); }, onAuthStateChange:function(){}, signOut:function(){ return Promise.resolve({}); } } }; } };
})();
