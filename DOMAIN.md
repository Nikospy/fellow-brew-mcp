# Coffee Brew Agent — model domenowy

## CoffeeCard

Wynik ekstrakcji vision: nazwa, palarnia, pochodzenie, region, producent,
odmiana, proces, poziom palenia, data palenia, nuty i provenance
(`observed`, `inferred`, `unknown`). Braki pozostają `unknown`/`null`; agent nie
zgaduje daty ani nie pobiera danych z internetu bez prośby.

## ResearchSnapshot i RecipeProposal

Research jest wykonywany przez hostowego Raycast Agenta po CoffeeCard i zapisuje
query, provider, URL, tytuł, snippet, fakty oraz identyfikatory źródeł. Agent
zwraca 2-5 propozycji: każda ma hipotezę, cel smakowy, uzasadnienie, plan
eksperymentu, ryzyko, confidence i parametry Aiden. Worker nie tworzy tych
hipotez; waliduje je i zapisuje.

## BrewRecipe

Snapshot propozycji: woda, dawka, proporcja, Fellow Opus 2, temperatura bloom,
opcjonalne temperatury kolejnych pulsów, bloom, pulsy, warnings, assumptions,
confidence oraz metadane hipotezy. LLM wybiera kierunek eksperymentu, a
Guardrail Engine oblicza dawkę i sprawdza zakresy.
Receptura po zapisie jest niemutowalną bazą przyszłego przebiegu.

## BrewRun i dial-in

`BrewRun` zapisuje faktyczne parametry i feedback. Korekta tworzy
`dial_in_adjustments`; nie nadpisuje receptury. Feedback kwaśny/wodnisty sugeruje
finer, gorzki/suchy/ciężki sugeruje coarser.

## Trwałe tabele D1

`coffees`, `research_snapshots`, `research_sources`, `brew_recipes`,
`aiden_profiles`, `brew_runs`, `dial_in_adjustments`, `operation_log`.
