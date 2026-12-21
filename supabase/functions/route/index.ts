// Na Moto: pośrednik do OpenRouteService (klucz w sekrecie ORS_API_KEY)
import { createClient } from "jsr:@supabase/supabase-js@2";

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const out = (s: number, b: unknown) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: { user } } = await sb.auth.getUser(token);
  if (!user) return out(401, { error: "Zaloguj się" });
  const { data: p } = await sb.from("profiles").select("status").eq("id", user.id).single();
  if (p?.status !== "approved") return out(403, { error: "Konto nie jest zatwierdzone" });
  const { body } = await req.json();
  const n = body?.coordinates?.length ?? 0;
  if (n < 1 || n > 50) return out(400, { error: "Od 1 do 50 punktów" });
  const r = await fetch("https://api.heigit.org/openrouteservice/v2/directions/driving-car/geojson", {
    method: "POST",
    headers: { Authorization: Deno.env.get("ORS_API_KEY") ?? "", "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return new Response(await r.text(), { status: r.status, headers: { ...CORS, "Content-Type": "application/json" } });
});
