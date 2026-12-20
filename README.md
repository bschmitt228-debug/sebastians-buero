# sebastians-buero – Version 2.0.1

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

Entwicklungsbranch: `development/v2.0`, Basis: `main`. Die Übernahme in `main` erfolgt erst nach Review des Pull Requests. Version 2.0.1 erweitert die zuvor lokal getestete Version 2.0 um Speicherschutz und Regressionstests.

## Speicherschutz (2.0.1)

- Schreibende Operationen werden mit der Web Locks API serialisiert. Der zuletzt gelesene Rohdatenstand beider bisherigen Schlüssel wird vor jedem Schreibvorgang verglichen. Veraltete Tabs müssen nach Sicherung offener Eingaben neu geladen werden.
- Ein aktueller Browser mit Web Locks (sicherer Kontext, in der Regel HTTPS) ist für Schreibzugriffe erforderlich. Ohne API oder bei nicht sicher wiederherstellbarem Journal arbeitet die App nur lesend. Vor einem Update alte Versionen und andere Tabs schließen: ältere Versionen respektieren die neue Sperre nicht.
- Gemeinsamer Import: lokales Wiederherstellungsjournal vor dem ersten Schreiben; bei Fehlern Rückrollen, bei unterbrochenem Rückrollen Journal behalten und beim nächsten Start erneut versuchen. Ist der Speicher weiterhin blockiert oder voll, ist manuelle Wiederherstellung erforderlich.
- Ungültige Originaldaten bleiben unverändert. Vor einem ausdrücklich bestätigten Import bzw. Zurücksetzen, der beschädigte Daten ersetzt, wird der ursprüngliche Rohdatenstand lokal archiviert. Schlägt die Archivierung fehl, wird die Ersetzung blockiert.
- Unter Datensicherung steht ein separater Originaldaten-/Notfallexport zur Verfügung. Er enthält Rohdaten, gegebenenfalls das Journal und das lokale Archiv im Klartext; er ist kein normaler Import. Bei Lesefehlern wird kein scheinbar vollständiges Standardbackup erzeugt. Notfallarchive geschützt aufbewahren und nicht ins öffentliche Repository hochladen.
- Keine Cloud-Synchronisierung oder Verschlüsselung. Browserdaten können weiterhin durch Löschen, Geräteverlust oder ältere App-Versionen verloren gehen. Regelmäßige externe Sicherungen bleiben notwendig.

## Regressionstests (2.0.1)

`node tests/storage.test.cjs` (Node.js 22; keine zusätzlichen Bibliotheken). 16 Prüfungen: Syntax, leere Initialisierung, alte Datenformate und 16 Bereiche, Schreibkonflikt, Journal-/Rollback-Fehler, Neustart-Recovery, Originaldatenarchiv und Schreibsperren-Anbindung. Die identische Testsuite bestand in einer isolierten JavaScript-Testumgebung mit simuliertem Storage; noch kein realer Multi-Tab-/Mobilbrowser-Test für 2.0.1. GitHub Actions führt die Suite bei Push und Pull Request aus. Den tatsächlichen Laufstatus auf GitHub prüfen, bevor eine Freigabe erfolgt.
