# Flow unterwegs nutzen

Anfangs ist der Flow Server nur aus deinem Heimnetz erreichbar. Das
Installationsprogramm des Servers fragt, wie weit er erreichbar sein soll. Das
kannst du später ändern, indem du das Installationsprogramm noch einmal
startest (wähle **2 Reinstall**), oder unter Linux mit:

```sh
sh ~/Flow/apps/linux-server/install.sh --level 2
```

## Die vier Stufen

| Stufe | Erreichbar | Was du tust | Risiko |
|---|---|---|---|
| **1** | In deinem Heimnetz | Nichts | Sehr gering |
| **2** | Zusätzlich von überall, über Tailscale | Tailscale auf dem Server und auf jedem Gerät installieren | Gering |
| **3** | Zusätzlich aus dem Internet, eingerichtet mit Caddy (nur Linux) | Einen Domainnamen besorgen und im Router zwei Ports weiterleiten | Gering bis mittel |
| **4** | Zusätzlich aus dem Internet, über deinen eigenen Webserver oder Tunnel | Webserver, Zertifikat und Router selbst einrichten | Hoch, wenn es nicht sauber eingerichtet ist |

**Für die meisten ist Stufe 2 die beste Wahl.** Sie braucht keine
Einstellungen am Router und macht nichts im offenen Internet erreichbar.

Stufe 3 und 4 brauchen ein **starkes Passwort**: mindestens 8 Zeichen, mit
einem Kleinbuchstaben, einem Großbuchstaben und einer Ziffer. In deinem
Heimnetz brauchen die Apps auch bei diesen Stufen kein Passwort; nur
Verbindungen aus dem Internet.

## Stufe 2: Tailscale

[Tailscale](https://tailscale.com) (für private Nutzung kostenlos) verbindet
deine Geräte in einem privaten, verschlüsselten Netzwerk. Der Server ist dann
von überall erreichbar, und an deinem Router wird kein Port geöffnet.

1. **Auf dem Server:** Das Installationsprogramm installiert Tailscale und
   zeigt einen Link. Öffne ihn und melde dich bei deinem Tailscale-Konto an.
   (Unter Windows installierst du Tailscale für Windows selbst und meldest
   dich an; das Setup wartet darauf.)
2. **Auf jedem Gerät** (PC, Handy): Installiere Tailscale und melde dich beim
   **selben** Konto an.
3. **In Flow:** Verbinde dich einmal zu Hause mit dem Server. Flow trägt dann
   die Tailscale-Adresse des Servers selbst unter **Remote-Server** ein und
   nutzt sie, sobald du unterwegs bist.

Ein Passwort für den Server ist trotzdem sinnvoll: Es hält andere Geräte in
deinem Tailscale-Netzwerk draußen.

## Stufe 3: das Internet, mit Caddy (Linux)

Mit Stufe 3 funktioniert Flow überall auf jedem Gerät, ohne zusätzliche App.
Das Installationsprogramm richtet [Caddy](https://caddyserver.com) ein, einen
Webserver, der für dich ein https-Zertifikat besorgt und es erneuert.

**Du brauchst:**

- **Einen Domainnamen**, der auf die Internetadresse deines Anschlusses zu
  Hause zeigt. Ein kostenloser [DuckDNS](https://www.duckdns.org)-Name
  (`irgendwas.duckdns.org`) reicht: Das Installationsprogramm fragt nach
  seinem Token und sorgt dafür, dass der Name immer auf dein Zuhause zeigt.
- **Die Ports 80 und 443**, in deinem Router an den Server weitergeleitet. Das
  Installationsprogramm sagt dir genau, was du weiterleiten musst, und wartet,
  während du es einrichtest.
- **Eine eigene öffentliche IPv4-Adresse.** Viele Kabel- und
  Glasfaseranschlüsse teilen sich eine Adresse mit anderen Kunden (das nennt
  sich CGNAT oder DS-Lite). Dann kommt aus dem Internet nichts bei dir zu
  Hause an, und nur Stufe 2 funktioniert. Frag in diesem Fall deinen Anbieter
  nach einer öffentlichen IPv4-Adresse.
- Die Ports 80 und 443 müssen auf dem Server frei sein. Belegt sie schon ein
  anderer Webserver (etwa nginx), wähle stattdessen Stufe 4.

Das Installationsprogramm prüft jeden Schritt und wartet, bis Caddy sein
Zertifikat hat. Das beweist, dass dein Server aus dem Internet erreichbar ist.
Kommt kein Zertifikat, nennt es dir den wahrscheinlichen Grund.

Sobald Flow sich einmal zu Hause verbunden hat, trägt es die Internetadresse
selbst unter **Remote-Server** ein.

## Stufe 4: dein eigener Webserver oder Tunnel

Wähle diese Stufe, wenn auf dem Rechner schon ein Webserver läuft (nginx,
Apache, ein eigenes Caddy) oder wenn du einen Tunnel nutzt (etwa Cloudflare
Tunnel). Das Installationsprogramm ändert nie etwas an der Einrichtung deines
Webservers. Es fragt nach der https-Adresse, die die Apps nutzen sollen (zum
Beispiel `https://example.org/flow`), und zeigt dir, was du in deinem
Webserver ergänzen musst.

Für **nginx** fügst du das in den `server`-Block ein, der dein Zertifikat
enthält:

```nginx
location /flow/ {
    proxy_pass http://127.0.0.1:7878/;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_buffering off;
    proxy_request_buffering off;
    client_max_body_size 2g;
    proxy_read_timeout 1h;
    proxy_send_timeout 1h;
    access_log off;
}
```

Diese Einstellungen sind wichtig: Ohne sie streamen Songs womöglich nicht
flüssig, große Uploads schlagen fehl, und beim gemeinsamen Hören mit anderen
(Jam-Sessions) hinkt die Wiedergabe hinterher.

**Cloudflare Tunnel** braucht keinen offenen Port an deinem Router. Sein
kostenloser Tarif erlaubt aber nur Uploads bis 100 MB, und seine
Nutzungsbedingungen schränken Dienste ein, die hauptsächlich Audio oder Video
streamen. Lies sie, bevor du dich darauf verlässt.

## Deine Einrichtung prüfen

Der Befehl `doctor` prüft deinen Server so, wie die Apps ihn aus dem Internet
erreichen: das Zertifikat, das Passwort, das Streamen, Uploads und mehr. Jede
Zeile meldet **ok**, **WARN** oder **FAIL** und sagt, was zu tun ist.

```sh
node ~/Flow/apps/linux-server/src/main.js doctor https://example.org/flow
```

(Unter Windows: `flow-server doctor https://example.org/flow` in der
**Flow Server Command Line**.)

Führe ihn zuerst auf dem Server aus. Dann auf einem Computer **außerhalb**
deines Heimnetzes, etwa einem Laptop am Hotspot deines Handys (dieser Computer
braucht ebenfalls Node.js und die entpackten `Flow-Linux-Server`-Dateien).
Viele Router erreichen ihre eigene Internetadresse nicht von innen; erst die
Prüfung von außen zeigt deshalb, wie es wirklich aussieht.
