import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

export const SUPA = { url: SUPABASE_URL, key: SUPABASE_ANON_KEY };

export const configured = !SUPABASE_URL.includes('TWOJ-PROJEKT') && !SUPABASE_ANON_KEY.startsWith('TWOJ');

export const sb = configured
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true } })
  : null;

export async function currentUser() {
  const { data } = await sb.auth.getSession();
  return data.session?.user ?? null;
}

export async function loadProfile(uid) {
  const { data, error } = await sb.from('profiles').select('*').eq('id', uid).single();
  if (error) throw error;
  return data;
}

export async function signUp(email, password, displayName, bike) {
  const { data, error } = await sb.auth.signUp({
    email, password,
    options: { data: { display_name: displayName, bike }, emailRedirectTo: location.origin + location.pathname },
  });
  if (error) throw error;
  return data;
}

export async function signIn(email, password) {
  const { data, error } = await sb.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data;
}

export const signOut = () => sb.auth.signOut();

export async function resetPassword(email) {
  const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
  if (error) throw error;
}

// Wywołanie OpenRouteService przez Edge Function (klucz ukryty po stronie serwera)
export async function orsDirections(body) {
  const { data: { session } } = await sb.auth.getSession();
  let res;
  try {
    res = await fetch(`${SUPABASE_URL}/functions/v1/route`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${session?.access_token || SUPABASE_ANON_KEY}` },
      body: JSON.stringify({ profile: 'driving-car', body }),
    });
  } catch { throw new Error('Brak połączenia z serwerem tras'); }
  const txt = await res.text();
  let j = null;
  try { j = JSON.parse(txt); } catch { /* nie JSON */ }
  if (!res.ok) {
    const raw = j?.error?.message || (typeof j?.error === 'string' ? j.error : '') || j?.message || j?.msg || txt.slice(0, 160);
    let hint = '';
    if (res.status === 404) hint = ' – funkcja „route” nie jest wgrana w Supabase';
    else if (/disallowed|api key|apikey|Authorization/i.test(raw) && res.status !== 401) hint = ' – sprawdź sekret ORS_API_KEY w Supabase';
    else if (/Invalid JWT|JWT/i.test(raw)) hint = ' – wyłącz „Verify JWT” w ustawieniach funkcji route';
    else if (/zatwierdzone/.test(raw)) hint = ' – uruchom w Supabase SQL z uprawnieniami dla service_role';
    throw new Error(`${raw || 'Błąd serwera tras'} (${res.status})${hint}`);
  }
  return j;
}

// Krótki link (maps.app.goo.gl, mapy.com/s/…) → pełny; przeglądarka sama nie może go rozwinąć
export async function expandLink(link) {
  const { data: { session } } = await sb.auth.getSession();
  let res;
  try {
    res = await fetch(`${SUPABASE_URL}/functions/v1/route`, { method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${session?.access_token || SUPABASE_ANON_KEY}` },
      body: JSON.stringify({ link }) });
  } catch { throw new Error('Brak połączenia z serwerem'); }
  const j = await res.json().catch(() => null);
  if (j?.url) return j.url;
  if (/punkt/i.test(j?.error || '') || res.status >= 500) throw new Error('Krótkie linki jeszcze nie działają: admin musi wgrać nową wersję funkcji „route” w Supabase');
  throw new Error(j?.error || 'Nie udało się otworzyć tego linku');
}

// ---------- Trasy ----------
export async function saveRoute(r) {
  const { data, error } = await sb.from('routes').insert(r).select().single();
  if (error) throw error;
  return data;
}
export async function myRoutes(uid) {
  const { data, error } = await sb.from('routes').select('id,name,kind,distance_m,duration_s,winkle,is_public,created_at')
    .eq('owner', uid).order('created_at', { ascending: false });
  if (error) throw error;
  return data;
}
export async function getRoute(id) {
  const { data, error } = await sb.from('routes').select('*').eq('id', id).single();
  if (error) throw error;
  return data;
}
export async function deleteRoute(id) {
  const { error } = await sb.from('routes').delete().eq('id', id);
  if (error) throw error;
}

