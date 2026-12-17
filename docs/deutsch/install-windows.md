# Flow unter Windows installieren

Flow läuft unter Windows 10 und 11 (64 Bit).

## Installieren

1. Lade `Flow-Windows-Client-Setup.<version>.exe` von der
   [Releases-Seite](https://github.com/Ceeser1/Flow/releases) herunter.
2. Starte die Datei. Zeigt Windows **„Der Computer wurde durch Windows
   geschützt“**, klicke auf **Weitere Informationen** und dann auf
   **Trotzdem ausführen**. Diese Meldung zeigt Windows bei Programmen, die es
   noch nicht kennt.
3. Wähle den Installationsordner (oder behalte `C:\Program Files\Flow`) und
   schließe die Installation ab. Windows fragt einmal nach
   Administratorrechten.
4. Starte Flow über das Startmenü oder die Verknüpfung auf dem Desktop.

## Deine Musik hinzufügen

Flow legt seine Songs in **`Music\FlowPlayer`** in deinem Benutzerordner ab
(im Explorer heißt der Ordner `Music` „Musik“).

- **Songs, die du schon hast:** Öffne **Songs hinzufügen** und wähle
  **Lokale Datei(en) öffnen** oder **Lokalen Ordner öffnen**. Du kannst
  Musikdateien auch direkt nach `Music\FlowPlayer` kopieren; Flow nimmt sie
  dann von selbst auf.
- **Songs aus einem Link:** Dafür brauchst du ein zusätzliches Programm, das
  Flow nicht mitbringt. Der Knopf **Downloads?** auf der Seite
  „Songs hinzufügen“ erklärt, was du brauchst und wohin es gehört.

Für einen anderen Musikordner öffnest du **Einstellungen → Medienverwaltung**
und klickst neben **Lokale Dateien** auf **Ändern**.

## Mit einem Flow Server verbinden (optional)

Wenn du einen [Flow Server](README.md#der-flow-server-optional) hast:

1. Öffne **Einstellungen → Flow Server** und setze den Haken bei
   **Flow Server nutzen**.
2. Flow sucht den Server in deinem Heimnetz. Findet Flow ihn nicht, trag
   unter **Heimserver im WLAN/LAN** die Adresse ein, die der Server bei der
   Installation angezeigt hat, zum Beispiel `192.168.0.20:7878`.
3. Gib das Passwort des Servers ein, falls er eins hat.
4. Hat der Server Profile, wähle deins aus (oder leg ein neues an).

Die Songs auf diesem PC werden auf den Server hochgeladen, damit du auf jedem
Gerät dieselbe Bibliothek hast. Löschst du einen Song auf diesem PC, bleibt er
auf dem Server erhalten.

## Aktualisieren

Lade die neue `Flow-Windows-Client-Setup.<version>.exe` herunter und starte
sie. Sie installiert über die alte Version. Deine Songs, Playlists und
Einstellungen bleiben erhalten.

## Deinstallieren

Über **Einstellungen → Apps** in Windows oder über **Uninstall Flow** im
Startmenü. Deine Musik in `Music\FlowPlayer` und Flows Daten in
`%LOCALAPPDATA%\Flow` werden dabei nicht gelöscht. Lösch diese Ordner selbst,
wenn du sie nicht mehr brauchst.
