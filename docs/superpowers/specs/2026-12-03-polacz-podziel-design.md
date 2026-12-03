# Połącz i Podziel: własne ekrany (wariant A + A)

Data: 2026-12-03. Zatwierdzone przez użytkownika na makietach („Robimy A i A”).

## Po co

„Połącz” był zwykłym edytorem z napisem „Ułóż strony w kolejności”: strony kilku plików mieszały się w
jednej siatce, nie dało się przesunąć całego pliku. „Podziel” umiał tylko „każda strona osobno” albo jeden
zakres, w okienku zasłaniającym strony. Oba mają wyglądać profesjonalnie i spójnie z resztą aplikacji
(ten sam pasek z ✕, karty, cienie, pomarańczowy przycisk na dole, miniatury jak w edytorze).

Przy okazji: zielony napis z „Połącz” zostawał po otwarciu kolejnego pliku (błąd).

## Podejścia (wybrane: A i A)

- Połącz A, lista plików (karty, przesuwanie całych plików) — wybrane; łączy się całe pliki, strony
  i tak poprawia się w edytorze. B (strony pogrupowane wg plików) zajmuje dużo miejsca przy długich plikach.
- Podziel A, nożyczki między stronami w siatce jak w edytorze — wybrane; wizualne, do obsługi palcem.
  B (lista części z zakresami) wymaga wpisywania numerów.

## Połącz (ekran, gdy `tool === 'merge'`)

- Pliki są wczytywane jak dotąd (`open(files, 'merge')`), a ekran pokazuje dokument jako grupy kolejnych
  stron z tego samego pliku (`fileId`).
- Karta pliku: uchwyt ⋮⋮, miniatura pierwszej strony (z efektem „stosu” przy wielu stronach), nazwa,
  „3 strony · 412 kB” (zdjęcie: „1 strona · zdjęcie · 820 kB”), numer kolejności, ⋯.
- Przesuwanie: przytrzymanie karty i przeciągnięcie (dnd-kit, lista pionowa). ⋯: Przesuń wyżej,
  Przesuń niżej, Obróć, Usuń z listy (wszystko cofane „Cofnij” jak inne zmiany).
- „+ Dodaj pliki” na końcu (jedno zdjęcie idzie przez przycinanie, jak w edytorze).
- Na dole: „3 pliki · 6 stron”, łączny rozmiar, przycisk „Połącz w jeden PDF” (nieaktywny przy 1 pliku,
  z podpowiedzią). Przycisk otwiera zwykłe okienko zapisu; „Anuluj” wraca na ekran Połącz.
- ✕ zamyka narzędzie i pokazuje dokument w edytorze (jak „Anuluj” w innych narzędziach).

## Podziel (ekran, gdy `tool === 'split'`)

- Tryby (segment): „Co stronę”, „Nożyczkami”, „Co N stron” (N od 2, przyciski − / +).
- Siatka stron jak w edytorze; między stronami, w miejscu „+”, przycisk ✂. Włączone cięcie: pomarańczowe
  kółko z ✂ i przerywana linia. Dotknięcie ✂ w dowolnym trybie przechodzi na „Nożyczkami” z bieżącymi
  cięciami i przełącza to jedno.
- Każda część ma swój kolor (ramka miniatury i znaczek z numerem części).
- Na dole: zakresy części („1–2”, „3–5”, …) i „Podziel na N pliki”; bez cięć przycisk jest nieaktywny
  („Wybierz miejsca cięcia”).
- Przycisk otwiera okienko zapisu w wersji Podziel: nazwa (bez „(poprawiony)”, pliki „Nazwa 1.pdf”…),
  podsumowanie części, „Podziel i zapisz”. „Anuluj” wraca na ekran Podziel.
- Eksport dostaje grupy stron (`parts`), jeden PDF na część.

## Błąd z napisem

Komunikat (`notice`) jest czyszczony, gdy otwiera się nowy dokument i przy powrocie na start.

## Decyzje moje (do sprawdzenia przy czytaniu)

- ✕ na obu ekranach wraca do edytora, nie na start.
- Bez osobnego ⋯ w górnym pasku (makieta go miała, ale nie miał funkcji).
- „Analizuję / do sprawdzenia” nie jest pokazywane na tych ekranach.

## Poza zakresem

Nowe narzędzia (osobna rozmowa), podgląd stron pliku z ⋯ w Połącz.
