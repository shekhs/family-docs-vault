// Shared Supabase client for Family Document Vault (Private Auth + Private Storage)
window.VaultBackend = (() => {
  const cfg = window.VAULT_CONFIG || {};
  const url = (cfg.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const anonKey = (cfg.SUPABASE_ANON_KEY || "").trim();
  const bucket = (cfg.STORAGE_BUCKET || "family-docs").trim();

  let client = null;
  function getClient() {
    if (!url || !anonKey || !window.supabase || !window.supabase.createClient) return null;
    if (!client) {
      client = window.supabase.createClient(url, anonKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true
        }
      });
    }
    return client;
  }

  return {
    url,
    anonKey,
    bucket,
    isConfigured: Boolean(url && anonKey),
    getClient
  };
})();
