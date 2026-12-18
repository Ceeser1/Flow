# Set up the web player

The web player is Flow in a web browser. It plays the songs of a
[Flow Server](README.md#the-flow-server-optional), on a PC or a phone,
without installing anything on that device.

The web player is just a folder of files (HTML, CSS, JavaScript and
pictures). You put it on any web server. It holds no music and no data of its
own: the browser connects straight to your Flow Server.

## Put it on a web server

1. Download `Flow-Web-Player.<version>.zip` from the
   [Releases page](https://github.com/Ceeser1/Flow/releases).
2. Unpack it. It contains one folder, `flow-web`.
3. Copy the `flow-web` folder into your web server's site folder.

**Example: nginx on the Raspberry Pi that runs your Flow Server**

```sh
sudo apt install -y nginx unzip
sudo unzip Flow-Web-Player.<version>.zip -d /var/www/html
```

The web player is then at `http://<the Pi's IP>/flow-web/` on your home
network.

## Open it and connect

1. Open the address in a browser.
2. Enter your Flow Server's address, for example `192.168.0.20:7878`, and
   the password if it has one, then click **Connect**.
3. If the server has profiles, pick yours.

The browser remembers the server and your profile. **Log out** (next to the
server's name, under Flow's name at the top) makes it forget them.

## Which server addresses work

Browsers have one rule that matters here:

- A web player opened over **http** (on your home network) can reach a Flow
  Server over plain http, like `http://192.168.0.20:7878`.
- A web player opened over **https** can only reach a Flow Server over
  **https**. Browsers block plain http addresses from an https page.

So if you put the web player on a website with https, your Flow Server needs
an https address too. See [Use Flow away from home](server-remote-access.md)
(level 3 or 4).

## What the web player can't do

The web player plays only the server's songs. It has no local files, no
downloads for offline listening, and no lyrics editor. It can't find the
server on the network by itself, so you type in the address.

## Update

Replace the `flow-web` folder with the one from the new zip. Browsers load
the new version right away.
