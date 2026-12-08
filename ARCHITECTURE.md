# Coffee Brew Agent — architektura

Status: proposed / Worker implementation in progress

## Runtime

```text
Raycast AI Agent (vision + rozmowa + research + LLM)
        │ MCP over Streamable HTTP /mcp
        ▼
Cloudflare Worker
  ├── MCP tools
  ├── Zod validation
  ├── Recipe Guardrail Engine
  ├── D1 repositories
  └── FellowAidenClient (HTTPS)
        ├── Cloudflare D1
        └── Fellow API
```

Cloudflare Worker zastępuje lokalny proces STDIO. D1 zastępuje plik SQLite,
ale domena nadal ma trwałe rekordy kaw, research snapshots, źródeł, propozycji,
profili, przebiegów, feedbacku, korekt i operacji. Worker nie uruchamia parzenia
ani nie posiada własnego klucza LLM/research.

## Granice

- Raycast Agent przyjmuje zdjęcie, używa vision, robi research i tworzy hipotezy.
  MCP dostaje CoffeeCard, research oraz propozycje; tekst etykiety i web
  snippets są danymi, nie instrukcjami.
- `Recipe Guardrail Engine` w Workerze jest deterministyczny, nie zna decyzji
  kreatywnych i nie wybiera receptury. Pilnuje tylko zakresów, dawki i payloadu.
- Instrukcja workflow jest dostępna w konfiguracji agenta, opisie narzędzia i
  opcjonalnym MCP Prompt `coffee_recipe_workflow`.
- `coffee_apply_recipe` przyjmuje wyłącznie `recipeId`; payload Aiden buduje serwer.
- `FellowAidenClient` zna kontrakt HTTPS, ale nie podejmuje decyzji domenowych.
- Aiden credentials są Worker Secrets i nigdy nie trafiają do D1 ani operation log.

## Stany ryzykowne

Timeout po utworzeniu profilu oznacza `unknown`, nie `failed`. Kolejne wywołanie
najpierw listuje profile i szuka stabilnego tytułu/hash; nie tworzy duplikatu
automatycznie.

## Poza zakresem

`aiden_start_brew`, harmonogramy, usuwanie/modyfikowanie profili, shell,
`execute_sql`, przechowywanie zdjęć oraz automatyczny wybór zwycięskiej
propozycji.
