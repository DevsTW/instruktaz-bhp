// Funkcja „raport”: po podaniu hasła zwraca wpisy z rejestru albo usuwa jeden wpis (np. testowy).
// Hasło nie jest zapisane w kodzie – serwer zna tylko jego skrót (sekret RAPORT_HASLO_SHA256).
import { corsHeaders, db, json, ORIGINS, sha256hex, sleep } from '../_shared/wspolne.ts';

Deno.serve(async (req) => {
  const origin = req.headers.get('origin') ?? '';
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(origin) });
  if (req.method !== 'POST') return json({ error: 'metoda' }, 405, origin);
  if (!ORIGINS.includes(origin)) return json({ error: 'zrodlo' }, 403, origin);

  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return json({ error: 'dane' }, 400, origin); }

  const expected = Deno.env.get('RAPORT_HASLO_SHA256') ?? '';
  const given = await sha256hex(String(b.haslo ?? '').trim().toUpperCase());
  if (!expected || given !== expected) { await sleep(1000); return json({ error: 'haslo' }, 401, origin); }

  const sb = db();
  if (b.akcja === 'usun') {
    const id = Number(b.id);
    if (!Number.isInteger(id) || id <= 0) return json({ error: 'dane' }, 400, origin);
    const { error, count } = await sb.from('rejestr').delete({ count: 'exact' }).eq('id', id);
    if (error) return json({ error: 'serwer' }, 500, origin);
    return json({ usunieto: count ?? 0 }, 200, origin);
  }

  const { data, error } = await sb.from('rejestr')
    .select('id, utworzono, imie_nazwisko, firma, stanowisko, email, jezyk, wynik, max_wynik, numer')
    .order('utworzono', { ascending: false })
    .limit(5000);
  if (error) return json({ error: 'serwer' }, 500, origin);
  return json({ wpisy: data }, 200, origin);
});
