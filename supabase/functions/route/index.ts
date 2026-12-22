// Na Moto: pośrednik do OpenRouteService (klucz w sekrecie ORS_API_KEY)
import { createClient } from "jsr:@supabase/supabase-js@2";

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const out = (s: number, b: unknown) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });

// Rozwija krótki link do mapy. Każdy krok tylko na zaufane adresy map.
const MAPS = /^(maps\.app\.goo\.gl|goo\.gl|([a-z0-9-]+\.)*google\.(com?\.)?[a-z]{2,3}|([a-z0-9-]+\.)*mapy\.(com|cz))$/;
async function expand(link: string) {
  try {
    let u = new URL(link);
    for (let i = 0; i < 6; i++) {
      if (u.protocol === "http:") u.protocol = "https:";
      if (u.protocol !== "https:" || u.port || !MAPS.test(u.hostname)) return out(400, { error: "To nie jest link do mapy" });
      if (u.hostname.startsWith("consent.") || /\/maps\/(dir|place|search)\//.test(u.pathname) || u.searchParams.has("rc") || u.searchParams.has("daddr")) return out(200, { url: u.href });
      const r = await fetch(u, { redirect: "manual", signal: AbortSignal.timeout(8000) });
      const loc = r.headers.get("location");
      if (loc) { await r.body?.cancel(); u = new URL(loc, u); continue; }
      const t = u.hostname.includes("mapy") ? (await r.text()).match(/https:\/\/(?:[a-z]+\.)?mapy\.(?:com|cz)\/[^"'<>\s\\]*rc=[^"'<>\s\\]+/) : null;
      return out(200, { url: t ? t[0].replaceAll("&amp;", "&") : u.href });
    }
  } catch { /* niżej */ }
  return out(400, { error: "Nie udało się otworzyć tego linku" });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: { user } } = await sb.auth.getUser(token);
  if (!user) return out(401, { error: "Zaloguj się" });
  const { data: p } = await sb.from("profiles").select("status").eq("id", user.id).single();
  if (p?.status !== "approved") return out(403, { error: "Konto nie jest zatwierdzone" });
  const { body, link } = await req.json();
  if (link) return await expand(String(link));
  const n = body?.coordinates?.length ?? 0;
  if (n < 1 || n > 50) return out(400, { error: "Od 1 do 50 punktów" });
  const r = await fetch("https://api.heigit.org/openrouteservice/v2/directions/driving-car/geojson", {
    method: "POST",
    headers: { Authorization: Deno.env.get("ORS_API_KEY") ?? "", "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return new Response(await r.text(), { status: r.status, headers: { ...CORS, "Content-Type": "application/json" } });
});
