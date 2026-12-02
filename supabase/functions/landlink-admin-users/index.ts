import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json"
};
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: cors });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply({ error: "Method not allowed." }, 405);

  const url = Deno.env.get("SUPABASE_URL")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const authorization = req.headers.get("Authorization") || "";
  if (!authorization.startsWith("Bearer ")) return reply({ error: "Sign in is required." }, 401);

  const callerClient = createClient(url, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const { data: { user }, error: authError } = await callerClient.auth.getUser();
  if (authError || !user) return reply({ error: "Your session is invalid. Please sign in again." }, 401);

  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: caller, error: callerError } = await admin
    .from("profiles").select("role,is_active").eq("id", user.id).maybeSingle();
  if (callerError || caller?.role !== "owner" || caller?.is_active !== true) {
    return reply({ error: "Only the active LANDLINK owner can manage administrators." }, 403);
  }

  const body = await req.json().catch(() => ({}));
  const action = String(body.action || "");

  if (action === "list") {
    const [{ data: profileRows, error: profileError }, { data: authRows, error: authListError }] = await Promise.all([
      admin.from("profiles").select("id,full_name,role,is_active,created_at").in("role", ["owner", "admin"]).order("created_at"),
      admin.auth.admin.listUsers({ page: 1, perPage: 1000 })
    ]);
    if (profileError || authListError) return reply({ error: profileError?.message || authListError?.message }, 500);
    const emails = new Map((authRows.users || []).map((u: any) => [u.id, u.email]));
    return reply({ users: (profileRows || []).map((p: any) => ({ ...p, email: emails.get(p.id) || "" })) });
  }

  if (action === "create") {
    const full_name = String(body.full_name || "").trim().slice(0, 120);
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    if (!full_name || !email.includes("@") || password.length < 12) {
      return reply({ error: "Enter a name, valid email and password of at least 12 characters." }, 400);
    }
    const { data, error } = await admin.auth.admin.createUser({
      email, password, email_confirm: true, user_metadata: { full_name }
    });
    if (error || !data.user) return reply({ error: error?.message || "Could not create the administrator." }, 400);
    const { error: profileError } = await admin.from("profiles").upsert({
      id: data.user.id, full_name, role: "admin", is_active: true
    });
    if (profileError) {
      await admin.auth.admin.deleteUser(data.user.id);
      return reply({ error: profileError.message }, 500);
    }
    return reply({ success: true, user_id: data.user.id }, 201);
  }

  if (action === "deactivate") {
    const targetId = String(body.user_id || "");
    if (!targetId || targetId === user.id) return reply({ error: "Choose another administrator account." }, 400);
    const { data: target, error: targetError } = await admin
      .from("profiles").select("id,role").eq("id", targetId).maybeSingle();
    if (targetError || !target || target.role !== "admin") {
      return reply({ error: "That administrator account was not found or cannot be deactivated." }, 404);
    }
    const { error: banError } = await admin.auth.admin.updateUserById(targetId, { ban_duration: "876000h" });
    if (banError) return reply({ error: banError.message }, 400);
    const { error: updateError } = await admin.from("profiles").update({ is_active: false }).eq("id", targetId);
    if (updateError) return reply({ error: updateError.message }, 500);
    return reply({ success: true });
  }

  return reply({ error: "Unknown administrator action." }, 400);
});