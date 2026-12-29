/* FMU Quiz — Supabase config.
   Login/sync stays OFF until both values below are filled.
   The anon (publishable) key is safe to put here ONLY because the
   database uses Row Level Security: every student can read/write
   only their own row. NEVER put the service_role key here. */
window.FMU_SUPABASE = {
  url: "https://okoompfuylwtufzjtotq.supabase.co",      /* e.g. https://abcdefgh.supabase.co */
  anonKey: "sb_publishable_Pin_PIcsCbJbUT5k2GePrA_pbPDEtF_"   /* Project Settings -> API -> anon public key */
};
