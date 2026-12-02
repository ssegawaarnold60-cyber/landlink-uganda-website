const sb = window.landlink;
const { esc, money } = window.landlinkHelpers;
const applySection = document.getElementById("apply"), portalSection = document.getElementById("portal");
const applyMsg = document.getElementById("applyMsg"), brokerMsg = document.getElementById("brokerMsg");
let currentBroker = null;

document.getElementById("application").addEventListener("submit", async event => {
  event.preventDefault();
  const button = event.currentTarget.querySelector("button"); button.disabled = true;
  applyMsg.textContent = "Creating your account and submitting your application…";
  try {
    const v = Object.fromEntries(new FormData(event.currentTarget));
    const { data, error } = await sb.auth.signUp({
      email: v.email.trim(), password: v.password,
      options: { emailRedirectTo: window.location.origin + "/broker.html", data: {
        full_name: v.full_name.trim(), account_type: "broker",
        business_name: v.business_name.trim(), phone: v.phone.trim(),
        email: v.email.trim(), district: v.district || "", description: v.description || ""
      }}
    });
    if (error) throw error;
    event.currentTarget.reset();
    if (data.session) await initBrokerPortal();
    else applyMsg.textContent = "Application saved. Check your email to confirm your account, then sign in. Your broker application will be waiting for administrator review.";
  } catch (error) { applyMsg.textContent = error.message || "Could not submit your application."; }
  finally { button.disabled = false; }
});

async function initBrokerPortal() {
  const { data: sessionData } = await sb.auth.getSession();
  if (!sessionData.session) { applySection.style.display="block"; portalSection.style.display="none"; return; }
  const user = sessionData.session.user;
  const [{data:profile},{data:broker,error}] = await Promise.all([
    sb.from("profiles").select("full_name,role,is_active").eq("id",user.id).maybeSingle(),
    sb.from("brokers").select("*").eq("user_id",user.id).maybeSingle()
  ]);
  if (profile?.is_active === false) throw new Error("This account has been deactivated.");
  if (["owner","admin"].includes(profile?.role)) { location.replace("/admin.html"); return; }
  if (error) throw error;
  if (!broker) { applySection.style.display="block"; portalSection.style.display="none"; return; }
  currentBroker=broker; applySection.style.display="none"; portalSection.style.display="block";
  document.getElementById("brokerWelcome").textContent="Signed in as "+(profile?.full_name||"Broker");
  if (broker.status!=="approved") {
    brokerMsg.textContent=broker.status==="pending"
      ?"Your application is awaiting administrator approval. You can upload properties after approval."
      :"Your broker application is "+broker.status+". Contact LANDLINK administration.";
    document.getElementById("propertyAccess").hidden=true;
    await loadBrokerListings(); return;
  }
  brokerMsg.textContent="Your broker account is approved. You can now submit property listings.";
  document.getElementById("propertyAccess").hidden=false;
  await loadBrokerListings(); await loadBrokerInquiries();
}
async function loadBrokerListings() {
  const {data,error}=await sb.from("properties").select("id,title,price_ugx,status,created_at,photo_urls")
    .eq("broker_id",currentBroker.id).order("created_at",{ascending:false});
  if(error)throw error;
  document.getElementById("myProperties").innerHTML=(data||[]).map(p=>
    `<article class="broker-listing"><b>${esc(p.title)}</b><span>${money(p.price_ugx)}</span><small>Status: ${esc(p.status)}</small></article>`
  ).join("")||"<p>No properties submitted yet.</p>";
}
async function loadBrokerInquiries() {
  const {data,error}=await sb.from("inquiries")
    .select("id,customer_name,customer_phone,customer_email,message,status,created_at,properties(title)")
    .order("created_at",{ascending:false});
  if(error)throw error;
  document.getElementById("brokerInquiries").innerHTML=(data||[]).map(i=>
    `<article class="broker-listing"><b>${esc(i.properties?.title||"Property enquiry")}</b><p>${esc(i.customer_name)} · ${esc(i.customer_phone)} · ${esc(i.customer_email||"")}</p><p>${esc(i.message)}</p><small>Status: ${esc(i.status)}</small></article>`
  ).join("")||"<p>No enquiries for your listings yet.</p>";
}
document.getElementById("propertyForm").addEventListener("submit",async event=>{
  event.preventDefault();
  const button=event.currentTarget.querySelector("button");button.disabled=true;brokerMsg.textContent="Submitting your property…";
  let propertyId=null;const uploadedPaths=[];
  try{
    const v=Object.fromEntries(new FormData(event.currentTarget)),photos=[...event.currentTarget.elements.images.files];
    if(photos.length>8||photos.some(f=>f.size>8*1024*1024||!["image/jpeg","image/png","image/webp"].includes(f.type)))
      throw new Error("Upload up to 8 JPG, PNG or WebP photos, each no larger than 8 MB.");
    const {data:property,error:insertError}=await sb.from("properties").insert({
      broker_id:currentBroker.id,title:v.title.trim(),description:v.description.trim(),district:v.district.trim(),
      location:v.location.trim(),price_ugx:Number(v.price_ugx),plot_size:v.plot_size.trim(),
      property_type:v.property_type,land_type:v.property_type,status:"pending",photo_urls:[]
    }).select("id").single();
    if(insertError)throw insertError;propertyId=property.id;
    const urls=[];
    for(const file of photos){
      const safeName=file.name.replace(/[^a-zA-Z0-9._-]/g,"_");
      const path=`${currentBroker.id}/${propertyId}/${crypto.randomUUID()}-${safeName}`;
      const {error:uploadError}=await sb.storage.from("property-images").upload(path,file,{contentType:file.type,upsert:false});
      if(uploadError)throw uploadError;uploadedPaths.push(path);
      urls.push(sb.storage.from("property-images").getPublicUrl(path).data.publicUrl);
    }
    if(urls.length){const {error:updateError}=await sb.from("properties").update({photo_urls:urls}).eq("id",propertyId);if(updateError)throw updateError;}
    event.currentTarget.reset();brokerMsg.textContent="Property submitted. It will appear publicly after administrator approval.";
    await loadBrokerListings();
  }catch(error){
    if(uploadedPaths.length)await sb.storage.from("property-images").remove(uploadedPaths);
    if(propertyId)await sb.from("properties").delete().eq("id",propertyId);
    brokerMsg.textContent=error.message||"Could not submit this property.";
  }finally{button.disabled=false;}
});
document.getElementById("logout").addEventListener("click",async()=>{await sb.auth.signOut();location.href="/login.html";});
initBrokerPortal().catch(error=>{brokerMsg.textContent=error.message;});