import React, { useState } from "react";
import { Eye, ScanText, Sparkles, Upload } from "lucide-react";
import { callDesktopBridgeTool, type DesktopOcrData } from "../core/desktopBridge";
import { analyzeImageMetrics } from "../core/tools";
import type { AppSettings } from "../types/agentic";

interface VisionStudioViewProps {
  settings: AppSettings;
  bridgeOnline: boolean;
  onSendToWorkspace: (prompt: string) => void;
}

interface ImageMetrics {
  width: number;
  height: number;
  avgLuminance: number;
  contrast: number;
  sharpnessScore: number;
  dominantHex: string;
}

export const VisionStudioView: React.FC<VisionStudioViewProps> = ({
  settings,
  bridgeOnline,
  onSendToWorkspace,
}) => {
  const [dataUrl, setDataUrl] = useState<string>("");
  const [fileName, setFileName] = useState<string>("");
  const [metrics, setMetrics] = useState<ImageMetrics | null>(null);
  const [ocrText, setOcrText] = useState<string>("");
  const [ocrMeta, setOcrMeta] = useState<string>("");
  const [ocrError, setOcrError] = useState<string>("");
  const [ocrLang, setOcrLang] = useState<"eng" | "hin">("eng");
  const [busy, setBusy] = useState(false);

  const loadDataUrl = async (url: string, name: string) => {
    setDataUrl(url);
    setFileName(name);
    setOcrText("");
    setOcrMeta("");
    setOcrError("");
    try {
      const m = await analyzeImageMetrics(url);
      setMetrics(m);
    } catch (e) {
      setOcrError(e instanceof Error ? e.message : "Could not decode image.");
    }
  };

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => void loadDataUrl(String(reader.result || ""), file.name);
    reader.readAsDataURL(file);
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    const item = Array.from(e.clipboardData.items).find((i) => i.type.startsWith("image/"));
    if (!item) return;
    const file = item.getAsFile();
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => void loadDataUrl(String(reader.result || ""), "clipboard-screenshot.png");
    reader.readAsDataURL(file);
  };

  const runBrowserOcr = async () => {
    if (!dataUrl) return;
    setBusy(true);
    setOcrError("");
    setOcrMeta("");
    const t0 = performance.now();
    try {
      const { createWorker } = await import("tesseract.js");
      const worker = await createWorker(ocrLang);
      try {
        const res = await worker.recognize(dataUrl);
        const text = String(res.data?.text || "").trim();
        setOcrText(text || "(no text detected)");
        setOcrMeta(
          `Browser WASM OCR (${ocrLang}) · confidence ${Math.round(res.data?.confidence || 0)}% · ${Math.round(performance.now() - t0)}ms · zero install`,
        );
      } finally {
        await worker.terminate();
      }
    } catch (e) {
      setOcrError(e instanceof Error ? e.message : "Browser OCR failed.");
    } finally {
      setBusy(false);
    }
  };

  const runDesktopOcr = async () => {
    if (!dataUrl) return;
    setBusy(true);
    setOcrError("");
    setOcrMeta("");
    const res = await callDesktopBridgeTool<DesktopOcrData>(
      settings.mcpBridgeUrl,
      settings.mcpBridgeToken,
      "ocr_image",
      { dataUrl },
    );
    setBusy(false);
    if (!res.ok || !res.data) {
      setOcrError(res.error || "Desktop OCR failed.");
      return;
    }
    setOcrText(res.data.text || "(no text detected)");
    setOcrMeta(
      `Desktop Tesseract OCR · confidence ${Math.round(res.data.confidence || 0)}% · ${res.data.elapsedMs}ms${res.receipt ? ` · receipt ${res.receipt.chainHash.slice(0, 8)}` : ""}`,
    );
  };

  return (
    <div className="view-scroll" onPaste={handlePaste}>
      <div className="view-header">
        <div>
          <h1 className="view-title">Vision & OCR Studio</h1>
          <p className="view-desc">
            Upload or paste (Ctrl+V) any screenshot or image for real Canvas quality analysis and zero-install Browser WASM OCR (optional Desktop Bridge when connected).
          </p>
        </div>
        <span className={`pill ${bridgeOnline ? "ok" : "accent"}`}>
          {bridgeOnline ? "Browser WASM + Desktop Bridge" : "Browser WASM OCR Ready"}
        </span>
      </div>

      <div className="grid-2" style={{ gridTemplateColumns: "1.1fr 1fr" }}>
        <div className="card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <label className="btn primary" style={{ cursor: "pointer" }}>
              <Upload size={14} /> Upload Image / Screenshot
              <input type="file" accept="image/*" hidden onChange={handleFile} />
            </label>
            <select
              className="select"
              style={{ width: 108, padding: "6px 8px", fontSize: 12 }}
              value={ocrLang}
              onChange={(e) => setOcrLang(e.target.value as "eng" | "hin")}
              aria-label="OCR language"
            >
              <option value="eng">English</option>
              <option value="hin">Hindi</option>
            </select>
            <button type="button" className="btn primary" disabled={!dataUrl || busy} onClick={runBrowserOcr}>
              <ScanText size={14} /> {busy ? "Extracting…" : "Run Browser OCR"}
            </button>
            {bridgeOnline && (
              <button type="button" className="btn" disabled={!dataUrl || busy} onClick={runDesktopOcr}>
                <ScanText size={14} /> Desktop OCR (47826)
              </button>
            )}
            <button
              type="button"
              className="btn"
              disabled={!metrics && !ocrText}
              onClick={() =>
                onSendToWorkspace(
                  `Analyze this image (${fileName || "uploaded image"}).\nMeasured metrics: ${JSON.stringify(metrics)}\n${ocrText ? `Extracted OCR text:\n${ocrText}` : ""}`,
                )
              }
            >
              <Sparkles size={14} /> Send to AI Workspace
            </button>
          </div>

          {dataUrl ? (
            <div style={{ borderRadius: 12, overflow: "hidden", border: "1px solid var(--border)", background: "#05070d", textAlign: "center" }}>
              <img src={dataUrl} alt={fileName || "Preview"} style={{ maxWidth: "100%", maxHeight: 340, objectFit: "contain" }} />
            </div>
          ) : (
            <div
              className="status-card"
              style={{ minHeight: 240, display: "grid", placeItems: "center", textAlign: "center", borderStyle: "dashed" }}
            >
              <div style={{ color: "var(--fg-muted)" }}>
                <Eye size={28} style={{ marginBottom: 8, opacity: 0.65 }} />
                <div>Drop, upload, or paste (Ctrl+V) a screenshot here</div>
              </div>
            </div>
          )}
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div className="card">
            <h2 style={{ margin: "0 0 10px", fontSize: 15 }}>Canvas Vision Metrics (Real, Local)</h2>
            {metrics ? (
              <div className="grid-2">
                <div className="status-card">
                  <span style={{ color: "var(--fg-muted)" }}>Resolution</span>
                  <strong>{metrics.width} × {metrics.height}</strong>
                </div>
                <div className="status-card">
                  <span style={{ color: "var(--fg-muted)" }}>Luminance / Contrast</span>
                  <strong>{metrics.avgLuminance} / {metrics.contrast}</strong>
                </div>
                <div className="status-card">
                  <span style={{ color: "var(--fg-muted)" }}>Sharpness Score</span>
                  <strong>{metrics.sharpnessScore}</strong>
                </div>
                <div className="status-card">
                  <span style={{ color: "var(--fg-muted)" }}>Dominant Color</span>
                  <strong style={{ display: "flex", alignItems: "center", gap: 7 }}>
                    <span style={{ width: 14, height: 14, borderRadius: 4, background: metrics.dominantHex, border: "1px solid var(--border-strong)" }} />
                    {metrics.dominantHex}
                  </strong>
                </div>
              </div>
            ) : (
              <div style={{ fontSize: 13, color: "var(--fg-muted)" }}>No image loaded yet.</div>
            )}
          </div>

          <div className="card" style={{ flex: 1, display: "flex", flexDirection: "column", gap: 8 }}>
            <h2 style={{ margin: 0, fontSize: 15 }}>Extracted OCR Text (Tesseract)</h2>
            {ocrMeta && <div className="pill ok">{ocrMeta}</div>}
            {ocrError && <div style={{ fontSize: 12.5, color: "var(--err)" }}>{ocrError}</div>}
            <div className="code-box" style={{ minHeight: 140, flex: 1 }}>
              {ocrText || "Click “Run Browser OCR” after loading an image — runs 100% in your browser via WASM (zero install, works on desktop & mobile)."}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
