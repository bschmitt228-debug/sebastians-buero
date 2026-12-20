# Sebastians Büro – Version 2.0.1

Deutschsprachige responsive Einzeldatei-Web-App. `index.html` enthält die Projektzentrale und sämtliche 16 bisherigen Betriebsbereiche. Die Anwendung startet ohne eingebettete Beispiel-, Test- oder Produktivdaten. Testdatensätze befinden sich ausschließlich in den isolierten Tests.

## Bestehende Funktionen und Datenformate

Erhalten bleiben Dashboard, Projekte, Aufgaben, Termine, Prioritäten, Budget, Dokumentverweise, Suche und Filter sowie die 16 Betriebsbereiche einschließlich Schnellerfassung, Bearbeitung, Quittieren und Löschen. Beim Löschen eines Projekts bleiben verknüpfte Einträge erhalten und werden „Ohne Projekt“ zugeordnet.

| Bestand / Sicherung | Unverändertes Format |
| --- | --- |
| Büro-Einträge | Browser-Schlüssel `buero`; Array mit `area`, `text`, `due`, `done` |
| Projektzentrale | Browser-Schlüssel `projektzentrale.v1`; Objekt mit `version: 1` und `projects`, `tasks`, `events`, `budgets`, `docs` |
| Gemeinsame Sicherung | JSON mit `format: "sebastians-buero.v2"`, `projektzentrale` und `buero` |
| Alte Büro-Sicherung | Einzelnes Büro-Array; ersetzt ausschließlich Büro-Einträge |
| Alte Projekt-Sicherung | Einzelnes Projektobjekt mit `version: 1`; ersetzt ausschließlich Projektdaten |
| Originaldaten / Notfallarchiv | `sebastians-buero.raw-recovery.v1` mit unveränderten Rohdaten, Journal und lokalem Archiv zur manuellen Rettung |

Beim Lesen bleiben gespeicherte Originalbytes einschließlich Leerzeichen unverändert. Zusätzliche JSON-Felder in kompatiblen vorhandenen Daten bleiben beim Bearbeiten und Sichern erhalten. Bekannte Felder und Projektzuordnungen werden weiterhin geprüft. Der normale Export liest den aktuellen gespeicherten Stand, auch wenn der exportierende Tab noch eine ältere Ansicht zeigt. Offene, noch nicht gespeicherte Formulare gehören nicht zur Datensicherung.

Dokumente sind Links, keine Dateiablage. Es gibt keinen Server, keine Anmeldung, keine geräteübergreifende Synchronisierung, keine automatischen Benachrichtigungen und keinen automatischen Mailabruf.

## Betrieb und Aktualisierung

Für Schreibzugriffe ist ein Browser mit Web Locks erforderlich; die App muss in einem geeigneten sicheren Browserkontext laufen, normalerweise über HTTPS oder einen lokalen Entwicklungsserver. Fehlen Web Locks oder ist der Speicher nicht sicher wiederherstellbar, bleibt die App im Lesebetrieb. Lesbare Daten können weiterhin exportiert werden.

Browserdaten sind an den jeweiligen Browser, das Profil und den Ursprung der Adresse gebunden. Vor einem Wechsel der Adresse oder Browserumgebung aus der alten Version exportieren und anschließend importieren. Ein Update der HTML-Datei allein überträgt keine Daten zwischen Geräten oder Browserprofilen.

**Vor dem Update ältere App-Versionen und Tabs schließen.** Der gegenseitige Schreibschutz wirkt für Versionen, die dieselbe Web-Lock-Sperre verwenden. Alte Anwendungen, andere Skripte und manuelle Änderungen am Browser-Speicher können diese Sperre nicht automatisch beachten.

## Schutz vor paralleler Bearbeitung

Alle schreibenden Aktionen verwenden dieselbe Browser-Sperre. Vor dem Schreiben werden die Originalwerte beider Datenschlüssel mit dem zuletzt gelesenen Stand verglichen. Hat ein anderer Tab Daten gespeichert, wird die veraltete Änderung verweigert; das offene Formular bleibt mit seinen Eingaben erhalten. Bei belegter Sperre kann der Vorgang erneut versucht werden. Nach einem echten Datenkonflikt offene Eingaben kopieren und die Seite neu laden.

