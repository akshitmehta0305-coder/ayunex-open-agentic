"""Assemble AYUNEX 1920x1080 @ 60fps MP4 Demo Videos (3min primary, 2min lightning, 5min deep-dive),
standalone intro-animation.mp4, outro-animation.mp4, exact .srt subtitles, chapters.md,
and self-contained editable project manifest.

Optimized for Intel i3 + 8GB RAM (modular per-scene encode -> fast lossless concat -> final mux).
"""
import json
import math
import shutil
import subprocess
import sys
from pathlib import Path
import imageio_ffmpeg

FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()
BUILD = Path(r"D:\ayunex-video-build")
CAPTURE = BUILD / "capture"
ASSETS = BUILD / "assets"
OVERLAYS = ASSETS / "overlays"
AUDIO = BUILD / "audio"
WORK = BUILD / "work"
WORK.mkdir(parents=True, exist_ok=True)

PKG_VIDEO = Path(r"C:\Users\HP\.gemini\antigravity\scratch\ayunex-5-open-agentic\submission-package\Video")
PROJECT_DIR = PKG_VIDEO / "project"
PKG_VIDEO.mkdir(parents=True, exist_ok=True)
PROJECT_DIR.mkdir(parents=True, exist_ok=True)

FPS = 60
WIDTH = 1920
HEIGHT = 1080
XFADE = 0.35  # subtle visual transition via fade-in/out per scene (low RAM & zero desync!)

# Scene visual mapping: (source_png, overlay_png_or_none, zoom_mode, focus_x, focus_y)
# zoom_mode: "in" (1.0 -> 1.09), "out" (1.09 -> 1.0), "pan_r", "pan_l", "static", "intro", "outro"
SCENE_VISUALS = {
    "01_opening":          ("INTRO", "None", "intro", 0.5, 0.5),
    "02_problem":          (ASSETS / "02_problem.png", None, "in_slow", 0.5, 0.48),
    "03_intro":            (CAPTURE / "03_homepage.png", OVERLAYS / "03_intro.png", "pan_3", 0.5, 0.42),
    "04_morning_briefing": (CAPTURE / "04_morning_briefing.png", OVERLAYS / "04_morning_briefing.png", "in", 0.48, 0.45),
    "05_mission":          (CAPTURE / "05_browser_agent_ready.png", OVERLAYS / "05_mission.png", "in", 0.46, 0.36),
    "06_dag":              (CAPTURE / "06_mission_dag.png", OVERLAYS / "06_dag.png", "in", 0.48, 0.48),
    "07_why_answer":       (CAPTURE / "07_why_answer.png", OVERLAYS / "07_why_answer.png", "in", 0.46, 0.52),
    "08_security":         (CAPTURE / "08_security_center.png", OVERLAYS / "08_security.png", "in", 0.46, 0.36),
    "09_ocr":              (CAPTURE / "09_ocr_demo.png", OVERLAYS / "09_ocr.png", "in", 0.46, 0.52),
    "10_voice":            (CAPTURE / "10_voice_studio.png", OVERLAYS / "10_voice.png", "in", 0.46, 0.42),
    "11_memory":           (CAPTURE / "11_memory_center.png", OVERLAYS / "11_memory.png", "in", 0.46, 0.45),
    "12_marketplace":      (CAPTURE / "12_marketplace.png", OVERLAYS / "12_marketplace.png", "in", 0.46, 0.45),
    "13_power_mode":       (CAPTURE / "13_power_approval.png", OVERLAYS / "13_power_mode.png", "in", 0.50, 0.50),
    "14_receipts":         (CAPTURE / "14_receipt_chain.png", OVERLAYS / "14_receipts.png", "in", 0.46, 0.40),
    "15_architecture":     (ASSETS / "15_architecture.png", OVERLAYS / "15_architecture.png", "in_slow", 0.50, 0.50),
    "16_closing":          ("OUTRO", "None", "outro", 0.5, 0.5),
}

