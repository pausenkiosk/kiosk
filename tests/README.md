# Tests für die Kiosk-App

> **Stand 22.12.2026: Das Testprojekt „kiosk-test“ ist pausiert und wird nicht mehr benutzt.**
> Die Datenbank-Tests (`run.sh`, `*.test.js`) laufen deshalb nicht mehr; `run.sh` bricht sofort ab.
> Gegen das echte Projekt dürfen sie nicht laufen, weil sie Testdaten einspielen und Daten ändern.
>
> Ab jetzt gilt:
> 1. Alles, was ohne Datenbank geht, lokal testen: `kollege-mock.js`, `verwaltung-mock.js`, `verwaltung-plus-mock.js`
>    (erfundene Daten, kein Supabase; vorher im Repository-Ordner `python3 -m http.server 8765` starten).
> 2. SQL im echten Projekt zuerst in `begin; … rollback;` prüfen, erst danach richtig ausführen.
> 3. Vor Änderungen an Tabellen eine Sicherung der Daten ziehen.
> 4. Nur eigene, klar benannte Testeinträge anlegen und danach wieder entfernen; nichts Echtes ändern oder löschen.
> 5. Vor jedem Schreiben in die Datenbank kurz sagen, was passiert, und auf Francos Ja warten.
>
> Der Rest dieser Datei beschreibt die alte Testsuite und bleibt zum Nachlesen stehen.

Die Tests laufen **nur gegen das Supabase-Testprojekt**, nie gegen das echte Projekt
(`run.sh` und `lib.js` brechen ab, wenn die echte Kennung angegeben wird, und der Test-Browser blockiert Aufrufe dorthin).

## Starten

```bash
export KIOSK_TEST_REF=…        # Kennung des Testprojekts
export KIOSK_TEST_KEY=…        # öffentlicher Schlüssel des Testprojekts
export KIOSK_TEST_ADMIN_PW=…   # frei gewähltes Passwort für den Test-Verwalter
tests/run.sh                   # alles
tests/run.sh kollege           # nur ein Teil: sperren | kollege | verwalter | kasse | grenzen
KIOSK_APP_REF=origin/next tests/run.sh            # App aus einem anderen Git-Stand testen (Tests bleiben die aus dem Arbeitsordner)
KIOSK_APP_REF=origin/main tests/run.sh uebergang  # bisherige App gegen die schon umgestellte Datenbank
```

`run.sh` macht vier Dinge:

1. spielt `seed.sql` ein (erfundene Produkte, Personen, Test-Verwalter) – dafür braucht es einen Verwaltungs-Token
   für das Testprojekt (`SUPABASE_ACCESS_TOKEN`, in der Cloud-Sitzung setzt ihn der Proxy ein),
2. kopiert die App in einen temporären Ordner und stellt dort Adresse und Schlüssel auf das Testprojekt um
   (die Dateien im Repository bleiben unverändert),
3. liefert die Kopie lokal aus,
4. startet die Tests mit Playwright.

Vorher muss `db/schema.sql` einmal ins Testprojekt eingespielt sein – in der Fassung, zu der die getestete App gehört
(die Tests ab Runde 3 setzen „Ausbaustufe 3“ voraus).

## Teile

| Datei | Inhalt |
|---|---|
| `sperren.test.js` | direkte Aufrufe ohne Anmeldung: Tabellen, `a_*`-Funktionen, Fotospeicher sind gesperrt |
| `kollege.test.js` | QR-Link, Anmeldung, falsche PIN, Sperre nach 3 Versuchen, Einwilligung, Anschreiben, Rückgängig, PIN ändern |
| `verwalter.test.js` | Anmeldung, Bon, Nachricht an Claude, Regal (inkl. Produkt löschen), Fotos (bis 60), Einkauf von Hand / per Ansage / per Bon-Foto, Haltbarkeit (auch ohne Einkauf), Kasse, Leute, QR-Code, Sicherung, Konto ohne Rechte |
| `kasse.test.js` | Kassensturz nach Kasseninhalt (mit/ohne Zahlungen, mehrere Tage, Kasse kleiner als Zahlungen), Storno (Handbuchung, Kassensturz, Einkauf) |
| `guthaben.test.js` | Guthaben aufladen, vom Guthaben anschreiben, Rückgängig, zweite Aufladung, Anzeige bei Verwalter und Kollege, Kassenbuch, Kassensturz, Abschottung zwischen Kollegen |
| `wunsch.test.js` | Wunsch abgeben (Kollege), Zusammenzählen gleicher Wünsche, Grenzen, Liste und „Erledigt“ beim Verwalter |
| `auszahlung.test.js` | Guthaben auszahlen (Teil-/Vollauszahlung, Grenzen, gleichzeitige Auszahlungen), Kassensturz mit Ein- und Auszahlungen |
| `info.test.js` | Info-Knöpfe: vorhanden, Tippfläche, Text, nicht im Druck; nachprüfbare Aussagen der Texte gegen das Verhalten |
| `uebertrag.test.js` | Schulden/Guthaben vom Papier-Schuldschein übertragen (Vorzeichen, kein Kassenbuch-Eintrag, Anzeige beim Kollegen) |
| `anmeldung.test.js` | Kollegen-Anmeldemaske: gemerkter Name, Suche ab 13 Personen, Anleitung für den Startbildschirm, Kiosk-Code in der Adresse |
| `liste.test.js` | Personenliste (Schulden rot mit Minus, Guthaben grün, Umbruch am Handy) und „Läuft als Nächstes ab“ auf der ersten Seite |
| `sichtbar.test.js` | Kollegen sehen nur Produkte mit Bestand; „PIN ändern“ mit Wiederholung der neuen PIN |
| `kacheln.test.js` | Kachel-Ansicht der Kollegen: Umschalter und Merken, Anschreiben, Tastatur, Handy-Breiten, Produktbilder |
| `uebergang.test.js` | (nur auf Wunsch, für den Wechsel von v14 auf Ausbaustufe 3) bisherige App-Fassung gegen die neue Datenbank: Buchung von Hand, Einkauf, Zahlung, Kassensturz |
| `grenzen.test.js` | Summen und Sicherung bei mehr als 1000 Buchungen |
| `verwaltung-mock.js` | (nicht von `run.sh` gestartet) Bildschirmfotos der Verwalter-Ansichten mit erfundenen Daten ohne Datenbank |

Die Reihenfolge ist fest: Der Verwalter-Teil baut auf dem Kollegen-Teil auf.
Ergebnis und Bildschirmfotos fehlgeschlagener Schritte liegen danach in `tests/output/` (nicht im Repository).
