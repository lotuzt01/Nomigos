import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  ArrowRight,
  Download,
  FileAudio,
  Film,
  Loader2,
  Mic,
  Pause,
  Play,
  Plus,
  Sparkles,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  AspectRatioKey,
  StudioMediaAsset,
  SubtitleCue,
  VisualizerMode,
} from '../types/studio';
import {
  ASPECT_RATIOS,
  STARTER_IMAGES,
  blobToBase64,
  downloadBlob,
  drawCoverImage,
  formatTimecode,
  getAudioDuration,
  getSupportedVideoMimeType,
  splitTextIntoCues,
} from '../utils/media';

interface AudioToVideoStudioProps {
  incomingAudio: StudioMediaAsset | null;
  onAssetCreated: (asset: StudioMediaAsset) => void;
  onSendToEnhancer: (asset: StudioMediaAsset) => void;
  onSendToSocial: (asset: StudioMediaAsset) => void;
}

const ACCENT_SWATCHES = [
  {label: 'Amber Studio', value: '#F59E0B'},
  {label: 'Emerald', value: '#10B981'},
  {label: 'Sky', value: '#38BDF8'},
  {label: 'Coral', value: '#FB7185'},
  {label: 'Putih Bersih', value: '#F8FAFC'},
];

const VISUALIZER_MODES: Array<{id: VisualizerMode; label: string}> = [
  {id: 'bars', label: 'Spektrum Bar'},
  {id: 'wave', label: 'Gelombang Pita'},
  {id: 'radial', label: 'Cincin Radial'},
  {id: 'kinetic', label: 'Kinetik Fokus'},
];

