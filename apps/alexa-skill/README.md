# Flow Alexa skill

How to set up and use the skill: [docs/english/alexa.md](../../docs/english/alexa.md)
(German: [docs/deutsch/alexa.md](../../docs/deutsch/alexa.md)). This file is
how the folder is made up.

- `interactionModels/de-DE.json` and `interactionModels/en-US.json`: the
  skill's interaction models, loaded into the Alexa Developer Console's JSON
  Editor. Invocation name `flo` (said "Flow"; see the guide for why).
- The server side is `apps/linux-server/src/alexa.js` (requests, pairing) and
  `alexaVerify.js` (Amazon's signature check); the app side is
  `apps/desktop/renderer/app/settings/alexa.js` (Connect Alexa).

## The release file

`Flow-Alexa-Skill.<version>.zip` holds one folder, `alexa-skill/` (the app's
Connect Alexa steps name it "Flow's alexa-skill folder"):

```
alexa-skill/interactionModels/de-DE.json
alexa-skill/interactionModels/en-US.json
alexa-skill/alexa-guide-english.md      (= docs/english/alexa.md)
alexa-skill/alexa-anleitung-deutsch.md  (= docs/deutsch/alexa.md)
```

The guides link to the other guides by their GitHub address, so they work
from the zip too.
