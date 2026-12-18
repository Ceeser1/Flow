# Control Flow with Alexa

Control Flow by voice, through an Echo or the Alexa app on your phone: pause,
skip, change the volume, play a playlist or a song by its name, or ask what's
playing.

The Alexa skill is your own: it runs in development mode on your Amazon
account. It needs no approval from Amazon, no AWS account and no account
linking. Amazon talks to your Flow Server directly.

## What you need

- **A Flow Server that can be reached from the internet over https**, that
  is level 3 or 4 (see
  [Use Flow away from home](https://github.com/Ceeser1/Flow/blob/main/docs/english/server-remote-access.md)).
  At level 1 or 2, Amazon can't reach the server and the skill can't work.
- **A Flow app that is open and connected** to the server (PC, phone or web
  player). That app plays what you ask Alexa for.
- **Your Amazon account:** the one your Echo or Alexa app uses. You sign in to
  Amazon's developer site with the same account. It's free.
- **The skill's two files** from `Flow-Alexa-Skill.<version>.zip` on the
  [Releases page](https://github.com/Ceeser1/Flow/releases):
  `interactionModels/de-DE.json` (German) and `interactionModels/en-US.json`
  (English).

You don't need an Echo: the Alexa app on a phone works just as well.

## Set up the skill (once, about 20 minutes)

1. Open the [Alexa Developer Console](https://developer.amazon.com/alexa/console/ask)
   and sign in with your Amazon account. The first time, accept the
   developer terms.
2. Click **Create Skill** and fill in:
   - **Name:** `Flow`
   - **Primary locale:** **German (DE)** or **English (US)**, the language
     your Echo or Alexa app speaks
   - **Experience:** Other. **Model:** Custom. **Hosting:** Provision your own
   - **Template:** Start from Scratch
3. Go to **Build → Interaction Model → JSON Editor**. Drag `de-DE.json` (or
   `en-US.json`) into it, then click **Save** and **Build skill**.
4. Go to **Build → Endpoint**, choose **HTTPS** and enter your server's
   address as the **Default Region**:
   ```
   https://<your server's internet address>/api/alexa
   ```
   In Flow, **Settings → Flow Server → Connect Alexa** shows this under step 3.
   On a PC, its **Copy** button puts your server's full address on the
   clipboard. For the certificate, choose **My development endpoint has a
   certificate from a trusted certificate authority**. Click **Save**.
5. Open the **Test** tab and set **Skill testing is enabled in** to
   **Development**.

The skill now works on every Echo and Alexa app signed in to this Amazon
account. In the Alexa app you find it under **More → Skills & Games → Your
Skills → Dev**.

**Optional extras:**

- **A second language:** in the language menu at the top, open **Language
  settings**, add the language, and load the other JSON file for it in the
  same way. English (UK) and the other English variants can use
  `en-US.json` too.
- **Several people on one Echo:** turn on **Skill Personalization** (in the
  menu on the left of the Build tab). Alexa then tells Flow whose voice it
  heard (for people with an Alexa voice ID), and each person can connect their
  own Flow profile.
- **Your own proxy (level 4)** must pass `POST /api/alexa` on to the server
  unchanged, including the headers `SignatureCertChainUrl` and
  `Signature-256`.

### Why the skill is called "flo"

The skill's invocation name in the JSON files is `flo`. You still say
"Flow", but Alexa writes what it hears as "Flo" about half the time, and the
name `flow` would then miss. With `flo`, both work. To use a name of your
own, change it in the JSON file before you load it, or later under
**Build → Invocations**.

## Connect your Flow profile (once per profile)

1. In Flow, open **Settings → Flow Server** and click **Connect Alexa**. A
   4-digit code appears. It works once, for 10 minutes.
2. Say to your Echo or in the Alexa app, with your code:
   **"Alexa, tell Flow to connect 4821"**
   (in German: **"Alexa, sag Flow verbinde 4821"**).
3. Alexa answers "Connected", and Flow lists the Alexa as connected.

The first connection also tells the server which skill is yours; from then on
it answers only that skill. **Disconnect** in the same window removes the
connection. If you disable the skill in the Alexa app and enable it again,
Amazon treats it as a new one: connect again.

## What you can say

Always say the skill's name. A plain "Alexa, louder" changes the Echo's own
volume, not Flow's.

| English | German |
|---|---|
| Alexa, tell Flow to pause / resume / stop | Alexa, sag Flow Pause / weiter / stopp |
| Alexa, tell Flow next song / previous song | Alexa, sag Flow nächster Song / vorheriger Song |
| Alexa, tell Flow to start over | Alexa, sag Flow von vorne |
| Alexa, tell Flow louder / quieter | Alexa, sag Flow lauter / leiser |
| Alexa, tell Flow to set the volume to 40 | Alexa, sag Flow Lautstärke 40 |
| Alexa, tell Flow to play playlist Evening Mix | Alexa, sag Flow spiel Playlist Abendmix |
| Alexa, tell Flow to play the song In the End | Alexa, sag Flow spiel das Lied In the End |
| Alexa, tell Flow to play the song In the End by Linkin Park | Alexa, sag Flow spiel den Song In the End von Linkin Park |
| Alexa, tell Flow to play my favourites / all songs | Alexa, sag Flow spiel meine Favoriten / alle Songs |
| Alexa, tell Flow shuffle on / off | Alexa, sag Flow Zufallswiedergabe an / aus |
| Alexa, tell Flow repeat on / off | Alexa, sag Flow Wiederholen an / aus |
| Alexa, ask Flow what's playing | Alexa, frag Flow was läuft |
| Alexa, open Flow (then several commands in a row) | Alexa, öffne Flow |

- **Which device plays:** the Flow of your profile that is playing right now.
  If none is, the one that played last; otherwise any that is connected.
- **Playlist names** don't have to be exact: "Evening Mix" also finds
  "EveningMix". Your own playlists come first, then those shared with you.
- **Songs:** say "song", "title" or "track" before the title (in German:
  "Lied", "Song" or "Titel"). Add "by" and the artist if several songs have
  that title; otherwise the newest one plays, and Alexa says whose it is.
  After the song, Flow carries on with All Songs.
- **Louder and quieter** change the volume by 10.
- **Phones:** Flow follows Alexa while it is open. Once the phone puts Flow to
  sleep in the background, Alexa says the device isn't answering.

## When something goes wrong

- **"There was a problem with the requested skill's response":** Amazon got
  no usable answer from your server. Check that the endpoint is your https
  address with `/api/alexa` at the end, and that the server is at level 3 or
  4. The server's log has a line starting with `Alexa:` that says more (on
  Linux: `journalctl -u flow-server`; on Windows: **Flow Server Log** in the
  Start menu).
- **"This Alexa is not connected to Flow yet":** connect your profile (see
  above). The connection belongs to the profile that asked for the code.
- **"No Flow of ... is connected to the server right now":** open Flow on a
  device signed in to that profile.

## Privacy

- The server keeps the skill's ID and, for each connection, Amazon's user ID
  (and the voice ID, if Alexa knows the voice), the Flow profile and when it
  was connected.
- Amazon hears what you say to Alexa, including playlist and song names, and
  Flow's answers (the song title for "what's playing"). Nothing else from your
  library leaves the server.
