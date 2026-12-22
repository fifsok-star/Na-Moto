# 🏍️ Na Moto

Aplikacja PWA dla paczki znajomych: planowanie **krętych tras motocyklowych** (w stylu Calimoto) i **wspólne przejazdy** z czatem.

![logo](icons/icon-192.png)

## Co potrafi

- **Trasa do celu**: start, przystanki i cel. Do wyboru styl *Najszybciej*, *Kręto* albo *Bardzo kręto*. Aplikacja liczy kilka wariantów z objazdami i ocenia każdy pod kątem krętości (1–5 „winkli”), udziału szybkich dróg, szutrów i jazdy przez miasto.
- **Przejażdżka z domu**: pętla na zadany **dystans**, **czas** albo w **promieniu** X km, opcjonalnie w wybranym kierunku.
- **Ciekawe po drodze**: punkty widokowe, zamki, zabytki, przyroda, muzea, kawa i stacje paliw wzdłuż trasy. Jednym kliknięciem dodajesz miejsce do trasy, a ona się przelicza.
- **Eksport**: Google Maps (do 9 punktów pośrednich), Mapy.com (do 15), plik **GPX** (Calimoto, OsmAnd, Garmin, TomTom…). Punkty pośrednie są dobierane tak, żeby nawigacja poprowadziła tą samą krętą drogą.
- **Wspólne przejazdy**: trasa publiczna z miejscem zbiórki i godziną. Inni dołączają jednym przyciskiem, a od razu powstaje **czat na żywo** dla uczestników.
- **Konta zatwierdzane przez admina**: każdy może się zarejestrować w aplikacji, ale dopóki admin nie zatwierdzi konta, nic nie widzi.
- **Ustawienia**: każdy ustawia sobie powiadomienia, domyślny styl trasy, omijanie płatnych dróg i promów, podkład mapy, lokalizację (start z mojej pozycji, śledzenie na żywo) i to, czy ekran ma nie gasnąć.
- **Powiadomienia push**: nowe wiadomości w czacie, nowe przejazdy, dołączenia, nowe konta (admin), zatwierdzenie konta. Na iPhonie działają po dodaniu aplikacji do ekranu początkowego.
- **Dzwonek 🔔**: aktywność (nowe przejazdy, wiadomości, dołączenia, nowe konta), lista czatów z nieprzeczytanymi i lista nadchodzących przejazdów z przyciskiem „Dołącz”.
- **Animacja nowego przejazdu**: gdy ktoś opublikuje przejazd, u pozostałych motocykl przejeżdża po krętej drodze i pojawia się karta „Dołączam! / Zobacz / Później”.
- **PWA**: instaluje się na telefonie jak zwykła aplikacja (Android, iPhone, Windows).

## Bezpieczeństwo: dlaczego repozytorium może być publiczne

| Co | Gdzie leży | Czy jest w repo? |
|---|---|---|
| Konta, hasła, e-maile | Supabase (Auth) | ❌ nie |
| Trasy, przejazdy, czat | Baza Supabase, chroniona przez Row Level Security | ❌ nie |
| Klucz OpenRouteService | Sekret Edge Function w Supabase | ❌ nie |
| `SUPABASE_URL` + klucz `anon` | `js/config.js` | ✅ tak, bo są publiczne z założenia |

Klucz `anon` sam nic nie daje: baza wpuszcza tylko zalogowanych i **zatwierdzonych** użytkowników. Nigdy nie wklejaj do repo klucza **`service_role`**.

---

## Uruchomienie (ok. 20 minut, wszystko za darmo)

