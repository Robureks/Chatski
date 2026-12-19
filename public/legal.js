"use strict";

// Regulamin i polityka prywatności, serwowane pod /regulamin i /prywatnosc.
// Dane usługodawcy pochodzą ze zmiennych środowiskowych:
//   OPERATOR_NAME, OPERATOR_ADDRESS, CONTACT_EMAIL
// To wzór wymagający weryfikacji przez prawnika. Nie jest poradą prawną.

const UPDATED = "17 grudnia 2026";

const escapeHtml = value =>
  String(value).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function operator() {
  const fill = (value, label) =>
    value ? escapeHtml(value) : `<mark>[uzupełnij: ${label}]</mark>`;

  return {
    name: fill(process.env.OPERATOR_NAME, "nazwa lub imię i nazwisko usługodawcy"),
    address: fill(process.env.OPERATOR_ADDRESS, "adres korespondencyjny"),
    email: process.env.CONTACT_EMAIL
      ? `<a href="mailto:${escapeHtml(process.env.CONTACT_EMAIL)}">${escapeHtml(process.env.CONTACT_EMAIL)}</a>`
      : "<mark>[uzupełnij: adres e-mail kontaktowy]</mark>",
    complete: Boolean(process.env.OPERATOR_NAME && process.env.OPERATOR_ADDRESS && process.env.CONTACT_EMAIL)
  };
}

function layout(title, body) {
  return `<!doctype html>
<html lang="pl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} | Chatski</title>
<style>
  :root { color-scheme: dark; }
  body { margin: 0; font: 16px/1.6 system-ui, sans-serif; background: #0b1020; color: #e5e7eb; }
  main { max-width: 760px; margin: 0 auto; padding: 24px 18px 60px; }
  h1 { font-size: 26px; margin: 0 0 4px; }
  h2 { font-size: 19px; margin: 30px 0 8px; }
  p, li { color: #d1d5db; }
  a { color: #a5b4fc; }
  mark { background: #7c2d12; color: #fed7aa; padding: 0 4px; border-radius: 4px; }
  .muted { color: #9ca3af; font-size: 14px; }
  nav { margin-bottom: 18px; }
</style>
</head>
<body>
<main>
<nav><a href="/">← Wróć do Chatski</a></nav>
${body}
</main>
</body>
</html>`;
}

