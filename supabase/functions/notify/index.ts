// Na Moto: powiadomienia push (wywołuje ją sama baza). Klucze VAPID tworzy przy pierwszym uruchomieniu.
import { createClient } from "jsr:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
const out = (b: unknown) => new Response(JSON.stringify(b), { headers: { ...CORS, "Content-Type": "application/json" } });
const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const APP = "https://fifsok-star.github.io/Na-Moto/";

async function vapid() {
  const { data } = await sb.from("app_secrets").select("value").eq("name", "vapid").maybeSingle();
  if (data) return data.value;
  await sb.from("app_secrets").insert({ name: "vapid", value: webpush.generateVAPIDKeys() });
  const { data: d } = await sb.from("app_secrets").select("value").eq("name", "vapid").single();
  return d!.value;
}

const name = async (id: string) => (await sb.from("profiles").select("display_name").eq("id", id).single()).data?.display_name ?? "Ktoś";
const members = async (ride: string) => ((await sb.from("ride_participants").select("user_id").eq("ride_id", ride)).data ?? []).map((r) => r.user_id);

async function build(table: string, id: string) {
  if (table === "messages") {
    const { data: m } = await sb.from("messages").select("body, user_id, ride_id, rides(title)").eq("id", id).single();
    if (!m) return null;
    const to = (await members(m.ride_id)).filter((u) => u !== m.user_id);
    return { kind: "chat", to, title: `💬 ${(m as any).rides?.title ?? "Przejazd"}`, body: `${await name(m.user_id)}: ${m.body.slice(0, 140)}`, url: `#ride=${m.ride_id}&tab=chat`, tag: `chat-${m.ride_id}` };
  }
  if (table === "rides") {
    const { data: r } = await sb.from("rides").select("*").eq("id", id).single();
    if (!r) return null;
    const to = ((await sb.from("profiles").select("id").eq("status", "approved")).data ?? []).map((p) => p.id).filter((u) => u !== r.organizer);
    const when = new Date(r.depart_at).toLocaleString("pl-PL", { timeZone: "Europe/Warsaw", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
    return { kind: "rides", to, title: `🏍️ Nowy przejazd: ${r.title}`, body: `${await name(r.organizer)} zaprasza · ${when} · ${r.meet_name}`, url: `#ride=${r.id}`, tag: `ride-${r.id}` };
  }
  if (table === "ride_participants") {
    const [ride, user] = id.split(":");
    const { data: r } = await sb.from("rides").select("title, organizer").eq("id", ride).single();
    if (!r || r.organizer === user) return null;
    const to = (await members(ride)).filter((u) => u !== user);
    return { kind: "joins", to, title: `👥 ${r.title}`, body: `${await name(user)} dołącza do przejazdu`, url: `#ride=${ride}`, tag: `ride-${ride}` };
  }
  if (table === "ride_invites") {
    const [ride, user] = id.split(":");
    const { data: i } = await sb.from("ride_invites").select("invited_by").eq("ride_id", ride).eq("user_id", user).single();
    if (!i || i.invited_by === user) return null;
    const { data: r } = await sb.from("rides").select("title, meet_name").eq("id", ride).single();
    if (!r) return null;
    return { kind: "invites", to: [user], title: `📨 Zaproszenie: ${r.title}`, body: `${await name(i.invited_by)} zaprasza Cię na przejazd · ${r.meet_name}`, url: `#ride=${ride}`, tag: `ride-${ride}` };
  }
  if (table === "reminder") {
    const { data: r } = await sb.from("rides").select("id, title, depart_at, meet_name, reminder_sent_at").eq("id", id).single();
    // tylko prawdziwe przypomnienie z harmonogramu (≤ 25 h przed wyjazdem)
    if (!r || !r.reminder_sent_at || new Date(r.depart_at).getTime() - Date.now() > 25 * 3600e3) return null;
    const when = new Date(r.depart_at).toLocaleString("pl-PL", { timeZone: "Europe/Warsaw", weekday: "long", hour: "2-digit", minute: "2-digit" });
    return { kind: "reminders", to: await members(id), title: `⏰ ${r.title} – ${when}`, body: `Zbiórka: ${r.meet_name}. Potwierdź w aplikacji, czy na pewno jedziesz 👉`, url: `#ride=${id}&confirm=1`, tag: `ride-${id}` };
  }
  if (table === "crew_messages") {
    const { data: m } = await sb.from("crew_messages").select("body, user_id, crew_id, crews(name)").eq("id", id).maybeSingle();
    if (!m) return null;
    const to = ((await sb.from("crew_members").select("user_id").eq("crew_id", m.crew_id).not("joined_at", "is", null)).data ?? []).map((x) => x.user_id).filter((u) => u !== m.user_id);
    return { kind: "chat", to, title: `💬 ${(m as any).crews?.name ?? "Moja ekipa"}`, body: `${await name(m.user_id)}: ${m.body.slice(0, 140)}`, url: `#crew=${m.crew_id}&tab=chat`, tag: `crew-${m.crew_id}` };
  }
  if (table === "crew_members") {
    const [crew, user] = id.split(":");
    const { data: m } = await sb.from("crew_members").select("invited_by, joined_at, crews(name)").eq("crew_id", crew).eq("user_id", user).maybeSingle();
    if (!m || m.joined_at || !m.invited_by) return null;
    return { kind: "invites", to: [user], title: `👋 ${await name(m.invited_by)} zaprasza Cię do ekipy`, body: `„${(m as any).crews?.name ?? "Moja ekipa"}”. Stuknij, żeby dołączyć.`, url: `#crew=${crew}`, tag: `crewinv-${crew}` };
  }
  if (table === "sos") {
    const { data: s } = await sb.from("sos").select("user_id, kind, note, created_at, resolved_at").eq("id", id).maybeSingle();
    if (!s || s.resolved_at || Date.now() - new Date(s.created_at).getTime() > 600e3) return null;
    const what: Record<string, string> = { breakdown: "awaria", crash: "wypadek", fuel: "brak paliwa", tire: "kapeć", other: "potrzebna pomoc" };
    const to = ((await sb.from("profiles").select("id").eq("status", "approved")).data ?? []).map((p) => p.id).filter((u) => u !== s.user_id);
    return { kind: "sos", to, title: `🆘 ${await name(s.user_id)}: ${what[s.kind]}`, body: `${s.note ? s.note.slice(0, 120) + ". " : ""}Stuknij, żeby zobaczyć na mapie i pomóc.`, url: "#sos", tag: `sos-${id}` };
  }
  if (table === "sos_help") {
    const [sos, user] = id.split(":");
    const { data: h } = await sb.from("sos_helpers").select("dist_m").eq("sos_id", sos).eq("user_id", user).maybeSingle();
    const { data: s } = await sb.from("sos").select("user_id, resolved_at").eq("id", sos).maybeSingle();
    if (!h || !s || s.resolved_at) return null;
    return { kind: "sos", to: [s.user_id], title: `🤝 ${await name(user)} jedzie z pomocą`, body: h.dist_m ? `Ma do Ciebie ok. ${Math.max(1, Math.round(h.dist_m / 1000))} km w linii prostej.` : "Jest w drodze do Ciebie.", url: "#sos", tag: `soshelp-${id}` };
  }
  if (table === "sos_done") {
    const { data: s } = await sb.from("sos").select("user_id, resolved_at").eq("id", id).maybeSingle();
    if (!s?.resolved_at) return null;
    const to = ((await sb.from("sos_helpers").select("user_id").eq("sos_id", id)).data ?? []).map((h) => h.user_id);
    return { kind: "sos", to, title: `✅ ${await name(s.user_id)}: SOS odwołane`, body: "Pomoc nie jest już potrzebna. Dzięki!", url: "#", tag: `sos-${id}` };
  }
  if (table === "profiles") {
    const to = ((await sb.from("profiles").select("id").eq("is_admin", true).eq("status", "approved")).data ?? []).map((p) => p.id);
    return { kind: "admin", to, title: "🛡️ Nowe konto do zatwierdzenia", body: `${await name(id)} czeka na akceptację`, url: "#admin", tag: "admin" };
  }
  if (table === "approved") {
    const { data: p } = await sb.from("profiles").select("status").eq("id", id).single();
    if (p?.status !== "approved") return null;
    return { kind: "account", to: [id], title: "✅ Konto zatwierdzone", body: "Witaj w Na Moto! Możesz już planować trasy i dołączać do przejazdów.", url: "#", tag: "account" };
  }
  return null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const keys = await vapid();
  if (req.method === "GET") return out({ publicKey: keys.publicKey });
  const { table, id } = await req.json();
  if (typeof table !== "string" || typeof id !== "string" || id.length > 80) return out({ error: "brak danych" });
  // najpierw sprawdź, czy zdarzenie naprawdę istnieje – fałszywe wywołania niczego nie blokują
  const ev = await build(table, id);
  if (!ev || !ev.to.length) return out({ sent: 0 });
  // każde zdarzenie wysyłamy tylko raz
  const { error: dup } = await sb.from("push_log").insert({ key: `${table}:${id}` });
  if (dup) return out({ skipped: true });
  const { data: profs } = await sb.from("profiles").select("id, settings").in("id", ev.to);
  const users = (profs ?? []).filter((p) => p.settings?.notify?.[ev.kind] !== false).map((p) => p.id);
  const { data: subs } = await sb.from("push_subscriptions").select("*").in("user_id", users);
  webpush.setVapidDetails(APP, keys.publicKey, keys.privateKey);
  const payload = JSON.stringify({ title: ev.title, body: ev.body, url: APP + ev.url, tag: ev.tag });
  await Promise.all((subs ?? []).map(async (s) => {
    try { await webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys }, payload, ev.kind === "sos" ? { TTL: 7200, urgency: "high" } : { TTL: 86400 }); }
    catch (e) { if ([404, 410].includes((e as any).statusCode)) await sb.from("push_subscriptions").delete().eq("endpoint", s.endpoint); }
  }));
  return out({ sent: subs?.length ?? 0 });
});
