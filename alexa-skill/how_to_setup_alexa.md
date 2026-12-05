# Flow for Alexa

Control Flow by voice through an Echo or the Alexa app on your phone: pause, skip, louder, quieter, play a playlist by its name, ask what's playing. Flow 5.5 or newer.

The skill is your own. It runs in development mode on your Amazon account, so it needs no certification by Amazon, no AWS Lambda and no account linking. Amazon calls your Flow Server directly.

## What you need

- A **Flow Server 5.5** that can be reached from the internet over **https**: level 3 (Caddy) or level 4 (your own proxy), with a strong password. At level 1 (home network only) or level 2 (Tailscale), Amazon cannot reach it, and the skill can't work.
- Flow apps on **5.5** (desktop, phone or web player). They play what Alexa asks for. They must be open and connected to the server.
- An **Amazon account**: the one your Echo or Alexa app uses. A free Amazon developer account is made with that same login.

An Echo isn't needed. The Alexa app on a phone works the same way, and so does the console's Test tab.

## Set up the skill (once, about 20 minutes)

1. Open the [Alexa Developer Console](https://developer.amazon.com/alexa/console/ask) and sign in with your Amazon account (accept the developer terms the first time).
2. **Create Skill**
   - Name: `Flow`
   - Primary locale: **German (DE)** or **English (US)**, the language your Echo / Alexa app speaks
   - Experience: *Other*, Model: **Custom**, Hosting: **Provision your own**
   - Template: **Start from Scratch**
3. **Build > Interaction Model > JSON Editor**: drop in `interactionModels/de-DE.json` (or `en-US.json`) from this folder, then **Save** and **Build skill**.
   - The invocation name is `flo`, spelled that way on purpose: you still say "Flow", but Alexa writes what it hears as "Flo" about half the time, and an invocation name `flow` then misses. With `flo`, both match. Loading a JSON file sets the invocation name to what is in it, so a name of your own has to be put into the file first (or set again under **Build > Invocations** afterwards).
   - A second language: the language menu at the top, **Language settings**, add it, then load the other file for it the same way. English (UK) and the other English locales can use `en-US.json` as well.
4. **Build > Endpoint**: choose **HTTPS** and enter the Default Region:
   `https://<your server's public address>/api/alexa`
   (Flow shows it in Settings > Flow Server > Connect Alexa, with a Copy button.) For the certificate choose **My development endpoint has a certificate from a trusted certificate authority**. Save.
   - Your own proxy (level 4) has to pass `POST /api/alexa` to the server as it is, with the headers `SignatureCertChainUrl` and `Signature-256` and the body unchanged.
5. Optional, for several people on one Echo: turn on **Skill Personalization** (in the Build tab's left menu). Then Alexa tells Flow whose voice it heard (if they have an Alexa voice ID), and each person can pair with their own Flow profile.
6. **Test** tab: set **Skill testing is enabled in** to **Development**.

The skill now works on every Echo and Alexa app signed in to this Amazon account. In the Alexa app it shows under More > Skills & Games > Your Skills > Dev.

## Connect Flow (once per profile)

1. In Flow: **Settings > Flow Server > Alexa > Connect Alexa**. A 4-digit code shows, valid once for 10 minutes.
2. Say to your Echo or in the Alexa app: **"Alexa, sag Flow verbinde 4821"** (English: **"Alexa, tell Flow to connect 4821"**).
3. Alexa answers "Verbunden" / "Connected", and the popup lists the Alexa.

The first pairing also tells the server which skill is yours. From then on it answers only that skill. **Disconnect** in the same popup removes the pairing. If you disable and re-enable the skill, Amazon gives it a new user id, so pair again.

## What you can say

Always name the skill. A plain "Alexa, louder" changes the Echo itself.

| German | English |
|---|---|
| Alexa, sag Flow Pause / weiter / stopp | Alexa, tell Flow to pause / resume / stop |
| Alexa, sag Flow nächster Song / vorheriger Song | Alexa, tell Flow next song / previous song |
| Alexa, sag Flow von vorne | Alexa, tell Flow to start over |
| Alexa, sag Flow lauter / leiser | Alexa, tell Flow louder / quieter |
| Alexa, sag Flow Lautstärke 40 | Alexa, tell Flow to set the volume to 40 |
| Alexa, sag Flow spiel Playlist Abendmix | Alexa, tell Flow to play playlist Evening Mix |
| Alexa, sag Flow spiel (das) Lied / (den) Song / (den) Titel In the End | Alexa, tell Flow to play the song / title / track In the End |
| Alexa, sag Flow spiel den Song In the End von Linkin Park | Alexa, tell Flow to play the song In the End by Linkin Park |
| Alexa, sag Flow spiel meine Favoriten / alle Songs | Alexa, tell Flow to play my favourites / all songs |
| Alexa, sag Flow Zufallswiedergabe an / aus | Alexa, tell Flow shuffle on / off |
| Alexa, sag Flow Wiederholen an / aus | Alexa, tell Flow repeat on / off |
| Alexa, frag Flow was läuft | Alexa, ask Flow what's playing |
| Alexa, öffne Flow (then several commands, one after another) | Alexa, open Flow |

- **Which device plays.** Each command goes to the paired profile's Flow that is playing. If none is playing, it goes to the one that played last, else to any that is connected. Alexa names the device when the profile has several.
- **Playlist names** don't need to be exact: "Abend Mix" finds "Abendmix". Your own playlists come before those shared with you. "Spiel Abendmix" without "Playlist" plays a playlist too.
- **Songs** are said with "Lied", "Song" or "Titel" ("song", "title" or "track") before the title, and are looked for in the paired profile's library, roughly like playlists. The artist can follow ("von Linkin Park", "by Linkin Park"); without it, of several songs with that title the newest wins, and Alexa says whose it is. The song plays, then All Songs carries on from it, as when it is clicked in All Songs.
- **Louder and quieter** move the volume 10 points (`alexa.volumeStep` in the server's `server.json`, 1 to 50). Alexa changes the volume even when "Devices in my Active Session may change my volume" is off: Alexa is your own profile.
- **Phones:** Flow carries out the commands while its page is awake. Once the phone has put it to sleep in the background, Alexa says the device isn't answering.

## When something goes wrong

- **"There was a problem with the requested skill's response"**: Amazon didn't get a good answer. Look in the server's log (on Linux `journalctl -u flow-server`) for a line starting with `Alexa:`. Check that the endpoint is the https address with `/api/alexa` at the end, and that the server is at level 3 or 4 with a strong password.
- **"... ist noch nicht mit Flow verbunden" / "... not connected to Flow yet"**: pair it (above). The pairing belongs to the profile that asked for the code.
- **"Gerade ist kein Flow ... verbunden" / "No Flow of ... is connected"**: open Flow on a device signed in to that profile.

## What is kept and sent

- The server keeps, in `server.json`, the skill's id and, for each pairing, Amazon's user id (and the person id, where Alexa knows the voice), the Flow profile, and when it was made.
- Amazon hears what you say to Alexa, including playlist names, and Flow's spoken answers (song titles for "what's playing"). Nothing else from your library leaves the server.
