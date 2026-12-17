# Deinen Flow Server betreiben

Alles, was du brauchen könntest, nachdem der Server installiert ist. Das
meiste erledigst du in den Flow-Apps; für manches brauchst du die
[Befehle](#nützliche-befehle) des Servers.

## Profile

Mehrere Personen können sich einen Server teilen. Die Songs gehören allen,
aber jedes **Profil** hat eigene Playlists, Favoriten und Hörstatistiken.

- Profile legst du in den Apps unter **Einstellungen → Flow Server** an,
  benennst sie um oder löschst sie. Jedes Profil kann eine PIN haben.
- Ohne Profil nutzt du **Standard / Gemeinsam**.
- Ein neues Profil beginnt mit einer Kopie der Playlists von
  Standard / Gemeinsam.
- Ein Profil kann eine Playlist **teilen**. Die anderen sehen sie dann und
  können ihr **folgen**, und wer sie besitzt, kann ihnen erlauben, auch selbst
  Songs hinzuzufügen.
- Benennst du einen Song um oder löschst ihn, gilt das für alle.

## Admins

Ein Admin-Profil bekommt in den Einstellungen der Apps ganz unten den Bereich
**Administration**. Dort sieht ein Admin jedes Profil, jede Playlist samt
Besitzer, fehlgeschlagene Anmeldungen, die letzten Uploads und den
Papierkorb und legt die Regeln des Servers fest (wer Profile anlegen darf,
wer Songs für alle löschen darf). Ein Admin kann außerdem eine vergessene PIN
zurücksetzen, ein Profil auf allen Geräten abmelden, es deaktivieren oder löschen.

- Das erste Profil auf einem neuen Server wird automatisch Admin.
- Nur ein Profil mit PIN kann Admin sein.
- Der **Master-Admin** (einer pro Server) kann in den Apps zusätzlich das
  Passwort des Servers ändern und andere Profile zu Admins machen. Den
  Master-Admin legst du auf dem Server fest: im Installationsprogramm oder mit
  dem Befehl `admin master`.

## Passwort

Ohne Passwort kann jeder den Server nutzen, der ihn erreicht. Im Heimnetz ist
das oft in Ordnung. Bei Stufe 3 und 4 (Internet) ist ein starkes Passwort
Pflicht.

- Du setzt oder änderst es mit dem Befehl `set-password` oder als Master-Admin
  unter **Einstellungen → Administration**.
- Ein neues Passwort meldet alle Geräte ab. Auf jedem Gerät gibst du das neue
  Passwort einmal ein.
- Nach jedem falschen Passwort muss der nächste Versuch länger warten. Das
  Passwort zu erraten, würde deshalb Jahre dauern.

## Deine Songs

- **Songs hinzufügen** kannst du aus jeder Flow-App. Songs auf einem PC
  werden auf den Server hochgeladen.
- **Songs von Hand in den Musikordner kopieren** (übers Netzwerk, von einem
  USB-Stick): Der Server durchsucht den Ordner alle fünf Minuten, und sofort,
  wenn du in einer App auf **Jetzt synchronisieren** drückst. Unterordner
  funktionieren auch.
- **Cover und Lyrics** sucht der Server für jeden Song automatisch.
- **Gelöschte Songs** landen in `.flow-trash` im Musikordner und werden nach
  30 Tagen entfernt. Admins können sie unter **Administration → Papierkorb**
  zurückholen.

### Den Musikordner verschieben

Starte das Installationsprogramm noch einmal (**2 Reinstall**, unter Windows
**Flow Server Settings**) und gib den neuen Ordner an. Es fragt, ob alles aus
dem alten Ordner in den neuen verschoben werden soll. Die Songs behalten ihre
Playlists, Cover und Statistiken.

## Downloads durch den Server

Ist der Server für Downloads eingerichtet, zeigt die Seite **Songs hinzufügen**
in Flow **Download (Server)**. Der Server lädt die Songs im Hintergrund
herunter, auch wenn die App geschlossen ist, und hält sie bereit, bis du sie
in einer beliebigen App deines Profils zuschneidest, benennst und speicherst.

- Du kannst mehrere Downloads in die Warteschlange stellen; der Server
  arbeitet die Downloads aller Profile der Reihe nach ab.
- Eine Liste, die 30 Tage lang niemand anrührt, wird verworfen.
- Downloads schaltest du später ein oder aus, indem du das
  Installationsprogramm noch einmal startest.

## Backups

Der Server sichert seine Bibliothek einmal pro Woche und behält die letzten 6
Backups. Ein Backup enthält die Namen der Songs, die Playlists, Favoriten,
Statistiken und Profile, aber **nicht die Songdateien** selbst. Sichere
deinen Musikordner deshalb separat.

- **Jetzt sichern:** jeder Admin unter **Einstellungen → Administration →
  Backups** oder mit dem Befehl `backup`.
- **Wiederherstellen:** der Master-Admin an derselben Stelle oder mit dem
  Befehl `restore`. Der aktuelle Stand wird vorher gesichert.

## Den Server per QR-Code teilen

Öffne in einer verbundenen App **Einstellungen → Flow Server → Teilen**. Ein
Android-Handy scannt den Code mit **Scannen** und ist sofort verbunden, ohne
dass du Adresse oder Passwort eintippen musst. Das Passwort selbst steht nie
im Code: Bei einem Server mit Passwort funktioniert der Code nur einmal und
nur 10 Minuten lang. Auf einem Server ohne Bildschirm zeigt der Befehl `share`
den Code im Terminal an.

## Nützliche Befehle

**Unter Linux** führst du sie als dein normaler Benutzer aus. `flow-server`
steht unten für `node ~/Flow/apps/linux-server/src/main.js`:

```sh
node ~/Flow/apps/linux-server/src/main.js set-password
```

**Unter Windows** öffnest du **Flow Server Command Line** im Startmenü und
tippst `flow-server` und den Befehl ein.

| Befehl | Was er tut |
|---|---|
| `flow-server set-password` | Das Passwort des Servers setzen oder ändern |
| `flow-server clear-password` | Das Passwort entfernen (nur bei Stufe 1 und 2) |
| `flow-server devices` | Zeigt die angemeldeten Geräte |
| `flow-server profiles` | Zeigt die Profile und welche davon Admins sind |
| `flow-server profiles add "Name"` | Ein Profil anlegen |
| `flow-server admin master "Name" --create` | Ein Profil zum Master-Admin machen (und es bei Bedarf anlegen) |
| `flow-server admin grant "Name"` | Ein Profil zum Admin machen |
| `flow-server admin revoke "Name"` | Einem Profil die Admin-Rechte entziehen |
| `flow-server backup` | Jetzt ein Backup anlegen |
| `flow-server backups` | Die Backups auflisten |
| `flow-server restore <name>` | Ein Backup wiederherstellen |
| `flow-server share` | Den QR-Code für die Apps anzeigen |
| `flow-server doctor <adresse>` | Einen Server prüfen, der aus dem Internet erreichbar ist |
| `flow-server --help` | Alle Befehle |

**Nur unter Linux:**

| Befehl | Was er tut |
|---|---|
| `systemctl status flow-server` | Läuft der Server? |
| `sudo systemctl restart flow-server` | Den Server neu starten |
| `journalctl -u flow-server -f` | Das Log des Servers live mitlesen |
| `sh ~/Flow/apps/linux-server/install.sh` | Aktualisieren, die Einrichtung ändern oder deinstallieren |

## Wo was liegt

| | Linux | Windows |
|---|---|---|
| Musik | `~/flow-music` | `flow-music` in deinem Benutzerordner |
| Bibliothek, Einstellungen, Cover, Lyrics, Backups | `~/.local/share/flow-server` | `%LOCALAPPDATA%\Flow\server` |
| Log | `journalctl -u flow-server` | **Flow Server Log** im Startmenü |

Beim Deinstallieren des Servers werden Bibliothek und Musik nie gelöscht.

## Wenn etwas nicht funktioniert

- **Die Apps finden den Server nicht:** Tipp seine Adresse ein
  (**Einstellungen → Flow Server → Heimserver im WLAN/LAN**), zum Beispiel
  `192.168.0.20:7878`. Die automatische Suche funktioniert nicht über mehrere
  Router hinweg und nicht im Gast-WLAN.
- **Der Server startet nicht:** Schau in sein Log (siehe oben). Unter Linux
  zeigt `journalctl -u flow-server -n 30` die letzten Zeilen.
- **Zu Hause klappt es, unterwegs nicht:** Lies
  [Flow unterwegs nutzen](server-remote-access.md) und führe `doctor` von
  außerhalb deines Heimnetzes aus.
