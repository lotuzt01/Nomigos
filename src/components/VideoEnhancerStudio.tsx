import React, {useEffect, useRef, useState} from 'react';
import {
  ArrowRight,
  Download,
  Film,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Upload,
  Wand2,
} from 'lucide-react';
import type {
  EnhanceAnalysisResult,
  EnhanceParams,
  StudioMediaAsset,
} from '../types/studio';
import {
  DEFAULT_ENHANCE_PARAMS,
  STARTER_IMAGES,
  applyCanvasUnsharpMask,
  buildEnhanceCssFilter,
  createDemoVideoBlob,
  downloadBlob,
  formatTimecode,
  getSupportedVideoMimeType,
} from '../utils/media';

interface VideoEnhancerStudioProps {
  incomingVideo: StudioMediaAsset | null;
  videoAssets: StudioMediaAsset[];
  onAssetCreated: (asset: StudioMediaAsset) => void;
  onSendToSocial: (asset: StudioMediaAsset) => void;
}

const STUDIO_PRESETS: Array<{id: string; label: string; params: EnhanceParams}> = [
  {
    id: 'cinema-hdr',
    label: 'Sinema HDR',
    params: {
      exposure: 8,
      contrast: 22,
      saturation: 16,
      sharpen: 45,
      denoise: 12,
      warmth: 10,
      vignette: 18,
      hdrBoost: 28,
    },
  },
  {
    id: 'crisp-4k',
    label: 'Tajam 4K Vlog',
    params: {
      exposure: 6,
      contrast: 15,
      saturation: 14,
      sharpen: 72,
      denoise: 8,
      warmth: 4,
      vignette: 6,
      hdrBoost: 18,
    },
  },
  {
    id: 'low-light',
    label: 'Pemulihan Malam',
    params: {
      exposure: 24,
      contrast: 14,
      saturation: 10,
      sharpen: 30,
      denoise: 36,
      warmth: 6,
      vignette: 10,
      hdrBoost: 34,
    },
  },
  {
    id: 'portrait',
    label: 'Potret Natural',
    params: {
      exposure: 7,
      contrast: 10,
      saturation: 8,
      sharpen: 26,
      denoise: 22,
      warmth: 12,
      vignette: 14,
      hdrBoost: 14,
    },
  },
];

const AI_GOALS = [
  {id: 'auto', label: 'Otomatis Menyeluruh'},
  {id: 'cinema', label: 'Sinematik HDR'},
  {id: 'low-light', label: 'Terangkan Low-Light'},
  {id: 'sharp', label: 'Ketajaman Maksimal'},
];

