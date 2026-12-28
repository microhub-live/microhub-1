(function(){
  var GROUPS=['40 mil','50 mil','75 mil','100 mil','125 mil','High Amp 25A','High Amp 40A','Guide Pin','Other'];
  var db = { pins: [], log: [], pin_lists: [], projects: [{code:'MH0007',title:'Fixture for ABC',src:'pm'}],
    users: [{email:'a@x.com',name:'Admin',is_admin:true,active:true,modules:{}}],
    modules: [{slug:'inv-electrical',name:'Electrical Inventory',description:'Electrical parts',path:'/inventory/electrical/',tag:'EL',color:'amber',roles:['admin','editor','viewer'],active:true,sort:41,tabs:[{key:'dash',label:'Dashboard'}]},{slug:'inv-mechanical',name:'Mechanical Inventory',description:'Mechanical parts',path:'/inventory/mechanical/',tag:'MC',color:'slate',roles:['admin','editor','viewer'],active:true,sort:42,tabs:[{key:'dash',label:'Dashboard'}]},{slug:'pogopin',name:'Pogo Pin Stock',description:'Inventory for pogo pins',path:'/pogopin/',tag:'PP',color:'indigo',roles:['admin','storekeeper','viewer'],active:true,sort:10,tabs:[{key:'dash',label:'Dashboard'},{key:'stock',label:'Stock'},{key:'issue',label:'Issue to Project'}]},{slug:'crm',name:'Sales CRM',description:'Leads',path:'/crm/',tag:'CRM',color:'blue',roles:['admin','editor','viewer'],active:true,sort:20,tabs:[{key:'dash',label:'Dashboard'},{key:'new',label:'New Lead'},{key:'leads',label:'Leads'},{key:'reports',label:'Reports'}]}] };
  [['tipstyle',['Crown (4 point)','Spear / pointed','Concave','Flat']],['plating',['Gold','Rhodium']],['termination',['Press-fit','Wire wrap']],['group',GROUPS],['type',['Probe','Receptacle','Other']],['brand',['Microhub','Ingun','Fenimental','MSB']],['reason',['Damaged / scrap','Returned to supplier','Lost / missing','Stock count correction']]].forEach(function(k){ k[1].forEach(function(n,i){ db.pin_lists.push({id:'L'+k[0]+i,kind:k[0],name:n,sort:i+1,active:true}); }); });
  db.modules.forEach(function(m){ m.has_values = ['pogopin','inv-electrical','inventory','inv-mechanical','pr','crm','projects'].indexOf(m.slug)>=0; });
  if (window.__pinsExtra) db.pins = db.pins.concat(window.__pinsExtra);
  if (window.__usersExtra) db.users = db.users.concat(window.__usersExtra);
  window.__db = db; window.__calls = [];
  if (window.__me === undefined) window.__me = 'a@x.com';
  if (window.__signed === undefined) window.__signed = true;
  if (window.__role === undefined) window.__role = 'admin';
  var n=0; function id(){ return 'id'+(++n); }
  function err(m){ return {error:{message:m}}; }
  var handler = null;
  function user(){ return db.users.filter(function(u){return u.email===window.__me && u.active})[0]; }
  function isAdmin(){ var u=user(); return !!(u && u.is_admin); }
  function logit(type,pin,qty,project,to,by,ref){
    db.log.push({id:id(),ts:new Date().toISOString(),type:type,pin_id:pin.id,label:pin.grp+' | '+pin.type+' | '+pin.brand+' | '+pin.part,qty:qty,project:project,to_name:to,by_name:by,ref:ref||''});
  }
  function specReq(sp){ if(!sp||!sp.tip_style) return 'Tip style is required.'; var L={collar_height:'Collar height (mm)',current_a:'Current rating (A)',spring_force:'Spring force (gf)'}; for(var k in L){ if(!sp||sp[k]===''||sp[k]==null) return L[k]+' is required.'; } return null; }
  function specApply(p,sp){ ['series','tip_style','plating','termination'].forEach(function(k){ p[k]=sp[k]||null; }); ['tip_dia','collar_height','current_a','full_length','travel','spring_force'].forEach(function(k){ p[k]=sp[k]===''||sp[k]==null?null:+sp[k]; }); [['tipstyle','tip_style'],['plating','plating'],['termination','termination']].forEach(function(x){ if(sp[x[1]] && !db.pin_lists.some(function(l){return l.kind===x[0]&&l.name===sp[x[1]]})) db.pin_lists.push({id:id(),kind:x[0],name:sp[x[1]],sort:100,active:true}); }); }
  function change(pid,d,type,proj,to,by,ref){
    var p=db.pins.filter(function(x){return x.id===pid})[0]; if(!p) return err('Item not found.');
    if(p.qty+d<0) return err('Only '+p.qty+' in stock.');
    p.qty+=d; logit(type,p,Math.abs(d),proj,to,by,ref); return {data:p.qty};
  }
  function rpc(name,a){
    var role=window.__role, mover=role==='admin'||role==='storekeeper';
    // ---- portal ----
    if(name==='portal_me_as'){ if(!isAdmin()) return err('Only the administrator can view as another user.'); var u2=db.users.filter(function(u){return u.email===a.p_email})[0]; if(!u2) return err('User not found.'); if(!u2.active) return err('NOT_AUTHORISED:'+u2.email);
      return {data:{email:u2.email,name:u2.name||u2.email,is_admin:u2.is_admin,view_as:true,modules:db.modules.filter(function(m){return m.active && (u2.is_admin || u2.modules[m.slug])}).sort(function(x,y){return x.sort-y.sort}).map(function(m){return {slug:m.slug,name:m.name,description:m.description,path:m.path,tag:m.tag,color:m.color,role:u2.is_admin?'admin':(u2.modules[m.slug].role||u2.modules[m.slug])}})}}; }
    if(name==='portal_me'){ var u=user(); if(!u) return err('NOT_AUTHORISED:'+window.__me);
      return {data:{email:u.email,name:u.name||u.email,is_admin:u.is_admin,modules:db.modules.filter(function(m){return m.active && (u.is_admin || u.modules[m.slug])}).sort(function(a,b){return a.sort-b.sort}).map(function(m){return {slug:m.slug,name:m.name,description:m.description,path:m.path,tag:m.tag,color:m.color,role:u.is_admin?'admin':(typeof u.modules[m.slug]==='string'?u.modules[m.slug]:u.modules[m.slug].role)}})}}; }
    if(name.indexOf('admin_')===0 && ['admin_overview','admin_set_access','admin_save_module','admin_delete_user'].indexOf(name)<0 && !isAdmin()) return err('Admins only.');
    db.integ = db.integ || {openai:null, accounts:[]};
    if(name==='admin_integrations') return {data:JSON.parse(JSON.stringify(db.integ))};
    if(name==='admin_set_openai'){ var k=(a.p_key||'').trim(); if(k && !/^sk-[A-Za-z0-9_\-]{20,}$/.test(k)) return err('That does not look like an OpenAI API key (it starts with sk-).');
      var o=db.integ.openai||{set:false,hint:''}; if(k){ o.set=true; o.hint=k.slice(0,3)+'...'+k.slice(-4); window.__secret=k; } o.model=a.p_model; o.about=a.p_about; o.updated_by=window.__me; db.integ.openai=o; return {data:null}; }
    if(name==='admin_clear_openai'){ if(db.integ.openai){ db.integ.openai.set=false; db.integ.openai.hint=''; } return {data:null}; }
    if(name==='admin_save_mail_account'){ if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test((a.p_email||'').trim())) return err('Enter a valid email address.');
      var acc; if(a.p_id){ acc=db.integ.accounts.filter(function(x){return x.id===a.p_id})[0]; } else { if(!a.p_password) return err('Enter the app password.'); acc={id:id()}; db.integ.accounts.push(acc); }
      acc.label=a.p_label||a.p_email; acc.from_name=a.p_from_name; acc.email=a.p_email.trim().toLowerCase(); acc.smtp_host=a.p_host; acc.smtp_port=a.p_port; acc.active=a.p_active; if(a.p_password){ acc.pass_set=true; window.__mailpw=a.p_password; }
      if(a.p_default || db.integ.accounts.length===1) db.integ.accounts.forEach(function(x){ x.is_default=(x===acc); }); return {data:acc.id}; }
    if(name==='admin_remove_mail_account'){ db.integ.accounts=db.integ.accounts.filter(function(x){return x.id!==a.p_id}); return {data:null}; }
    if(name==='admin_overview'){ if(!isAdmin()) return err('You are not authorised to do this.'); return {data:JSON.parse(JSON.stringify({users:db.users,modules:db.modules}))}; }
    if(name==='admin_set_access'){ if(!isAdmin()) return err('You are not authorised to do this.');
      if(a.p_email===window.__me && (!a.p_is_admin||!a.p_active)) return err('You cannot remove your own admin access.');
      var ex=db.users.filter(function(x){return x.email===a.p_email})[0];
      if(!ex){ ex={email:a.p_email}; db.users.push(ex); }
      ex.name=a.p_name; ex.is_admin=a.p_is_admin; ex.active=a.p_active; ex.modules=a.p_modules||{}; return {data:null}; }
    if(name==='admin_save_module'){ if(!isAdmin()) return err('You are not authorised to do this.');
      if(!/^(\/($|[^\/])|https:\/\/)/.test(a.p_path)) return err('Check the module fields: slug needs lowercase letters, numbers or dashes; the link must start with / or https://; at least one role is needed.');
      var m=db.modules.filter(function(x){return x.slug===a.p_slug})[0]; if(!m){m={slug:a.p_slug};db.modules.push(m);}
      Object.assign(m,{name:a.p_name,description:a.p_description,path:a.p_path,tag:(a.p_tag||'').toUpperCase().slice(0,3),color:a.p_color,roles:a.p_roles,active:a.p_active,sort:a.p_sort}); return {data:null}; }
    // ---- pogo pin ----
    if(name==='my_access'){ return {data:{email:window.__me,name:'Admin',role:window.__role,tabs:window.__tabs||null,values:window.__values!==undefined?window.__values:true}}; }
    if(name==='get_me'){ var u2=user(); if(!u2) return err('NOT_AUTHORISED:'+window.__me); return {data:{email:u2.email,name:u2.name,role:window.__role}}; }
    if(name==='receive_stock'){ if(!mover) return err('You are not authorised to do this.'); return change(a.p_pin,a.p_qty,'in','',a.p_vendor||'','Admin',a.p_ref||''); }
    if(name==='pin_projects'){ var seen={},out=[]; db.projects.concat(db.pin_lists.filter(function(l){return l.kind==='project'&&l.active}).map(function(l){return {code:l.name,title:'',src:'added'}})).concat(db.log.filter(function(l){return l.type==='issue'}).map(function(l){return {code:l.project,title:'',src:'used'}})).forEach(function(p){ if(p.code&&!seen[p.code]){seen[p.code]=1;out.push(p);} }); return {data:out}; }
    if(name==='pin_list_add'){ if(a.p_kind==='project'?!mover:role!=='admin') return err('You are not authorised to do this.'); var nm=a.p_kind==='project'?a.p_name.trim().toUpperCase():a.p_name.trim(); var ex=db.pin_lists.filter(function(l){return l.kind===a.p_kind&&l.name.toLowerCase()===nm.toLowerCase()})[0]; if(ex) ex.active=true; else db.pin_lists.push({id:id(),kind:a.p_kind,name:nm,sort:100,active:true}); return {data:nm}; }
    if(name==='pin_list_remove'){ if(role!=='admin') return err('You are not authorised to do this.'); var nm2=a.p_name.trim().toLowerCase(), hit=db.pin_lists.filter(function(l){return l.kind===a.p_kind&&l.name.toLowerCase()===nm2})[0]; if(hit) hit.active=false; else db.pin_lists.push({id:id(),kind:a.p_kind,name:a.p_name.trim(),sort:100,active:false}); return {data:null}; }
    if(name==='edit_pin'){ var rq=specReq(a.p_spec); if(rq) return err(rq); if(role!=='admin') return err('You are not authorised to do this.'); var ep=db.pins.filter(function(p){return p.id===a.p_pin})[0]; Object.assign(ep,{grp:a.p_group,type:a.p_type,brand:a.p_brand,part:a.p_part,min:a.p_min,max:a.p_max,location:a.p_location,unit_cost:a.p_rate,vendor:a.p_vendor,remarks:a.p_remarks}); if(a.p_spec) specApply(ep,a.p_spec); return {data:null}; }
    if(name==='issue_stock'){ if(!mover) return err('You are not authorised to do this.'); if(!a.p_by) return err('Issued by (your name) is required.'); return change(a.p_pin,-a.p_qty,'issue',a.p_project,a.p_to,a.p_by); }
    if(name==='remove_stock'){ if(role!=='admin') return err('You are not authorised to do this.'); return change(a.p_pin,-a.p_qty,'rm',a.p_reason,a.p_remarks,'Admin'); }
    if(name==='add_pin'){ var rq=specReq(a.p_spec); if(rq) return err(rq); if(role!=='admin') return err('You are not authorised to do this.');
      db.pins.push({id:id(),grp:a.p_group,type:a.p_type||'Other',brand:a.p_brand,part:a.p_part,qty:a.p_qty,min:a.p_min,max:a.p_max,location:a.p_location,unit_cost:a.p_rate||0,vendor:a.p_vendor,remarks:a.p_remarks}); if(a.p_spec) specApply(db.pins[db.pins.length-1],a.p_spec); return {data:null}; }
    if(name==='bulk_import'){ var add=0,upd=0;
      a.p_rows.forEach(function(r){ if(!r.group) return;
        var h=db.pins.filter(function(p){return p.grp===r.group&&p.brand.toLowerCase()===r.brand.toLowerCase()&&p.part.toLowerCase()===r.part.toLowerCase()})[0];
        if(h){h.qty+=+r.qty;upd++;} else {db.pins.push({id:id(),grp:r.group,type:r.type,brand:r.brand,part:r.part,qty:+r.qty,min:+r.min,max:+r.max});add++;} });
      return {data:{added:add,updated:upd}}; }
    return err('unknown '+name);
  }
  function from(t){
    var q={ select:function(){return q}, order:function(){return q}, range:function(){ return Promise.resolve({data: JSON.parse(JSON.stringify(t==='pins'?db.pins:t==='log'?db.log.slice().reverse():t==='pin_lists'?db.pin_lists:[]))}); } };
    return q;
  }
  function invoke(fn, opts){
    var b=opts.body; window.__calls.push(b);
    function fail(m){ return {data:null,error:{message:'Edge Function returned a non-2xx status code',context:{json:function(){return Promise.resolve({error:m})}}}}; }
    if(!isAdmin()) return fail('Admins only.');
    if(fn==='cards-ai' && b.action==='test') return db.integ&&db.integ.openai&&db.integ.openai.set ? {data:{ok:true,model:db.integ.openai.model},error:null} : fail('The OpenAI API key is not set.');
    if(fn==='cards-mail' && b.action==='test') return /@/.test(b.to||'') ? {data:{ok:true},error:null} : fail('Enter the email address to send the test to.');
    if(b.action==='create_user'){
      if(!b.password||b.password.length<8) return fail('Password must be 8 to 72 characters.');
      if(db.users.some(function(u){return u.email===b.email})) return fail('That user already exists. Use Edit instead.');
      db.users.push({email:b.email,name:b.name,is_admin:b.is_admin===true,active:true,modules:b.modules||{}}); return {data:{ok:true},error:null}; }
    if(b.action==='set_password'){ if(!b.password||b.password.length<8) return fail('Password must be 8 to 72 characters.'); return {data:{ok:true},error:null}; }
    if(b.action==='delete_user'){ if(b.email===window.__me) return fail('You cannot remove yourself.'); db.users=db.users.filter(function(u){return u.email!==b.email}); window.__db.users=db.users; return {data:{ok:true},error:null}; }
    return fail('Unknown action.');
  }
  window.supabase={ createClient:function(){ return {
    rpc:function(n,a){ return Promise.resolve(rpc(n,a||{})); },
    from:from,
    functions:{ invoke:function(f,o){ return Promise.resolve(invoke(f,o)); } },
    auth:{ getSession:function(){return Promise.resolve({data:{session: window.__signed?{}:null}})},
      onAuthStateChange:function(h){ handler=h; },
      signOut:function(){ window.__signed=false; if(handler) handler('SIGNED_OUT'); return Promise.resolve({}); },
      signInWithPassword:function(c){ var ok=c.password==='good' && db.users.some(function(u){return u.email===c.email.toLowerCase()});
        if(!ok) return Promise.resolve({error:{message:'Invalid login credentials'}}); window.__me=c.email.toLowerCase(); window.__signed=true; return Promise.resolve({error:null,data:{}}); } }
  }; } };
})();
