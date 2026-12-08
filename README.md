# CIFRA

A static PWA for end-to-end encrypted messaging. No server, no accounts, no metadata.

**Live:** https://joniturburyzen.github.io/cifra/

---

## What it does

CIFRA lets a small closed group exchange messages that are:

- **Encrypted** — AES-256-GCM with a pre-shared 32-byte key
- **Hidden** — the encrypted payload is embedded inside ordinary-looking files
- **Ephemeral on screen** — plaintext is never rendered to the DOM; it appears only on a canvas while you physically hold two fingers on the screen (or mouse + Space on desktop), and disappears the instant you let go

No message is ever stored in plaintext. No data leaves your device except the files you choose to send.

---

## Three output modes

| Mode | What you send |
|------|---------------|
| **B** | A block of plain text — looks like a normal message |
| **C1** | An image file — looks like a normal photo |
| **C2** | An SVG file — looks like a braille portrait of the carrier image |

The receiver pastes or uploads the file into their own CIFRA instance and decrypts it.

---

## Key exchange

The shared key is a 32-byte random secret. To share it with someone:

1. Open CIFRA → **Generate key in photo** → choose any photo
2. The app embeds the key invisibly into the photo and downloads it
3. Send that photo to your contact through any channel (WhatsApp, Signal, in person, whatever)
4. They open CIFRA → **Load key photo** → select the photo
5. Done — you now share the same key

The photo looks unchanged. The key is extracted automatically by the app.

> **Important:** the security of your entire conversation depends on that first photo not being intercepted by someone who also has access to CIFRA. Send it through a channel you trust, ideally different from the one you'll use for your messages.

---

## Install as an app

CIFRA is a PWA. On mobile, tap **Share → Add to Home Screen** (iOS) or use the browser's install prompt (Android/Chrome). It works fully offline after the first load.

---

## Privacy

- No network requests after the initial page load
- No analytics, no cookies, no local storage except the key
- Encryption and steganography run entirely in your browser
- The source code is auditable — the security does not depend on secrecy of the method

---

## Stack

- Vanilla JS (ES modules)
- Web Crypto API (AES-256-GCM)
- Argon2id via WASM (key derivation from passphrase, optional)
- Canvas API
- Service Worker (offline PWA)
