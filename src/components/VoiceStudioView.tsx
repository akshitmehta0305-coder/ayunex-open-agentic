import React, { useEffect, useRef, useState } from "react";
import { Mic, MicOff, RefreshCw, Send, Volume2 } from "lucide-react";
import { callDesktopBridgeTool, type WhisperStatusData } from "../core/desktopBridge";
import type { AppSettings } from "../types/agentic";

interface VoiceStudioViewProps {
  settings: AppSettings;
  bridgeOnline: boolean;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onSendToWorkspace: (prompt: string) => void;
}

export const VoiceStudioView: React.FC<VoiceStudioViewProps> = ({
  settings,
  bridgeOnline,
  onUpdateSettings,
  onSendToWorkspace,
}) => {
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [sttError, setSttError] = useState("");
  const [ttsText, setTtsText] = useState("AYUNEX Voice Studio is connected and ready.");
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedVoice, setSelectedVoice] = useState("");
  const [rate, setRate] = useState(1);
  const [pitch, setPitch] = useState(1);
  const [whisper, setWhisper] = useState<WhisperStatusData | null>(null);
  const [whisperErr, setWhisperErr] = useState("");
  const recRef = useRef<{ stop: () => void } | null>(null);

  useEffect(() => {
    if (!("speechSynthesis" in window)) return;
    const loadVoices = () => {
      const list = window.speechSynthesis.getVoices();
      setVoices(list);
      if (list.length && !selectedVoice) setSelectedVoice(list[0].name);
    };
    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;
    return () => {
      try { recRef.current?.stop(); } catch { /* ignore */ }
      window.speechSynthesis.onvoiceschanged = null;
    };
  }, [selectedVoice]);

  const checkWhisper = async () => {
    setWhisperErr("");
    const res = await callDesktopBridgeTool<WhisperStatusData>(
      settings.mcpBridgeUrl,
      settings.mcpBridgeToken,
      "whisper_stt_status",
    );
    if (!res.ok || !res.data) {
      setWhisper(null);
      setWhisperErr(res.error || "Could not reach Desktop Whisper engine.");
      return;
    }
    setWhisper(res.data);
  };

  const toggleMic = () => {
    if (listening) {
      recRef.current?.stop();
      setListening(false);
      return;
    }
    setSttError("");
    const w = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        continuous: boolean;
        interimResults: boolean;
        onresult: (ev: { results: ArrayLike<{ 0: { transcript: string } }> }) => void;
        onend: () => void;
        onerror: (ev: { error?: string }) => void;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        continuous: boolean;
        interimResults: boolean;
        onresult: (ev: { results: ArrayLike<{ 0: { transcript: string } }> }) => void;
        onend: () => void;
        onerror: (ev: { error?: string }) => void;
        start: () => void;
        stop: () => void;
      };
    };
    const SR = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SR) {
      setSttError("Web SpeechRecognition is unsupported in this browser (use Chrome/Edge or Desktop Whisper).");
      return;
    }
    const rec = new SR();
    rec.lang = settings.speechLang || "en-US";
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (ev) => {
      const parts: string[] = [];
      for (let i = 0; i < ev.results.length; i += 1) {
        parts.push(ev.results[i][0]?.transcript || "");
      }
      setTranscript(parts.join(" ").trim());
    };
    rec.onerror = (ev) => {
      setSttError(`Microphone error: ${ev.error || "permission denied"}`);
      setListening(false);
    };
    rec.onend = () => setListening(false);
    recRef.current = rec;
    setListening(true);
    rec.start();
  };

  const speak = () => {
    if (!("speechSynthesis" in window) || !ttsText.trim()) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(ttsText);
    const v = voices.find((item) => item.name === selectedVoice);
    if (v) u.voice = v;
    u.rate = rate;
    u.pitch = pitch;
    window.speechSynthesis.speak(u);
  };

  return (
    <div className="view-scroll">
      <div className="view-header">
        <div>
          <h1 className="view-title">Voice Studio (Cloud / Browser + Optional Whisper)</h1>
          <p className="view-desc">
            Zero-install microphone STT and TTS directly in your browser (supports English, Indian English & Hindi/Hinglish). Desktop offline `sherpa-onnx` Whisper is optional Power Mode.
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <span className="pill ok">Browser Voice Ready</span>
          {bridgeOnline && (
            <button type="button" className="btn" onClick={checkWhisper}>
              <RefreshCw size={14} /> Check Desktop Whisper
            </button>
          )}
        </div>
      </div>

      {(bridgeOnline || whisper || whisperErr) && (
        <div className="card">
          <div className="status-row" style={{ flexWrap: "wrap", gap: 8 }}>
            <div>
              <strong>AYUNEX Power Mode — Offline Whisper ONNX</strong>
              <div style={{ fontSize: 12.5, color: "var(--fg-muted)", marginTop: 3 }}>
                {whisper
                  ? `Loaded tier="${whisper.tier}" · encoder ${Math.round((whisper.encoderBytes || 0) / 1024 / 1024)} MB · decoder ${Math.round((whisper.decoderBytes || 0) / 1024 / 1024)} MB (${whisper.elapsedMs}ms)`
                  : whisperErr || "Bridge online — click Check Desktop Whisper to verify native ONNX load."}
              </div>
            </div>
            <span className={`pill ${whisper?.ok ? "ok" : "accent"}`}>
              {whisper?.ok ? "WHISPER READY" : "OPTIONAL POWER MODE"}
            </span>
          </div>
        </div>
      )}

      <div className="grid-2">
        <div className="card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <h2 style={{ margin: 0, fontSize: 15 }}>Speech-to-Text (Live Microphone)</h2>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" className={`btn ${listening ? "danger" : "primary"}`} onClick={toggleMic}>
              {listening ? <MicOff size={15} /> : <Mic size={15} />}
              {listening ? "Stop Listening" : "Start Microphone"}
            </button>
            <select
              className="select"
              style={{ width: 140 }}
              value={settings.speechLang}
              onChange={(e) => onUpdateSettings({ speechLang: e.target.value })}
              aria-label="Speech recognition language"
            >
              <option value="en-US">English (US)</option>
              <option value="en-IN">English (India)</option>
              <option value="hi-IN">Hindi (India)</option>
            </select>
          </div>
          {sttError && <div style={{ fontSize: 12, color: "var(--err)" }}>{sttError}</div>}
          <textarea
            className="textarea"
            rows={5}
            value={transcript}
            onChange={(e) => setTranscript(e.target.value)}
            placeholder="Your live spoken transcript appears here…"
          />
          <button
            type="button"
            className="btn"
            disabled={!transcript.trim()}
            onClick={() => onSendToWorkspace(transcript.trim())}
          >
            <Send size={14} /> Run Transcript in AI Workspace
          </button>
        </div>

        <div className="card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <h2 style={{ margin: 0, fontSize: 15 }}>Text-to-Speech (Windows SAPI / Browser)</h2>
          <textarea
            className="textarea"
            rows={4}
            value={ttsText}
            onChange={(e) => setTtsText(e.target.value)}
          />
          <select
            className="select"
            value={selectedVoice}
            onChange={(e) => setSelectedVoice(e.target.value)}
            aria-label="Select TTS voice"
          >
            {voices.length ? (
              voices.map((v) => (
                <option key={v.name} value={v.name}>
                  {v.name} ({v.lang})
                </option>
              ))
            ) : (
              <option value="">System Default Voice</option>
            )}
          </select>
          <div className="grid-2">
            <label style={{ fontSize: 12, color: "var(--fg-muted)" }}>
              Rate ({rate.toFixed(1)}×)
              <input type="range" min="0.6" max="1.6" step="0.1" value={rate} onChange={(e) => setRate(Number(e.target.value))} style={{ width: "100%" }} />
            </label>
            <label style={{ fontSize: 12, color: "var(--fg-muted)" }}>
              Pitch ({pitch.toFixed(1)})
              <input type="range" min="0.6" max="1.6" step="0.1" value={pitch} onChange={(e) => setPitch(Number(e.target.value))} style={{ width: "100%" }} />
            </label>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" className="btn primary" onClick={speak}>
              <Volume2 size={15} /> Speak Text
            </button>
            <button type="button" className="btn" onClick={() => window.speechSynthesis?.cancel()}>
              Stop
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
