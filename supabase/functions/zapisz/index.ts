// Funkcja „zapisz”: przyjmuje dane gościa i jego odpowiedzi z testu, sama liczy wynik,
// zapisuje wpis w rejestrze i zwraca numer potwierdzenia. Wyniku nie da się podać z zewnątrz.
import { corsHeaders, db, json, ORIGINS, sha256hex } from '../_shared/wspolne.ts';

// Ten sam skrót kodu dostępu co w index.html (kod jest w zaproszeniu, w kodzie strony jest tylko skrót).
const ACCESS_HASH = '9dd0bc27084300bb3fa07844ceb087b5f9d6239e9f554dd86b4b559ca86bc27e';
// Klucz odpowiedzi: numer poprawnej odpowiedzi w kolejności z danych aplikacji (QUESTIONS w index.html)
// i próg zaliczenia. Zmieniając pytania w aplikacji, zmień też ten klucz.
// Test z karty odpowiedzi BHP: 5 pytań, zaliczenie od 4 poprawnych.
const TESTS: Record<number, { key: number[]; pass: number }> = {
  5: { key: [0, 0, 0, 0, 0], pass: 4 },
};
const OPTIONS = 3;

const normCode = (v: unknown) => String(v ?? '').trim().toUpperCase().replace(/\s+/g, '');
const clean = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').trim();
const ABC = 'ABCDEFGHJKLMNPRSTUVWXYZ23456789';

function newNumber(now: Date): string {
  const day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Warsaw', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  const r = new Uint32Array(6);
  crypto.getRandomValues(r);
  return `BHP-${day.replace(/-/g, '')}-${[...r].map((n) => ABC[n % ABC.length]).join('')}`;
}

Deno.serve(async (req) => {
  const origin = req.headers.get('origin') ?? '';
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(origin) });
  if (req.method !== 'POST') return json({ error: 'metoda' }, 405, origin);
  if (!ORIGINS.includes(origin)) return json({ error: 'zrodlo' }, 403, origin);

  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return json({ error: 'dane' }, 400, origin); }

  if (await sha256hex(normCode(b.kod)) !== ACCESS_HASH) return json({ error: 'kod' }, 403, origin);

  const o = (b.osoba ?? {}) as Record<string, unknown>;
  const p = { name: clean(o.name), company: clean(o.company), role: clean(o.role), email: clean(o.email).toLowerCase() };
  const lang = String(b.lang ?? '').toUpperCase();
  const bad: string[] = [];
  if (p.name.length < 3 || p.name.length > 120) bad.push('name');
  if (!p.company || p.company.length > 160) bad.push('company');
  if (!p.role || p.role.length > 120) bad.push('role');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(p.email) || p.email.length > 160) bad.push('email');
  if (o.rodo !== true) bad.push('rodo');
  if (b.oswiadczenie !== true) bad.push('oswiadczenie');
  if (!['PL', 'EN'].includes(lang)) bad.push('lang');
  const ans = b.odpowiedzi;
  const test = Array.isArray(ans) ? TESTS[ans.length] : undefined;
  if (!test || !(ans as unknown[]).every((v) => Number.isInteger(v) && (v as number) >= 0 && (v as number) < OPTIONS)) bad.push('odpowiedzi');
  if (bad.length) return json({ error: 'dane', pola: bad }, 400, origin);

  const answers = ans as number[];
  const { key, pass } = test!;
  const score = answers.filter((v, i) => v === key[i]).length;
  if (score < pass) return json({ error: 'niezaliczony', wynik: score, max: key.length }, 422, origin);

  const sb = db();
  // Ograniczenie: najwyżej 3 zapisy z tego samego adresu e-mail w ciągu 10 minut.
  const since = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  const { count, error: cErr } = await sb.from('rejestr').select('id', { count: 'exact', head: true }).eq('email', p.email).gte('utworzono', since);
  if (cErr) return json({ error: 'serwer' }, 500, origin);
  if ((count ?? 0) >= 3) return json({ error: 'limit' }, 429, origin);

  for (let attempt = 0; attempt < 3; attempt++) {
    const now = new Date();
    const row = {
      utworzono: now.toISOString(), imie_nazwisko: p.name, firma: p.company, stanowisko: p.role, email: p.email,
      jezyk: lang, wynik: score, max_wynik: key.length, numer: newNumber(now), odpowiedzi: answers,
      zgoda_rodo: true, oswiadczenie: true,
    };
    const { error } = await sb.from('rejestr').insert(row);
    if (!error) return json({ numer: row.numer, utworzono: row.utworzono, wynik: score, max: key.length }, 201, origin);
    if (error.code !== '23505') return json({ error: 'serwer' }, 500, origin); // 23505 = numer już istnieje, losujemy ponownie
  }
  return json({ error: 'serwer' }, 500, origin);
});
