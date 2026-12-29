# AYUNEX — Human-Voice Demo Video Recording Guide (< 2:00)

This guide helps you record a **100% authentic, human-voiced, under-2-minute** demo video that satisfies **Open Agentic Web Challenge 2027** Devpost rules.

---

## 1. Pre-Recording Setup (3 minutes)
1. **Clean Browser Window:** Open Microsoft Edge or Chrome in a **new Incognito / InPrivate window** at `https://ayunex-open-agentic.vercel.app`.
   - Hide bookmarks bar (`Ctrl+Shift+B`).
   - Close unrelated tabs and notifications (`Do Not Disturb` on Windows).
   - Press `F11` (full screen) or crop cleanly to the web viewport in OBS.
2. **Pre-Warm Once:** Click `Morning briefing` once off-camera? **Optional** — pre-warming lets serverless functions respond instantly on camera. Then refresh (`Ctrl+Shift+R`) so your demo starts on a clean, crisp Guest Mode landing screen.
3. **OBS Studio / Screen Recorder Settings:**
   - Canvas & Output Resolution: **`1920 × 1080`**
   - Frame Rate: **`60 FPS`** (or `30 FPS` if laptop drops frames — smooth audio matters most!)
   - Encoder: `x264` or hardware (`QSV` / `NVENC`), Rate control `CBR 8000 kbps`
   - Audio: **48 kHz**, mono/stereo mic only (mute desktop system notification sounds)
   - Mic tip: Record 15 cm from your mouth in a quiet room. Speak at a calm, energetic founder pace — do NOT read robotically.

---

## 2. Two Recording Options

### Option A — Best for Judges (Live Screen + Live Human Voice)
1. Start OBS recording (`human-screen.mp4`).
2. Follow the exact timestamps and clicks in [`HUMAN-NARRATION-SCRIPT.md`](HUMAN-NARRATION-SCRIPT.md) while speaking naturally.
3. If you trip on a line, pause 1 second and re-say it cleanly (you can trim in CapCut/DaVinci or keep it to **1:50–1:58** total).

### Option B — Easiest & Zero Stumbles (Voiceover Over Our Silent Visual Cut)
1. Record ONLY your voice in Windows Sound Recorder / Audacity reading `HUMAN-NARRATION-SCRIPT.md` and save as **`human-voice.wav`** (or `.m4a`/`.mp3`) inside this folder.
2. Run **`merge-human-voice.ps1`** in PowerShell to combine your real voice with the silent `1080p60` live-captured visual track (`AYUNEX-Visual-Guide-NoVoice.mp4`, no AI voice!) and auto-normalize loudness to `-16 LUFS`:

```powershell
powershell -ExecutionPolicy Bypass -File ".\merge-human-voice.ps1" -VoiceFile ".\human-voice.wav"
```

Or to normalize your **Option A** live OBS recording (video + mic together):
```powershell
powershell -ExecutionPolicy Bypass -File ".\merge-human-voice.ps1" -ScreenFile ".\human-screen.mp4"
```

---

## 3. Exact Live Click Choreography (Option A)
| Time | Action |
|---|---|
| `0:00` | Fresh `https://ayunex-open-agentic.vercel.app` landing screen |
| `0:15` | Move mouse left rail → center → right rail (`Live Agent Brain`) |
| `0:35` | Click **Browser Agent** → enter `Find best laptops under 70000 and compare` → click **Run Mission** |
| `0:50` | Click **Execution Timeline** → click **`Verify SHA-256 Chain`** |
| `1:00` | Click **AI Workspace** → click **Audit this prompt...** chip (shows DLP redaction) → flash **Privacy & Account** (`Security Center`) |
| `1:12` | Click **Memory Center** (hover Knowledge Graph & cards) |
| `1:20` | Click **Agent Marketplace** → toggle `/agent-manifest.json` & `/.well-known/agent.json` → briefly show **Agent Graph** |
| `1:45` | Return to **AI Workspace** landing frame, hold 2s |

---

## 4. Final Upload Checklist (Devpost / YouTube)
- [ ] Duration is **strictly under `2:00`** (`1:50–1:58` ideal).
- [ ] Voice is **100% your real human voice** (no AI TTS).
- [ ] Browser shows real `https://ayunex-open-agentic.vercel.app` working live.
- [ ] No API keys, passwords, emails, or personal tabs visible.
- [ ] Audio is clear and normalized (`-16 LUFS`).
- [ ] Upload to YouTube as **Unlisted** or **Public**, set thumbnail to `../thumbnail.png`, and paste link into Devpost before **11 January 2027**.
