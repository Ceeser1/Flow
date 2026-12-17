# Den Flow Server unter Linux installieren

Diese Anleitung richtet einen Flow Server auf einem Raspberry Pi oder einem
anderen Linux-Rechner ein (Raspberry Pi OS, Debian, Ubuntu oder jedes Linux
mit systemd). Führe alle Befehle **auf diesem Rechner** aus, als dein normaler
Benutzer (nicht als root).

Für einen Windows-PC siehe
[Den Flow Server unter Windows installieren](server-windows.md).

## 1. Node.js, ffmpeg und curl installieren

```sh
sudo apt update
sudo apt install -y nodejs ffmpeg curl
node -v
```

`node -v` muss **v18 oder neuer** anzeigen. Steht dort eine ältere Version,
installiere ein neueres Node.js von [nodejs.org](https://nodejs.org/).

## 2. Den Server auf den Rechner bringen

Lade `Flow-Linux-Server.<version>.tar.gz` von der
[Releases-Seite](https://github.com/Ceeser1/Flow/releases) herunter. Entweder
direkt auf dem Rechner:

```sh
cd ~
wget https://github.com/Ceeser1/Flow/releases/download/v<version>/Flow-Linux-Server.<version>.tar.gz
```

Oder kopier die Datei von deinem Windows-PC hinüber (in PowerShell auf dem PC;
`hostname -I` zeigt dir auf dem Server seine IP-Adresse):

```powershell
scp "$HOME\Downloads\Flow-Linux-Server.<version>.tar.gz" pi@192.168.0.20:~
```

## 3. Entpacken

```sh
mkdir -p ~/Flow ~/flow-music
tar xzf ~/Flow-Linux-Server.<version>.tar.gz -C ~/Flow --strip-components=1
```

- `~/Flow` ist der Ordner, aus dem der Server läuft. Behalte diesen Ordner.
- `~/flow-music` ist der Musikordner. Kopier deine Songs jetzt hinein oder lad
  sie später aus den Flow-Apps hoch.

## 4. Das Installationsprogramm starten

```sh
cd ~/Flow
sh apps/linux-server/install.sh
```

Das Installationsprogramm stellt ein paar Fragen (auf Englisch). Mit Enter
übernimmst du jeweils den Vorschlag.

| Frage | Was du antwortest |
|---|---|
| **Wie weit der Server erreichbar ist** | **1** = nur im Heimnetz. **2** = auch unterwegs über Tailscale (empfohlen). 3 und 4 stellen den Server ins Internet: Lies vorher [Flow unterwegs nutzen](server-remote-access.md). |
| **Der Musikordner** | Enter behält `~/flow-music`. |
| **Downloads durch den Server** | Optional. Mit **yes** können die Flow-Apps den Server Songs aus Links herunterladen lassen. Siehe [unten](#downloads-durch-den-server). |
| **Eigene Ordner für Uploads und Downloads** | **Yes** legt neue Songs in `Uploads/` und `Downloads/` im Musikordner ab. **No** legt sie direkt in den Musikordner. |
| **Ordnerstruktur beim Hochladen beibehalten** | **Yes** behält die Ordner, in denen ein Song auf deinem PC liegt (`Linkin Park/Hybrid Theory/In the End.mp3`). **No** speichert ihn als `Linkin Park - In the End.mp3`. |
| **Den Server im Netzwerk auffindbar machen** | **Yes**, damit die Apps den Server von selbst finden. |
| **Passwort** | Bei Stufe 1 und 2 optional. Ohne Passwort kann jeder in deinem Heimnetz den Server nutzen. |
| **Master-Admin** | **Yes**, mit deinem Namen und einer PIN. Mit diesem Profil kannst du den Server aus den Apps heraus verwalten (**Einstellungen → Administration**). |
| **Tailscale** (nur bei Stufe 2) | Öffne den angezeigten Link und melde dich bei deinem Tailscale-Konto an. |

Zum Schluss startet das Installationsprogramm den Server, richtet ihn so ein,
dass er mit dem Rechner startet, und zeigt die Adresse des Servers für die
Apps an.

### Downloads durch den Server

Flow bringt das Download-Programm **yt-dlp** nicht mit. Hast du mit yes
geantwortet, zeigt das Installationsprogramm zuerst einen rechtlichen Hinweis,
dann den Namen der yt-dlp-Datei für deinen Rechner (zum Beispiel
`yt-dlp_linux_aarch64` auf einem 64-Bit-Raspberry-Pi) und wartet. Öffne ein
**zweites Terminal** auf dem Server und installiere sie:

```sh
wget https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux_aarch64
sudo mv yt-dlp_linux_aarch64 /usr/local/bin/yt-dlp
sudo chmod +x /usr/local/bin/yt-dlp
```

(Nimm den Dateinamen, den das Installationsprogramm angezeigt hat.) Drück dann
im Installationsprogramm Enter. Der Server hält yt-dlp von selbst aktuell.

## 5. Prüfen, ob er läuft

```sh
systemctl status flow-server
```

Dort sollte **active (running)** stehen. Das Log zeigt die Adressen für die
Apps:

```sh
journalctl -u flow-server -n 30
```

## 6. Dem Server eine feste Adresse geben

Gib dem Server in deinem Router eine feste IP-Adresse (oft
„DHCP-Reservierung“ genannt), damit sich seine Adresse nie ändert.

## 7. Die Flow-Apps verbinden

Öffne in jeder Flow-App **Einstellungen → Flow Server** und setze den Haken
bei **Flow Server nutzen**. Die Apps finden den Server von selbst, wenn du ihn
im Installationsprogramm im Netzwerk auffindbar gemacht hast. Sonst trag unter
**Heimserver im WLAN/LAN** seine Adresse ein, zum Beispiel
`http://192.168.0.20:7878`. Gib das Passwort ein, falls du eins festgelegt
hast.

Für **Stufe 2 (Tailscale)**: Installiere Tailscale auf jedem Gerät und melde
dich beim selben Konto an. Verbinde dich einmal zu Hause; danach trägt Flow
die Adresse für unterwegs (**Remote-Server**) selbst ein.

## Den Server aktualisieren

Lade die neue `Flow-Linux-Server.<version>.tar.gz` herunter, entpacke sie über
`~/Flow` und starte das Installationsprogramm noch einmal:

```sh
tar xzf ~/Flow-Linux-Server.<version>.tar.gz -C ~/Flow --strip-components=1
sh ~/Flow/apps/linux-server/install.sh
```

Das Installationsprogramm fragt, was es tun soll:

- **1 Only update** (Standard): Alles bleibt so, wie es eingerichtet ist.
- **2 Reinstall**: alle Fragen noch einmal. Mit Enter behältst du jeweils die
  bisherige Antwort.
- **3 Uninstall**: entfernt den Dienst des Servers.

Deine Bibliothek und deine Songs werden dabei nie angetastet.

## Nächste Schritte

- [Flow unterwegs nutzen](server-remote-access.md)
- [Deinen Flow Server betreiben](server-manual.md): Passwort, Profile, Backups und nützliche Befehle
