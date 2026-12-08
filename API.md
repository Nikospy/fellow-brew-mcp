# Coffee Brew MCP API

Endpoint: `POST/GET https://<worker>/mcp`

## Tools

- `coffee_prepare_recipe({ coffee, coffeeId?, waterMl?, tasteGoal?, preferences?,
  research, coffeeDiagnosis, proposalSummary, proposals, agent?, idempotencyKey? })`
  zapisuje research, diagnozę kawy i 2-5 propozycji `draft`. Każda propozycja
  podaje jawnie wszystkie parametry parzenia (bez wartości domyślnych) oraz
  `primaryLever`, `predictedCup` i `falsifiedIf`. Zestaw, w którym dwie
  propozycje nie różnią się żadną dźwignią o próg wyczuwalności
  (`src/recipe/diversity.ts`, `PERCEPTIBLE`), jest odrzucany błędem
  `PROPOSAL_SET_TOO_SIMILAR`. Powtórzenie wcześniejszej receptury tej kawy i
  research bez źródła o tej kawie dają ostrzeżenia (`warnings`, `setWarnings`).
  `temperatureC` to temperatura bloom; `pulseTemperaturesC` ustawia każdy puls.
- `coffee_apply_recipe({ recipeId })` pobiera draft, mapuje go na payload Aiden,
  rekoncyliuje po timeoutach i zapisuje profil po potwierdzeniu użytkownika.
  Zwraca `nextStep` z przypomnieniem o `coffee_record_brew`.
- `coffee_get_history({ coffee? | coffeeId?, limit?, includeFeedback? })`
  przyjmuje CoffeeCard prosto z etykiety. Rozpoznaje tę samą kawę zapisaną pod
  inną nazwą (`src/coffee-identity.ts`) i łączy historię wszystkich takich
  rekordów. Zwraca `proposals` (wcześniejsze receptury z pełnymi parametrami),
  `runs` (parzenia z feedbackiem), `unratedApplied`, `similarCoffees` i `nextStep`.
- `coffee_record_brew({ recipeId, actualWaterMl, actualDoseG,
  actualGrinderSetting, brewTimeS, rating?, feedback?, idempotencyKey? })`
  zapisuje wykonane parzenie; `suggestedAdjustment` podaje młynek i
  `alternatives` (inne dźwignie na ten sam objaw).
- `coffee_pending_feedback({ limit? })` zwraca receptury wysłane do Aiden bez
  zapisanego parzenia.
- `aiden_list_profiles()` służy do diagnostyki i rekoncyliacji.
- `aiden_list_backups()` zwraca lokalny katalog backupów zapisanych w D1;
  nie kontaktuje się z Aidenem.
- `aiden_backup_profiles({ titles })` kopiuje wskazane profile z Aiden do
  lokalnego D1 bez modyfikowania urządzenia.
- `aiden_restore_profile({ backupId })` przywraca wybrany backup po jawnej
  zgodzie, najpierw sprawdzając duplikat po tytule.
- `aiden_update_profile({ remoteProfileId, changes, idempotencyKey? })` edytuje
  istniejący profil po jawnej zgodzie. Worker pobiera aktualny profil, zachowuje
  niezmieniane pola i wysyła tylko znany, zwalidowany pełny payload przez PATCH.
- `aiden_get_status()` sprawdza połączenie bez zmiany urządzenia.

Każdy błąd ma `code`, `message`, `details`, `recoverable` i `recoveryHints`.

Serwer wysyła `instructions` (tekst `AGENT_INSTRUCTIONS.md`) przy inicjalizacji
oraz prompt `coffee_recipe_workflow` z tym samym tekstem.

## Zasada generowania

Host Agent jest autorem researchu i hipotez, może celowo zaproponować odmienne
kierunki. Recipe Guardrail Engine w MCP nie wybiera wariantu: sprawdza zakresy
Aiden/Opus, oblicza lub weryfikuje `doseG = waterMl / ratio`, dopisuje
ostrzeżenia i zachowuje metadane decyzji. Użytkownik wybiera `recipeId`, dopiero
potem następuje synchronizacja z Aiden.

## Nieudostępniane

Nie ma narzędzi do startu parzenia, schedule, usuwania profili, dowolnego SQL
ani powłoki.
