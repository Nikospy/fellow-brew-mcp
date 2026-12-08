# Fellow Aiden adapter

`FellowAidenClient` implementuje `AidenClient` przez HTTPS, zgodnie z kontraktem
wykorzystanym przez [`9b/fellow-aiden`](https://github.com/9b/fellow-aiden):

1. `POST /auth/login` z `FELLOW_EMAIL` i `FELLOW_PASSWORD`.
2. `GET /devices?dataType=real` i wybór urządzenia.
3. `GET /devices/{id}/profiles` do listowania i rekoncyliacji.
4. `POST /devices/{id}/profiles` do utworzenia zwalidowanego payloadu.
5. `PATCH /devices/{id}/profiles/{profileId}` do aktualizacji istniejącego
   profilu pełnym payloadem bez pól serwerowych.

Adapter nie przyjmuje danych rozmowy, zdjęć ani dowolnych poleceń. `FakeAidenClient`
umożliwia testy bez sieci. API jest nieoficjalne; po zmianie kontraktu należy
uruchomić test adaptera i smoke test listowania profili.