# For 5-min deep dive, split select long scenes into two crisp live screenshots for rich visual pacing!
EXTRA_5M_SECOND = {
    "06_dag":        (CAPTURE / "06_mission_replay.png", OVERLAYS / "06_dag.png"),
    "08_security":   (CAPTURE / "08_dlp_audit.png", OVERLAYS / "08_dlp_audit.png"),
    "12_marketplace":(CAPTURE / "12_tools_plugins.png", OVERLAYS / "12_tools_plugins.png"),
    "14_receipts":   (CAPTURE / "14_agent_graph.png", OVERLAYS / "14_agent_graph.png"),
}

# Optional extra 3rd visual for 5-min security (SSRF block!)
EXTRA_5M_THIRD = {
    "08_security":   (CAPTURE / "08_ssrf_block.png", OVERLAYS / "08_ssrf_block.png"),
}

# In 3-min security, show Security Center + DLP Audit cleanly split!
EXTRA_3M_SECOND = {
    "08_security": (CAPTURE / "08_dlp_audit.png", OVERLAYS / "08_dlp_audit.png"),
}


def run_ff(args: list[str], desc: str):
    r = subprocess.run([FFMPEG, "-y", "-hide_banner", "-loglevel", "error"] + args, capture_output=True, text=True)
    if r.returncode != 0:
        raise RuntimeError(f"FFmpeg FAILED ({desc}):\n{r.stderr}\nCMD: {' '.join(args)}")


def fmt_srt(t: float) -> str:
    ms = int(round(max(0.0, t) * 1000))
    h, ms = divmod(ms, 3600000)
    m, ms = divmod(ms, 60000)
    s, ms = divmod(ms, 1000)
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"


def fmt_chap(t: float) -> str:
    s = int(round(max(0.0, t)))
    return f"{s // 60}:{s % 60:02d}"


def escape_ass_path(p: Path) -> str:
    # FFmpeg filter path escaping on Windows
    return str(p).replace("\\", "/").replace(":", "\\:")


