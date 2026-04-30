# Late Night Memos

A PWA for whispering voice memos to someone special.

**Live:** https://scottdcarlson.github.io/late-night-memos/

## What it does
- Tap the mic, record a voice memo, tap again to stop.
- Play it back. Re-record if you want.
- "Send my whisper" opens the device share sheet — pick Messages and the audio attaches as MMS.

## Install on iPhone
Open in Safari → Share → **Add to Home Screen**.

## Stack
Vanilla HTML / CSS / JS. No build step. Service worker caches the shell so it works offline (the audio you record stays on your device).

## Notes
- Web Share with files needs iOS Safari 15+ or Android Chrome. Desktop browsers will fall back to a download link.
- iOS Safari prefers `audio/mp4`; the app falls back to `webm/opus` elsewhere.
- HTTPS required for mic — GitHub Pages handles that.
