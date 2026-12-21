// Uzupełnij po założeniu projektu w Supabase (Project Settings → API).
// Te dwie wartości SĄ publiczne z założenia – mogą być w publicznym repo.
// Dane chroni Row Level Security w bazie, a klucz OpenRouteService leży w sekretach Supabase.
// NIGDY nie wklejaj tu klucza "service_role"!
export const SUPABASE_URL = 'https://tiprylxqumfkgivnhxmo.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_k0IgPh3oe3K-F7j27qjMLA_efi5lqC3';

// Domyślny środek mapy (Polska), zanim użytkownik udostępni lokalizację
export const DEFAULT_CENTER = [52.07, 19.48];
export const DEFAULT_ZOOM = 6;