export default function VideoEnhancerStudio({
  incomingVideo,
  videoAssets,
  onAssetCreated,
  onSendToSocial,
}: VideoEnhancerStudioProps) {
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoTitle, setVideoTitle] = useState('');
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);

  const [params, setParams] = useState<EnhanceParams>({...STUDIO_PRESETS[0].params});
  const [splitPos, setSplitPos] = useState(50); // 0..100 Before/After wipe
  const [upscaleMode, setUpscaleMode] = useState<'1x' | '1080p' | '2x'>('1080p');
  const [aiGoal, setAiGoal] = useState('auto');
  const [aiAnalysis, setAiAnalysis] = useState<EnhanceAnalysisResult | null>(null);

  const [isLoadingDemo, setIsLoadingDemo] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportedVideo, setExportedVideo] = useState<StudioMediaAsset | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const draggingSplitRef = useRef(false);

  useEffect(() => {
    if (!incomingVideo) return;
    setVideoUrl(incomingVideo.url);
    setVideoTitle(incomingVideo.title);
    setExportedVideo(null);
    setAiAnalysis(null);
    setIsPlaying(false);
  }, [incomingVideo]);

  // Real-time Before/After Split-Screen Canvas Renderer
  useEffect(() => {
    let rafId = 0;

    const renderLoop = () => {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (video && canvas && video.readyState >= 2 && video.videoWidth > 0) {
        const targetW = Math.min(960, video.videoWidth);
        const scale = targetW / video.videoWidth;
        const targetH = Math.max(1, Math.round(video.videoHeight * scale));
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }
        const ctx = canvas.getContext('2d', {willReadFrequently: true});
        if (ctx) {
          const splitX = Math.round((splitPos / 100) * targetW);

          // Left half: Original untouched frame
          ctx.save();
          ctx.beginPath();
          ctx.rect(0, 0, splitX, targetH);
          ctx.clip();
          ctx.filter = 'none';
          ctx.drawImage(video, 0, 0, targetW, targetH);
          ctx.restore();

          // Right half: Enhanced frame with real tone/HDR/denoise + pixel unsharp mask
          ctx.save();
          ctx.beginPath();
          ctx.rect(splitX, 0, targetW - splitX, targetH);
          ctx.clip();
          ctx.filter = buildEnhanceCssFilter(params);
          ctx.drawImage(video, 0, 0, targetW, targetH);
          ctx.restore();

          // Real 3x3 pixel unsharp-mask convolution on the enhanced region
          if (params.sharpen > 5 && targetW - splitX > 12) {
            applyCanvasUnsharpMask(ctx, splitX, 0, targetW - splitX, targetH, params.sharpen);
          }

          // Optional studio vignette on enhanced side
          if (params.vignette > 0 && targetW - splitX > 8) {
            ctx.save();
            ctx.beginPath();
            ctx.rect(splitX, 0, targetW - splitX, targetH);
            ctx.clip();
            const grad = ctx.createRadialGradient(
              targetW / 2,
              targetH / 2,
              Math.min(targetW, targetH) * 0.28,
              targetW / 2,
              targetH / 2,
              Math.max(targetW, targetH) * 0.72
            );
            grad.addColorStop(0, 'rgba(0,0,0,0)');
            grad.addColorStop(1, `rgba(0,0,0,${(params.vignette / 100) * 0.85})`);
            ctx.fillStyle = grad;
            ctx.fillRect(0, 0, targetW, targetH);
            ctx.restore();
          }

          // Clean vertical comparator divider line
          ctx.save();
          ctx.strokeStyle = '#F59E0B';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(splitX, 0);
          ctx.lineTo(splitX, targetH);
          ctx.stroke();

          // Subtle Before / After corner labels with dark scrim
          ctx.font = '600 12px "DM Sans", sans-serif';
          if (splitX > 76) {
            ctx.fillStyle = 'rgba(11, 14, 20, 0.72)';
            ctx.beginPath();
            ctx.roundRect(12, 12, 54, 24, 6);
            ctx.fill();
            ctx.fillStyle = '#E2E8F0';
            ctx.fillText('Asli', 27, 28);
          }
          if (targetW - splitX > 110) {
            ctx.fillStyle = 'rgba(11, 14, 20, 0.72)';
            ctx.beginPath();
            ctx.roundRect(targetW - 104, 12, 92, 24, 6);
            ctx.fill();
            ctx.fillStyle = '#FBBF24';
            ctx.fillText('AI Enhanced', targetW - 94, 28);
          }
          ctx.restore();
        }
      }
      rafId = requestAnimationFrame(renderLoop);
    };

    rafId = requestAnimationFrame(renderLoop);
    return () => cancelAnimationFrame(rafId);
  }, [params, splitPos]);

  const handleUploadVideo = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setVideoUrl(URL.createObjectURL(file));
    setVideoTitle(file.name.replace(/\.[^.]+$/, ''));
    setExportedVideo(null);
    setAiAnalysis(null);
    setIsPlaying(false);
  };

  const handleLoadDemoClip = async () => {
    setErrorMsg(null);
    setIsLoadingDemo(true);
    try {
      const {blob} = await createDemoVideoBlob(STARTER_IMAGES[1].url);
      const url = URL.createObjectURL(blob);
      setVideoUrl(url);
      setVideoTitle('Video Demo Fajar Ubud (Soft Source)');
      setExportedVideo(null);
      setAiAnalysis(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membuat klip demo.');
    } finally {
      setIsLoadingDemo(false);
    }
  };

  const handleAIAnalyzeAndEnhance = async () => {
    const video = videoRef.current;
    if (!video || !videoUrl || video.readyState < 2) {
      setErrorMsg('Muat video terlebih dahulu sebelum menjalankan analisis AI.');
      return;
    }

    setErrorMsg(null);
    setIsAnalyzing(true);
    try {
      const cap = document.createElement('canvas');
      const maxW = 720;
      const sc = Math.min(1, maxW / Math.max(1, video.videoWidth));
      cap.width = Math.round(video.videoWidth * sc);
      cap.height = Math.round(video.videoHeight * sc);
      const ctx = cap.getContext('2d');
      if (!ctx) throw new Error('Canvas tidak tersedia.');
      ctx.drawImage(video, 0, 0, cap.width, cap.height);
      const frameBase64 = cap.toDataURL('image/jpeg', 0.84).split(',')[1];

      const res = await fetch('/api/enhance/analyze', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({frameBase64, goal: aiGoal}),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Analisis AI gagal.');

      setAiAnalysis(data);
      if (data.params) {
        setParams({
          exposure: Number(data.params.exposure) || 0,
          contrast: Number(data.params.contrast) || 0,
          saturation: Number(data.params.saturation) || 0,
          sharpen: Number(data.params.sharpen) || 0,
          denoise: Number(data.params.denoise) || 0,
          warmth: Number(data.params.warmth) || 0,
          vignette: Number(data.params.vignette) || 0,
          hdrBoost: Number(data.params.hdrBoost) || 0,
        });
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menganalisis frame video.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v || !videoUrl) return;
    if (v.paused) {
      v.play();
      setIsPlaying(true);
    } else {
      v.pause();
      setIsPlaying(false);
    }
  };

  const handlePointerMoveSplit = (clientX: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const pct = Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100));
    setSplitPos(Math.round(pct));
  };

  const handleExportEnhancedVideo = async () => {
    const video = videoRef.current;
    if (!video || !videoUrl || video.readyState < 2) {
      setErrorMsg('Muat video terlebih dahulu sebelum mengekspor.');
      return;
    }

    setErrorMsg(null);
    setIsExporting(true);
    setExportProgress(0);

    try {
      // Determine target output resolution
      let outW = video.videoWidth;
      let outH = video.videoHeight;
      if (upscaleMode === '1080p') {
        const factor = 1920 / Math.max(outW, outH);
        outW = Math.round(outW * factor);
        outH = Math.round(outH * factor);
      } else if (upscaleMode === '2x') {
        outW = Math.min(2560, outW * 2);
        outH = Math.min(2560, outH * 2);
      }

      const exportCanvas = document.createElement('canvas');
      exportCanvas.width = outW;
      exportCanvas.height = outH;
      const ctx = exportCanvas.getContext('2d', {willReadFrequently: true});
      if (!ctx) throw new Error('Canvas ekspor tidak tersedia.');

      const canvasStream = exportCanvas.captureStream(30);
      const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];

      // Preserve original video audio track if browser supports captureStream on video element
      const captureFn = (
        video as HTMLVideoElement & {captureStream?: () => MediaStream}
      ).captureStream;
      if (typeof captureFn === 'function') {
        const vStream = captureFn.call(video);
        tracks.push(...vStream.getAudioTracks());
      }

      const {mimeType} = getSupportedVideoMimeType();
      const recorder = new MediaRecorder(new MediaStream(tracks), {
        mimeType,
        videoBitsPerSecond: 6_500_000,
      });
      const chunks: Blob[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };

      const done = new Promise<Blob>((resolve) => {
        recorder.onstop = () => resolve(new Blob(chunks, {type: mimeType}));
      });

      const wasLooping = video.loop;
      video.loop = false;
      video.pause();
      video.currentTime = 0;

      recorder.start(250);
      await video.play();
      setIsPlaying(true);

      const dur = Math.max(0.5, video.duration || duration || 4);
      let active = true;

      const drawExportFrame = () => {
        if (!active) return;
        ctx.save();
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.filter = buildEnhanceCssFilter(params);
        ctx.drawImage(video, 0, 0, outW, outH);
        ctx.restore();

        if (params.sharpen > 5) {
          applyCanvasUnsharpMask(ctx, 0, 0, outW, outH, params.sharpen);
        }

        if (params.vignette > 0) {
          const grad = ctx.createRadialGradient(
            outW / 2,
            outH / 2,
            Math.min(outW, outH) * 0.28,
            outW / 2,
            outH / 2,
            Math.max(outW, outH) * 0.72
          );
          grad.addColorStop(0, 'rgba(0,0,0,0)');
          grad.addColorStop(1, `rgba(0,0,0,${(params.vignette / 100) * 0.85})`);
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, outW, outH);
        }

        setExportProgress(Math.min(99, Math.round((video.currentTime / dur) * 100)));
        if (!video.ended && !video.paused) {
          requestAnimationFrame(drawExportFrame);
        }
      };
      requestAnimationFrame(drawExportFrame);

      await new Promise<void>((resolve) => {
        const onEnded = () => {
          video.removeEventListener('ended', onEnded);
          resolve();
        };
        video.addEventListener('ended', onEnded);
      });

      active = false;
      recorder.stop();
      video.loop = wasLooping;
      setIsPlaying(false);

      const blob = await done;
      const outUrl = URL.createObjectURL(blob);
      const thumbUrl = exportCanvas.toDataURL('image/jpeg', 0.82);

      const asset: StudioMediaAsset = {
        id: `enh-${Date.now()}`,
        kind: 'video',
        title: `${videoTitle || 'Video'} (Enhanced)`,
        url: outUrl,
        blob,
        mimeType,
        duration: dur,
        createdAt: Date.now(),
        sourceModule: 'video-enhancer',
        thumbnailUrl: thumbUrl,
      };

      setExportProgress(100);
      setExportedVideo(asset);
      onAssetCreated(asset);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengekspor video yang ditingkatkan.');
    } finally {
      setIsExporting(false);
    }
  };

  const SLIDERS: Array<{
    key: keyof EnhanceParams;
    label: string;
    min: number;
    max: number;
  }> = [
    {key: 'sharpen', label: 'Ketajaman Detail (Unsharp)', min: 0, max: 100},
    {key: 'hdrBoost', label: 'Dinamika HDR', min: 0, max: 50},
    {key: 'exposure', label: 'Pencahayaan (Exposure)', min: -30, max: 30},
    {key: 'contrast', label: 'Kontras', min: -25, max: 40},
    {key: 'saturation', label: 'Saturasi Warna', min: -20, max: 40},
    {key: 'warmth', label: 'Temperatur Warna', min: -30, max: 30},
    {key: 'denoise', label: 'Reduksi Noise Halus', min: 0, max: 60},
    {key: 'vignette', label: 'Vignette Sinematik', min: 0, max: 50},
  ];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left AI Enhancer Controls */}
      <div className="lg:col-span-4 space-y-5">
        <div className="bg-[#12161F] border border-white/[0.08] rounded-xl p-5 space-y-5">
          <div>
            <h1 className="text-lg font-semibold text-white">AI Video Enhancer</h1>
            <p className="text-xs text-slate-400 mt-1">
              Analisis kualitas frame otomatis dengan Gemini AI, penajaman piksel, HDR & upscale
            </p>
          </div>

          {/* Upload / Source Selector */}
          <div className="space-y-2.5">
            <div className="grid grid-cols-2 gap-2">
              <label className="cursor-pointer py-2.5 px-3 bg-[#0B0E14] hover:bg-[#171D29] border border-white/[0.08] rounded-lg text-xs font-medium text-white flex items-center justify-center gap-1.5 transition-colors">
                <Upload className="w-3.5 h-3.5 text-amber-400" />
                Unggah Video
                <input
                  type="file"
                  accept="video/*"
                  onChange={handleUploadVideo}
                  className="hidden"
                />
              </label>
              <button
                type="button"
                onClick={handleLoadDemoClip}
                disabled={isLoadingDemo}
                className="py-2.5 px-3 bg-[#0B0E14] hover:bg-[#171D29] border border-white/[0.08] rounded-lg text-xs font-medium text-slate-200 flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
              >
                {isLoadingDemo ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Wand2 className="w-3.5 h-3.5 text-amber-400" />
                )}
                Klip Demo
              </button>
            </div>

            {videoAssets.length > 0 && (
              <select
                value=""
                onChange={(e) => {
                  const found = videoAssets.find((v) => v.id === e.target.value);
                  if (found) {
                    setVideoUrl(found.url);
                    setVideoTitle(found.title);
                    setExportedVideo(null);
                  }
                }}
                className="w-full bg-[#0B0E14] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-slate-300 focus:outline-none"
              >
                <option value="">Atau pilih dari hasil render studio...</option>
                {videoAssets.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.title} ({formatTimecode(v.duration)})
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* AI Auto-Diagnosis */}
          <div className="space-y-2.5 pt-4 border-t border-white/[0.06]">
            <label htmlFor="ai-goal-select" className="text-xs font-medium text-slate-300 block">
              Target Peningkatan AI
            </label>
            <select
              id="ai-goal-select"
              value={aiGoal}
              onChange={(e) => setAiGoal(e.target.value)}
              className="w-full bg-[#0B0E14] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500/70"
            >
              {AI_GOALS.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleAIAnalyzeAndEnhance}
              disabled={!videoUrl || isAnalyzing}
              className="w-full py-2.5 px-4 bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs rounded-lg transition-colors flex items-center justify-center gap-2 disabled:opacity-40"
            >
              {isAnalyzing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              Analisis & Tingkatkan Otomatis AI
            </button>

            {aiAnalysis && (
              <div className="p-3 bg-[#0B0E14] border border-amber-500/30 rounded-lg space-y-1.5">
                <div className="text-xs font-semibold text-amber-300">
                  {aiAnalysis.presetName}
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">{aiAnalysis.diagnosis}</p>
                {aiAnalysis.issuesDetected.length > 0 && (
                  <div className="text-[11px] text-slate-500 pt-1">
                    Terdeteksi: {aiAnalysis.issuesDetected.join(' · ')}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* One-Click Presets */}
          <div className="space-y-2 pt-4 border-t border-white/[0.06]">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-300">Preset Studio</span>
              <button
                type="button"
                onClick={() => setParams({...DEFAULT_ENHANCE_PARAMS})}
                className="text-xs text-slate-400 hover:text-white flex items-center gap-1 transition-colors"
              >
                <RotateCcw className="w-3 h-3" />
                Reset
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {STUDIO_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setParams({...p.params})}
                  className="px-2.5 py-1.5 bg-[#0B0E14] hover:bg-[#19202D] border border-white/[0.07] rounded-lg text-xs text-slate-300 hover:text-white transition-colors text-left"
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {/* Fine-tuning Sliders */}
          <div className="space-y-3 pt-4 border-t border-white/[0.06]">
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
              <SlidersHorizontal className="w-3.5 h-3.5 text-amber-400" />
              Kalibrasi Manual
            </div>
            <div className="space-y-2.5">
              {SLIDERS.map((sl) => (
                <div key={sl.key}>
                  <div className="flex justify-between text-[11px] mb-1">
                    <span className="text-slate-400">{sl.label}</span>
                    <span className="font-mono tabular-nums text-slate-200">
                      {params[sl.key] > 0 && sl.min < 0 ? `+${params[sl.key]}` : params[sl.key]}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={sl.min}
                    max={sl.max}
                    value={params[sl.key]}
                    onChange={(e) =>
                      setParams((prev) => ({...prev, [sl.key]: Number(e.target.value)}))
                    }
                    className="studio-slider w-full"
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Right Interactive Split-Screen Stage & Export */}
      <div className="lg:col-span-8 space-y-5">
        <div className="bg-[#12161F] border border-white/[0.08] rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-slate-400 flex items-center gap-2">
              <span className="text-slate-200 font-medium">
                {videoTitle || 'Pembanding Asli vs AI Enhanced'}
              </span>
              {duration > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{formatTimecode(duration)}</span>
                </>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-xs text-slate-500">Resolusi Ekspor:</span>
              {(['1x', '1080p', '2x'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setUpscaleMode(mode)}
                  className={`px-2 py-1 text-xs font-mono rounded border transition-colors ${
                    upscaleMode === mode
                      ? 'bg-amber-500/20 border-amber-500/60 text-amber-300'
                      : 'bg-[#0B0E14] border-white/[0.07] text-slate-400 hover:text-white'
                  }`}
                >
                  {mode === '1x' ? 'Asli' : mode === '1080p' ? '1080p HD' : '2x Upscale'}
                </button>
              ))}
            </div>
          </div>

          <video
            ref={videoRef}
            src={videoUrl || undefined}
            loop
            playsInline
            crossOrigin="anonymous"
            onLoadedMetadata={(e) => {
              setDuration(e.currentTarget.duration || 0);
              setCurrentTime(0);
            }}
            onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
            onEnded={() => setIsPlaying(false)}
            className="hidden"
          />

          {videoUrl ? (
            <div className="space-y-3">
              <div
                className="relative w-full bg-[#07090D] border border-white/[0.06] rounded-lg p-3 flex items-center justify-center min-h-[340px] select-none"
                onMouseDown={(e) => {
                  draggingSplitRef.current = true;
                  handlePointerMoveSplit(e.clientX);
                }}
                onMouseMove={(e) => {
                  if (draggingSplitRef.current) handlePointerMoveSplit(e.clientX);
                }}
                onMouseUp={() => {
                  draggingSplitRef.current = false;
                }}
                onMouseLeave={() => {
                  draggingSplitRef.current = false;
                }}
              >
                <canvas
                  ref={canvasRef}
                  className="max-w-full max-h-[460px] w-auto h-auto rounded-md cursor-ew-resize shadow-2xl"
                />
              </div>

              <div className="flex items-center gap-3 text-xs text-slate-400">
                <span className="whitespace-nowrap">Geser Pembanding:</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={splitPos}
                  onChange={(e) => setSplitPos(Number(e.target.value))}
                  className="studio-slider flex-1"
                  aria-label="Posisi pembanding sebelum dan sesudah"
                />
                <span className="font-mono tabular-nums w-10 text-right">{splitPos}%</span>
              </div>
            </div>
          ) : (
            <div className="min-h-[360px] bg-[#07090D] border border-dashed border-white/[0.1] rounded-lg flex flex-col items-center justify-center p-8 text-center space-y-4">
              <div className="space-y-1.5 max-w-md">
                <h2 className="text-base font-semibold text-white">
                  Tingkatkan Ketajaman & Warna Video Anda
                </h2>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Unggah file MP4/WebM dari perangkat Anda, pilih hasil render studio, atau buat klip demo instan untuk mencoba pembanding Asli vs AI Enhanced secara langsung.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <label className="cursor-pointer px-4 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs rounded-lg flex items-center gap-2 transition-colors">
                  <Upload className="w-4 h-4" />
                  Pilih File Video
                  <input
                    type="file"
                    accept="video/*"
                    onChange={handleUploadVideo}
                    className="hidden"
                  />
                </label>
                <button
                  type="button"
                  onClick={handleLoadDemoClip}
                  disabled={isLoadingDemo}
                  className="px-4 py-2.5 bg-[#1B2230] hover:bg-[#252F42] border border-white/[0.08] text-white text-xs font-medium rounded-lg flex items-center gap-2 transition-colors disabled:opacity-50"
                >
                  {isLoadingDemo ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Wand2 className="w-4 h-4 text-amber-400" />
                  )}
                  Buat Klip Demo Instan
                </button>
              </div>
            </div>
          )}

          {/* Playback & Export Controls */}
          <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
            <div className="flex items-center gap-3 flex-1 min-w-[220px]">
              <button
                type="button"
                onClick={togglePlay}
                disabled={!videoUrl || isExporting}
                aria-label={isPlaying ? 'Jeda video' : 'Putar video'}
                className="w-10 h-10 rounded-lg bg-[#1B2230] hover:bg-[#252F42] border border-white/[0.08] text-white flex items-center justify-center disabled:opacity-40 transition-colors shrink-0"
              >
                {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
              </button>
              <div className="flex-1 space-y-1">
                <input
                  type="range"
                  min={0}
                  max={Math.max(0.1, duration)}
                  step={0.05}
                  value={currentTime}
                  disabled={!videoUrl || isExporting}
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    if (videoRef.current) videoRef.current.currentTime = next;
                    setCurrentTime(next);
                  }}
                  className="studio-slider w-full"
                />
                <div className="flex justify-between text-[11px] font-mono tabular-nums text-slate-500">
                  <span>{formatTimecode(currentTime)}</span>
                  <span>{formatTimecode(duration)}</span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleExportEnhancedVideo}
              disabled={!videoUrl || isExporting}
              className="px-5 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs rounded-lg transition-colors flex items-center gap-2 whitespace-nowrap shrink-0 disabled:opacity-40"
            >
              {isExporting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Meningkatkan & Ekspor {exportProgress}%
                </>
              ) : (
                <>
                  <Film className="w-4 h-4" />
                  Ekspor Video Enhanced
                </>
              )}
            </button>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-200">
              {errorMsg}
            </div>
          )}

          {exportedVideo && (
            <div className="p-4 bg-[#0B0E14] border border-amber-500/30 rounded-lg flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-amber-300">
                  Video Kualitas Ditingkatkan Selesai
                </div>
                <div className="text-xs text-slate-400 mt-0.5 font-mono tabular-nums">
                  {exportedVideo.title} · {(exportedVideo.blob.size / (1024 * 1024)).toFixed(2)} MB
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    downloadBlob(
                      exportedVideo.blob,
                      `suaraframe-enhanced.${exportedVideo.mimeType.includes('mp4') ? 'mp4' : 'webm'}`
                    )
                  }
                  className="px-3.5 py-2 bg-[#1B2230] hover:bg-[#252F42] text-white text-xs font-medium rounded-lg flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  Unduh Video
                </button>
                <button
                  type="button"
                  onClick={() => onSendToSocial(exportedVideo)}
                  className="px-3.5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold rounded-lg flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  Siapkan untuk Media Sosial
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
