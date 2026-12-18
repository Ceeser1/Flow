# Flow mit Alexa steuern

Steuere Flow per Sprache, über einen Echo oder die Alexa-App auf deinem
Handy: pausieren, weiterspringen, die Lautstärke ändern, eine Playlist oder
einen Song beim Namen abspielen oder fragen, was gerade läuft.

Der Alexa-Skill gehört dir: Er läuft im Entwicklungsmodus auf deinem
Amazon-Konto. Er braucht keine Freigabe durch Amazon, kein AWS-Konto und
keine Kontoverknüpfung. Amazon spricht direkt mit deinem Flow Server.

## Was du brauchst

- **Einen Flow Server, der aus dem Internet über https erreichbar ist**, also
  Stufe 3 oder 4 (siehe
  [Flow unterwegs nutzen](https://github.com/Ceeser1/Flow/blob/main/docs/deutsch/server-remote-access.md)).
  Bei Stufe 1 oder 2 erreicht Amazon den Server nicht, und der Skill kann
  nicht funktionieren.
- **Eine Flow-App, die geöffnet und mit dem Server verbunden ist** (PC, Handy
  oder Web-Player). Diese App spielt ab, was du dir von Alexa wünschst.
- **Dein Amazon-Konto:** das, mit dem dein Echo oder deine Alexa-App läuft.
  Mit demselben Konto meldest du dich auf Amazons Entwicklerseite an. Das ist
  kostenlos.
- **Die beiden Dateien des Skills** aus `Flow-Alexa-Skill.<version>.zip` von
  der [Releases-Seite](https://github.com/Ceeser1/Flow/releases):
  `interactionModels/de-DE.json` (Deutsch) und `interactionModels/en-US.json`
  (Englisch).

Einen Echo brauchst du nicht: Die Alexa-App auf dem Handy funktioniert
genauso.

## Den Skill einrichten (einmalig, etwa 20 Minuten)

Die Alexa Developer Console gibt es nur auf Englisch; die Bezeichnungen unten
stehen deshalb so, wie sie dort heißen.

1. Öffne die [Alexa Developer Console](https://developer.amazon.com/alexa/console/ask)
   und melde dich mit deinem Amazon-Konto an. Beim ersten Mal musst du den
   Entwicklerbedingungen zustimmen.
2. Klicke auf **Create Skill** und fülle aus:
   - **Name:** `Flow`
   - **Primary locale:** **German (DE)** oder **English (US)**, je nachdem,
     welche Sprache dein Echo oder deine Alexa-App spricht
   - **Experience:** Other. **Model:** Custom. **Hosting:** Provision your own
   - **Template:** Start from Scratch
3. Geh zu **Build → Interaction Model → JSON Editor**. Zieh `de-DE.json` (oder
   `en-US.json`) hinein und klicke dann auf **Save** und **Build skill**.
4. Geh zu **Build → Endpoint**, wähle **HTTPS** und trag unter **Default
   Region** die Adresse deines Servers ein:
   ```
   https://<Internetadresse deines Servers>/api/alexa
   ```
   In Flow steht das unter **Einstellungen → Flow Server → Alexa verbinden**
   bei Schritt 3. Am PC legt der Knopf **Kopieren** dort die vollständige
   Adresse deines Servers in die Zwischenablage. Wähle beim Zertifikat **My
   development endpoint has a certificate from a trusted certificate
   authority**. Klicke auf **Save**.
5. Öffne den Tab **Test** und stell **Skill testing is enabled in** auf
   **Development**.

Der Skill funktioniert jetzt auf jedem Echo und in jeder Alexa-App, die mit
diesem Amazon-Konto angemeldet sind. In der Alexa-App findest du ihn unter
**Mehr → Skills & Spiele → Deine Skills → Entwickler**.

**Optionale Extras:**

- **Eine zweite Sprache:** Öffne oben im Sprachmenü **Language settings**,
  füge die Sprache hinzu und lade für sie auf dieselbe Weise die andere
  JSON-Datei. Englisch (UK) und die anderen englischen Varianten können
  ebenfalls `en-US.json` nutzen.
- **Mehrere Personen an einem Echo:** Schalte **Skill Personalization** ein
  (im Menü links im Tab Build). Alexa sagt Flow dann, wessen Stimme sie gehört
  hat (bei Personen mit einer Alexa-Stimm-ID), und jede Person kann ihr
  eigenes Flow-Profil verbinden.
- **Dein eigener Proxy (Stufe 4)** muss `POST /api/alexa` unverändert an den
  Server weitergeben, auch die Header `SignatureCertChainUrl` und
  `Signature-256`.

### Warum der Skill „flo“ heißt

Der Aufrufname (Invocation Name) des Skills in den JSON-Dateien ist `flo`. Du
sagst trotzdem „Flow“, aber Alexa schreibt das Gehörte etwa jedes zweite Mal
als „Flo“, und der Name `flow` würde dann nicht greifen. Mit `flo` klappt
beides. Für einen eigenen Namen änderst du ihn in der JSON-Datei, bevor du
sie lädst, oder später unter **Build → Invocations**.

## Dein Flow-Profil verbinden (einmal pro Profil)

1. Öffne in Flow **Einstellungen → Flow Server** und klicke auf **Alexa
   verbinden**. Ein vierstelliger Code erscheint. Er gilt einmal, für
   10 Minuten.
2. Sag zu deinem Echo oder in der Alexa-App, mit deinem Code:
   **„Alexa, sag Flow verbinde 4821“**
   (auf Englisch: **„Alexa, tell Flow to connect 4821“**).
3. Alexa antwortet „Verbunden“, und Flow zeigt die Alexa als verbunden an.

Mit der ersten Verbindung erfährt der Server auch, welcher Skill deiner ist;
ab dann antwortet er nur noch diesem Skill. **Trennen** im selben Fenster
löst die Verbindung wieder. Deaktivierst du den Skill in der Alexa-App und
aktivierst ihn wieder, sieht Amazon ihn als neuen Skill: Verbinde dich dann
noch einmal.

## Was du sagen kannst

Sag immer den Namen des Skills dazu. Ein einfaches „Alexa, lauter“ ändert die
Lautstärke des Echos selbst, nicht die von Flow.

| Deutsch | Englisch |
|---|---|
| Alexa, sag Flow Pause / weiter / stopp | Alexa, tell Flow to pause / resume / stop |
| Alexa, sag Flow nächster Song / vorheriger Song | Alexa, tell Flow next song / previous song |
| Alexa, sag Flow von vorne | Alexa, tell Flow to start over |
| Alexa, sag Flow lauter / leiser | Alexa, tell Flow louder / quieter |
| Alexa, sag Flow Lautstärke 40 | Alexa, tell Flow to set the volume to 40 |
| Alexa, sag Flow spiel Playlist Abendmix | Alexa, tell Flow to play playlist Evening Mix |
| Alexa, sag Flow spiel das Lied In the End | Alexa, tell Flow to play the song In the End |
| Alexa, sag Flow spiel den Song In the End von Linkin Park | Alexa, tell Flow to play the song In the End by Linkin Park |
| Alexa, sag Flow spiel meine Favoriten / alle Songs | Alexa, tell Flow to play my favourites / all songs |
| Alexa, sag Flow Zufallswiedergabe an / aus | Alexa, tell Flow shuffle on / off |
| Alexa, sag Flow Wiederholen an / aus | Alexa, tell Flow repeat on / off |
| Alexa, frag Flow was läuft | Alexa, ask Flow what's playing |
| Alexa, öffne Flow (dann mehrere Befehle nacheinander) | Alexa, open Flow |

- **Welches Gerät spielt:** das Flow deines Profils, das gerade spielt. Spielt
  keines, das zuletzt gespielt hat; sonst irgendeins, das verbunden ist.
- **Playlist-Namen** müssen nicht genau stimmen: „Abendmix“ findet auch
  „Abend Mix“. Deine eigenen Playlists kommen zuerst, dann die, die mit dir
  geteilt sind.
- **Songs:** Sag „Lied“, „Song“ oder „Titel“ vor den Titel (auf Englisch:
  „song“, „title“ oder „track“). Haben mehrere Songs diesen Titel, häng „von“
  und den Interpreten an; sonst läuft der neueste, und Alexa sagt, von wem er
  ist. Nach dem Song spielt Flow mit „Alle Songs“ weiter.
- **Lauter und leiser** ändern die Lautstärke um 10.
- **Handys:** Flow folgt Alexa, solange es geöffnet ist. Sobald das Handy Flow
  im Hintergrund schlafen legt, sagt Alexa, dass das Gerät nicht antwortet.

## Wenn etwas nicht klappt

- **„Bei der Antwort des angeforderten Skills ist ein Problem aufgetreten“:**
  Amazon hat von deinem Server keine brauchbare Antwort bekommen. Prüfe, ob
  der Endpoint deine https-Adresse mit `/api/alexa` am Ende ist und ob der
  Server auf Stufe 3 oder 4 läuft. Im Log des Servers steht eine Zeile, die
  mit `Alexa:` beginnt und mehr verrät (unter Linux: `journalctl -u
  flow-server`; unter Windows: **Flow Server Log** im Startmenü).
- **„Diese Alexa ist noch nicht mit Flow verbunden“:** Verbinde dein Profil
  (siehe oben). Die Verbindung gehört zu dem Profil, das den Code angefordert
  hat.
- **„Gerade ist kein Flow von … mit dem Server verbunden“:** Öffne Flow auf
  einem Gerät, das mit diesem Profil angemeldet ist.

## Datenschutz

- Der Server speichert die ID des Skills und für jede Verbindung Amazons
  Benutzer-ID (und die Stimm-ID, falls Alexa die Stimme kennt), das
  Flow-Profil und den Zeitpunkt der Verbindung.
- Amazon hört, was du zu Alexa sagst, auch Playlist- und Songnamen, und die
  Antworten von Flow (beim „Was läuft“ den Songtitel). Sonst verlässt nichts
  aus deiner Bibliothek den Server.