function terms() {
  const o = operator();
  return layout("Regulamin", `
<h1>Regulamin Chatski</h1>
<p class="muted">Ostatnia aktualizacja: ${UPDATED}</p>

<h2>1. Postanowienia ogólne</h2>
<p>Chatski to bezpłatny serwis internetowy, który łączy w losowe pary osoby chcące porozmawiać na czacie (tekst, obrazy, GIF-y i wiadomości głosowe). Usługodawcą jest: ${o.name}, ${o.address}, kontakt: ${o.email}.</p>
<p>Korzystanie z serwisu oznacza akceptację niniejszego regulaminu oraz <a href="/prywatnosc">Polityki prywatności</a>.</p>

<h2>2. Warunki korzystania</h2>
<ul>
  <li>Z serwisu mogą korzystać wyłącznie osoby, które ukończyły <strong>18 lat</strong>. Przed wyszukiwaniem rozmówcy potwierdzasz swoją pełnoletność. Podanie nieprawdy jest naruszeniem regulaminu.</li>
  <li>Nie wymagamy rejestracji. Urządzenie jest rozpoznawane po losowym identyfikatorze zapisanym w przeglądarce lub aplikacji.</li>
  <li>Potrzebujesz urządzenia z dostępem do internetu i aktualnej przeglądarki.</li>
</ul>

<h2>3. Zasady zachowania</h2>
<p>W serwisie zabronione jest w szczególności:</p>
<ul>
  <li>wszelkie treści seksualne z udziałem osób niepełnoletnich oraz kontakt z osobami, które podają, że nie mają 18 lat (takie sytuacje zgłaszamy właściwym organom),</li>
  <li>nękanie, groźby, mowa nienawiści, poniżanie i wyzwiska,</li>
  <li>wysyłanie treści nielegalnych, pornograficznych, przedstawiających przemoc lub naruszających cudze prawa,</li>
  <li>wyłudzanie pieniędzy lub danych, oszustwa, podszywanie się pod inne osoby,</li>
  <li>spam i reklama bez zgody usługodawcy,</li>
  <li>ujawnianie cudzych danych osobowych bez zgody tej osoby oraz publikowanie lub rozpowszechnianie rozmów bez zgody rozmówcy,</li>
  <li>próby zakłócania działania serwisu, obchodzenia blokad i zabezpieczeń lub automatyczne korzystanie z serwisu bez zgody usługodawcy.</li>
</ul>

<h2>4. Zgłaszanie i blokowanie</h2>
<p>W trakcie rozmowy możesz zgłosić rozmówcę lub go zablokować. Zablokowana osoba nie zostanie z Tobą ponownie połączona. Zgłaszając rozmówcę, zgadzasz się na to, że do zgłoszenia zostanie dołączony zapis ostatnich wiadomości z tej rozmowy (do 30), który widzi wyłącznie moderator.</p>

<h2>5. Moderacja i sankcje</h2>
<p>Za naruszenie regulaminu usługodawca może czasowo lub bezterminowo zablokować dostęp do serwisu dla urządzenia lub adresu IP. Decyzję możesz zakwestionować, pisząc na adres: ${o.email}. Odpowiadamy w rozsądnym terminie, nie później niż w ciągu 14 dni.</p>

<h2>6. Boty AI</h2>
<p>W serwisie mogą pojawiać się konta automatyczne oparte na sztucznej inteligencji. Zapytany wprost o to, czy jest botem, bot nie zaprzecza.</p>

<h2>7. Zgłaszanie treści nielegalnych</h2>
<p>Treści, które Twoim zdaniem są nielegalne, możesz zgłosić na adres ${o.email}. Podaj, kiedy i w jakich okolicznościach doszło do zdarzenia, i uzasadnij zgłoszenie. Po otrzymaniu zgłoszenia ocenimy je i w razie potrzeby podejmiemy działania, w tym zablokujemy użytkownika.</p>

<h2>8. Odpowiedzialność</h2>
<p>Rozmowy toczą się między użytkownikami, a usługodawca nie sprawdza ich tożsamości ani nie kontroluje treści w czasie rzeczywistym. Pamiętaj, że rozmówca może podawać nieprawdziwe informacje o sobie. Nie podawaj obcym danych, które mogłyby Ci zaszkodzić (hasła, dane kart, adres). Usługodawca dokłada starań, aby serwis działał nieprzerwanie, ale nie gwarantuje jego dostępności.</p>

<h2>9. Reklamacje</h2>
<p>Reklamacje dotyczące działania serwisu możesz zgłaszać na adres ${o.email}. Rozpatrujemy je w ciągu 14 dni.</p>

<h2>10. Zmiany regulaminu</h2>
<p>Regulamin możemy zmieniać, np. ze względu na zmiany przepisów lub funkcji serwisu. Aktualna wersja jest zawsze dostępna pod adresem /regulamin, a data ostatniej zmiany znajduje się na górze strony.</p>

<h2>11. Postanowienia końcowe</h2>
<p>W sprawach nieuregulowanych stosuje się prawo polskie. Jeśli korzystasz z serwisu jako konsument, przysługują Ci uprawnienia wynikające z przepisów o ochronie konsumentów, których regulamin nie ogranicza.</p>
`);
}

