# Come costruire una schermata di Osiris

[App.tsx](App.tsx) collega sessione, menu, percorsi e dati iniziali. Ogni cartella in `features` contiene una funzione
dell’applicazione. In `shared` vivono le interazioni che devono restare uguali in tutte le schermate.

```mermaid
flowchart TD
    App --> Desk[Scrivania e richieste]
    App --> Admin[Utenti e tabelle]
    App --> RDS[Editor RDS]
    Desk --> ListView
    Admin --> ListView
    Admin --> Tabs
    RDS --> PracticeForm --> PracticeLayout
    PracticeLayout --> Tabs
    PracticeLayout --> Sections[Sezioni della pratica]
    Sections --> ListView
    ListView --> Filters[Filtri per colonna]
```

## Da dove partire

| Obiettivo                               | Guida                                           | Esempio                                                                              |
|-----------------------------------------|-------------------------------------------------|--------------------------------------------------------------------------------------|
| Aggiungere una lista                    | [ListView](shared/list/README.md)               | [Utenti](features/users/README.md), [Scrivania e richieste](features/desk/README.md) |
| Collegare ricerca, valori e paginazione | [Filtri](shared/list/FILTERS.md)                | [Tabelle di base](features/tables/README.md)                                         |
| Organizzare più sezioni                 | [Tabs](shared/tabs/README.md)                   | [Intrastat](features/tables/README.md)                                               |
| Creare un nuovo tipo di pratica         | [Modulo e struttura](shared/practice/README.md) | [Richiesta di spedizione](features/rds/README.md)                                    |
| Gestire ingresso, scadenza e uscita     | [Sessione](features/auth/README.md)             | [Access](App.tsx)                                                                    |

Per una nuova pratica crea `features/<nome>` e definisci i tipi dei dati, la pagina che carica e salva, i componenti
delle sezioni e un README. Collega il percorso in `App.tsx`. Usa `dataProvider` per le operazioni HTTP. Il server decide
visibilità, permessi, versioni e transizioni consentite.

La pagina possiede i dati di dominio. I componenti condivisi ricevono valori, azioni e contenuto React. Una regola, come
il divieto di eliminare merce già assegnata, resta nella cartella della pratica che conosce quella regola.

## Verifiche

Da `web/` esegui `npm run build`. I test Playwright in [tests](../tests) coprono filtri, schede, bozze, conflitti, unità
di misura e colli. Usa un ambiente di prova con dati fittizi. Le variabili `DRAFT_TEST_URL`, `TABLES_TEST_URL`,
`FILTER_TEST_URL` e `SMOKE_URL` indicano l’origine del frontend. I test con accesso reale leggono `SMOKE_PASSWORD`.
Controlla il numero di test eseguiti perché alcune suite vengono saltate se manca l’URL.