// ---------- Przejazdy ----------
export async function createRide(ride) {
  const { data, error } = await sb.from('rides').insert(ride).select().single();
  if (error) throw error;
  return data;
}
export async function listRides() {
  const since = new Date(Date.now() - 12 * 3600e3).toISOString();
  const { data, error } = await sb.from('rides')
    .select('*, organizer_profile:profiles!rides_organizer_fkey(display_name,avatar), route:routes(distance_m,duration_s,winkle,kind), ride_participants(user_id)')
    .gte('depart_at', since).order('depart_at');
  if (error) throw error;
  return data;
}
export async function pastRides(uid) {
  const before = new Date(Date.now() - 12 * 3600e3).toISOString();
  const { data: mine, error: e0 } = await sb.from('ride_participants').select('ride_id').eq('user_id', uid);
  if (e0) throw e0;
  if (!mine.length) return [];
  const { data, error } = await sb.from('rides')
    .select('*, organizer_profile:profiles!rides_organizer_fkey(display_name,avatar), route:routes(distance_m,duration_s,winkle,kind), ride_participants(user_id)')
    .in('id', mine.map((r) => r.ride_id)).lt('depart_at', before).order('depart_at', { ascending: false }).limit(60);
  if (error) throw error;
  return data;
}
export async function getRide(id) {
  const { data, error } = await sb.from('rides')
    .select('*, organizer_profile:profiles!rides_organizer_fkey(display_name), route:routes(*), ride_participants(user_id, joined_at, confirmed_at, profile:profiles(display_name,bike,avatar,intercom,intercom_model,settings))')
    .eq('id', id).single();
  if (error) throw error;
  return data;
}
export async function joinRide(rideId, uid) {
  const { error } = await sb.from('ride_participants').insert({ ride_id: rideId, user_id: uid });
  if (error) throw error;
}
export async function confirmRide(rideId, uid, yes = true) {
  const { error } = await sb.from('ride_participants').update({ confirmed_at: yes ? new Date().toISOString() : null }).eq('ride_id', rideId).eq('user_id', uid);
  if (error) throw error;
}
export async function leaveRide(rideId, uid) {
  const { error } = await sb.from('ride_participants').delete().eq('ride_id', rideId).eq('user_id', uid);
  if (error) throw error;
}
export async function deleteRide(id) {
  const { error } = await sb.from('rides').delete().eq('id', id);
  if (error) throw error;
}

// Kształty tras do miniatur (pobierane raz i trzymane w pamięci)
const shapes = new Map();
export async function routeShapes(ids) {
  const need = [...new Set(ids)].filter((i) => i && !shapes.has(i));
  if (need.length) {
    const { data, error } = await sb.from('routes').select('id, geometry').in('id', need);
    if (error) throw error;
    data.forEach((r) => shapes.set(r.id, r.geometry));
  }
  return shapes;
}

// ---------- Garaż ----------
export async function myVehicles(uid) {
  const { data, error } = await sb.from('vehicles').select('*').eq('owner', uid).order('created_at');
  if (error) throw error;
  return data;
}
export async function addVehicle(v) {
  const { data, error } = await sb.from('vehicles').insert(v).select().single();
  if (error) throw error;
  return data;
}
export async function saveVehicle(id, patch) {
  const { data, error } = await sb.from('vehicles').update(patch).eq('id', id).select('id');
  if (error) throw error;
  if (!data?.length) throw new Error('Nie zapisałem zmian. Odśwież garaż i spróbuj ponownie.');
}
export async function deleteVehicle(id) {
  const { error } = await sb.from('vehicles').delete().eq('id', id);
  if (error) throw error;
}

// ---------- Zaproszenia ----------
export async function joinByCode(code) {
  const { data, error } = await sb.rpc('join_by_code', { code });
  if (error) throw error;
  return data;
}
export async function inviteUsers(rideId, userIds, uid) {
  if (!userIds.length) return;
  const { error } = await sb.from('ride_invites').upsert(userIds.map((u) => ({ ride_id: rideId, user_id: u, invited_by: uid })), { onConflict: 'ride_id,user_id', ignoreDuplicates: true });
  if (error) throw error;
}
export async function rideInvites(rideId) {
  const { data, error } = await sb.from('ride_invites').select('user_id').eq('ride_id', rideId);
  if (error) throw error;
  return data.map((x) => x.user_id);
}
export async function myInvites(uid) {
  const { data, error } = await sb.from('ride_invites')
    .select('ride_id, created_at, invited_by, inviter:profiles!ride_invites_invited_by_fkey(display_name,avatar), ride:rides(id,title,depart_at,meet_name,organizer)')
    .eq('user_id', uid).neq('invited_by', uid).order('created_at', { ascending: false }).limit(30);
  if (error) throw error;
  return data;
}
export async function approvedUsers() {
  const { data, error } = await sb.from('profiles').select('id, display_name, bike, avatar').eq('status', 'approved').order('display_name');
  if (error) throw error;
  return data;
}
export async function updateRide(id, fields) {
  const { error } = await sb.from('rides').update(fields).eq('id', id);
  if (error) throw error;
}