### 1. Supabase (baza + konta)
1. Załóż konto na [supabase.com](https://supabase.com) i utwórz projekt (region np. *Central EU – Frankfurt*).
2. **SQL Editor → New query**: wklej całą zawartość `supabase/schema.sql` i kliknij **Run**.
3. **Authentication → Sign In / Providers → Email**: zostaw włączone. Polecam **wyłączyć „Confirm email”**, bo i tak zatwierdzasz konta ręcznie.
4. **Authentication → URL Configuration → Site URL**: wpisz adres aplikacji z kroku 4 (np. `https://fifsok-star.github.io/Na-Moto/`).
5. **Project Settings → API**: skopiuj *Project URL* i klucz *anon / publishable* do `js/config.js`.

### 2. Klucz do wyznaczania tras (OpenRouteService)
1. Załóż darmowe konto na [openrouteservice.org](https://openrouteservice.org/dev/#/signup) i skopiuj swój klucz API (*token*).
2. W Supabase: **Edge Functions → Secrets** dodaj sekret `ORS_API_KEY` = Twój klucz.

### 3. Funkcja pośrednicząca `route`
W Supabase: **Edge Functions → Deploy a new function → Via Editor**, nazwij ją `route`, wklej zawartość `supabase/functions/route/index.ts` i kliknij **Deploy**. Potem w ustawieniach funkcji wyłącz **Verify JWT with legacy secret**. Funkcja sama sprawdza, czy użytkownik jest zalogowany i zatwierdzony.

Albo z terminala:
```bash
npx supabase login
npx supabase link --project-ref TWOJ_REF
npx supabase functions deploy route --no-verify-jwt
```

### 3b. Powiadomienia
1. W **SQL Editor** uruchom `supabase/migrations/003_ustawienia_i_powiadomienia.sql`.
2. Wgraj funkcję `notify` (plik `supabase/functions/notify/index.ts`) tak samo jak `route` i wyłącz w niej **Verify JWT**. Klucze VAPID funkcja tworzy sama przy pierwszym uruchomieniu – nic nie trzeba dodawać.

### 4. GitHub Pages (hosting aplikacji)
Repozytorium → **Settings → Pages** → *Source: Deploy from a branch* → `main` / `/ (root)` → **Save**.
Po minucie aplikacja działa pod `https://fifsok-star.github.io/Na-Moto/`.

### 5. Pierwszy admin
Zarejestruj się w aplikacji, potem w Supabase **SQL Editor** uruchom (podmień e-mail):
```sql
update public.profiles set status = 'approved', is_admin = true
where id = (select id from auth.users where email = 'twoj@email.pl');
```
Od teraz zakładka **🛡️ Admin** pokazuje nowe rejestracje, a Ty je **zatwierdzasz** albo **odrzucasz**. Możesz też nadać uprawnienia admina komuś jeszcze.

### 6. Instalacja (instrukcja jest też w aplikacji: ⚙️ Ustawienia → „Instrukcja instalacji”)

**iPhone (Safari)**
1. Otwórz https://fifsok-star.github.io/Na-Moto/ w **Safari** (nie w Messengerze ani Chrome).
2. Stuknij **Udostępnij** (kwadrat ze strzałką w górę).
3. Wybierz **„Do ekranu początkowego”** → **Dodaj**.
4. Otwórz Na Moto **z ikony** → ⚙️ Ustawienia → Powiadomienia → **Włącz na tym urządzeniu** (iOS 16.4+), zezwól na lokalizację.

**Android (Chrome)**
1. Otwórz link w **Chrome**.
2. Menu **⋮** → **„Zainstaluj aplikację”** (lub „Dodaj do ekranu głównego”) → **Zainstaluj**.
3. Otwórz z ikony → ⚙️ Ustawienia → Powiadomienia → **Włącz na tym urządzeniu**, zezwól na lokalizację.

**Komputer (Chrome / Edge)**: ikona instalacji w pasku adresu (monitor ze strzałką) → **Zainstaluj**.

---

## Limity darmowych usług

- **OpenRouteService**: ok. 2000 tras dziennie. Jedno planowanie „kręte” zużywa 3–6 zapytań, więc dla kilku osób to aż nadto.
- **Supabase Free**: 500 MB bazy i 50 000 aktywnych użytkowników miesięcznie. Projekt nieużywany przez tydzień jest wstrzymywany; wznawiasz go jednym kliknięciem w panelu.
- **Mapy i ciekawe miejsca**: OpenStreetMap, OpenTopoMap, Overpass i Photon są darmowe, bez kluczy, z zasadą rozsądnego użycia.

## Jak działa „krętość”

OpenRouteService nie ma profilu motocyklowego, dlatego aplikacja:
1. liczy trasę bazową i warianty z objazdami (punkty przesunięte w bok od prostej linii),
2. dla każdego wariantu liczy sumę zakrętów na kilometr, udział szybkich dróg, szutrów i ulic w mieście,
3. pokazuje najlepsze 3 warianty z oceną 1–5.

Pętle powstają na elipsie wokół startu: kilka kierunków, potem dopasowanie długości do zadanego dystansu albo czasu.

## Struktura

```
index.html              – interfejs
css/app.css             – wygląd
js/app.js               – logowanie, nawigacja, admin, profil
js/planner.js           – planowanie, warianty, ciekawe miejsca, eksport
js/routing.js           – algorytm krętych tras i pętli
js/rides.js             – wspólne przejazdy i czat
js/geo.js, export.js, pois.js, geocode.js, map.js, ui.js, supa.js
js/config.js            – adres i publiczny klucz Supabase
sw.js, manifest.webmanifest – PWA
supabase/schema.sql     – baza, uprawnienia, triggery
supabase/functions/route – pośrednik do OpenRouteService
```

Po zmianie plików podbij `VERSION` w `sw.js`, żeby telefony pobrały nową wersję.

## Ekipa na żywo (pozycje na mapie)
W **SQL Editor** uruchom `supabase/migrations/009_ekipa_na_zywo.sql`. Pozycje idą prywatnym kanałem Realtime tylko do uczestników przejazdu i nie są zapisywane w bazie.

Pogoda i wysokości: Open-Meteo (bez klucza, użytek niekomercyjny). Ikony: Lucide (ISC).

## Garaż i kto prowadzi
W **SQL Editor** uruchom `supabase/migrations/010_garaz.sql` (pojazdy, przebieg, serwis; każdy widzi tylko swoje) i `supabase/migrations/011_kto_prowadzi.sql` (prowadzący i zamykający grupę).

## SOS, pomoc na trasie
1. W **SQL Editor** uruchom `supabase/migrations/012_sos.sql`.
2. W **Edge Functions → notify** podmień kod na `supabase/functions/notify/index.ts` i kliknij **Deploy** (bez tego SOS działa, ale bez powiadomień przy zamkniętej aplikacji).

Sygnał z pozycją widzą zatwierdzeni użytkownicy, najwyżej przez 12 h. Po odwołaniu pozycja, telefon i opis są kasowane. SOS nie wzywa służb: przy wypadku najpierw 112.

## Wspomnienia (zdjęcia z trasy)
W **SQL Editor** uruchom `supabase/migrations/013_wspomnienia.sql`. Tworzy tabelę i prywatny magazyn zdjęć `memories`. Zdjęcia z przejazdu widzą jego uczestnicy, zdjęcia z własnej trasy tylko właściciel. Zdjęcia są zmniejszane do 1600 px (darmowy plan Supabase ma 1 GB, czyli ok. 2–3 tysiące zdjęć).

Flagi na kufrze: [country-flag-icons](https://gitlab.com/catamphetamine/country-flag-icons) (MIT).

## Moja ekipa
Zakładka **Ekipa** na dolnym pasku. Na telefonie zarządzanie kontami (admin) jest w **Ustawieniach → Konta użytkowników**, na komputerze zostaje w menu z boku.

W **SQL Editor** uruchom `supabase/migrations/014_moja_ekipa.sql`, a w **Edge Functions → notify** podmień kod na aktualny i kliknij **Deploy** (powiadomienia o zaproszeniach i czacie ekipy).

Propozycje wypadów (głosowanie i przejazd dla całej ekipy) włącza `supabase/migrations/015_propozycje_ekipy.sql`.

## Ekran nie gaśnie
Ustawienia → Ekran. W nawigacji i przy udostępnianiu pozycji działa samo. Na iPhonie w aplikacji z ekranu początkowego wymaga iOS 18.4 lub nowszego.

## Ankieta po przejeździe
Zakończenie przejazdu i ocenę trasy (1–5) włącza `supabase/migrations/016_ankieta_po_przejezdzie.sql`.

## Automatyczne wlepki państw
Po wjechaniu do nowego państwa flaga dokleja się sama (`js/borders.js`). Państwo podaje Nominatim (OpenStreetMap), a zapasowo Photon; wysyłane jest położenie zaokrąglone do ok. 100 m. Wyłącznik: Ustawienia → Lokalizacja.
