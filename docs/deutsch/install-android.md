# Flow auf Android installieren

Flow spielt die Songs deines [Flow Servers](README.md#der-flow-server-optional)
und Songs, die auf dem Handy selbst liegen. Auch bei ausgeschaltetem
Bildschirm spielt es weiter.

**Du brauchst:** Android 8 oder neuer und ein aktuelles **Android System
WebView** (auf Handys mit Play Store hält es sich von selbst aktuell).

## Installieren

Flow gibt es nicht im Play Store. Du installierst die Datei selbst.

1. Lade `Flow-Android.<version>.apk` auf dem Handy von der
   [Releases-Seite](https://github.com/Ceeser1/Flow/releases) herunter oder
   kopier sie per USB aufs Handy.
2. Tippe auf die Datei. Android fragt, ob dein Browser (oder deine
   Dateien-App) unbekannte Apps installieren darf: Erlaube es, geh zurück und
   tippe auf **Installieren**.
3. Öffne Flow.

## Mit deinem Flow Server verbinden

Beim ersten Start sucht Flow deinen Flow Server im Heimnetz. Findet Flow ihn
nicht, hast du zwei Möglichkeiten:

- **QR-Code scannen:** Öffne auf einem Gerät, das schon verbunden ist,
  **Einstellungen → Flow Server → Teilen**. Scanne diesen Code auf dem Handy
  mit **QR-Code scannen**.
- **Adresse eintippen:** die Adresse, die der Server bei der Installation
  angezeigt hat, zum Beispiel `192.168.0.20:7878`, und das Passwort, falls er
  eins hat.

Wähle danach dein Profil aus, falls der Server Profile hat.

## Flow im Hintergrund spielen lassen

Android beendet Apps im Hintergrund, um Akku zu sparen, und manche Handys
(darunter die von Samsung) sind dabei besonders streng. Wenn zum ersten Mal
Musik läuft, bietet Flow **Hintergrundnutzung erlauben** an: Tippe darauf und
erlaube es.

Prüfe auf einem **Samsung**-Handy außerdem **Einstellungen → Akku →
Hintergrundnutzungslimits**: Flow darf weder bei den **inaktiven Apps** noch
bei den **Apps im Tiefschlaf** stehen.

Du findest das in Flow jederzeit wieder unter **Einstellungen → App →
Wiedergabe bei ausgeschaltetem Bildschirm**.

## Songs hinzufügen

- **Einen Link an Flow teilen** (Teilen → Flow, aus YouTube oder einem
  Browser): Dein Flow Server lädt ihn herunter, wenn er für Downloads
  eingerichtet ist.
- **Songs, die schon auf dem Handy sind:** **Songs hinzufügen → Lokale
  Datei(en) öffnen** oder **Lokalen Ordner öffnen**.
- **Ohne Server hören:** Öffne eine Playlist und tippe auf **Download**. Ihre
  Songs bleiben dann auf dem Handy gespeichert.

## Aktualisieren

Lade die neue `Flow-Android.<version>.apk` herunter und installiere sie
genauso. Sie wird über die alte Version installiert. Deine Songs, Downloads und
Einstellungen bleiben erhalten.
