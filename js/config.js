// Uzupełnij po założeniu projektu w Supabase (Project Settings → API).
// Te dwie wartości SĄ publiczne z założenia – mogą być w publicznym repo.
// Dane chroni Row Level Security w bazie, a klucz OpenRouteService leży w sekretach Supabase.
// NIGDY nie wklejaj tu klucza "service_role"!
export const SUPABASE_URL = 'https://TWOJ-PROJEKT.supabase.co';
export const SUPABASE_ANON_KEY = 'TWOJ_ANON_KEY';

// Domyślny środek mapy (Polska), zanim użytkownik udostępni lokalizację
export const DEFAULT_CENTER = [52.07, 19.48];
export const DEFAULT_ZOOM = 6;