def write_ass_from_srt(captions: list[dict], out_ass: Path):
    header = """[Script Info]
Title: AYUNEX Demo Subtitles
ScriptType: v4.00+
PlayResX: 1920
PlayResY: 1080
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,Segoe UI,31,&H00FFFFFF,&H000000FF,&H00080C18,&HB0060A16,1,0,0,0,100,100,0,0,3,10,0,2,120,120,38,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    def ass_t(sec: float) -> str:
        cs = int(round(max(0.0, sec) * 100))
        h, cs = divmod(cs, 360000)
        m, cs = divmod(cs, 6000)
        s, cs = divmod(cs, 100)
        return f"{h}:{m:02d}:{s:02d}.{cs:02d}"

    lines = [header.rstrip()]
    for c in captions:
        txt = c["text"].replace("\n", "\\N").replace("{", "").replace("}", "")
        lines.append(f"Dialogue: 0,{ass_t(c['start'])},{ass_t(c['end'])},Default,,0,0,0,,{txt}")
    out_ass.write_text("\n".join(lines) + "\n", encoding="utf-8")


def build_standalone_intro_outro():
    intro_mp4 = PKG_VIDEO / "intro-animation.mp4"
    outro_mp4 = PKG_VIDEO / "outro-animation.mp4"
    # Intro: 120 frames @ 30fps -> 4.0s @ 60fps smooth H.264
    run_ff([
        "-framerate", "30",
        "-i", str(ASSETS / "intro_frames" / "f_%04d.jpg"),
        "-vf", "fps=60,scale=1920:1080,format=yuv420p",
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-threads", "2",
        "-movflags", "+faststart",
        str(intro_mp4)
    ], "intro-animation.mp4")
    print(f"OK {intro_mp4.name} ({intro_mp4.stat().st_size // 1024} KB)")

    # Outro: 150 frames @ 30fps -> 5.0s @ 60fps smooth H.264
    run_ff([
        "-framerate", "30",
        "-i", str(ASSETS / "outro_frames" / "f_%04d.jpg"),
        "-vf", "fps=60,scale=1920:1080,format=yuv420p",
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-threads", "2",
        "-movflags", "+faststart",
        str(outro_mp4)
    ], "outro-animation.mp4")
    print(f"OK {outro_mp4.name} ({outro_mp4.stat().st_size // 1024} KB)")
    return intro_mp4, outro_mp4


def render_still_clip(img: Path, overlay: Path | None, duration: float, out_mp4: Path,
                      mode: str, fx: float, fy: float, fade_in: float = 0.28, fade_out: float = 0.28):
    """Render one crisp 1920x1080 @ 60fps silent video clip with smooth zoom/pan + overlay + fade."""
    frames = max(60, int(round(duration * FPS)))
    # Smooth subtle Ken Burns zoom using integer-step expression inside zoompan
    if mode == "in":
        z_expr = f"1+0.075*(on/{frames})"
    elif mode == "in_slow":
        z_expr = f"1+0.045*(on/{frames})"
    elif mode == "pan_3":
        z_expr = f"1.045-0.045*(on/{frames})"
    else:
        z_expr = "1.0"

    x_expr = f"max(0,min(iw-iw/zoom,(iw*{fx:.3f})-iw/(2*zoom)))"
    y_expr = f"max(0,min(ih-ih/zoom,(ih*{fy:.3f})-ih/(2*zoom)))"

    vf_base = f"scale=2160:1215,zoompan=z='{z_expr}':x='{x_expr}':y='{y_expr}':d={frames}:s={WIDTH}x{HEIGHT}:fps={FPS}"
    fade_out_st = max(0.1, duration - fade_out)
    fade_str = f"fade=t=in:st=0:d={fade_in:.2f},fade=t=out:st={fade_out_st:.2f}:d={fade_out:.2f}"

    if overlay and overlay.exists():
        fc = (
            f"[0:v]{vf_base}[bg];"
            f"[1:v]scale={WIDTH}:{HEIGHT},format=rgba,fade=t=in:st=0.25:d=0.35:alpha=1,fade=t=out:st={max(0.2, duration-0.35):.2f}:d=0.30:alpha=1[ov];"
            f"[bg][ov]overlay=0:0:shortest=1,{fade_str},format=yuv420p[v]"
        )
        run_ff([
            "-loop", "1", "-t", f"{duration:.3f}", "-i", str(img),
            "-loop", "1", "-t", f"{duration:.3f}", "-i", str(overlay),
            "-filter_complex", fc,
            "-map", "[v]", "-an",
            "-r", str(FPS), "-frames:v", str(frames),
            "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-threads", "2",
            str(out_mp4)
        ], f"clip {out_mp4.name}")
    else:
        vf = f"{vf_base},{fade_str},format=yuv420p"
        run_ff([
            "-loop", "1", "-t", f"{duration:.3f}", "-i", str(img),
            "-vf", vf, "-an",
            "-r", str(FPS), "-frames:v", str(frames),
            "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-threads", "2",
            str(out_mp4)
        ], f"clip {out_mp4.name}")


def render_frames_clip(frames_dir: Path, src_count: int, duration: float, out_mp4: Path, fade_in: float = 0.0, fade_out: float = 0.25):
    """Stretch or fit intro/outro frame sequence cleanly to target voice duration at 60fps."""
    src_dur = src_count / 30.0
    pts_factor = duration / src_dur
    fade_out_st = max(0.1, duration - fade_out)
    vf = f"setpts={pts_factor:.4f}*PTS,fps={FPS},scale={WIDTH}:{HEIGHT}"
    if fade_in > 0:
        vf += f",fade=t=in:st=0:d={fade_in:.2f}"
    if fade_out > 0:
        vf += f",fade=t=out:st={fade_out_st:.2f}:d={fade_out:.2f}"
    vf += ",format=yuv420p"
    frames = max(60, int(round(duration * FPS)))
    run_ff([
        "-framerate", "30",
        "-i", str(frames_dir / "f_%04d.jpg"),
        "-vf", vf, "-an",
        "-r", str(FPS), "-frames:v", str(frames),
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-threads", "2",
        str(out_mp4)
    ], f"frames {out_mp4.name}")


def assemble_version(ver: str, vinfo: dict, pad_map: dict[str, float], tempo: float = 1.0, default_post: float = 0.35, default_pre: float = 0.20) -> dict:
    print(f"\n================ ASSEMBLING {ver} (tempo={tempo:.2f}x) ================")
    vwork = WORK / ver
    vwork.mkdir(parents=True, exist_ok=True)
    clip_list = []
    audio_parts = []
    srt_entries = []
    chapters = []
    t_cursor = 0.0
    proj_scenes = []

    for idx, s in enumerate(vinfo["scenes"]):
        sid = s["id"]
        title = s["title"]
        vo_dur = s["vo_duration"] / tempo
        pad_pre = default_pre if idx > 0 else 0.12
        pad_post = pad_map.get(sid, default_post)
        dur = round(vo_dur + pad_pre + pad_post, 3)

        chapters.append({"time": round(t_cursor, 2), "label": fmt_chap(t_cursor), "title": title, "id": sid})

        # Captions shifted into global timeline (scaled accurately by 1/tempo!)
        for c in s["captions"]:
            srt_entries.append({
                "start": round(t_cursor + pad_pre + (c["start"] / tempo), 3),
                "end": round(t_cursor + pad_pre + (c["end"] / tempo), 3),
                "text": c["text"],
            })

        # Build padded voice audio segment (exact match to video duration!)
        aud_seg = vwork / f"{sid}.wav"
        delay_ms = int(round(pad_pre * 1000))
        atempo_str = f"atempo={tempo:.4f}," if abs(tempo - 1.0) > 0.005 else ""
        run_ff([
            "-i", s["mp3"],
            "-af", f"{atempo_str}adelay={delay_ms}|{delay_ms},apad=whole_dur={dur:.3f},aresample=48000",
            "-t", f"{dur:.3f}", "-ac", "2", "-ar", "48000",
            str(aud_seg)
        ], f"aud {sid}")
        audio_parts.append(aud_seg)

        # Build video clip(s)
        img, ov, mode, fx, fy = SCENE_VISUALS[sid]
        if img == "INTRO":
            vseg = vwork / f"{sid}.mp4"
            render_frames_clip(ASSETS / "intro_frames", 120, dur, vseg, fade_in=0.0, fade_out=0.25)
            clip_list.append(vseg)
        elif img == "OUTRO":
            vseg = vwork / f"{sid}.mp4"
            render_frames_clip(ASSETS / "outro_frames", 150, dur, vseg, fade_in=0.25, fade_out=0.35)
            clip_list.append(vseg)
        else:
            # Multi-shot split for richer pacing in 3min & 5min!
            shots = [(img, ov, mode, fx, fy)]
            if ver == "3min" and sid in EXTRA_3M_SECOND:
                s2, o2 = EXTRA_3M_SECOND[sid]
                if s2.exists():
                    shots.append((s2, o2, "in", 0.48, 0.52))
            elif ver == "5min":
                if sid in EXTRA_5M_SECOND:
                    s2, o2 = EXTRA_5M_SECOND[sid]
                    if s2.exists():
                        shots.append((s2, o2, "in", 0.48, 0.50))
                if sid in EXTRA_5M_THIRD:
                    s3, o3 = EXTRA_5M_THIRD[sid]
                    if s3.exists():
                        shots.append((s3, o3, "in", 0.48, 0.48))

            shot_dur = dur / len(shots)
            for j, (s_img, s_ov, s_mode, s_fx, s_fy) in enumerate(shots):
                vseg = vwork / f"{sid}_p{j}.mp4"
                render_still_clip(Path(s_img), Path(s_ov) if s_ov else None, shot_dur, vseg, s_mode, s_fx, s_fy,
                                  fade_in=0.25, fade_out=0.25)
                clip_list.append(vseg)

        proj_scenes.append({
            "id": sid, "title": title, "start": round(t_cursor, 3), "duration": dur,
            "vo_file": f"audio/{ver}/{sid}.mp3", "text": s["text"],
        })
        t_cursor += dur
        print(f"  Scene {sid}: {dur:.2f}s (total={t_cursor:.2f}s)")

    total_dur = round(t_cursor, 3)

    # Concat video clips (stream copy — instant & zero quality loss!)
    vlist_txt = vwork / "vlist.txt"
    vlist_txt.write_text("\n".join(f"file '{p.as_posix()}'" for p in clip_list), encoding="utf-8")
    raw_video = vwork / "raw_video.mp4"
    run_ff(["-f", "concat", "-safe", "0", "-i", str(vlist_txt), "-c", "copy", str(raw_video)], "concat video")

    # Concat voice tracks
    alist_txt = vwork / "alist.txt"
    alist_txt.write_text("\n".join(f"file '{p.as_posix()}'" for p in audio_parts), encoding="utf-8")
    full_vo = vwork / "full_vo.wav"
    run_ff(["-f", "concat", "-safe", "0", "-i", str(alist_txt), "-c", "copy", str(full_vo)], "concat audio")

    # Mix voiceover + subtle ducked ambient music bed (fade in/out)
    music = AUDIO / "ambient_music.wav"
    mixed_audio = vwork / "mixed_audio.m4a"
    fade_out_st = max(1.0, total_dur - 3.0)
    afc = (
        f"[0:a]volume=1.05,acompressor=threshold=-18dB:ratio=3:attack=10:release=120[vo];"
        f"[1:a]atrim=0:{total_dur:.3f},volume=0.14,afade=t=in:st=0:d=1.8,afade=t=out:st={fade_out_st:.3f}:d=2.8[mus];"
        f"[vo][mus]amix=inputs=2:duration=first:dropout_transition=0,alimiter=limit=0.95[a]"
    )
    run_ff([
        "-i", str(full_vo), "-i", str(music),
        "-filter_complex", afc, "-map", "[a]",
        "-c:a", "aac", "-b:a", "192k", "-ar", "48000",
        str(mixed_audio)
    ], "mix audio")

    # Save standalone SRT + ASS (burned-in crisp captions)
    srt_path = PKG_VIDEO / f"AYUNEX-Demo-{ver}.srt"
    srt_lines = []
    for i, c in enumerate(srt_entries, 1):
        srt_lines += [str(i), f"{fmt_srt(c['start'])} --> {fmt_srt(c['end'])}", c["text"], ""]
    srt_path.write_text("\n".join(srt_lines), encoding="utf-8")

    ass_path = vwork / "subs.ass"
    write_ass_from_srt(srt_entries, ass_path)

    # Final encode: burned-in crisp ASS captions + soft mov_text SRT + H.264 60fps + AAC + faststart
    final_mp4 = PKG_VIDEO / f"AYUNEX-Demo-{ver}.mp4"
    run_ff([
        "-i", str(raw_video),
        "-i", str(mixed_audio),
        "-i", str(srt_path),
        "-vf", f"ass='{escape_ass_path(ass_path)}',format=yuv420p",
        "-map", "0:v", "-map", "1:a", "-map", "2:s",
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-threads", "2",
        "-r", str(FPS),
        "-c:a", "copy",
        "-c:s", "mov_text", "-metadata:s:s:0", "language=eng",
        "-movflags", "+faststart",
        "-shortest",
        str(final_mp4)
    ], f"final {ver}")

    size_mb = final_mp4.stat().st_size / (1024 * 1024)
    print(f"FINAL OK: {final_mp4.name} ({size_mb:.2f} MB, {total_dur:.2f}s = {fmt_chap(total_dur)})")
    return {
        "version": ver,
        "file": final_mp4.name,
        "srt": srt_path.name,
        "duration_sec": total_dur,
        "duration_label": fmt_chap(total_dur),
        "size_mb": round(size_mb, 2),
        "chapters": chapters,
        "scenes": proj_scenes,
    }


def main():
    meta = json.loads((AUDIO / "voiceover-meta.json").read_text(encoding="utf-8"))
    build_standalone_intro_outro()

    # Tune tempo & breathing room so final videos land right on 3:00, 2:00, and 5:00!
    pads_3m = {"01_opening": 0.65, "16_closing": 1.1}
    pads_2m = {"01_opening": 1.4, "02_problem": 1.3, "03_intro": 1.3, "06_dag": 1.6, "08_security": 1.4, "16_closing": 2.4}
    pads_5m = {"01_opening": 0.5, "16_closing": 1.0}

    results = {}
    results["3min"] = assemble_version("3min", meta["3min"], pads_3m, tempo=1.13, default_post=0.22, default_pre=0.14)
    results["2min"] = assemble_version("2min", meta["2min"], pads_2m, tempo=0.98, default_post=1.10, default_pre=0.35)
    results["5min"] = assemble_version("5min", meta["5min"], pads_5m, tempo=1.04, default_post=0.30, default_pre=0.15)

    # Write chapters.md
    chap_lines = [
        "# AYUNEX Demo Videos — Verified Chapter Timestamps",
        "",
        "**Live Production URL:** https://ayunex-open-agentic.vercel.app  ",
        "**Specs:** 1920×1080 · 60 FPS · H.264 / AAC · Neural Voice-Over + Synchronized Subtitles  ",
        "",
    ]
    for label, key in [("3-Minute Primary Demo", "3min"), ("2-Minute Lightning Demo", "2min"), ("5-Minute Deep-Dive Demo", "5min")]:
        r = results[key]
        chap_lines.append(f"## {label} — `{r['file']}` ({r['duration_label']}, {r['size_mb']} MB)")
        chap_lines.append("")
        for ch in r["chapters"]:
            chap_lines.append(f"- `{ch['label']}` — {ch['title']}")
        chap_lines.append("")
    (PKG_VIDEO / "chapters.md").write_text("\n".join(chap_lines), encoding="utf-8")

    # Populate editable project/ manifest & lightweight asset copies
    (PROJECT_DIR / "project.json").write_text(json.dumps({
        "name": "AYUNEX Open Agentic OS — Hackathon Demo Video",
        "live_url": "https://ayunex-open-agentic.vercel.app",
        "resolution": "1920x1080",
        "fps": FPS,
        "voice": meta["3min"]["voice"],
        "versions": results,
    }, indent=2), encoding="utf-8")

    # Copy overlays & rebuild scripts into project/ so the user can edit & re-render!
    ov_dst = PROJECT_DIR / "overlays"
    if ov_dst.exists():
        shutil.rmtree(ov_dst)
    shutil.copytree(OVERLAYS, ov_dst)
    shutil.copy2(Path(__file__), PROJECT_DIR / "rebuild.py")

    aud_dst = PROJECT_DIR / "audio"
    aud_dst.mkdir(parents=True, exist_ok=True)
    shutil.copy2(AUDIO / "voiceover-meta.json", aud_dst / "voiceover-meta.json")
    for ver in ("2min", "3min", "5min"):
        vd = aud_dst / ver
        if vd.exists():
            shutil.rmtree(vd)
        shutil.copytree(AUDIO / ver, vd)

    print("\nALL VIDEOS & EDITABLE PROJECT COMPLETE!")
    for k, v in results.items():
        print(f"  {k}: {v['file']} | {v['duration_label']} ({v['duration_sec']:.1f}s) | {v['size_mb']} MB")


if __name__ == "__main__":
    main()
