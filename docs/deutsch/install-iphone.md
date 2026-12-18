# Flow auf dem iPhone installieren

Flow spielt die Songs deines [Flow Servers](README.md#der-flow-server-optional)
und Songs, die auf dem iPhone selbst liegen. Auch bei gesperrtem Bildschirm
spielt es weiter, und es bringt ein Widget für den Home-Bildschirm mit.

**Du brauchst:** iOS 18.4 oder neuer (iPhone XS / XR und neuer), eine
Apple-ID und für die einmalige Einrichtung von SideStore einen Computer.

## Warum SideStore?

Flow gibt es nicht im App Store. Eine solche App läuft auf dem iPhone nur,
wenn sie mit deiner eigenen Apple-ID signiert ist. Das übernimmt **SideStore**
(kostenlos) für dich direkt auf dem iPhone.

Mit einer kostenlosen Apple-ID gilt die Signatur 7 Tage lang. SideStore
erneuert sie auf dem iPhone; öffne SideStore deshalb ab und zu, damit es das
tun kann. Deine Songs und Einstellungen bleiben bei jeder Erneuerung und jedem
Update erhalten.

## Installieren

1. **SideStore einmal einrichten.** Folge der Anleitung auf
   [sidestore.io](https://sidestore.io). Für die erste Einrichtung brauchst du
   einen Computer.
2. **Flow aufs iPhone holen.** Lade `Flow-iOS.<version>.ipa` in Safari auf dem
   iPhone von der [Releases-Seite](https://github.com/Ceeser1/Flow/releases)
   herunter. Die Datei landet in der Dateien-App (unter Downloads).
3. **Mit SideStore installieren.** Öffne in SideStore **My Apps**, tippe auf
   **+** und wähle die `.ipa`-Datei. SideStore signiert sie mit deiner
   Apple-ID und installiert sie.
4. **Flow öffnen.** iOS fragt, ob Flow Geräte in deinem lokalen Netzwerk
   finden darf: Tippe auf **Erlauben**. Flow braucht das, um deinen Flow
   Server zu finden.

Mit einer kostenlosen Apple-ID kannst du pro Woche 10 App-IDs registrieren.
Flow belegt zwei davon (die App und ihr Widget).

## Mit deinem Flow Server verbinden

Beim ersten Start sucht Flow deinen Flow Server im Heimnetz. Findet Flow ihn
nicht, tipp die Adresse ein, die der Server bei der Installation angezeigt
hat, zum Beispiel `192.168.0.20:7878`, und das Passwort, falls er eins hat.
Wähle danach dein Profil aus, falls der Server Profile hat.

## Gut zu wissen

- **Songs auf dem iPhone:** **Songs hinzufügen → Lokale Datei(en) öffnen**
  oder **Lokalen Ordner öffnen** importiert sie aus der Dateien-App.
- **Ohne Server hören:** Öffne eine Playlist und tippe auf **Download**.
- **Ogg-Vorbis-Dateien** (`.ogg`) spielt ein iPhone nicht ab. Songs auf einem
  Flow Server mit ffmpeg werden automatisch für das iPhone umgewandelt. Eine
  eigene `.ogg`-Datei auf dem iPhone lässt sich nicht importieren.
- Auf dem iPhone gibt es kein „Teilen an Flow“ und keinen QR-Scanner. Tipp
  stattdessen die Adresse des Servers ein.

## Aktualisieren

Lade die neue `Flow-iOS.<version>.ipa` herunter und installiere sie auf
dieselbe Weise über SideStore. Sie ersetzt die alte Version; deine Songs und
Einstellungen bleiben erhalten.