export default function AudioToVideoStudio({
  incomingAudio,
  onAssetCreated,
  onSendToEnhancer,
  onSendToSocial,
}: AudioToVideoStudioProps) {
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [audioMime, setAudioMime] = useState('audio/wav');
  const [audioName, setAudioName] = useState('');
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);

  // Mic recording
  const [isRecordingMic, setIsRecordingMic] = useState(false);
  const [micSeconds, setMicSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const micTimerRef = useRef<number | null>(null);

  // Visual studio config
  const [aspectRatio, setAspectRatio] = useState<AspectRatioKey>('16:9');
  const [visualizer, setVisualizer] = useState<VisualizerMode>('bars');
  const [accentColor, setAccentColor] = useState('#F59E0B');
  const [headline, setHeadline] = useState('SuaraFrame Podcast & Narasi');
  const [sublabel, setSublabel] = useState('Audio-to-Video Studio');
  const [bgImageUrl, setBgImageUrl] = useState(STARTER_IMAGES[0].url);
  const [showSubtitles, setShowSubtitles] = useState(true);
  const [cues, setCues] = useState<SubtitleCue[]>([]);

  // AI Transcription & Video Export state
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [isRendering, setIsRendering] = useState(false);
  const [renderProgress, setRenderProgress] = useState(0);
  const [renderedVideo, setRenderedVideo] = useState<StudioMediaAsset | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const bgImgRef = useRef<HTMLImageElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const sourceNodeRef = useRef<MediaElementAudioSourceNode | null>(null);
  const mediaDestRef = useRef<MediaStreamAudioDestinationNode | null>(null);
  const rafRef = useRef<number>(0);

  // Load incoming TTS audio automatically when sent from Text-to-Voice Studio
  useEffect(() => {
    if (!incomingAudio) return;
    setAudioUrl(incomingAudio.url);
    setAudioBlob(incomingAudio.blob);
    setAudioMime(incomingAudio.mimeType);
    setAudioName(incomingAudio.title);
    setDuration(incomingAudio.duration);
    setCurrentTime(0);
    setIsPlaying(false);
    setRenderedVideo(null);
    setHeadline(incomingAudio.title);
    if (incomingAudio.transcript) {
      const autoCues = splitTextIntoCues(incomingAudio.transcript, incomingAudio.duration).map(
        (c, i) => ({id: `cue-${i}`, ...c})
      );
      setCues(autoCues);
    }
  }, [incomingAudio]);

  // Preload background image for canvas
  useEffect(() => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      bgImgRef.current = img;
    };
    img.src = bgImageUrl;
  }, [bgImageUrl]);

  const ensureAudioGraph = useCallback(() => {
    const audioEl = audioElRef.current;
    if (!audioEl) return null;
    if (!audioCtxRef.current) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as {webkitAudioContext: typeof AudioContext}).webkitAudioContext;
      const ctx = new AudioCtx();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.82;

      const source = ctx.createMediaElementSource(audioEl);
      const dest = ctx.createMediaStreamDestination();

      source.connect(analyser);
      analyser.connect(ctx.destination);
      analyser.connect(dest);

      audioCtxRef.current = ctx;
      analyserRef.current = analyser;
      sourceNodeRef.current = source;
      mediaDestRef.current = dest;
    }
    if (audioCtxRef.current.state === 'suspended') {
      audioCtxRef.current.resume();
    }
    return {
      ctx: audioCtxRef.current,
      analyser: analyserRef.current!,
      dest: mediaDestRef.current!,
    };
  }, []);

  // Main 60fps Canvas Render Loop
  useEffect(() => {
    const ratioCfg = ASPECT_RATIOS[aspectRatio];
    const freqData = new Uint8Array(128);
    const timeData = new Uint8Array(128);

    const draw = (ts: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      if (canvas.width !== ratioCfg.width || canvas.height !== ratioCfg.height) {
        canvas.width = ratioCfg.width;
        canvas.height = ratioCfg.height;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const w = canvas.width;
      const h = canvas.height;
      const t = audioElRef.current?.currentTime || 0;

      // Read live audio spectrum or subtle idle pulse
      let bassEnergy = 0;
      if (analyserRef.current && (isPlaying || isRendering)) {
        analyserRef.current.getByteFrequencyData(freqData);
        analyserRef.current.getByteTimeDomainData(timeData);
        let sum = 0;
        for (let i = 0; i < 16; i++) sum += freqData[i];
        bassEnergy = sum / (16 * 255);
      } else {
        for (let i = 0; i < freqData.length; i++) {
          freqData[i] = Math.round(
            26 + Math.sin(ts * 0.002 + i * 0.28) * 16 + Math.cos(ts * 0.0013 + i * 0.14) * 10
          );
          timeData[i] = Math.round(128 + Math.sin(ts * 0.004 + i * 0.22) * 14);
        }
        bassEnergy = 0.08;
      }

      // 1. Background image with slow organic breathing motion
      ctx.fillStyle = '#0B0E14';
      ctx.fillRect(0, 0, w, h);

      if (bgImgRef.current && bgImgRef.current.complete) {
        const zoom = 1.04 + Math.sin(ts * 0.00035) * 0.02 + bassEnergy * 0.035;
        ctx.save();
        ctx.filter = 'brightness(0.58) contrast(1.06)';
        drawCoverImage(ctx, bgImgRef.current, w, h, zoom, 0, 0);
        ctx.restore();
      }

      // 2. Measured studio scrim gradient for 4.5:1+ legibility
      const scrim = ctx.createLinearGradient(0, 0, 0, h);
      scrim.addColorStop(0, 'rgba(11, 14, 20, 0.55)');
      scrim.addColorStop(0.5, 'rgba(11, 14, 20, 0.32)');
      scrim.addColorStop(1, 'rgba(11, 14, 20, 0.88)');
      ctx.fillStyle = scrim;
      ctx.fillRect(0, 0, w, h);

      // 3. Top Editorial Title Header
      const padX = Math.round(w * 0.07);
      const padTop = Math.round(h * 0.085);
      ctx.fillStyle = 'rgba(248, 250, 252, 0.72)';
      ctx.font = `500 ${Math.round(Math.min(w, h) * 0.026)}px "DM Sans", sans-serif`;
      ctx.textAlign = 'left';
      ctx.fillText(sublabel, padX, padTop);

      ctx.fillStyle = '#F8FAFC';
      ctx.font = `700 ${Math.round(Math.min(w, h) * 0.048)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText(headline.slice(0, 44), padX, padTop + Math.round(Math.min(w, h) * 0.058));

      // 4. Audio-Reactive Visualizer
      const centerX = w / 2;
      const centerY = h * 0.48;

      if (visualizer === 'bars') {
        const barCount = 48;
        const totalW = w * 0.78;
        const gap = Math.max(4, totalW * 0.008);
        const barW = (totalW - gap * (barCount - 1)) / barCount;
        const startX = (w - totalW) / 2;
        const maxH = h * 0.26;
        for (let i = 0; i < barCount; i++) {
          const val = freqData[Math.floor((i / barCount) * 84)] / 255;
          const barH = Math.max(8, val * maxH);
          const x = startX + i * (barW + gap);
          ctx.fillStyle = accentColor;
          ctx.globalAlpha = 0.45 + val * 0.55;
          ctx.beginPath();
          ctx.roundRect(x, centerY - barH / 2, barW, barH, barW / 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      } else if (visualizer === 'wave') {
        ctx.save();
        ctx.strokeStyle = accentColor;
        ctx.lineWidth = Math.max(3, Math.min(w, h) * 0.006);
        ctx.lineCap = 'round';
        ctx.beginPath();
        const spanW = w * 0.82;
        const startX = (w - spanW) / 2;
        for (let i = 0; i < timeData.length; i++) {
          const x = startX + (i / (timeData.length - 1)) * spanW;
          const normalized = (timeData[i] - 128) / 128;
          const y = centerY + normalized * (h * 0.19);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();

        // Subtle second harmonic echo line
        ctx.globalAlpha = 0.28;
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let i = 0; i < timeData.length; i++) {
          const x = startX + (i / (timeData.length - 1)) * spanW;
          const normalized = (timeData[i] - 128) / 128;
          const y = centerY - normalized * (h * 0.12);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.restore();
      } else if (visualizer === 'radial') {
        const baseR = Math.min(w, h) * 0.145 + bassEnergy * 18;
        const bars = 64;
        ctx.save();
        ctx.translate(centerX, centerY);
        ctx.strokeStyle = accentColor;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, baseR * 0.88, 0, Math.PI * 2);
        ctx.globalAlpha = 0.35;
        ctx.stroke();
        ctx.globalAlpha = 1;

        for (let i = 0; i < bars; i++) {
          const angle = (i / bars) * Math.PI * 2 - Math.PI / 2;
          const amp = (freqData[i % 80] / 255) * (Math.min(w, h) * 0.13);
          const x1 = Math.cos(angle) * baseR;
          const y1 = Math.sin(angle) * baseR;
          const x2 = Math.cos(angle) * (baseR + Math.max(6, amp));
          const y2 = Math.sin(angle) * (baseR + Math.max(6, amp));
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();
        }
        ctx.restore();
      } else {
        // Kinetic focus minimal horizontal progress pulse
        const pulseW = w * (0.28 + bassEnergy * 0.24);
        ctx.fillStyle = accentColor;
        ctx.globalAlpha = 0.85;
        ctx.beginPath();
        ctx.roundRect(centerX - pulseW / 2, h * 0.65, pulseW, 4, 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }

      // 5. Synced Subtitle Overlay
      if (showSubtitles && cues.length > 0) {
        const activeCue =
          cues.find((c) => t >= c.start && t <= c.end) ||
          (!isPlaying && !isRendering ? cues[0] : null);
        if (activeCue) {
          const fontSize = Math.round(
            Math.min(w, h) * (visualizer === 'kinetic' ? 0.056 : 0.042)
          );
          ctx.font = `700 ${fontSize}px "Plus Jakarta Sans", sans-serif`;
          ctx.textAlign = 'center';
          const maxLineW = w * 0.82;
          const words = activeCue.text.split(' ');
          const lines: string[] = [];
          let line = '';
          for (const word of words) {
            const test = line ? `${line} ${word}` : word;
            if (ctx.measureText(test).width > maxLineW && line) {
              lines.push(line);
              line = word;
            } else {
              line = test;
            }
          }
          if (line) lines.push(line);

          const baseY = visualizer === 'kinetic' ? h * 0.5 : h * 0.78;
          const lineHeight = fontSize * 1.32;
          const blockH = lines.length * lineHeight + 24;
          const blockTop = baseY - blockH / 2;

          ctx.fillStyle = 'rgba(11, 14, 20, 0.76)';
          ctx.beginPath();
          ctx.roundRect(w * 0.07, blockTop, w * 0.86, blockH, 12);
          ctx.fill();

          ctx.fillStyle = '#FFFFFF';
          lines.forEach((ln, idx) => {
            ctx.fillText(ln, centerX, blockTop + 14 + fontSize + idx * lineHeight);
          });
        }
      }

      // 6. Clean Footer Timecode Bar
      if (duration > 0) {
        const progress = Math.min(1, t / duration);
        const barY = h - Math.round(h * 0.055);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
        ctx.fillRect(padX, barY, w - padX * 2, 4);
        ctx.fillStyle = accentColor;
        ctx.fillRect(padX, barY, (w - padX * 2) * progress, 4);
      }

      rafRef.current = requestAnimationFrame(draw);
    };

    rafRef.current = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafRef.current);
  }, [
    aspectRatio,
    visualizer,
    accentColor,
    headline,
    sublabel,
    showSubtitles,
    cues,
    isPlaying,
    isRendering,
    duration,
  ]);

  const handleAudioUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    const url = URL.createObjectURL(file);
    const dur = await getAudioDuration(url);
    setAudioUrl(url);
    setAudioBlob(file);
    setAudioMime(file.type || 'audio/mp3');
    setAudioName(file.name);
    setHeadline(file.name.replace(/\.[^.]+$/, ''));
    setDuration(dur);
    setCurrentTime(0);
    setIsPlaying(false);
    setRenderedVideo(null);
  };

  const handleBgUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBgImageUrl(URL.createObjectURL(file));
  };

  const toggleMicRecording = async () => {
    setErrorMsg(null);
    if (isRecordingMic) {
      mediaRecorderRef.current?.stop();
      setIsRecordingMic(false);
      if (micTimerRef.current) clearInterval(micTimerRef.current);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({audio: true});
      const rec = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((tr) => tr.stop());
        const blob = new Blob(chunks, {type: rec.mimeType || 'audio/webm'});
        const url = URL.createObjectURL(blob);
        const dur = await getAudioDuration(url);
        setAudioUrl(url);
        setAudioBlob(blob);
        setAudioMime(blob.type || 'audio/webm');
        setAudioName(`Rekaman Mikrofon (${formatTimecode(dur)})`);
        setDuration(dur);
        setCurrentTime(0);
        setRenderedVideo(null);
      };
      mediaRecorderRef.current = rec;
      rec.start();
      setMicSeconds(0);
      setIsRecordingMic(true);
      micTimerRef.current = window.setInterval(() => {
        setMicSeconds((s) => s + 1);
      }, 1000);
    } catch {
      setErrorMsg('Izin mikrofon ditolak atau tidak tersedia pada perangkat ini.');
    }
  };

  const handleTranscribeAudio = async () => {
    if (!audioBlob) {
      setErrorMsg('Unggah atau rekam audio terlebih dahulu untuk transkripsi AI.');
      return;
    }
    setErrorMsg(null);
    setIsTranscribing(true);
    try {
      const base64 = await blobToBase64(audioBlob);
      const res = await fetch('/api/audio/transcribe', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          audioBase64: base64,
          mimeType: audioMime,
          durationSec: duration || 15,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal mentranskripsi audio.');

      if (data.suggestedTitle) setHeadline(data.suggestedTitle);
      if (data.suggestedVisualizer) setVisualizer(data.suggestedVisualizer);
      if (Array.isArray(data.cues)) {
        setCues(
          data.cues.map((c: {start: number; end: number; text: string}, i: number) => ({
            id: `tr-${Date.now()}-${i}`,
            start: c.start,
            end: c.end,
            text: c.text,
          }))
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Transkripsi AI gagal.');
    } finally {
      setIsTranscribing(false);
    }
  };

  const togglePlay = () => {
    const el = audioElRef.current;
    if (!el || !audioUrl) return;
    ensureAudioGraph();
    if (el.paused) {
      el.play();
      setIsPlaying(true);
    } else {
      el.pause();
      setIsPlaying(false);
    }
  };

  const handleRenderVideo = async () => {
    const canvas = canvasRef.current;
    const audioEl = audioElRef.current;
    if (!canvas || !audioEl || !audioUrl) {
      setErrorMsg('Masukkan audio terlebih dahulu sebelum merender video.');
      return;
    }

    setErrorMsg(null);
    setIsRendering(true);
    setRenderProgress(0);

    try {
      const graph = ensureAudioGraph();
      if (!graph) throw new Error('Audio engine belum siap.');

      const canvasStream = canvas.captureStream(30);
      const combinedTracks = [
        ...canvasStream.getVideoTracks(),
        ...graph.dest.stream.getAudioTracks(),
      ];
      const combinedStream = new MediaStream(combinedTracks);
      const {mimeType} = getSupportedVideoMimeType();

      const recorder = new MediaRecorder(combinedStream, {
        mimeType,
        videoBitsPerSecond: 4_500_000,
      });
      const chunks: Blob[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };

      const stopped = new Promise<Blob>((resolve) => {
        recorder.onstop = () => resolve(new Blob(chunks, {type: mimeType}));
      });

      audioEl.pause();
      audioEl.currentTime = 0;
      recorder.start(250);
      await audioEl.play();
      setIsPlaying(true);

      const targetDur = Math.max(1, audioEl.duration || duration || 5);
      const progressTimer = window.setInterval(() => {
        const pct = Math.min(99, Math.round((audioEl.currentTime / targetDur) * 100));
        setRenderProgress(pct);
      }, 150);

      await new Promise<void>((resolve) => {
        const onEnd = () => {
          audioEl.removeEventListener('ended', onEnd);
          resolve();
        };
        audioEl.addEventListener('ended', onEnd);
      });

      clearInterval(progressTimer);
      recorder.stop();
      setIsPlaying(false);

      const videoBlob = await stopped;
      const videoUrl = URL.createObjectURL(videoBlob);
      const thumbUrl = canvas.toDataURL('image/jpeg', 0.8);

      const asset: StudioMediaAsset = {
        id: `a2v-${Date.now()}`,
        kind: 'video',
        title: headline || 'Audio-to-Video Studio',
        url: videoUrl,
        blob: videoBlob,
        mimeType,
        duration: targetDur,
        createdAt: Date.now(),
        sourceModule: 'audio-to-video',
        transcript: cues.map((c) => c.text).join(' '),
        aspectRatio,
        thumbnailUrl: thumbUrl,
      };

      setRenderProgress(100);
      setRenderedVideo(asset);
      onAssetCreated(asset);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal merender video.');
    } finally {
      setIsRendering(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left Controls Panel */}
      <div className="lg:col-span-4 space-y-5">
        <div className="bg-[#12161F] border border-white/[0.08] rounded-xl p-5 space-y-5">
          <div>
            <h1 className="text-lg font-semibold text-white">Audio-to-Video Studio</h1>
            <p className="text-xs text-slate-400 mt-1">
              Ubah rekaman podcast, musik, atau suara AI menjadi video dengan subtitle sinkron
            </p>
          </div>

          {/* Audio Source */}
          <div className="space-y-2.5">
            <span className="text-xs font-medium text-slate-300 block">1. Sumber Audio</span>
            <div className="grid grid-cols-2 gap-2">
              <label className="cursor-pointer py-2.5 px-3 bg-[#0B0E14] hover:bg-[#171D29] border border-white/[0.08] rounded-lg text-xs font-medium text-slate-200 flex items-center justify-center gap-1.5 transition-colors">
                <Upload className="w-3.5 h-3.5 text-amber-400" />
                Unggah Audio
                <input
                  type="file"
                  accept="audio/*"
                  onChange={handleAudioUpload}
                  className="hidden"
                />
              </label>
              <button
                type="button"
                onClick={toggleMicRecording}
                className={`py-2.5 px-3 border rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition-colors ${
                  isRecordingMic
                    ? 'bg-red-500/20 border-red-500/60 text-red-200'
                    : 'bg-[#0B0E14] hover:bg-[#171D29] border-white/[0.08] text-slate-200'
                }`}
              >
                {isRecordingMic ? (
                  <>
                    <Square className="w-3.5 h-3.5 fill-current" />
                    Stop ({micSeconds}s)
                  </>
                ) : (
                  <>
                    <Mic className="w-3.5 h-3.5 text-amber-400" />
                    Rekam Suara
                  </>
                )}
              </button>
            </div>

            {audioName ? (
              <div className="flex items-center justify-between px-3 py-2 bg-[#0B0E14] border border-white/[0.06] rounded-lg text-xs">
                <span className="text-slate-200 truncate max-w-[190px] flex items-center gap-1.5">
                  <FileAudio className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span className="truncate">{audioName}</span>
                </span>
                <span className="font-mono tabular-nums text-slate-400 shrink-0">
                  {formatTimecode(duration)}
                </span>
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                Tip: Anda juga bisa membuat suara natural di tab Teks ke Suara lalu kirim ke sini.
              </p>
            )}

            <button
              type="button"
              onClick={handleTranscribeAudio}
              disabled={!audioBlob || isTranscribing}
              className="w-full py-2.5 px-3 bg-[#1B2230] hover:bg-[#242D40] border border-white/[0.08] text-slate-100 text-xs font-medium rounded-lg transition-colors flex items-center justify-center gap-2 disabled:opacity-40"
            >
              {isTranscribing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5 text-amber-400" />
              )}
              Transkripsi & Subtitle Otomatis AI
            </button>
          </div>

          {/* Aspect Ratio & Visualizer */}
          <div className="space-y-3 pt-4 border-t border-white/[0.06]">
            <span className="text-xs font-medium text-slate-300 block">2. Format & Visualizer</span>
            <div className="grid grid-cols-2 gap-1.5">
              {(Object.keys(ASPECT_RATIOS) as AspectRatioKey[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setAspectRatio(key)}
                  className={`px-2.5 py-2 rounded-lg border text-xs font-medium transition-colors text-left ${
                    aspectRatio === key
                      ? 'bg-amber-500/15 border-amber-500/60 text-amber-200'
                      : 'bg-[#0B0E14] border-white/[0.06] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <div>{ASPECT_RATIOS[key].label}</div>
                  <div className="text-[11px] text-slate-500 font-normal truncate">
                    {ASPECT_RATIOS[key].platformHint}
                  </div>
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {VISUALIZER_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setVisualizer(m.id)}
                  className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                    visualizer === m.id
                      ? 'bg-white/10 border-white/25 text-white'
                      : 'bg-[#0B0E14] border-white/[0.06] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <div className="flex items-center justify-between pt-1">
              <span className="text-xs text-slate-400">Warna Aksen</span>
              <div className="flex items-center gap-2">
                {ACCENT_SWATCHES.map((sw) => (
                  <button
                    key={sw.value}
                    type="button"
                    title={sw.label}
                    aria-label={sw.label}
                    onClick={() => setAccentColor(sw.value)}
                    className={`w-5 h-5 rounded-full border-2 transition-transform ${
                      accentColor === sw.value
                        ? 'border-white scale-110'
                        : 'border-transparent opacity-70 hover:opacity-100'
                    }`}
                    style={{backgroundColor: sw.value}}
                  />
                ))}
              </div>
            </div>
          </div>

          {/* Background & Titles */}
          <div className="space-y-3 pt-4 border-t border-white/[0.06]">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-300">3. Latar & Judul</span>
              <label className="text-xs text-amber-400 hover:text-amber-300 cursor-pointer">
                Unggah Latar
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleBgUpload}
                  className="hidden"
                />
              </label>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {STARTER_IMAGES.map((img) => (
                <button
                  key={img.id}
                  type="button"
                  onClick={() => setBgImageUrl(img.url)}
                  className={`relative aspect-video rounded-md overflow-hidden border-2 transition-colors ${
                    bgImageUrl === img.url ? 'border-amber-500' : 'border-transparent opacity-70 hover:opacity-100'
                  }`}
                >
                  <img
                    src={img.url}
                    alt={img.alt}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </button>
              ))}
            </div>
            <input
              type="text"
              value={headline}
              onChange={(e) => setHeadline(e.target.value)}
              placeholder="Judul utama video..."
              className="w-full bg-[#0B0E14] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500/70"
            />
            <input
              type="text"
              value={sublabel}
              onChange={(e) => setSublabel(e.target.value)}
              placeholder="Sublabel seri / nama kanal..."
              className="w-full bg-[#0B0E14] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-slate-300 focus:outline-none focus:border-amber-500/70"
            />
          </div>
        </div>
      </div>

      {/* Right Live Stage & Subtitle Timeline */}
      <div className="lg:col-span-8 space-y-5">
        <div className="bg-[#12161F] border border-white/[0.08] rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-slate-400 flex items-center gap-2">
              <span className="text-slate-200 font-medium">Kanvas Pratinjau Langsung</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {ASPECT_RATIOS[aspectRatio].width}×{ASPECT_RATIOS[aspectRatio].height}
              </span>
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={showSubtitles}
                onChange={(e) => setShowSubtitles(e.target.checked)}
                className="accent-amber-500 rounded"
              />
              Tampilkan Subtitle
            </label>
          </div>

          {/* Responsive Canvas Stage */}
          <div className="w-full bg-[#07090D] border border-white/[0.06] rounded-lg p-4 flex items-center justify-center min-h-[340px]">
            <canvas
              ref={canvasRef}
              className="max-w-full max-h-[460px] w-auto h-auto rounded-md shadow-2xl"
            />
          </div>

          <audio
            ref={audioElRef}
            src={audioUrl || undefined}
            crossOrigin="anonymous"
            onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
            onEnded={() => setIsPlaying(false)}
            className="hidden"
          />

          {/* Transport Bar & Render Action */}
          <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
            <div className="flex items-center gap-3 flex-1 min-w-[220px]">
              <button
                type="button"
                onClick={togglePlay}
                disabled={!audioUrl || isRendering}
                aria-label={isPlaying ? 'Jeda pratinjau' : 'Putar pratinjau'}
                className="w-10 h-10 rounded-lg bg-[#1B2230] hover:bg-[#252F42] border border-white/[0.08] text-white flex items-center justify-center disabled:opacity-40 transition-colors shrink-0"
              >
                {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
              </button>
              <div className="flex-1 space-y-1">
                <input
                  type="range"
                  min={0}
                  max={Math.max(0.1, duration)}
                  step={0.1}
                  value={currentTime}
                  disabled={!audioUrl || isRendering}
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    if (audioElRef.current) audioElRef.current.currentTime = next;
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
              onClick={handleRenderVideo}
              disabled={!audioUrl || isRendering}
              className="px-5 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs rounded-lg transition-colors flex items-center gap-2 whitespace-nowrap shrink-0 disabled:opacity-40"
            >
              {isRendering ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Merender Video {renderProgress}%
                </>
              ) : (
                <>
                  <Film className="w-4 h-4" />
                  Render & Ekspor Video
                </>
              )}
            </button>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-200">
              {errorMsg}
            </div>
          )}

          {/* Export Result Strip */}
          {renderedVideo && (
            <div className="p-4 bg-[#0B0E14] border border-amber-500/30 rounded-lg flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-amber-300">
                  Video Selesai Dirender
                </div>
                <div className="text-xs text-slate-400 mt-0.5 font-mono tabular-nums">
                  {renderedVideo.title} · {formatTimecode(renderedVideo.duration)} ·{' '}
                  {(renderedVideo.blob.size / (1024 * 1024)).toFixed(2)} MB
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    downloadBlob(
                      renderedVideo.blob,
                      `suaraframe-audio-video.${renderedVideo.mimeType.includes('mp4') ? 'mp4' : 'webm'}`
                    )
                  }
                  className="px-3.5 py-2 bg-[#1B2230] hover:bg-[#252F42] text-white text-xs font-medium rounded-lg flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  Unduh Video
                </button>
                <button
                  type="button"
                  onClick={() => onSendToEnhancer(renderedVideo)}
                  className="px-3.5 py-2 bg-[#1B2230] hover:bg-[#252F42] text-slate-200 text-xs font-medium rounded-lg flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  Tingkatkan AI
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onSendToSocial(renderedVideo)}
                  className="px-3.5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold rounded-lg flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  Ke Media Sosial
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Editable Subtitle Timeline */}
        <div className="bg-[#12161F] border border-white/[0.08] rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-white">Timeline Subtitle</h2>
              <p className="text-xs text-slate-500">
                Edit baris subtitle atau klik Transkripsi AI untuk mengisi otomatis
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                setCues((prev) => {
                  const lastEnd = prev.length > 0 ? prev[prev.length - 1].end : 0;
                  return [
                    ...prev,
                    {
                      id: `c-${Date.now()}`,
                      start: Number(lastEnd.toFixed(1)),
                      end: Number((lastEnd + 3).toFixed(1)),
                      text: 'Teks subtitle baru...',
                    },
                  ];
                })
              }
              className="px-3 py-1.5 bg-[#0B0E14] hover:bg-[#1A202E] border border-white/[0.08] text-xs font-medium text-slate-200 rounded-lg flex items-center gap-1.5 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              Tambah Baris
            </button>
          </div>

          {cues.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-500 border border-dashed border-white/[0.07] rounded-lg">
              Belum ada baris subtitle. Unggah audio lalu jalankan Transkripsi AI atau tambahkan manual.
            </div>
          ) : (
            <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
              {cues.map((cue) => (
                <div
                  key={cue.id}
                  className="grid grid-cols-12 gap-2 items-center bg-[#0B0E14] border border-white/[0.06] rounded-lg px-3 py-2"
                >
                  <input
                    type="number"
                    step={0.2}
                    min={0}
                    value={cue.start}
                    onChange={(e) =>
                      setCues((prev) =>
                        prev.map((c) =>
                          c.id === cue.id ? {...c, start: Number(e.target.value)} : c
                        )
                      )
                    }
                    className="col-span-2 bg-[#141A26] rounded px-2 py-1 text-xs font-mono tabular-nums text-slate-300 focus:outline-none"
                    aria-label="Waktu mulai detik"
                  />
                  <input
                    type="number"
                    step={0.2}
                    min={0}
                    value={cue.end}
                    onChange={(e) =>
                      setCues((prev) =>
                        prev.map((c) =>
                          c.id === cue.id ? {...c, end: Number(e.target.value)} : c
                        )
                      )
                    }
                    className="col-span-2 bg-[#141A26] rounded px-2 py-1 text-xs font-mono tabular-nums text-slate-300 focus:outline-none"
                    aria-label="Waktu selesai detik"
                  />
                  <input
                    type="text"
                    value={cue.text}
                    onChange={(e) =>
                      setCues((prev) =>
                        prev.map((c) => (c.id === cue.id ? {...c, text: e.target.value} : c))
                      )
                    }
                    className="col-span-7 bg-transparent text-xs text-white focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setCues((prev) => prev.filter((c) => c.id !== cue.id))}
                    aria-label="Hapus subtitle"
                    className="col-span-1 flex justify-end text-slate-500 hover:text-red-400 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
