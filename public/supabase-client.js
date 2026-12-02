// LANDLINK uses Supabase directly for authentication, database access and property photos.
// The publishable key is intended for browser use; database permissions are enforced by RLS.
(() => {
  const config = {
    url: "https://cesblwecsvcvrjvqlfzg.supabase.co",
    key: "sb_publishable_Eaf5nXqpI3mq_l0BJK5pjw_qR8Ps_iq"
  };
  if (!window.supabase?.createClient) {
    console.error("Supabase client library did not load.");
    return;
  }
  window.landlink = window.supabase.createClient(config.url, config.key, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });
  window.LANDLINK_CONFIG = config;
  window.landlinkHelpers = {
    esc(value) {
      return String(value ?? "").replace(/[&<>"']/g, c => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
      }[c]));
    },
    money(value) {
      return "UGX " + Number(value || 0).toLocaleString("en-UG");
    },
    image(value) {
      return value || "https://images.unsplash.com/photo-1500382017468-9049fed747ef?auto=format&fit=crop&w=900&q=80";
    }
  };
})();