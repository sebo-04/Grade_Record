import { createClient } from "@supabase/supabase-js";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  console.warn(
    "تنبيه: متغيرات VITE_SUPABASE_URL أو VITE_SUPABASE_ANON_KEY غير معرّفة بعد."
  );
}

export const supabase = createClient(supabaseUrl || "", supabaseAnonKey || "");

export const DASHBOARD_STATE_TABLE = "quran_schools_state";
export const DASHBOARD_STATE_ROW_ID = "main_dashboard";