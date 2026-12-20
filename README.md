# sebastians-buero – Version 2.0

Deutschsprachige responsive Einzeldatei-Web-App. `index.html` enthält die Projektzentrale und sämtliche 16 bisherigen Betriebsbereiche. Keine Beispiel- oder Testdaten sind eingebettet.

## Betrieb und Daten

- Bestehende Büro-Einträge: unveränderter Browser-Speicherschlüssel `buero` und kompatibles Array-Format (`area`, `text`, `due`, `done`).
- Projektzentrale: unveränderter Speicherschlüssel `projektzentrale.v1` und bisheriges Datenformat.
- Beide Bestände bleiben getrennt, werden im Dashboard gemeinsam überblickt und gemeinsam als JSON gesichert. Alte Sicherungsformate werden einzeln unterstützt. Dokumente sind Links, keine Dateiablage.
- Bestehende Browserdaten sind nur am selben Browser-Ursprung zugänglich. Vor einem Wechsel der Adresse oder Browserumgebung aus der alten Version exportieren und in der neuen importieren.
- Kein Backend, keine Synchronisierung, keine Anmeldung, kein automatischer Mailabruf. Keine vertraulichen Betriebsdaten in ein öffentliches GitHub-Repository hochladen. Sicherungsdateien lokal und geschützt verwahren.

## Prüfung

JavaScript-Syntax mit Node geprüft. Chromium-Test bei 390 × 844 Pixeln mit simuliertem localStorage (direkte Dateinavigation war in der Testumgebung blockiert): leerer Start, alle 16 Bereiche, Lesen und Speichern alter Daten, Quittieren, Projekt/Aufgabe/Termin/Budget/Dokument, Suche, Prioritäten, gemeinsamer Export/Import und erneutes Laden. Kein JavaScript-Laufzeitfehler im Test. Keine Prüfung auf realen Mobilgeräten oder Live-Hosting.

## GitHub

Entwicklungsbranch: `development/v2.0`, Basis: `main`. Die Übernahme in `main` erfolgt erst nach Review des Pull Requests. Der HTML-Quellcode wurde unverändert aus dem lokal getesteten Paket übernommen.
