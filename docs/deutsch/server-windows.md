# Den Flow Server unter Windows installieren

Diese Anleitung richtet einen Flow Server auf einem Windows-PC ein (Windows 10
oder 11, 64 Bit). Das Setup bringt alles mit, was der Server braucht: Vorher
musst du nichts anderes installieren.

Für einen Raspberry Pi oder einen anderen Linux-Rechner siehe
[Den Flow Server unter Linux installieren](server-linux.md).

## Installieren

1. Lade `Flow-Windows-Server-Setup.<version>.exe` von der
   [Releases-Seite](https://github.com/Ceeser1/Flow/releases) herunter.
2. Melde dich bei Windows mit dem Konto an, unter dem der Server laufen soll,
   und starte dann das Setup. Zeigt Windows **„Der Computer wurde durch
   Windows geschützt“**, klicke auf **Weitere Informationen** und dann auf
   **Trotzdem ausführen**. Windows fragt einmal nach Administratorrechten.
3. Nachdem es seine Dateien kopiert hat, fragt das Setup (auf Englisch), wie
   der Server eingerichtet werden soll:

| Frage | Was du antwortest |
|---|---|
| **Wie weit der Server erreichbar ist** | **1** = nur im Heimnetz. **2** = auch unterwegs über Tailscale: Installiere [Tailscale für Windows](https://tailscale.com/download) und melde dich an, das Setup wartet so lange. **4** = über das Internet mit einem eigenen Webserver oder Tunnel: Lies vorher [Flow unterwegs nutzen](server-remote-access.md). (Stufe 3 gibt es nur unter Linux.) |
| **Der Musikordner** | Enter behält `flow-music` in deinem Benutzerordner. |
| **Downloads durch den Server** | Optional. Mit **yes** können die Flow-Apps den Server Songs aus Links herunterladen lassen. Siehe [unten](#downloads-durch-den-server). |
| **Wohin neue Songs kommen** | Ob es eigene Ordner `Uploads` und `Downloads` gibt und ob hochgeladene Songs die Ordner behalten, in denen sie auf deinem PC lagen. |
| **Den Server im Netzwerk auffindbar machen** | **Yes**, damit die Apps den Server von selbst finden. |
| **Passwort** | Bei Stufe 1 und 2 optional, bei Stufe 4 Pflicht. |
| **Master-Admin** | **Yes**, mit deinem Namen und einer PIN. Mit diesem Profil kannst du den Server aus den Apps heraus verwalten (**Einstellungen → Administration**). |

Zum Schluss zeigt das Setup die Adresse des Servers für die Apps an.

### Was das Setup an deinem PC ändert

- Der Server startet mit Windows, schon bevor sich jemand anmeldet, und läuft
  ohne Fenster. Bleibt er stehen, wird er nach ein paar Sekunden neu
  gestartet.
- Die Windows-Firewall lässt die Flow-Apps aus deinem Heimnetz herein (bei
  Stufe 2 auch aus Tailscale).
- Ein **Symbol im Infobereich** zeigt, ob der Server läuft. Windows versteckt
  neue Symbole gern hinter dem Pfeil **^**: Zieh es neben die Uhr, damit es
  sichtbar bleibt.

Der Server läuft unter deinem Konto. Er kann also Musik auf lokalen
Laufwerken lesen, aber nicht auf Netzlaufwerken, die eine Anmeldung brauchen.

### Downloads durch den Server

Flow bringt das Download-Programm **yt-dlp** nicht mit. Wenn du mit yes
geantwortet hast:

1. Lade `yt-dlp.exe` aus dem
   [neuesten Release von yt-dlp](https://github.com/yt-dlp/yt-dlp/releases/latest)
   herunter.
2. Leg die Datei in den Ordner, den das Setup öffnet
   (`%LOCALAPPDATA%\Flow\server\tools`).

Der Server hält yt-dlp von selbst aktuell.

## Die Flow-Apps verbinden

Öffne in jeder Flow-App **Einstellungen → Flow Server** und setze den Haken
bei **Flow Server nutzen**. Die Apps finden den Server von selbst, wenn du ihn
im Setup im Netzwerk auffindbar gemacht hast. Sonst trag unter **Heimserver im
WLAN/LAN** seine Adresse ein, zum Beispiel `http://192.168.0.20:7878`. Gib das
Passwort ein, falls du eins festgelegt hast.

Gib dem PC in deinem Router eine feste IP-Adresse (eine
„DHCP-Reservierung“), damit sich seine Adresse nie ändert.

## Das Startmenü

| Eintrag | Was er tut |
|---|---|
| **Flow Server Settings** | Stellt die Fragen des Setups noch einmal |
| **Start / Stop / Restart Flow Server** | Startet, stoppt oder startet den Server neu |
| **Flow Server Log** | Öffnet das Log des Servers |
| **Flow Server Command Line** | Ein Fenster für die Befehle des Servers (siehe [Deinen Flow Server betreiben](server-manual.md#nützliche-befehle)) |
| **Flow Server Tray Icon** | Zeigt das Symbol im Infobereich wieder an, nachdem es geschlossen wurde |
| **Uninstall Flow Server** | Entfernt den Server |

Dieselben Möglichkeiten findest du mit einem Rechtsklick auf das Symbol im
Infobereich.

## Den Server aktualisieren

Lade die neue `Flow-Windows-Server-Setup.<version>.exe` herunter und starte
sie. Sie fragt, was sie tun soll:

- **Only update**: Alles bleibt so, wie es eingerichtet ist.
- **Reinstall (change config)**: alle Fragen noch einmal. Mit Enter behältst
  du jeweils die bisherige Antwort.
- **Uninstall**: entfernt den Server.

Deine Bibliothek (`%LOCALAPPDATA%\Flow\server`) und deine Songs werden nie
angetastet, auch nicht beim Deinstallieren.

## Nächste Schritte

- [Flow unterwegs nutzen](server-remote-access.md)
- [Deinen Flow Server betreiben](server-manual.md): Passwort, Profile, Backups und nützliche Befehle
