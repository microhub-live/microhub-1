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
  if (!st.t.mail_messages) { st.t.mail_messages=[]; st.t.mail_contacts=[]; st.t.mail_compose=[]; st.t.agent_actions=[]; save(); }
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
  Q.prototype.then=function(res,rej){ var r; try { r=this.run(); save(); } catch(e){ r=err(typeof e==='string'?e:e.message); } return Promise.resolve(r).then(res,rej); };
  function clone(x){ return JSON.parse(JSON.stringify(x)); }
  function dupCheck(t,r){ var u=UNIQ[t]; if(!u) return; var hit=T(t).find(x=>x.id!==r.id && u.every(k=>String(x[k]).toLowerCase()===String(r[k]).toLowerCase())); if(hit) throw 'duplicate key value violates unique constraint'; }
  Q.prototype.run=function(){
    var t=this.t, rows=T(t), self=this, h=hooks[t]||{};
    var match=rows.filter(r=>self.f.every(f=>f(r)));
    if(this.op==='select'){
      var out=clone(match);
      if(this.sel && this.sel.indexOf('item:inv_items')>=0) out.forEach(m=>{ var i=T('inv_items').find(x=>x.id===m.item_id); m.item=i?{name:i.name,code:i.code,unit:i.unit}:null; });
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
  function rpc(n,a){
    if(n==='my_access'){ if(window.__deny) return err('NOT_AUTHORISED:'+me()); return {data:{email:me(),name:'Admin User',is_admin:(window.__role||'admin')==='admin'&&!window.__tabs,role:window.__role||'admin',tabs:window.__tabs||null,module:a.p_module},error:null}; }
    if(n==='hr_loan_summary') return {data:T('hr_loans').map(l=>{ var pm=T('hr_loan_payments').filter(x=>x.loan_id===l.id).reduce((s,x)=>s+ +x.amount,0); var pp=T('hr_payroll').filter(x=>x.status==='Final'&&x.loan_alloc&&x.loan_alloc[l.id]).reduce((s,x)=>s+ +x.loan_alloc[l.id],0); return {loan_id:l.id,paid_manual:pm,paid_payroll:pp,balance:+l.amount-pm-pp}; }),error:null};
    if(n==='hr_loan_history') return {data:T('hr_loan_payments').filter(x=>x.loan_id===a.p_loan).map(x=>({month:x.month,amount:x.amount,source:'Manual',note:x.note})).concat(T('hr_payroll').filter(x=>x.status==='Final'&&x.loan_alloc&&x.loan_alloc[a.p_loan]).map(x=>({month:x.month,amount:x.loan_alloc[a.p_loan],source:'Payroll',note:''}))),error:null};
    if(n==='crm_quote_to_project'){ var q=T('crm_quotations').find(x=>x.id===a.p_quote); if(!q) return err('Quotation not found.'); if(q.status==='Won') return err('This quotation already has project '+q.project_code+'.'); if(!a.p_po) return err('Enter the PO number.'); if(a.p_owner===undefined||!String(a.p_owner).trim()) return err('Choose the project owner.');
      var l=T('crm_leads').find(x=>x.id===q.lead_id), c=T('pm_settings')[0], code=c.project_prefix+pad(c.project_next++,c.project_pad);
      q.status='Won'; q.po_number=a.p_po; q.po_date=a.p_po_date; q.project_code=code; T('crm_quotations').forEach(x=>{ if(x.lead_id===q.lead_id&&x.id!==q.id&&(x.status==='Draft'||x.status==='Sent')) x.status='Lost'; }); l.stage='Won';
      T('pm_projects').push({id:uid(),project_code:code,title:(q.model+' '+q.fixture_type+' fixture').trim(),customer:l.customer_prefix||l.company,customer_id:l.customer_id||null,lead_id:l.id,quotation_id:q.id,po_number:a.p_po,po_date:a.p_po_date,po_value:q.total,po_currency:q.currency||'INR',model:q.model,fixture_type:q.fixture_type,engineer:(a.p_owner||l.handled_by),team:(a.p_owner||l.handled_by)?[a.p_owner||l.handled_by]:[],status:'PO received',priority:'Normal',start_date:new Date().toISOString().slice(0,10),target_date:a.p_target,progress:0,notes:'',created_at:new Date().toISOString()});
      save(); return {data:code,error:null}; }
    if(n==='crm_project_owners') return {data:(window.__owners||['Meet','Parth','Yash']).map(n=>({name:n})),error:null};
    if(n==='mail_setup') return {data:{ai:!window.__noai,accounts:window.__noacc?[]:[{id:'acc1',label:'Sales',email:'sales@mh.in',is_default:true}],pending:T('mail_messages').filter(m=>m.ai_status==='pending').length},error:null};
    if(n==='cards_setup') return {data:{ai:!window.__noai,model:'gpt-4o-mini',accounts:T('mail_accounts').length},error:null};
    if(n==='rework_pending_count') return {data:T('rework_requests').filter(x=>x.status==='Pending').length,error:null};
    return err('unknown rpc '+n);
  }
  window.supabase={createClient:function(){ return { from:function(t){ return new Q(t); }, rpc:function(n,a){ return Promise.resolve(rpc(n,a||{})); },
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
      createSignedUrls:function(paths){ return Promise.resolve({data:paths.map(function(p){ return {path:p, signedUrl:(st.files||{})[p]||null}; }),error:null}); } }; } },
    auth:{ getSession:function(){ return Promise.resolve({data:{session:window.__nosession?null:{}}}); }, onAuthStateChange:function(){}, signOut:function(){ return Promise.resolve({}); } } }; } };
})();
