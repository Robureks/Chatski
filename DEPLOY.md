# Wdrożenie Chatski (Render)

## Wymagania
- Node.js **22.13 lub nowszy** (baza SQLite jest wbudowana w Node, bez dodatkowych paczek). Plik `.node-version` ustawia 22.
- Komenda startowa: `npm start`

## Zmienne środowiskowe

| Zmienna | Wymagana | Opis |
|---|---|---|
| `PUBLIC_URL` | tak | Pełny publiczny adres, np. `https://chatski.onrender.com` (bez `/` na końcu). |
| `TRUST_PROXY` | tak na Renderze | Ustaw `1`, żeby serwer widział prawdziwe adresy IP (limity, bany). |
| `DATA_DIR` | tak | Katalog bazy danych. Musi leżeć na **trwałym dysku** (Render → Disk, np. `/var/data`), inaczej baza znika przy restarcie. |
| `ADMIN_PASSWORD` | tak | Hasło do panelu `/admin` (to samo hasło jest używane do zapisu kolorów). Bez niego panel jest wyłączony. |
| `OPERATOR_NAME` | tak | Nazwa / imię i nazwisko usługodawcy (do regulaminu i polityki prywatności). |
| `OPERATOR_ADDRESS` | tak | Adres korespondencyjny usługodawcy. |
| `CONTACT_EMAIL` | tak | E-mail do kontaktu, zgłoszeń i odwołań od banów. |
| `ALLOWED_ORIGINS` | nie | Dodatkowe dozwolone originy, po przecinku (np. własna domena `https://chatski.pl`). Własny host serwera zawsze działa. |
| `IP_HASH_SALT` | nie | Sól do haszowania IP. Bez niej serwer losuje ją raz i zapisuje w bazie. |
| `REPORT_RETENTION_DAYS` | nie | Ile dni trzymać zgłoszenia (domyślnie 90). Musi zgadzać się z polityką prywatności. |
| `BLOCK_RETENTION_DAYS` | nie | Ile dni trzymać blokady użytkowników (domyślnie 365). |
| `MAX_UPLOADS_MB` | nie | Limit miejsca na przesłane obrazy (domyślnie 500). |

## Panel moderatora
Adres: `https://TWOJ-ADRES/admin`. Logowanie: dowolna nazwa użytkownika i hasło z `ADMIN_PASSWORD`.
Panel pokazuje zgłoszenia z zapisem rozmowy i pozwala banować (1, 7, 30 dni lub na stałe) po urządzeniu i/lub adresie IP oraz zdejmować bany.

## Przed startem publicznym
- Ustaw `OPERATOR_NAME`, `OPERATOR_ADDRESS`, `CONTACT_EMAIL` i sprawdź `/regulamin` oraz `/prywatnosc`. Teksty są wzorem i warto, żeby przejrzał je prawnik.
- Jeśli zmienisz okresy przechowywania, zaktualizuj politykę prywatności w `public/legal.js`.
- Darmowy plan Rendera usypia serwer i nie ma trwałego dysku. Do prawdziwego ruchu potrzebny jest płatny plan z dyskiem.