Auch normale Sicherungen und Notfallexporte verwenden die Sperre. Während ein anderer Tab schreibt, wird kein möglicherweise gemischter Export erzeugt; die App bittet um erneuten Versuch. Ohne Web Locks werden nur lesende Exporte angeboten und die Rohwerte auf unveränderten Stand geprüft. Nicht kooperierende ältere Anwendungen bleiben eine technische Grenze.

Büro-Entwürfe bleiben auch erhalten, wenn ein anderer Listeneintrag quittiert oder gelöscht wird. Ein Darstellungsfehler nach einem bereits bestätigten Speichern setzt den erfolgreich gespeicherten Arbeitsstand nicht zurück.

## Sicherung, Import und Wiederherstellung

1. Unter **Datensicherung → Sicherung herunterladen** regelmäßig eine externe JSON-Datei erstellen und geschützt aufbewahren. Sie enthält beide Datenbestände im Klartext.
2. Beim Import wird die gesamte Datei vor der Bestätigung geprüft. Ungültige Formate, unzulässige Felder, widersprüchliche Zuordnungen oder eine abgebrochene Bestätigung ändern keine Daten. Die Dateigrenze beträgt 20 MB.
3. Vor jeder bestätigten Ersetzung und vor dem Zurücksetzen der Projektdaten wird der bisherige Rohdatenstand lokal archiviert. Das gilt auch für noch gültige Daten. Kann dieses Archiv nicht gelesen, erweitert oder bestätigt gespeichert werden, wird nichts ersetzt. Ein unveränderter Import benötigt keinen zusätzlichen Archiveintrag.
4. Jede tatsächliche Änderung erhält vor dem ersten Schreiben ein geprüftes Wiederherstellungsjournal. Bei Fehlern vor dem bestätigten Abschluss wird der eindeutig erkennbare Vorher-Zustand wiederhergestellt. Kann das Rückrollen nicht abgeschlossen werden, bleibt das Journal erhalten und weitere Änderungen werden blockiert.
5. Beim Neustart unter derselben Sperre wird ein offener Vorgang erneut geprüft. Ein bereits bestätigter Abschluss bleibt erhalten; ein Fehler beim Entfernen seines Journals führt nicht zum Zurückrollen erfolgreicher Änderungen. Bis zur sicheren Bereinigung fordert die App zum Neuladen auf.

Die öffentlichen Daten- und Sicherungsformate ändern sich nicht. Das interne Journal unter `sebastians-buero.transaction.v1` verwendet nun `version: 2` mit Vorher-/Nachher-Werten, betroffenen Schlüsseln und Abschlussstatus. Das bestehende Archiv unter `sebastians-buero.recovery.v1` wird fortgeführt.

Das Journal benötigt zusätzlichen freien Browser-Speicher. Ist dieser zu knapp oder blockiert, wird die Änderung vor einer Ersetzung der Originaldaten verweigert. Lokale Archive werden nicht automatisch gelöscht oder gekürzt. Browserdatenlöschung und Geräteverlust betreffen auch diese Archive; sie ersetzen keine externe Sicherungsdatei.

### Beschädigte oder widersprüchliche Daten

Nicht lesbare Originaldaten werden nicht durch leere Ausgangswerte überschrieben. Vor einer ausdrücklich bestätigten Ersetzung müssen auch diese Originalbytes erfolgreich archiviert werden.

Ist ein Journal beschädigt oder passt der vorhandene Datenstand weder zum dokumentierten Vorher- noch zum vorgesehenen Nachher-Zustand, bleiben Daten und Journal unverändert. Die App versucht keine automatische Überschreibung möglicherweise späterer Änderungen.

Alte Journale der Version 1 enthalten keine Nachher-Werte. Sie werden automatisch nur dann entfernt, wenn die vorhandenen Daten bereits genau ihrem Vorher-Zustand entsprechen. Andernfalls ist eine manuelle Prüfung erforderlich.