function privacy() {
  const o = operator();
  return layout("Polityka prywatności", `
<h1>Polityka prywatności</h1>
<p class="muted">Ostatnia aktualizacja: ${UPDATED}</p>

<h2>1. Administrator danych</h2>
<p>Administratorem Twoich danych jest: ${o.name}, ${o.address}, kontakt: ${o.email}.</p>

<h2>2. Jakie dane przetwarzamy i po co</h2>
<ul>
  <li><strong>Losowy identyfikator urządzenia</strong> (zapisany w przeglądarce lub aplikacji). Służy do blokowania użytkowników, zgłoszeń i banów.</li>
  <li><strong>Adres IP</strong>. Jest potrzebny technicznie do połączenia i ochrony przed nadużyciami (limity, blokady). W bazie danych zapisujemy go wyłącznie w postaci nieodwracalnego skrótu i tylko wtedy, gdy ktoś został zgłoszony lub zablokowany.</li>
  <li><strong>Dane profilu podane przy szukaniu</strong>: płeć, wiek, kogo szukasz, przedział wieku i opcjonalny GIF profilowy. Są przechowywane w pamięci serwera tylko na czas połączenia (po nagłym rozłączeniu jeszcze do 30 sekund, aby można było wrócić do rozmowy) i nie trafiają do bazy danych.</li>
  <li><strong>Wiadomości tekstowe i głosowe</strong> są przekazywane rozmówcy na bieżąco i nie są zapisywane. Ostatnie do 30 wiadomości z rozmowy są przechowywane w pamięci do jej zakończenia. Jeśli jedna z osób nagle się rozłączy, wiadomości wysłane w tym czasie przez rozmówcę czekają w pamięci serwera do 30 sekund, aby dostarczyć je po powrocie. Trafiają do bazy danych tylko wtedy, gdy rozmówca Cię zgłosi (wtedy dołączamy do zgłoszenia zapis rozmowy).</li>
  <li><strong>Wysłane obrazy</strong> są przechowywane na serwerze pod losowym adresem do 24 godzin, a następnie usuwane.</li>
  <li><strong>Blokady, zgłoszenia i bany</strong>: zapisujemy identyfikatory urządzeń, powód zgłoszenia, zapis rozmowy dołączony do zgłoszenia oraz skrót adresu IP.</li>
</ul>

<h2>3. Podstawy prawne</h2>
<ul>
  <li>art. 6 ust. 1 lit. b RODO: świadczenie usługi czatu (połączenie z rozmówcą),</li>
  <li>art. 6 ust. 1 lit. f RODO: prawnie uzasadniony interes, czyli bezpieczeństwo użytkowników, moderacja, zapobieganie nadużyciom oraz dochodzenie lub obrona roszczeń.</li>
</ul>

<h2>4. Jak długo przechowujemy dane</h2>
<ul>
  <li>zgłoszenia (wraz z zapisem rozmowy): do 90 dni od zgłoszenia,</li>
  <li>blokady użytkowników: do 12 miesięcy,</li>
  <li>bany: do końca czasu trwania bana (a bezterminowe do czasu ich zdjęcia),</li>
  <li>obrazy: do 24 godzin,</li>
  <li>pozostałe dane (profil, bieżąca rozmowa): do zakończenia połączenia.</li>
</ul>
<p>Dane możemy przechowywać dłużej, jeśli jest to konieczne do dochodzenia roszczeń lub wynika z obowiązku prawnego (np. na żądanie organów ścigania).</p>

<h2>5. Odbiorcy danych</h2>
<ul>
  <li>Dostawca hostingu, na którego serwerach działa serwis (obecnie Render). Może to wiązać się z przekazaniem danych poza Europejski Obszar Gospodarczy. Wtedy stosowane są zabezpieczenia przewidziane w RODO, np. standardowe klauzule umowne.</li>
  <li>Giphy: wyszukiwarka GIF-ów i same GIF-y są ładowane z serwerów Giphy, więc Giphy otrzymuje Twój adres IP i zapytania wyszukiwania. Zasady Giphy możesz sprawdzić na ich stronie.</li>
  <li>Organy publiczne, jeśli wystąpią z uprawnionym żądaniem.</li>
</ul>
<p>Nie sprzedajemy danych i nie wykorzystujemy ich do reklam.</p>

<h2>6. Pliki cookies i pamięć przeglądarki</h2>
<p>Serwis nie używa cookies reklamowych ani analitycznych. W pamięci przeglądarki (localStorage) zapisujemy identyfikator urządzenia i ustawienia (np. wygląd, dźwięki, potwierdzenie pełnoletności). Są niezbędne do działania serwisu.</p>

<h2>7. Twoje prawa</h2>
<p>Masz prawo dostępu do danych, ich sprostowania, usunięcia, ograniczenia przetwarzania, sprzeciwu wobec przetwarzania opartego na prawnie uzasadnionym interesie oraz przenoszenia danych (w zakresie, w jakim ma to zastosowanie). Aby skorzystać z tych praw, napisz na adres ${o.email}. Ponieważ nie znamy Twojej tożsamości, możemy poprosić o podanie identyfikatora urządzenia lub innych danych, które pozwolą znaleźć Twoje dane.</p>
<p>Masz też prawo wnieść skargę do Prezesa Urzędu Ochrony Danych Osobowych (ul. Stawki 2, 00-193 Warszawa).</p>

<h2>8. Dobrowolność i dzieci</h2>
<p>Podanie danych jest dobrowolne, ale potrzebne, aby skorzystać z czatu. Serwis jest przeznaczony wyłącznie dla osób pełnoletnich. Jeśli dowiemy się, że korzysta z niego osoba niepełnoletnia, zablokujemy dostęp.</p>

<h2>9. Zmiany polityki</h2>
<p>Politykę możemy aktualizować. Aktualna wersja jest zawsze dostępna pod adresem /prywatnosc.</p>
`);
}

module.exports = function mountLegal(app) {
  const o = operator();
  if (!o.complete) {
    console.warn(
      "UWAGA: regulamin i polityka prywatności mają niewypełnione dane usługodawcy. " +
      "Ustaw OPERATOR_NAME, OPERATOR_ADDRESS i CONTACT_EMAIL przed startem publicznym."
    );
  }

  const send = render => (req, res) => {
    res.setHeader("Cache-Control", "public, max-age=300");
    res.type("html").send(render());
  };

  app.get("/regulamin", send(terms));
  app.get("/prywatnosc", send(privacy));
};
