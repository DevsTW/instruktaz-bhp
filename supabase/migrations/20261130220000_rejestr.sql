-- Rejestr osób, które zaliczyły instruktaż BHP dla gości budowy.
-- Wpisy dodaje wyłącznie funkcja „zapisz” (klucz serwisowy) po ocenieniu testu na serwerze.
-- Odczyt i usuwanie tylko przez funkcję „raport” z hasłem. Klienci (anon) nie mają dostępu do tabeli.

create table public.rejestr (
  id           bigint generated always as identity primary key,
  utworzono    timestamptz not null default now(),
  imie_nazwisko text not null check (char_length(imie_nazwisko) between 3 and 120),
  firma        text not null check (char_length(firma) between 1 and 160),
  stanowisko   text not null check (char_length(stanowisko) between 1 and 120),
  email        text not null check (char_length(email) between 5 and 160),
  jezyk        text not null check (jezyk in ('PL', 'EN')),
  wynik        smallint not null check (wynik between 0 and 100),
  max_wynik    smallint not null check (max_wynik between 1 and 100),
  numer        text not null unique,
  odpowiedzi   smallint[] not null,
  zgoda_rodo   boolean not null,
  oswiadczenie boolean not null
);

create index rejestr_utworzono_idx on public.rejestr (utworzono desc);
create index rejestr_email_idx on public.rejestr (lower(email), utworzono desc);

alter table public.rejestr enable row level security;
-- Brak polityk RLS = brak dostępu dla ról anon i authenticated.
revoke all on table public.rejestr from anon, authenticated;
