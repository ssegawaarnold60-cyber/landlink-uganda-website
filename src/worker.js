const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), {
  status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers }
});
const id = () => crypto.randomUUID();
const bytesToHex = (buffer) => [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, "0")).join("");
const hexToBytes = (hex) => new Uint8Array((hex.match(/.{1,2}/g) || []).map((x) => parseInt(x, 16)));
const randomHex = (length = 32) => bytesToHex(crypto.getRandomValues(new Uint8Array(length)));
const sha256 = async (value) => bytesToHex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
const passwordHash = async (password, saltHex) => {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt: hexToBytes(saltHex), iterations: 210000, hash: "SHA-256" }, key, 256);
  return bytesToHex(bits);
};
const clean = (value, max = 5000) => String(value ?? "").trim().slice(0, max);
const cookieValue = (request, name) => {
  const raw = request.headers.get("Cookie") || "";
  const part = raw.split(";").map((v) => v.trim()).find((v) => v.startsWith(name + "="));
  return part ? decodeURIComponent(part.slice(name.length + 1)) : "";
};
const cookie = (token, maxAge = 604800) => "ll_session=" + encodeURIComponent(token) + "; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=" + maxAge;
const clearCookie = "ll_session=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0";
const fail = (message, status = 400) => json({ error: message }, status);
const storagePath = (path) => path.split("/").map(encodeURIComponent).join("/");
async function supabaseStorage(env, path, init = {}) {
  const base = String(env.SUPABASE_URL || "").replace(/\/$/, "");
  const secret = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !secret) throw new Error("Supabase Storage is not configured on this Worker.");
  return fetch(base + "/storage/v1/" + path, {
    ...init,
    headers: {
      apikey: secret,
      authorization: "Bearer " + secret,
      ...(init.headers || {})
    }
  });
}
const audit = async (env, actor, action, targetType, targetId, details = {}) => {
  await env.DB.prepare("INSERT INTO audit_log (id, actor_user_id, action, target_type, target_id, details) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(id(), actor?.id || null, action, targetType || null, targetId || null, JSON.stringify(details)).run();
};
async function currentUser(request, env) {
  const token = cookieValue(request, "ll_session");
  if (!token) return null;
  const tokenHash = await sha256(token);
  const row = await env.DB.prepare("SELECT u.id,u.email,u.full_name,u.phone,u.role,u.status FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at > datetime('now')").bind(tokenHash).first();
  return row?.status === "active" ? row : null;
}
async function requireRole(request, env, roles) {
  const user = await currentUser(request, env);
  if (!user) return { error: fail("Please sign in.", 401) };
  if (!roles.includes(user.role)) return { error: fail("You do not have permission to do that.", 403) };
  return { user };
}
async function createSession(user, env) {
  const token = randomHex(32);
  await env.DB.prepare("INSERT INTO sessions (id,user_id,token_hash,expires_at) VALUES (?,?,?,datetime('now','+7 days'))")
    .bind(id(), user.id, await sha256(token)).run();
  return token;
}
async function login(request, env) {
  const body = await request.json().catch(() => ({}));
  const email = clean(body.email, 254).toLowerCase();
  const password = String(body.password || "");
  if (!email || !password) return fail("Enter your email and password.");
  const user = await env.DB.prepare("SELECT * FROM users WHERE email=?").bind(email).first();
  if (!user || user.status !== "active") return fail("Invalid login or account awaiting approval.", 401);
  const hash = await passwordHash(password, user.password_salt);
  if (hash !== user.password_hash) return fail("Invalid login or account awaiting approval.", 401);
  const token = await createSession(user, env);
  return json({ user: { id: user.id, email: user.email, full_name: user.full_name, role: user.role } }, 200, { "set-cookie": cookie(token) });
}
async function bootstrapOwner(request, env) {
  if (!env.BOOTSTRAP_KEY) return fail("Owner setup is not enabled. Configure the BOOTSTRAP_KEY secret first.", 503);
  if (request.headers.get("x-setup-key") !== env.BOOTSTRAP_KEY) return fail("Invalid setup key.", 403);
  const count = await env.DB.prepare("SELECT COUNT(*) AS total FROM users WHERE role='owner'").first();
  if (Number(count?.total || 0) > 0) return fail("The owner account has already been created.", 409);
  const body = await request.json().catch(() => ({}));
  const email = clean(body.email, 254).toLowerCase();
  const fullName = clean(body.full_name, 120);
  const password = String(body.password || "");
  if (!email.includes("@") || !fullName || password.length < 12) return fail("Provide a valid email, full name and password of at least 12 characters.");
  const salt = randomHex(16);
  const userId = id();
  try {
    await env.DB.prepare("INSERT INTO users (id,email,full_name,password_hash,password_salt,role,status) VALUES (?,?,?,?,?,'owner','active')")
      .bind(userId, email, fullName, await passwordHash(password, salt), salt).run();
  } catch { return fail("That email may already be registered.", 409); }
  await audit(env, { id: userId }, "owner_created", "user", userId);
  return json({ success: true, message: "Owner account created. Sign in through the administrator page." }, 201);
}
async function publicProperties(env) {
  const rows = await env.DB.prepare("SELECT p.*, b.business_name FROM properties p JOIN brokers b ON b.id=p.broker_id WHERE p.status='approved' AND p.is_published=1 AND b.status='approved' ORDER BY p.created_at DESC").all();
  const properties = [];
  for (const p of rows.results || []) {
    const images = await env.DB.prepare("SELECT id FROM property_images WHERE property_id=? ORDER BY created_at").bind(p.id).all();
    properties.push({ ...p, images: (images.results || []).map((x) => "/media/" + x.id) });
  }
  return json({ properties });
}
async function saveInquiry(request, env) {
  const body = await request.json().catch(() => ({}));
  const propertyId = clean(body.property_id, 80);
  const name = clean(body.customer_name, 120);
  const phone = clean(body.phone, 40);
  const message = clean(body.message, 2000);
  if (!propertyId || !name || !phone || message.length < 5) return fail("Complete your name, phone number and message.");
  const property = await env.DB.prepare("SELECT id FROM properties WHERE id=? AND status='approved' AND is_published=1").bind(propertyId).first();
  if (!property) return fail("This property is no longer available.", 404);
  const inquiryId = id();
  await env.DB.prepare("INSERT INTO inquiries (id,property_id,customer_name,email,phone,message) VALUES (?,?,?,?,?,?)")
    .bind(inquiryId, propertyId, name, clean(body.email, 254), phone, message).run();
  return json({ success: true, inquiry_id: inquiryId }, 201);
}
async function applyBroker(request, env) {
  const body = await request.json().catch(() => ({}));
  const email = clean(body.email, 254).toLowerCase();
  const fullName = clean(body.full_name, 120);
  const businessName = clean(body.business_name, 160);
  const phone = clean(body.phone, 40);
  const password = String(body.password || "");
  if (!email.includes("@") || !fullName || !businessName || !phone || password.length < 12) return fail("Complete all fields. Password must contain at least 12 characters.");
  const salt = randomHex(16);
  const userId = id();
  const brokerId = id();
  try {
    await env.DB.batch([
      env.DB.prepare("INSERT INTO users (id,email,full_name,phone,password_hash,password_salt,role,status) VALUES (?,?,?,?,?,?,'broker','pending')")
        .bind(userId, email, fullName, phone, await passwordHash(password, salt), salt),
      env.DB.prepare("INSERT INTO brokers (id,user_id,business_name,status) VALUES (?,?,?,'pending')").bind(brokerId, userId, businessName)
    ]);
  } catch { return fail("An account with that email may already exist.", 409); }
  return json({ success: true, message: "Application received. You can sign in after an administrator approves it." }, 201);
}
async function brokerCreateProperty(request, env, user) {
  const broker = await env.DB.prepare("SELECT id FROM brokers WHERE user_id=? AND status='approved'").bind(user.id).first();
  if (!broker) return fail("Your broker account is not approved yet.", 403);
  const form = await request.formData();
  const title = clean(form.get("title"), 180);
  const description = clean(form.get("description"), 5000);
  const district = clean(form.get("district"), 80);
  const location = clean(form.get("location"), 180);
  const plotSize = clean(form.get("plot_size"), 80);
  const propertyType = clean(form.get("property_type"), 50);
  const price = Number(form.get("price_ugx"));
  const images = form.getAll("images").filter((f) => f && typeof f.arrayBuffer === "function" && f.size);
  if (!title || !description || !district || !location || !plotSize || !propertyType || !Number.isSafeInteger(price) || price < 0) return fail("Complete all property details with a valid price.");
  if (images.length > 8 || images.some((f) => f.size > 8 * 1024 * 1024 || !["image/jpeg","image/png","image/webp"].includes(f.type))) return fail("Upload up to 8 images, each no larger than 8 MB (JPG, PNG or WebP).");
  const propertyId = id();
  await env.DB.prepare("INSERT INTO properties (id,broker_id,title,description,district,location,price_ugx,plot_size,property_type,status,is_published) VALUES (?,?,?,?,?,?,?,?,?,'pending',0)")
    .bind(propertyId, broker.id, title, description, district, location, price, plotSize, propertyType).run();
  const uploadedKeys = [];
  try {
    for (const file of images) {
      const imageId = id();
      const key = propertyId + "/" + imageId;
      const uploaded = await supabaseStorage(env, "object/property-images/" + storagePath(key), {
        method: "POST",
        headers: { "content-type": file.type, "x-upsert": "false" },
        body: await file.arrayBuffer()
      });
      if (!uploaded.ok) throw new Error("Supabase image upload failed: " + uploaded.status);
      uploadedKeys.push(key);
      await env.DB.prepare("INSERT INTO property_images (id,property_id,r2_key,content_type) VALUES (?,?,?,?)")
        .bind(imageId, propertyId, key, file.type).run();
    }
  } catch (error) {
    if (uploadedKeys.length) {
      await supabaseStorage(env, "object/property-images", {
        method: "DELETE",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ prefixes: uploadedKeys })
      }).catch(() => {});
    }
    await env.DB.prepare("DELETE FROM properties WHERE id=?").bind(propertyId).run();
    throw error;
  }
  await audit(env, user, "property_submitted", "property", propertyId);
  return json({ success: true, property_id: propertyId, status: "pending" }, 201);
}
async function adminApi(request, env, user, url) {
  const path = url.pathname;
  if (path === "/api/admin/overview" && request.method === "GET") {
    const [properties, pendingProperties, brokers, pendingBrokers, inquiries, admins] = await Promise.all([
      env.DB.prepare("SELECT COUNT(*) total FROM properties").first(),
      env.DB.prepare("SELECT COUNT(*) total FROM properties WHERE status='pending'").first(),
      env.DB.prepare("SELECT COUNT(*) total FROM brokers").first(),
      env.DB.prepare("SELECT COUNT(*) total FROM brokers WHERE status='pending'").first(),
      env.DB.prepare("SELECT COUNT(*) total FROM inquiries WHERE status='new'").first(),
      env.DB.prepare("SELECT COUNT(*) total FROM users WHERE role IN ('owner','admin') AND status='active'").first()
    ]);
    return json({ properties: properties.total, pending_properties: pendingProperties.total, brokers: brokers.total, pending_brokers: pendingBrokers.total, new_inquiries: inquiries.total, administrators: admins.total });
  }
  if (path === "/api/admin/properties" && request.method === "GET") {
    const rows = await env.DB.prepare("SELECT p.*,b.business_name FROM properties p JOIN brokers b ON b.id=p.broker_id ORDER BY p.created_at DESC").all();
    return json({ properties: rows.results || [] });
  }
  if (path === "/api/admin/brokers" && request.method === "GET") {
    const rows = await env.DB.prepare("SELECT b.*,u.full_name,u.email,u.phone FROM brokers b JOIN users u ON u.id=b.user_id ORDER BY b.created_at DESC").all();
    return json({ brokers: rows.results || [] });
  }
  if (path === "/api/admin/inquiries" && request.method === "GET") {
    const rows = await env.DB.prepare("SELECT i.*,p.title AS property_title FROM inquiries i JOIN properties p ON p.id=i.property_id ORDER BY i.created_at DESC").all();
    return json({ inquiries: rows.results || [] });
  }
  if (path === "/api/admin/users" && request.method === "GET") {
    const rows = await env.DB.prepare("SELECT id,email,full_name,phone,role,status,created_at FROM users WHERE role IN ('owner','admin') ORDER BY created_at").all();
    return json({ users: rows.results || [] });
  }
  if (path === "/api/admin/users" && request.method === "POST") {
    if (user.role !== "owner") return fail("Only the owner can add administrators.", 403);
    const body = await request.json().catch(() => ({}));
    const email = clean(body.email, 254).toLowerCase();
    const fullName = clean(body.full_name, 120);
    const password = String(body.password || "");
    if (!email.includes("@") || !fullName || password.length < 12) return fail("Enter a valid email, name and password of at least 12 characters.");
    const salt = randomHex(16);
    const userId = id();
    try {
      await env.DB.prepare("INSERT INTO users (id,email,full_name,password_hash,password_salt,role,status) VALUES (?,?,?,?,?,'admin','active')")
        .bind(userId, email, fullName, await passwordHash(password, salt), salt).run();
    } catch { return fail("That email may already be registered.", 409); }
    await audit(env, user, "administrator_created", "user", userId);
    return json({ success: true, id: userId }, 201);
  }
  const brokerMatch = path.match(/^\/api\/admin\/brokers\/([^/]+)$/);
  if (brokerMatch && request.method === "PATCH") {
    const body = await request.json().catch(() => ({}));
    const status = clean(body.status, 20);
    if (!["approved","rejected","suspended"].includes(status)) return fail("Invalid broker status.");
    const broker = await env.DB.prepare("SELECT user_id FROM brokers WHERE id=?").bind(brokerMatch[1]).first();
    if (!broker) return fail("Broker not found.", 404);
    await env.DB.batch([
      env.DB.prepare("UPDATE brokers SET status=? WHERE id=?").bind(status, brokerMatch[1]),
      env.DB.prepare("UPDATE users SET status=? WHERE id=?").bind(status === "approved" ? "active" : status === "rejected" ? "rejected" : "suspended", broker.user_id)
    ]);
    await audit(env, user, "broker_" + status, "broker", brokerMatch[1]);
    return json({ success: true });
  }
  const propertyMatch = path.match(/^\/api\/admin\/properties\/([^/]+)$/);
  if (propertyMatch && request.method === "PATCH") {
    const body = await request.json().catch(() => ({}));
    const existing = await env.DB.prepare("SELECT * FROM properties WHERE id=?").bind(propertyMatch[1]).first();
    if (!existing) return fail("Property not found.", 404);
    const status = body.status === undefined ? existing.status : clean(body.status, 20);
    if (!["approved","rejected","sold","pending"].includes(status)) return fail("Invalid property status.");
    const title = body.title === undefined ? existing.title : clean(body.title, 180);
    const description = body.description === undefined ? existing.description : clean(body.description, 5000);
    const district = body.district === undefined ? existing.district : clean(body.district, 80);
    const location = body.location === undefined ? existing.location : clean(body.location, 180);
    const plotSize = body.plot_size === undefined ? existing.plot_size : clean(body.plot_size, 80);
    const propertyType = body.property_type === undefined ? existing.property_type : clean(body.property_type, 50);
    const price = body.price_ugx === undefined ? existing.price_ugx : Number(body.price_ugx);
    if (!title || !description || !district || !location || !plotSize || !propertyType || !Number.isSafeInteger(price) || price < 0) return fail("Invalid property details.");
    const publish = status === "approved" && body.is_published === true ? 1 : (body.status === undefined ? existing.is_published : 0);
    await env.DB.prepare("UPDATE properties SET title=?,description=?,district=?,location=?,plot_size=?,property_type=?,price_ugx=?,status=?,is_published=?,updated_at=CURRENT_TIMESTAMP WHERE id=?")
      .bind(title,description,district,location,plotSize,propertyType,price,status,publish,propertyMatch[1]).run();
    await audit(env, user, "property_updated", "property", propertyMatch[1], { status, published: !!publish });
    return json({ success: true });
  }
  if (propertyMatch && request.method === "DELETE") {
    const images = await env.DB.prepare("SELECT r2_key FROM property_images WHERE property_id=?").bind(propertyMatch[1]).all();
    const imageKeys = (images.results || []).map((image) => image.r2_key);
    if (imageKeys.length) {
      const removed = await supabaseStorage(env, "object/property-images", {
        method: "DELETE",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ prefixes: imageKeys })
      });
      if (!removed.ok) throw new Error("Supabase image deletion failed: " + removed.status);
    }
    await env.DB.prepare("DELETE FROM properties WHERE id=?").bind(propertyMatch[1]).run();
    await audit(env, user, "property_deleted", "property", propertyMatch[1]);
    return json({ success: true });
  }
  const inquiryMatch = path.match(/^\/api\/admin\/inquiries\/([^/]+)$/);
  if (inquiryMatch && request.method === "PATCH") {
    const body = await request.json().catch(() => ({}));
    if (!["new","contacted","closed"].includes(body.status)) return fail("Invalid inquiry status.");
    await env.DB.prepare("UPDATE inquiries SET status=? WHERE id=?").bind(body.status, inquiryMatch[1]).run();
    return json({ success: true });
  }
  return fail("Admin endpoint not found.", 404);
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: { "access-control-allow-methods": "GET,POST,PATCH,DELETE,OPTIONS", "access-control-allow-headers": "Content-Type,X-Setup-Key" } });
    try {
      if (url.pathname === "/api/health") return json({ ok: true, service: "LANDLINK UGANDA API" });
      if (url.pathname === "/api/setup/owner" && request.method === "POST") return await bootstrapOwner(request, env);
      if (url.pathname === "/api/auth/login" && request.method === "POST") return await login(request, env);
      if (url.pathname === "/api/auth/logout" && request.method === "POST") {
        const token = cookieValue(request, "ll_session");
        if (token) await env.DB.prepare("DELETE FROM sessions WHERE token_hash=?").bind(await sha256(token)).run();
        return json({ success: true }, 200, { "set-cookie": clearCookie });
      }
      if (url.pathname === "/api/auth/me" && request.method === "GET") {
        const user = await currentUser(request, env);
        return user ? json({ user: { id: user.id, email: user.email, full_name: user.full_name, role: user.role } }) : fail("Not signed in.", 401);
      }
      if (url.pathname === "/api/properties" && request.method === "GET") return await publicProperties(env);
      if (url.pathname === "/api/inquiries" && request.method === "POST") return await saveInquiry(request, env);
      if (url.pathname === "/api/brokers/apply" && request.method === "POST") return await applyBroker(request, env);
      if (url.pathname === "/api/broker/properties" && request.method === "POST") {
        const auth = await requireRole(request, env, ["broker"]);
        return auth.error || await brokerCreateProperty(request, env, auth.user);
      }
      if (url.pathname === "/api/broker/inquiries" && request.method === "GET") {
        const auth = await requireRole(request, env, ["broker"]);
        if (auth.error) return auth.error;
        const broker = await env.DB.prepare("SELECT id FROM brokers WHERE user_id=?").bind(auth.user.id).first();
        const rows = await env.DB.prepare("SELECT i.*,p.title AS property_title FROM inquiries i JOIN properties p ON p.id=i.property_id WHERE p.broker_id=? ORDER BY i.created_at DESC").bind(broker.id).all();
        return json({ inquiries: rows.results || [] });
      }
      if (url.pathname === "/api/broker/properties" && request.method === "GET") {
        const auth = await requireRole(request, env, ["broker"]);
        if (auth.error) return auth.error;
        const broker = await env.DB.prepare("SELECT id FROM brokers WHERE user_id=?").bind(auth.user.id).first();
        const rows = await env.DB.prepare("SELECT * FROM properties WHERE broker_id=? ORDER BY created_at DESC").bind(broker.id).all();
        return json({ properties: rows.results || [] });
      }
      if (url.pathname.startsWith("/api/admin/")) {
        const auth = await requireRole(request, env, ["owner","admin"]);
        return auth.error || await adminApi(request, env, auth.user, url);
      }
      if (url.pathname.startsWith("/media/") && request.method === "GET") {
        const imageId = url.pathname.slice("/media/".length);
        const row = await env.DB.prepare("SELECT r2_key FROM property_images WHERE id=?").bind(imageId).first();
        if (!row) return new Response("Not found", { status: 404 });
        const base = String(env.SUPABASE_URL || "").replace(/\/$/, "");
        if (!base) return fail("Image storage is not configured.", 503);
        const imageUrl = base + "/storage/v1/object/public/property-images/" + storagePath(row.r2_key);
        return Response.redirect(imageUrl, 302);
      }
      return env.ASSETS.fetch(request);
    } catch (error) {
      console.error("LANDLINK API error", error);
      return fail("The server could not complete that request.", 500);
    }
  }
};