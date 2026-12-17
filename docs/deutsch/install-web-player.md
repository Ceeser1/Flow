# Den Web-Player einrichten

Der Web-Player ist Flow im Webbrowser. Er spielt die Songs eines
[Flow Servers](README.md#der-flow-server-optional), auf dem PC oder auf dem
Handy, ohne dass du auf dem Gerät etwas installieren musst.

Der Web-Player ist nur ein Ordner mit Dateien (HTML, CSS, JavaScript und
Bilder). Du legst ihn auf einen beliebigen Webserver. Er enthält selbst keine
Musik und keine Daten: Der Browser verbindet sich direkt mit deinem Flow
Server.

## Auf einen Webserver legen

1. Lade `Flow-Web-Player.<version>.zip` von der
   [Releases-Seite](https://github.com/Ceeser1/Flow/releases) herunter.
2. Entpacke die Datei. Darin steckt ein einziger Ordner, `flow-web`.
3. Kopiere den Ordner `flow-web` in den Website-Ordner deines Webservers.

**Beispiel: nginx auf dem Raspberry Pi, auf dem dein Flow Server läuft**

```sh
sudo apt install -y nginx unzip
sudo unzip Flow-Web-Player.<version>.zip -d /var/www/html
```

Der Web-Player ist dann in deinem Heimnetz unter
`http://<IP des Pi>/flow-web/` erreichbar.

## Öffnen und verbinden

1. Öffne die Adresse in einem Browser.
2. Gib die Adresse deines Flow Servers ein, zum Beispiel `192.168.0.20:7878`,
   und das Passwort, falls er eins hat. Klicke dann auf **Verbinden**.
3. Hat der Server Profile, wähle deins aus.

Der Browser merkt sich den Server und dein Profil. Mit **Abmelden** (neben dem
Namen des Servers, oben unter dem Schriftzug „Flow“) vergisst er beides
wieder.

## Welche Server-Adressen funktionieren

Für Browser gilt hier eine wichtige Regel:

- Ein Web-Player, der über **http** geöffnet wurde (in deinem Heimnetz),
  erreicht einen Flow Server auch über einfaches http, etwa
  `http://192.168.0.20:7878`.
- Ein Web-Player, der über **https** geöffnet wurde, erreicht einen Flow
  Server nur über **https**. Browser blockieren einfache http-Adressen auf
  einer https-Seite.

Legst du den Web-Player also auf eine Website mit https, braucht auch dein
Flow Server eine https-Adresse. Siehe
[Flow unterwegs nutzen](server-remote-access.md) (Stufe 3 oder 4).

## Was der Web-Player nicht kann

Der Web-Player spielt nur die Songs des Servers. Er hat keine lokalen Dateien,
keine Downloads zum Offline-Hören und keinen Lyrics-Editor. Er kann den Server
nicht selbst im Netzwerk finden, deshalb tippst du die Adresse ein.

## Aktualisieren

Ersetze den Ordner `flow-web` durch den aus der neuen zip-Datei. Browser laden
die neue Version sofort.
