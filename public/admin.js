const sb=window.landlink,{esc,money}=window.landlinkHelpers;
let me=null,tab="properties";
const el=document.getElementById("content"),note=document.getElementById("notice");
const config=window.LANDLINK_CONFIG;
async function ownerFunction(action,payload={}){
  const {data:{session}}=await sb.auth.getSession();
  if(!session)throw new Error("Please sign in again.");
  const response=await fetch(config.url+"/functions/v1/landlink-admin-users",{
    method:"POST",headers:{"content-type":"application/json","apikey":config.key,"authorization":"Bearer "+session.access_token},
    body:JSON.stringify({action,...payload})
  });
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(data.error||"Administrator management request failed.");
  return data;
}
async function start(){
  try{
    const {data:{session}}=await sb.auth.getSession();
    if(!session){location.href="/login.html";return;}
    const {data:profile,error}=await sb.from("profiles").select("id,full_name,role,is_active").eq("id",session.user.id).single();
    if(error||!profile||!["owner","admin"].includes(profile.role)||profile.is_active===false){await sb.auth.signOut();location.href="/login.html";return;}
    me={...profile,email:session.user.email};
    document.getElementById("welcome").textContent="Signed in as "+(me.full_name||me.email)+" · "+me.role.toUpperCase();
    if(me.role!=="owner")document.querySelector('[data-tab="users"]').hidden=true;
    await overview();await show(tab);
  }catch(error){note.textContent=error.message; if(!me)setTimeout(()=>location.href="/login.html",800);}
}
async function count(table,filters=[]){
  let q=sb.from(table).select("id",{count:"exact",head:true});
  for(const [method,args] of filters)q=q[method](...args);
  const {count,error}=await q;if(error)throw error;return count||0;
}
async function overview(){
  const [properties,pendingProperties,brokers,pendingBrokers,newInquiries]=await Promise.all([
    count("properties"),count("properties",[["eq",["status","pending"]]]),
    count("brokers"),count("brokers",[["eq",["status","pending"]]]),
    count("inquiries",[["eq",["status","new"]]])
  ]);
  document.getElementById("stats").innerHTML=[["Properties",properties],["Awaiting review",pendingProperties],["Brokers",brokers],["Broker applications",pendingBrokers],["New enquiries",newInquiries]]
    .map(x=>'<div class="stat"><span class="muted">'+x[0]+'</span><b>'+x[1]+'</b></div>').join("");
}
async function loadProperties(){
  const {data,error}=await sb.from("properties").select("*,brokers(id,business_name,user_id)").order("created_at",{ascending:false});
  if(error)throw error;
  const ids=[...new Set((data||[]).map(p=>p.brokers?.user_id).filter(Boolean))];
  let profiles=[];
  if(ids.length){const result=await sb.from("profiles").select("id,full_name").in("id",ids);if(result.error)throw result.error;profiles=result.data||[];}
  const names=new Map(profiles.map(p=>[p.id,p.full_name]));
  el.innerHTML='<h2>Property listings</h2><table><tr><th>Property</th><th>Broker</th><th>Price</th><th>Status</th><th>Actions</th></tr>'+
    (data||[]).map(p=>'<tr><td><b>'+esc(p.title)+'</b><br>'+esc(p.district)+' · '+esc(p.plot_size||p.land_size_sqm||"")+'</td><td>'+esc(p.brokers?.business_name)+'<br>'+esc(names.get(p.brokers?.user_id)||"")+'</td><td>'+money(p.price_ugx)+'</td><td>'+esc(p.status)+'</td><td><button data-edit="'+p.id+'">Edit</button><button data-property="'+p.id+'" data-status="approved">Approve & publish</button><button data-property="'+p.id+'" data-status="rejected">Reject</button><button data-property="'+p.id+'" data-status="sold">Mark sold</button><button data-delete="'+p.id+'">Delete</button></td></tr>').join("")+'</table>';
}
async function loadBrokers(){
  const {data,error}=await sb.from("brokers").select("*").order("created_at",{ascending:false});if(error)throw error;
  const ids=(data||[]).map(b=>b.user_id);
  let profiles=[];
  if(ids.length){const r=await sb.from("profiles").select("id,full_name").in("id",ids);if(r.error)throw r.error;profiles=r.data||[];}
  const map=new Map(profiles.map(p=>[p.id,p.full_name]));
  el.innerHTML='<h2>Broker applications</h2><table><tr><th>Name / business</th><th>Contact</th><th>Status</th><th>Actions</th></tr>'+
    (data||[]).map(b=>'<tr><td>'+esc(map.get(b.user_id)||"")+'<br>'+esc(b.business_name)+'</td><td>'+esc(b.public_email||"")+'<br>'+esc(b.contact_phone)+'</td><td>'+esc(b.status)+'</td><td><button data-broker="'+b.id+'" data-status="approved">Approve</button><button data-broker="'+b.id+'" data-status="rejected">Reject</button><button data-broker="'+b.id+'" data-status="suspended">Suspend</button></td></tr>').join("")+'</table>';
}
async function loadInquiries(){
  const {data,error}=await sb.from("inquiries").select("id,customer_name,customer_phone,customer_email,message,status,created_at,properties(title)").order("created_at",{ascending:false});
  if(error)throw error;
  el.innerHTML='<h2>Customer enquiries</h2><table><tr><th>Customer</th><th>Property</th><th>Message</th><th>Status</th><th>Action</th></tr>'+
    (data||[]).map(i=>'<tr><td>'+esc(i.customer_name)+'<br>'+esc(i.customer_phone)+'<br>'+esc(i.customer_email||"")+'</td><td>'+esc(i.properties?.title||"")+'</td><td>'+esc(i.message)+'</td><td>'+esc(i.status)+'</td><td><select data-inquiry="'+i.id+'"><option value="new" '+(i.status==="new"?"selected":"")+'>new</option><option value="contacted" '+(i.status==="contacted"?"selected":"")+'>contacted</option><option value="closed" '+(i.status==="closed"?"selected":"")+'>closed</option></select></td></tr>').join("")+'</table>';
}
async function loadAdmins(){
  const result=await ownerFunction("list");
  el.innerHTML='<h2>Administrator accounts</h2><form id="addAdmin" class="admin-add-form"><input name="full_name" placeholder="Full name" required maxlength="120"><input name="email" type="email" placeholder="Email address" required><input name="password" type="password" placeholder="Temporary password (12+ characters)" minlength="12" required><button class="button">Create administrator</button></form><p class="muted">Only the owner can create or deactivate administrators. The owner account cannot be deactivated here.</p><table><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Action</th></tr>'+
    (result.users||[]).map(u=>'<tr><td>'+esc(u.full_name)+'</td><td>'+esc(u.email)+'</td><td>'+esc(u.role)+'</td><td>'+(u.is_active?'Active':'Deactivated')+'</td><td>'+(u.role==="admin"&&u.is_active?'<button data-deactivate="'+u.id+'">Deactivate</button>':'—')+'</td></tr>').join("")+'</table>';
}
async function show(next){
  tab=next;document.querySelectorAll("[data-tab]").forEach(b=>b.classList.toggle("active",b.dataset.tab===next));
  note.textContent="";
  try{if(next==="properties")await loadProperties();else if(next==="brokers")await loadBrokers();else if(next==="inquiries")await loadInquiries();else if(next==="users"&&me.role==="owner")await loadAdmins();else el.textContent="Only the owner can manage administrator accounts.";}
  catch(error){note.textContent=error.message;}
}
document.querySelectorAll("[data-tab]").forEach(b=>b.addEventListener("click",()=>show(b.dataset.tab)));
el.addEventListener("click",async event=>{
  const target=event.target,p=target.dataset.property,b=target.dataset.broker,del=target.dataset.delete,edit=target.dataset.edit,deactivate=target.dataset.deactivate;
  try{
    if(edit){
      const {data:p0,error}=await sb.from("properties").select("*").eq("id",edit).single();if(error)throw error;
      const title=prompt("Property title",p0.title);if(title===null)return;
      const price=prompt("Price in UGX",p0.price_ugx);if(price===null)return;
      const description=prompt("Property description",p0.description||"");if(description===null)return;
      const {error:updateError}=await sb.from("properties").update({title,price_ugx:Number(price),description}).eq("id",edit);if(updateError)throw updateError;
      note.textContent="Property updated.";await show(tab);return;
    }
    if(p){
      const {error}=await sb.from("properties").update({status:target.dataset.status}).eq("id",p);if(error)throw error;
      note.textContent="Property status updated.";
    }
    if(b){
      const {error}=await sb.from("brokers").update({status:target.dataset.status}).eq("id",b);if(error)throw error;
      note.textContent="Broker status updated.";
    }
    if(del&&confirm("Delete this property and its customer enquiries?")){
      const {data:p0,error}=await sb.from("properties").select("photo_urls").eq("id",del).single();if(error)throw error;
      const paths=(p0.photo_urls||[]).map(url=>{const marker="/object/public/property-images/";const i=url.indexOf(marker);return i>=0?decodeURIComponent(url.slice(i+marker.length)):"";}).filter(Boolean);
      if(paths.length){const {error:storageError}=await sb.storage.from("property-images").remove(paths);if(storageError)throw storageError;}
      const {error:deleteError}=await sb.from("properties").delete().eq("id",del);if(deleteError)throw deleteError;
      note.textContent="Property deleted.";
    }
    if(deactivate&&me.role==="owner"&&confirm("Deactivate this administrator? They will no longer be able to sign in.")){
      await ownerFunction("deactivate",{user_id:deactivate});note.textContent="Administrator deactivated.";
    }
    await overview();await show(tab);
  }catch(error){note.textContent=error.message;}
});
el.addEventListener("change",async event=>{
  if(!event.target.dataset.inquiry)return;
  const {error}=await sb.from("inquiries").update({status:event.target.value}).eq("id",event.target.dataset.inquiry);
  note.textContent=error?error.message:"Enquiry status updated.";
});
el.addEventListener("submit",async event=>{
  if(event.target.id!=="addAdmin")return;
  event.preventDefault();
  try{
    const v=Object.fromEntries(new FormData(event.target));
    await ownerFunction("create",{full_name:v.full_name,email:v.email,password:v.password});
    note.textContent="Administrator account created.";await show("users");
  }catch(error){note.textContent=error.message;}
});
document.getElementById("logout").addEventListener("click",async()=>{await sb.auth.signOut();location.href="/login.html";});
start();