# Flow-Anleitungen

Alle Flow-Dateien findest du auf der [Releases-Seite](https://github.com/Ceeser1/Flow/releases).
Lade die Datei für dein Gerät herunter und folge dann der passenden Anleitung.

## Die Flow-App

| Du hast | Download | Anleitung |
|---|---|---|
| Einen Windows-PC | `Flow-Windows-Client-Setup.<version>.exe` | [Flow unter Windows installieren](install-windows.md) |
| Einen Linux-PC (Debian, Ubuntu, Mint, …) | `Flow-Linux-Deb-Setup.<version>_amd64.deb` | [Flow unter Linux installieren](install-linux.md) |
| Einen Linux-PC (alle anderen) | `Flow-Linux-AppImage.<version>.AppImage` | [Flow unter Linux installieren](install-linux.md) |
| Ein Android-Handy | `Flow-Android.<version>.apk` | [Flow auf Android installieren](install-android.md) |
| Ein iPhone | `Flow-iOS.<version>.ipa` | [Flow auf dem iPhone installieren](install-iphone.md) |
| Einen Webserver, um Flow im Browser zu nutzen | `Flow-Web-Player.<version>.zip` | [Den Web-Player einrichten](install-web-player.md) |

Die Apps für Windows und Linux kommen auch ohne Server aus und spielen die
Musik auf dem jeweiligen PC. Die Handy-Apps und der Web-Player spielen von
einem **Flow Server**.

Die Flow-Apps sind auf Deutsch, wenn dein Gerät auf Deutsch eingestellt ist;
du kannst die Sprache auch unter **Einstellungen → Allgemein → Sprache**
wählen. Diese Anleitungen nennen die deutschen Bezeichnungen. Die
Installationsprogramme des Servers gibt es nur auf Englisch.

## Der Flow Server (optional)

Ein Flow Server hält deine Musikbibliothek auf einem Rechner bei dir zu Hause
und streamt sie auf all deine Geräte. Jede Person kann ein eigenes Profil mit
eigenen Playlists haben.

| Der Server läuft auf | Download | Anleitung |
|---|---|---|
| Einem Raspberry Pi oder einem anderen Linux-Rechner | `Flow-Linux-Server.<version>.tar.gz` | [Den Flow Server unter Linux installieren](server-linux.md) |
| Einem Windows-PC | `Flow-Windows-Server-Setup.<version>.exe` | [Den Flow Server unter Windows installieren](server-windows.md) |

Nach der Installation:

- [Flow unterwegs nutzen](server-remote-access.md): über Tailscale oder über das Internet mit deiner eigenen Domain
- [Deinen Flow Server betreiben](server-manual.md): Passwort, Profile und Admins, Backups, der Musikordner, Downloads, nützliche Befehle
- [Flow mit Alexa steuern](alexa.md) (Datei `Flow-Alexa-Skill.<version>.zip`)

Für Entwickler: die [API des Flow Servers](server-api.md) mit allen Routen,
die der Server kennt.

## Welche Version?

Nimm für die Apps und den Server immer dieselbe Version. `<version>` steht in
den Dateinamen für die Versionsnummer, zum Beispiel `6.0.0`.
