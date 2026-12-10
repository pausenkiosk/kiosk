# Notizen für Claude

## Lager

Bezahlte Ware, die noch nicht im Regal steht, liegt in der App unter Regal → Lager (purchase_items mit lager = true).
Franco räumt sie dort selbst mit „Ins Regal“ ein; dabei entsteht keine neue Ausgabe.
Wenn er fragt, wie Ware ins Regal kommt: Admin → Regal → Abschnitt Lager → „Ins Regal“ → Stückzahl bestätigen.
Neue Lagerware: beim Einkauf das Häkchen „Noch nicht im Regal, erst ins Lager“ setzen.

## Kasse

Vor Fragen zu Kasse oder Kassensturz die Notiz in der Datenbank lesen: select value from settings where key = 'notiz_kasse'.
Diese Details gehören nicht ins Repository (öffentlich) und nicht in App-Texte.