**Originaldaten / Notfallarchiv exportieren** bewahrt die Rohdaten sowie gegebenenfalls das Journal und frühere lokale Stände. Das Notfallarchiv ist keine normale Importsicherung. Bei unlesbaren Originalen oder einem offenen Journal bietet ein normaler Export stattdessen dieses ausdrücklich gekennzeichnete Archiv an. Können die Daten nicht vollständig gelesen werden, wird keine scheinbar vollständige Datei erzeugt. Beschädigte Archive werden ebenfalls nicht überschrieben.

Keine vertraulichen Betriebsdaten oder Sicherungen in das öffentliche Repository laden. Die Anwendung verschlüsselt Sicherungen nicht.

## Entwicklung und Regressionstests

Voraussetzung für die Entwicklungstests: Node.js 22 oder neuer. Die Anwendung selbst bleibt eine einzelne HTML-Datei ohne Laufzeitabhängigkeiten.

```bash
# Speicher- und Anwendungslogik; keine zusätzlichen Bibliotheken erforderlich
npm run test:storage

# Reproduzierbare Browser-Testabhängigkeiten installieren
npm ci --ignore-scripts --no-audit --no-fund
npx playwright install --with-deps chromium

# Gesamte Testsuite
npm test
```

Für einen bereits installierten passenden Chromium-Browser kann beim lokalen Test `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` gesetzt werden. Der Browser-Test startet einen temporären HTTP-Server ausschließlich auf `127.0.0.1` und verwendet getrennte, temporäre Browserprofile. Er öffnet keinen Benutzerbrowser und greift nicht auf dessen Daten zu.

| Testsuite | Prüft insbesondere |
| --- | --- |
| `tests/storage.test.cjs` | Syntax, exakte Originalwerte, veraltete Clients, beide Datenschlüssel, fehlerhafte und still verworfene Schreibvorgänge, Journalvalidierung, Unterbrechungen vor und nach dem Abschluss, Rückrollen, Wiederanlauf, abweichende spätere Daten, alte Journale und Archivschutz |
| `tests/app.test.cjs` | Tatsächliche Formular- und Anwendungslogik, Zusatzfelder, Feldvalidierung, bestätigte Speicherung trotz anschließendem Darstellungsfehler, Rücksetzen bei Speicherfehlern, beschädigte Originale und Schreibsperren |
| `tests/browser.test.cjs` | Echte Chromium-Tabs mit gemeinsamem `localStorage` und Web Locks, gleichzeitige Änderungen, erhaltene Entwürfe, CRUD-Funktionen, alte Formate, Export/Import, Speicherfehler, Wiederanlauf, Profil-Neustart sowie Desktop- und Smartphone-Viewport |

Alle Datensätze in den Tests sind ausdrücklich als `TEST ONLY` gekennzeichnet. Die Browsertests verwenden echten Browser-Speicher; bestimmte Fehler werden gezielt injiziert, um Quoten-, Lese- und Wiederherstellungsfehler zu prüfen. Die Tests ersetzen weder eine Prüfung auf einem physischen Smartphone noch einen Test sämtlicher Browser-Engines oder eine Produktivfreigabe.

## GitHub Actions und Pull Request

[Pull Request #1](https://github.com/bschmitt228-debug/sebastians-buero/pull/1) enthält die Änderungen auf `development/v2.0`. `main` wird durch diesen Entwicklungsauftrag nicht verändert; es erfolgt kein Merge.

[GitHub Actions](https://github.com/bschmitt228-debug/sebastians-buero/actions/workflows/regression.yml) führt bei Push auf `development/v2.0` und Pull Requests gegen `main` getrennte Jobs für Speicher-/Anwendungslogik und echte Browsertests aus. Der Workflow verwendet ausschließlich lesende Repository-Rechte, unveränderlich referenzierte Actions-Versionen und die festgeschriebenen npm-Abhängigkeiten. Er führt keine Bereitstellung aus. Maßgeblich für den Prüfstatus sind die Ergebnisse am jeweils neuesten PR-Commit.
