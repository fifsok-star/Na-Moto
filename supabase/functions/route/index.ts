// Supabase Edge Function: bezpieczny pośrednik do OpenRouteService.
// Klucz ORS jest sekretem w Supabase (ORS_API_KEY) – nigdy nie trafia do repozytorium ani przeglądarki.
// Z funkcji mogą korzystać tylko zalogowani i zatwierdzeni użytkownicy.
//
// Wdrożenie:
//   supabase secrets set ORS_API_KEY=twój_klucz
//   supabase functions deploy route

import { createClient } from "jsr:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const PROFILES = new Set(["driving-car"]);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json(405, { error: "Tylko POST" });

  const auth = req.headers.get("Authorization") ?? "";
  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_ANON_KEY")!,
    { global: { headers: { Authorization: auth } } },
  );

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return json(401, { error: "Zaloguj się" });

  const { data: profile } = await supabase.from("profiles").select("status").eq("id", user.id).single();
  if (profile?.status !== "approved") return json(403, { error: "Konto nie jest zatwierdzone" });

  const key = Deno.env.get("ORS_API_KEY");
  if (!key) return json(500, { error: "Brak sekretu ORS_API_KEY w Supabase" });

  let payload: { profile?: string; body?: Record<string, unknown> };
  try { payload = await req.json(); } catch { return json(400, { error: "Zły JSON" }); }

  const profileName = payload.profile ?? "driving-car";
  if (!PROFILES.has(profileName)) return json(400, { error: "Nieobsługiwany profil" });
  const body = payload.body ?? {};
  const coords = body.coordinates as unknown[] | undefined;
  if (!Array.isArray(coords) || coords.length < 1 || coords.length > 50) {
    return json(400, { error: "Od 1 do 50 punktów" });
  }

  const res = await fetch(`https://api.openrouteservice.org/v2/directions/${profileName}/geojson`, {
    method: "POST",
    headers: { "Authorization": key, "Content-Type": "application/json", "Accept": "application/geo+json" },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  return new Response(text, { status: res.status, headers: { ...CORS, "Content-Type": "application/json" } });
});
