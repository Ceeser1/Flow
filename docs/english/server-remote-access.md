# Use Flow away from home

By default, the Flow Server can only be reached from your home network. The
server's installer asks how far it should be reachable. You can change this
later by running the installer again (choose **2 Reinstall**), or on Linux
with:

```sh
sh ~/Flow/apps/linux-server/install.sh --level 2
```

## The four levels

| Level | Reachable from | What you do | Risk |
|---|---|---|---|
| **1** | Your home network | Nothing | Very low |
| **2** | Also anywhere, through Tailscale | Install Tailscale on the server and on each device | Low |
| **3** | Also the internet, set up with Caddy (Linux only) | Get a domain name and forward two ports on your router | Low to medium |
| **4** | Also the internet, through your own web server or tunnel | Set up the web server, its certificate and the router yourself | High if not set up properly |

**For most people, level 2 is the best choice.** It needs no router settings
and puts nothing on the open internet.

Levels 3 and 4 need a **strong password**: at least 8 characters, with a
lower-case letter, an upper-case letter and a number. On your home network,
the apps still need no password at these levels; only connections from the
internet do.

## Level 2: Tailscale

[Tailscale](https://tailscale.com) (free for personal use) connects your
devices in a private, encrypted network. The server is then reachable from
anywhere, and no port on your router is opened.

1. **On the server:** the installer installs Tailscale and shows a link. Open
   it and sign in to your Tailscale account. (On Windows, install Tailscale
   for Windows and sign in; the setup waits for it.)
2. **On each device** (PC, phone): install Tailscale and sign in to the
   **same** account.
3. **In Flow:** connect to the server once at home. Flow then fills in the
   server's Tailscale address under **Remote Server** by itself, and uses it
   whenever you are away.

Setting a server password is still a good idea: it keeps other devices in your
Tailscale network out.

## Level 3: the internet, with Caddy (Linux)

With level 3, Flow works from any device anywhere, with no extra app. The
installer sets up [Caddy](https://caddyserver.com), a web server that gets an
https certificate for you and renews it.

**You need:**

- **A domain name** that points to your home's internet address. A free
  [DuckDNS](https://www.duckdns.org) name (`something.duckdns.org`) works:
  the installer asks for its token and keeps the name pointing at your home.
- **Ports 80 and 443 forwarded** on your router to the server. The installer
  tells you exactly what to forward and waits while you do it.
- **A public IPv4 address of your own.** Many cable and fibre connections
  share one address between customers (called CGNAT or DS-Lite). Then nothing
  from the internet can reach your home, and only level 2 works. Ask your
  provider for a public IPv4 if that is the case.
- Ports 80 and 443 must be free on the server. If another web server (like
  nginx) already uses them, choose level 4 instead.

The installer checks every step and waits until Caddy has its certificate.
That proves the internet can reach your server. If no certificate comes, it
tells you the likely reason.

Flow fills in the internet address under **Remote Server** by itself once it
has connected at home.

## Level 4: your own web server or tunnel

Choose this if the machine already runs a web server (nginx, Apache, your own
Caddy) or you use a tunnel (like Cloudflare Tunnel). The installer never
changes your web server's setup. It asks for the https address the apps will
use (for example `https://example.org/flow`) and shows what to add to your web
server.

For **nginx**, add this to the `server` block that has your certificate:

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

These settings matter: without them, songs may not stream smoothly, large
uploads fail, and listening together with others (jam sessions) lags behind.

**Cloudflare Tunnel** needs no open port on your router, but its free plan
allows uploads of at most 100 MB, and its terms limit streaming mostly audio
or video. Read them before you rely on it.

## Check your setup

The `doctor` command checks your server the way the apps reach it from the
internet: the certificate, the password, streaming, uploads and more. Each line
says **ok**, **WARN** or **FAIL**, with what to do.

```sh
node ~/Flow/apps/linux-server/src/main.js doctor https://example.org/flow
```

(On Windows: `flow-server doctor https://example.org/flow` in the **Flow
Server Command Line**.)

Run it on the server first. Then run it from a computer **outside** your home
network, like a laptop on your phone's hotspot (that computer needs Node.js
and the unpacked `Flow-Linux-Server` files too). Many routers can't reach
their own internet address from inside, so only the outside check shows the
real picture.
