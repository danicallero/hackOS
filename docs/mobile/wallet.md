# Mobile wallet (H28)

The ticket and badge screen, and adding the pass to Apple Wallet or Google Wallet. How it opens from Account and
Contacts is in [shell.md](./shell.md#wallet-entry), and its design rules in
[design/mobile.md](../design/mobile.md#wallet-pass-h28).

## The pass on screen

- The app stores `GET /api/me/ticket` per account when it starts. The screen shows the stored answer first and
  refreshes it, so the code never waits for the network. A failed refresh adds the stale-data notice.
- Pulling down closes the screen, so it refreshes on opening, on realtime events, and every 30 seconds while there
  are none.
- The Ticket/Badge control also answers to a swipe on the card.
- A place is confirmed or declined by email or on the web, never in the app (H15). `acceptedSpots` is in the answer
  only because installed builds read it.

## Apple Wallet

- The button is the system's `PKAddPassButton`, as Apple requires. The app downloads the `.pkpass` with the session
  and gives it to PassKit.
- To open a pass that is already there, the app gives PassKit the pass type and the serial number of the selected
  account and pass. The type alone could open another account's.
- The iPad app on a Mac never mounts the button: PassKit cannot create it there and the library closes the app. The
  Mac downloads the `.pkpass` and opens the share sheet.

## Google Wallet and Android

- `saveUrl` opens Google Wallet. The button uses Google's official artwork in hackOS's language, with the Spanish one
  for Galician (`apps/web/public/wallet-badges`, #2003).
- Android can also open the `.pkpass` in another wallet app. `modules/wallet-handoff` shows one chooser that covers
  every MIME type those apps declare, because a default Google Wallet would hide the rest. Without a compatible app it
  opens the share sheet.
