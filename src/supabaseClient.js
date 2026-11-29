import { createClient } from "@supabase/supabase-js";

const FALLBACK_SUPABASE_URL = "https://obkevtefjaawfbetmeog.supabase.co";
const FALLBACK_SUPABASE_ANON_KEY = "sb_publishable_RlLS-WVUL4v1T5XUOLwNKQ_t0uTmKXA";

const envUrl = (import.meta.env.VITE_SUPABASE_URL || "").trim();
const envAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || "").trim();

const supabaseUrl = envUrl.startsWith("http") ? envUrl : FALLBACK_SUPABASE_URL;
const supabaseAnonKey = envAnonKey || FALLBACK_SUPABASE_ANON_KEY;

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

export const DASHBOARD_STATE_TABLE = "quran_schools_state";
export const DASHBOARD_STATE_ROW_ID = "main_dashboard";