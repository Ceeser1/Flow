# Flow unter Linux installieren

Flow läuft auf 64-Bit-Linux (x86-64). Es gibt zwei Pakete:

- **deb** für Debian, Ubuntu, Linux Mint und andere Debian-basierte Systeme.
  Nimm dieses, wenn du kannst: Es trägt Flow in dein App-Menü ein und läuft
  auf jeder Ubuntu-Version.
- **AppImage** für jedes andere Linux. Eine einzelne Datei, die du direkt
  startest.

## Das deb-Paket installieren

1. Lade `Flow-Linux-Deb-Setup.<version>_amd64.deb` von der
   [Releases-Seite](https://github.com/Ceeser1/Flow/releases) herunter.
2. Öffne ein Terminal in dem Ordner, in den du es geladen hast, und führe aus:
   ```sh
   sudo apt install ./Flow-Linux-Deb-Setup.<version>_amd64.deb
   ```
3. Starte Flow über dein App-Menü oder gib `flow` in einem Terminal ein.

**Aktualisieren:** Installiere das neue deb-Paket auf dieselbe Weise. Deine
Songs und Einstellungen bleiben erhalten.

**Deinstallieren:** `sudo apt remove flow`

## Das AppImage verwenden

1. Lade `Flow-Linux-AppImage.<version>.AppImage` herunter.
2. Mach es ausführbar und starte es:
   ```sh
   chmod +x Flow-Linux-AppImage.<version>.AppImage
   ./Flow-Linux-AppImage.<version>.AppImage
   ```

Das AppImage braucht **libfuse2** (`sudo apt install libfuse2` oder das
gleichnamige Paket deines Systems). Unter **Ubuntu 24.04 und neuer** startet
es nicht; nimm dort das deb-Paket.

**Aktualisieren:** Lade das neue AppImage herunter und lösch das alte.

## Deine Musik hinzufügen

Flow legt seine Songs in **`~/Music/FlowPlayer`** ab.

- **Songs, die du schon hast:** Öffne **Songs hinzufügen** und wähle
  **Lokale Datei(en) öffnen** oder **Lokalen Ordner öffnen**. Du kannst
  Musikdateien auch direkt nach `~/Music/FlowPlayer` kopieren; Flow nimmt sie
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

## Wo Flow seine Dateien ablegt

| Was | Wo |
|---|---|
| Deine Songs | `~/Music/FlowPlayer` |
| Flows Bibliothek, Einstellungen und Tools | `~/.local/share/Flow` |

Beim Deinstallieren von Flow bleiben sie erhalten.