// ---------- Propozycje zmian trasy ----------
export async function proposeRoute(rideId, route, note) {
  const { data, error } = await sb.from('route_proposals').insert({ ride_id: rideId, route, note }).select().single();
  if (error) throw error;
  return data;
}
export async function listProposals(rideId) {
  const { data, error } = await sb.from('route_proposals')
    .select('id, ride_id, author, note, route, status, created_at, decided_at, profile:profiles!route_proposals_author_fkey(display_name,avatar)')
    .eq('ride_id', rideId).order('created_at', { ascending: false }).limit(30);
  if (error) throw error;
  return data;
}
export async function pendingProposals(rideIds) {
  if (!rideIds.length) return [];
  const { data, error } = await sb.from('route_proposals')
    .select('id, ride_id, author, note, created_at, profile:profiles!route_proposals_author_fkey(display_name,avatar)')
    .in('ride_id', rideIds).eq('status', 'pending').order('created_at', { ascending: false }).limit(30);
  if (error) throw error;
  return data;
}
export async function acceptProposal(id) {
  const { data, error } = await sb.rpc('accept_proposal', { pid: id });
  if (error) throw error;
  return data;
}
export async function rejectProposal(id, reason) {
  const { error } = await sb.rpc('reject_proposal', { pid: id, reason: reason || null });
  if (error) throw error;
}
export async function withdrawProposal(id) {
  const { error } = await sb.from('route_proposals').delete().eq('id', id);
  if (error) throw error;
}

// ---------- Dzwonek ----------
export async function myRidesFull(uid) {
  let { data: mine, error } = await sb.from('ride_participants').select('ride_id, confirmed_at').eq('user_id', uid);
  if (error) { ({ data: mine, error } = await sb.from('ride_participants').select('ride_id').eq('user_id', uid)); if (error) throw error; }
  const ids = mine.map((r) => r.ride_id);
  if (!ids.length) return [];
  const { data, error: e2 } = await sb.from('rides').select('id, title, depart_at, organizer, created_at, meet_name').in('id', ids);
  if (e2) throw e2;
  const conf = Object.fromEntries(mine.map((m) => [m.ride_id, m.confirmed_at === undefined ? undefined : (m.confirmed_at || null)]));
  return data.map((r) => ({ ...r, confirmed_at: conf[r.id] }));
}
export async function recentMessages(rideIds) {
  if (!rideIds.length) return [];
  const { data, error } = await sb.from('messages')
    .select('id, body, created_at, user_id, ride_id, profile:profiles(display_name,avatar)')
    .in('ride_id', rideIds).order('created_at', { ascending: false }).limit(80);
  if (error) throw error;
  return data;
}
export async function recentJoins(rideIds) {
  if (!rideIds.length) return [];
  const { data, error } = await sb.from('ride_participants')
    .select('ride_id, user_id, joined_at, profile:profiles(display_name,avatar)')
    .in('ride_id', rideIds).order('joined_at', { ascending: false }).limit(50);
  if (error) throw error;
  return data;
}

// ---------- Chat ----------
export async function loadMessages(rideId) {
  const { data, error } = await sb.from('messages')
    .select('id, body, created_at, user_id, profile:profiles(display_name,avatar)')
    .eq('ride_id', rideId).order('created_at').limit(500);
  if (error) throw error;
  return data;
}
export async function sendMessage(rideId, uid, body) {
  const { error } = await sb.from('messages').insert({ ride_id: rideId, user_id: uid, body });
  if (error) throw error;
}
export function subscribeMessages(rideId, onInsert) {
  const ch = sb.channel('chat-' + rideId)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `ride_id=eq.${rideId}` },
      (p) => onInsert(p.new))
    .subscribe();
  return () => sb.removeChannel(ch);
}

// ---------- Admin ----------
export async function listUsers() {
  const { data, error } = await sb.from('profiles').select('*').order('created_at', { ascending: false });
  if (error) throw error;
  return data;
}
export async function setUserStatus(id, status) {
  const { error } = await sb.rpc('set_user_status', { target: id, new_status: status });
  if (error) throw error;
}
export async function setUserAdmin(id, makeAdmin) {
  const { error } = await sb.rpc('set_user_admin', { target: id, make_admin: makeAdmin });
  if (error) throw error;
}
export async function updateProfile(id, fields) {
  const { error } = await sb.from('profiles').update(fields).eq('id', id);
  if (error) throw error;
}
