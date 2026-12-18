# Install the Flow Server on Linux

This guide sets up a Flow Server on a Raspberry Pi or another Linux machine
(Raspberry Pi OS, Debian, Ubuntu, or any Linux with systemd). Run all commands
**on that machine**, as your normal user (not as root).

For a Windows PC, see [Install the Flow Server on Windows](server-windows.md).

## 1. Install Node.js, ffmpeg and curl

```sh
sudo apt update
sudo apt install -y nodejs ffmpeg curl
node -v
```

`node -v` must show **v18 or newer**. If it shows an older version, install
a newer Node.js from [nodejs.org](https://nodejs.org/).

## 2. Get the server onto the machine

Download `Flow-Linux-Server.<version>.tar.gz` from the
[Releases page](https://github.com/Ceeser1/Flow/releases). Either download it
on the machine itself:

```sh
cd ~
wget https://github.com/Ceeser1/Flow/releases/download/v<version>/Flow-Linux-Server.<version>.tar.gz
```

Or copy it over from your Windows PC (in PowerShell on the PC; `hostname -I`
on the server shows its IP address):

```powershell
scp "$HOME\Downloads\Flow-Linux-Server.<version>.tar.gz" pi@192.168.0.20:~
```

## 3. Unpack it

```sh
mkdir -p ~/Flow ~/flow-music
tar xzf ~/Flow-Linux-Server.<version>.tar.gz -C ~/Flow --strip-components=1
```

- `~/Flow` is where the server runs from. Keep this folder.
- `~/flow-music` is the music folder. Copy your songs in now, or upload them
  from the Flow apps later.

## 4. Run the installer

```sh
cd ~/Flow
sh apps/linux-server/install.sh
```

The installer asks a few questions. Press Enter to take the suggested answer.

| Question | What to answer |
|---|---|
| **How far the server can be reached** | **1** = home network only. **2** = also away from home through Tailscale (recommended). 3 and 4 put the server on the internet: read [Use Flow away from home](server-remote-access.md) first. |
| **The music folder** | Enter keeps `~/flow-music`. |
| **Downloads by the server** | Optional. With **yes**, the Flow apps can have the server download songs from links. See [below](#downloads-by-the-server). |
| **Separate folders for uploads and downloads** | **Yes** puts new songs into `Uploads/` and `Downloads/` inside the music folder. **No** puts them straight into the music folder. |
| **Keep uploaded folder structures** | **Yes** keeps the folders a song is in on your PC (`Linkin Park/Hybrid Theory/In the End.mp3`). **No** saves it as `Linkin Park - In the End.mp3`. |
| **Find the server on the network** | **Yes**, so the apps find the server by themselves. |
| **Password** | Optional for levels 1 and 2. Without one, everyone on your home network can use the server. |
| **Master admin** | **Yes**, with your name and a PIN. This profile can manage the server from the apps (**Settings → Administration**). |
| **Tailscale** (level 2 only) | Open the link it shows and sign in to your Tailscale account. |

At the end the installer starts the server, makes it start with the machine,
and shows the server's address for the apps.

### Downloads by the server

Flow does not come with the download tool **yt-dlp**. If you answered yes,
the installer shows a legal note, then the name of the yt-dlp file for your
machine (for example `yt-dlp_linux_aarch64` on a 64-bit Raspberry Pi), and
waits. Open a **second terminal** on the server and install it:

```sh
wget https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux_aarch64
sudo mv yt-dlp_linux_aarch64 /usr/local/bin/yt-dlp
sudo chmod +x /usr/local/bin/yt-dlp
```

(Use the file name the installer showed.) Then press Enter in the
installer. The server keeps yt-dlp up to date by itself.

## 5. Check that it runs

```sh
systemctl status flow-server
```

It should say **active (running)**. The log shows the addresses for the apps:

```sh
journalctl -u flow-server -n 30
```

## 6. Give the server a fixed address

In your router, give the server a fixed IP address (often called a "DHCP
reservation"), so its address never changes.

## 7. Connect the Flow apps

In each Flow app, open **Settings → Flow Server** and tick **Use a Flow
Server**. The apps find the server by themselves when "Find the server on the
network" is on. If not, enter its address, for example
`http://192.168.0.20:7878`, under **Home Server in WiFi/LAN**. Enter the
password if you set one.

For **level 2 (Tailscale)**: install Tailscale on each device and sign in to
the same account. Connect once at home; Flow then fills in the away-from-home
address (**Remote Server**) by itself.

## Update the server

Download the new `Flow-Linux-Server.<version>.tar.gz`, unpack it over
`~/Flow` and run the installer again:

```sh
tar xzf ~/Flow-Linux-Server.<version>.tar.gz -C ~/Flow --strip-components=1
sh ~/Flow/apps/linux-server/install.sh
```

The installer asks what to do:

- **1 Only update** (the default): everything stays as it is set up.
- **2 Reinstall**: the questions again. Enter keeps each answer as it was.
- **3 Uninstall**: removes the server's service.

Your library and your songs are never touched.

## Next steps

- [Use Flow away from home](server-remote-access.md)
- [Run your Flow Server](server-manual.md): password, profiles, backups and useful commands
