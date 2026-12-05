/* =========================================================
   ACCEEP Group – Configuration
   Renseigner l'URL du projet Supabase et sa clé publique « anon »
   (Supabase > Project Settings > API). Tant que ces valeurs sont
   vides, les formulaires proposent l'envoi par e-mail.
   La clé « anon » est publique par conception : la sécurité repose
   sur les règles RLS de supabase/schema.sql (insertion seule).
   ========================================================= */
window.ACCEEP_CONFIG = {
  supabaseUrl: "https://avwlouwnhrhdaflvxkls.supabase.co",
  supabaseAnonKey: "sb_publishable_2C-I2UvqSLo-56Ng33W5kw_Tx9NTJE-",
  table: "demandes",
  // Moyens de connexion : passer à true une fois le fournisseur activé dans
  // Supabase > Authentication > Sign In / Providers.
  auth: {
    google: true,    // nécessite un identifiant OAuth Google Cloud
    apple: false,    // nécessite un compte Apple Developer
    phone: false     // nécessite un fournisseur SMS (Twilio, MessageBird, Vonage…)
  }
};
