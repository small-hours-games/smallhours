# Smallhours TV in Google Play

What to fill in, what to upload and in which order. Everything here is a draft to check before it is sent.

## The signing key (decide this first)

An Android app can only be updated by a version signed with the same key.

- The download on smallhours.se is signed with **our key**: SHA-256
  `35:79:16:F0:25:4E:95:98:EE:77:2A:B9:17:2C:C7:FD:D3:28:8C:5C:88:B5:56:A2:20:8C:EF:B5:45:2D:A2:EC`
- In December 2026 Google Play made **its own key** for the app: SHA-256
  `2D:FC:59:1D:49:FE:D4:CA:9E:11:39:EB:77:B4:C2:0D:17:AE:CC:F7:71:E2:15:86:99:0F:8E:18:B3:79:04:5F`

As it is, a TV with the download cannot switch to the Google Play version (or back) without uninstalling
first. Two ways out:

1. **Give Google Play our key** (recommended while both ways to install exist). In Play Console:
   *Protected with Play → Play Store distribution → Manage Play app signing → Change key*, and follow the steps for
   a key from a Java keystore. Only possible **before** the first release to open testing or production.
2. **Keep Google's key**, and accept that those who have the download uninstall it once.

Source: <https://support.google.com/googleplay/android-developer/answer/9842756>

The bundle we upload is signed with our key in both cases; Google Play calls that the upload key.

## Releasing

1. Raise `DEF_CODE` (and `DEF_NAME`) in `android-tv/build.sh`, and push to `main`.
2. Open the finished "Docker image" run on GitHub and download the artifact `smallhours-tv-aab`.
3. In Play Console, make a release in *Closed testing* and upload `smallhours-tv.aab`.
4. A personal developer account made after 13 November 2023 needs 12 testers who stay in the closed test
   for 14 days before it can apply for production.
5. Turn on the **Android TV** form factor (*Advanced settings → Form factors*); Google reviews the app
   against its TV rules.

## Store listing

- **Name:** Smallhours TV
- **Short description** (80 characters at most):
  Party games on your TV. Everyone plays with their phone. No accounts, no setup.
- **Full description:**

  > Turn the TV into a game night. Open Smallhours TV, scan the code with your phones and vote for a game.
  >
  > • Quiz and Music Quiz: race the clock and each other
  > • Tennis and Ping Pong: your phone is the racket
  > • Midnight Runner and Tilt-Ball Arena: swipe, tilt and survive
  > • Card games with your hand hidden on your phone, and robots to fill the table
  >
  > Nobody needs an account and nobody installs anything on their phone: the games open in its browser.
  > Good games. Better together.
  >
  > Needs an internet connection, and at least one phone.

  Only name games that are switched on in production.
- **Category:** Game → Casual. **Contains ads:** no. **In-app purchases:** no.
- **Privacy policy:** `https://smallhours.se/privacy`
- **Pictures:** icon 512×512, TV banner 1280×720, feature graphic 1024×500 and screenshots 1920×1080, all in
  [`graphics/`](graphics/). Make them again with `node android-tv/store/make-graphics.mjs`.

## Forms (draft answers)

- **App access:** all functions are available without an account. Tell the reviewers: "Open the app on a TV. Scan
  the QR code on the screen with a phone, or open smallhours.se and type the room code. Enter any name,
  vote for Palace, and the game starts against robots. No login is needed."
- **Ads:** no ads. **Government, finance, health, news:** no.
- **Target age:** 13 and over. A lower age brings Google's family rules, and the room chat is open text.
- **Content rating:** users can talk to each other: yes, in text, seen only by the room. Gambling: *simulated*
  gambling, yes (Blackjack and Texas Hold'em with play chips). Real money: no; rooms with Swish stakes do not
  open in the app. No violence, sex, drugs or bad language in the content.
- **Data safety:** the app is a web view, so what the page sends counts. The name a player types, chat and moves
  are used while the room is open and then gone. Declare: *Personal info → Name* (optional nickname) and
  *Messages → Other in-app messages*, both "processed ephemerally", for app functionality, not shared, encrypted
  in transit. These are typed on the phone's browser rather than in the app, so check the form's own help text when
  you fill it in. Deletion: nothing is saved after the room closes.
- **Advertising ID:** not used.

## Music and sounds

We need the right to use every sound in a public app. See [`SOUNDS.md`](SOUNDS.md).
