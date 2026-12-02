const sb = window.landlink;
const note = document.getElementById("notice");
document.getElementById("login").addEventListener("submit", async event => {
  event.preventDefault();
  const button = event.currentTarget.querySelector("button"); button.disabled = true; note.textContent = "Signing in…";
  try {
    const v = Object.fromEntries(new FormData(event.currentTarget));
    const { data, error } = await sb.auth.signInWithPassword({ email: v.email.trim(), password: v.password });
    if (error) throw error;
    const { data: profile, error: profileError } = await sb.from("profiles").select("full_name,role,is_active").eq("id", data.user.id).single();
    if (profileError) throw profileError;
    if (profile.is_active === false) { await sb.auth.signOut(); throw new Error("This account has been deactivated. Contact the LANDLINK owner."); }
    location.href = ["owner","admin"].includes(profile.role) ? "/admin.html" : "/broker.html";
  } catch (error) { note.textContent = error.message || "Unable to sign in."; }
  finally { button.disabled = false; }
});
sb.auth.getSession().then(async ({data}) => {
  if (!data.session) return;
  const {data: profile} = await sb.from("profiles").select("role,is_active").eq("id",data.session.user.id).maybeSingle();
  if (profile?.is_active !== false) location.replace(["owner","admin"].includes(profile?.role) ? "/admin.html" : "/broker.html");
});