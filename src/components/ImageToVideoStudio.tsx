import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  ArrowRight,
  Download,
  Film,
  ImagePlus,
  Loader2,
  Pause,
  Play,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  AspectRatioKey,
  AtmosphereEffect,
  CameraMotion,
  ColorGradePreset,
  MotionScene,
  StoryboardProject,
  StudioMediaAsset,
  TransitionStyle,
} from '../types/studio';
import {
  ASPECT_RATIOS,
  STARTER_IMAGES,
  colorGradeToCssFilter,
  downloadBlob,
  drawCoverImage,
  formatTimecode,
  getSupportedVideoMimeType,
  imageUrlToBase64,
} from '../utils/media';

interface ImageToVideoStudioProps {
  incomingStoryboard?: StoryboardProject | null;
  audioAssets: StudioMediaAsset[];
  onAssetCreated: (asset: StudioMediaAsset) => void;
  onSendToEnhancer: (asset: StudioMediaAsset) => void;
  onSendToSocial: (asset: StudioMediaAsset) => void;
}

const MOTION_OPTIONS: Array<{id: CameraMotion; label: string}> = [
  {id: 'zoom-in', label: 'Zoom Masuk (Ken Burns)'},
  {id: 'zoom-out', label: 'Zoom Keluar'},
  {id: 'pan-left', label: 'Geser Kiri Sinematik'},
  {id: 'pan-right', label: 'Geser Kanan Sinematik'},
  {id: 'tilt-up', label: 'Angkat Kamera (Tilt Up)'},
  {id: 'drift', label: 'Melayang Paralaks'},
];

const ATMOSPHERE_OPTIONS: Array<{id: AtmosphereEffect; label: string}> = [
  {id: 'none', label: 'Bersih'},
  {id: 'golden-dust', label: 'Partikel Cahaya Emas'},
  {id: 'light-leak', label: 'Kilau Lensa Hangat'},
  {id: 'soft-rain', label: 'Hujan Lembut'},
  {id: 'film-grain', label: 'Tekstur Film 35mm'},
];

const GRADE_OPTIONS: Array<{id: ColorGradePreset; label: string}> = [
  {id: 'natural', label: 'Natural'},
  {id: 'cinematic-warm', label: 'Sinema Hangat'},
  {id: 'moody-teal', label: 'Teal Dramatis'},
  {id: 'vivid', label: 'Cerah Kontras'},
  {id: 'noir', label: 'Monokrom Noir'},
];

const TRANSITION_OPTIONS: Array<{id: TransitionStyle; label: string}> = [
  {id: 'crossfade', label: 'Crossfade'},
  {id: 'slide', label: 'Slide Halus'},
  {id: 'zoom-blur', label: 'Zoom Transisi'},
];

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  a: number;
}

export default function ImageToVideoStudio({
  incomingStoryboard,
  audioAssets,
  onAssetCreated,
  onSendToEnhancer,
  onSendToSocial,
}: ImageToVideoStudioProps) {
  const [aspectRatio, setAspectRatio] = useState<AspectRatioKey>('16:9');
  const [prompt, setPrompt] = useState(
    'Buat animasi sinematik bertema pagi tenang di Bali dilanjutkan suasana kopi hangat, gerakan kamera perlahan dengan partikel cahaya emas dan judul puitis.'
  );
  const [directorNote, setDirectorNote] = useState<string | null>(null);
  const [scenes, setScenes] = useState<MotionScene[]>([
    {
      id: 'sc-1',
      imageUrl: STARTER_IMAGES[1].url,
      label: STARTER_IMAGES[1].label,
      motion: 'zoom-in',
      intensity: 0.72,
      duration: 4.5,
      atmosphere: 'golden-dust',
      colorGrade: 'cinematic-warm',
      transition: 'crossfade',
      headline: 'Fajar di Lembah Hijau',
      subtext: 'Ketenteraman pagi sebelum hari dimulai',
    },
    {
      id: 'sc-2',
      imageUrl: STARTER_IMAGES[3].url,
      label: STARTER_IMAGES[3].label,
      motion: 'pan-right',
      intensity: 0.65,
      duration: 4.5,
      atmosphere: 'light-leak',
      colorGrade: 'cinematic-warm',
      transition: 'crossfade',
      headline: 'Ritual Kopi Pertama',
      subtext: 'Aroma hangat yang menyalakan inspirasi',
    },
  ]);
  const [selectedSceneId, setSelectedSceneId] = useState('sc-1');
  const [selectedAudioId, setSelectedAudioId] = useState<string>('');

  const [isDirecting, setIsDirecting] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [isRendering, setIsRendering] = useState(false);
  const [renderProgress, setRenderProgress] = useState(0);
  const [renderedVideo, setRenderedVideo] = useState<StudioMediaAsset | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const particlesRef = useRef<Particle[]>([]);
  const playStartRef = useRef<number>(0);
  const currentTimeRef = useRef<number>(0);
  const isPlayingRef = useRef<boolean>(false);

  const totalDuration = useMemo(
    () => scenes.reduce((acc, s) => acc + Math.max(1, s.duration), 0),
    [scenes]
  );

  const selectedScene =
    scenes.find((s) => s.id === selectedSceneId) || scenes[0] || null;

  const selectedAudio =
    audioAssets.find((a) => a.id === selectedAudioId) || null;

  // Initialize deterministic atmospheric particles
  useEffect(() => {
    particlesRef.current = Array.from({length: 48}, (_, i) => ({
      x: ((i * 73) % 100) / 100,
      y: ((i * 41) % 100) / 100,
      vx: (((i % 7) - 3) * 0.00018),
      vy: -(0.00025 + (i % 5) * 0.00012),
      r: 1.5 + (i % 4) * 1.1,
      a: 0.25 + (i % 5) * 0.12,
    }));
  }, []);

  // Load storyboard scenes automatically when sent from Storyboard AI
  useEffect(() => {
    if (!incomingStoryboard || incomingStoryboard.scenes.length === 0) return;
    setAspectRatio(incomingStoryboard.aspectRatio);
    setPrompt(`${incomingStoryboard.title}: ${incomingStoryboard.logline}`);
    setDirectorNote(
      `Dimuat dari Storyboard AI (${incomingStoryboard.scenes.length} adegan). Ganti gambar tiap adegan sesuai image prompt Anda.`
    );
    const converted: MotionScene[] = incomingStoryboard.scenes.map((sc, idx) => ({
      id: `sb-scene-${incomingStoryboard.id}-${idx}`,
      imageUrl: STARTER_IMAGES[idx % STARTER_IMAGES.length].url,
      label: sc.sceneTitle,
      motion: sc.cameraMotion || 'zoom-in',
      intensity: 0.72,
      duration: Math.min(8, Math.max(2.5, Number(sc.durationSec) || 4.5)),
      atmosphere: idx % 2 === 0 ? 'golden-dust' : 'light-leak',
      colorGrade: sc.colorGrade || 'cinematic-warm',
      transition: 'crossfade',
      headline: sc.sceneTitle,
      subtext: sc.narration.slice(0, 72),
    }));
    setScenes(converted);
    setSelectedSceneId(converted[0].id);
    currentTimeRef.current = 0;
    setCurrentTime(0);
    setRenderedVideo(null);
  }, [incomingStoryboard]);

  // Preload images into cache
  useEffect(() => {
    scenes.forEach((sc) => {
      if (!imgCacheRef.current.has(sc.imageUrl)) {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.src = sc.imageUrl;
        imgCacheRef.current.set(sc.imageUrl, img);
      }
    });
  }, [scenes]);

  // Draw a specific timestamp onto canvas
  const drawFrameAt = (ctx: CanvasRenderingContext2D, w: number, h: number, timeSec: number) => {
    ctx.fillStyle = '#090C12';
    ctx.fillRect(0, 0, w, h);

    if (scenes.length === 0) return;

    // Locate active scene & local progress
    let acc = 0;
    let activeIdx = scenes.length - 1;
    let localTime = 0;
    for (let i = 0; i < scenes.length; i++) {
      const dur = Math.max(1, scenes[i].duration);
      if (timeSec < acc + dur || i === scenes.length - 1) {
        activeIdx = i;
        localTime = Math.min(dur, Math.max(0, timeSec - acc));
        break;
      }
      acc += dur;
    }

    const scene = scenes[activeIdx];
    const sceneDur = Math.max(1, scene.duration);
    const p = Math.min(1, localTime / sceneDur);
    // Smooth ease-in-out curve
    const eased = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;

    const drawSingleScene = (
      sc: MotionScene,
      progress: number,
      alpha: number,
      slideOffsetX = 0
    ) => {
      const img = imgCacheRef.current.get(sc.imageUrl);
      if (!img || !img.complete || img.naturalWidth === 0) return;

      const amt = Math.max(0.2, Math.min(1, sc.intensity));
      let scale = 1.06;
      let offsetX = slideOffsetX;
      let offsetY = 0;

      switch (sc.motion) {
        case 'zoom-in':
          scale = 1.02 + progress * 0.22 * amt;
          break;
        case 'zoom-out':
          scale = 1.02 + (1 - progress) * 0.22 * amt;
          break;
        case 'pan-left':
          scale = 1.18;
          offsetX += (0.5 - progress) * w * 0.14 * amt;
          break;
        case 'pan-right':
          scale = 1.18;
          offsetX += (progress - 0.5) * w * 0.14 * amt;
          break;
        case 'tilt-up':
          scale = 1.18;
          offsetY += (0.5 - progress) * h * 0.14 * amt;
          break;
        case 'drift':
          scale = 1.12 + Math.sin(progress * Math.PI) * 0.08 * amt;
          offsetX += Math.sin(progress * Math.PI * 2) * w * 0.03 * amt;
          offsetY += Math.cos(progress * Math.PI) * h * 0.025 * amt;
          break;
      }

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.filter = colorGradeToCssFilter(sc.colorGrade);
      drawCoverImage(ctx, img, w, h, scale, offsetX, offsetY);
      ctx.restore();
    };

    // Handle smooth transition from previous scene during first 0.75s
    const transitionDur = 0.75;
    if (activeIdx > 0 && localTime < transitionDur) {
      const prevScene = scenes[activeIdx - 1];
      const trP = localTime / transitionDur;
      if (scene.transition === 'slide') {
        drawSingleScene(prevScene, 1, 1, -trP * w);
        drawSingleScene(scene, eased, 1, (1 - trP) * w);
      } else if (scene.transition === 'zoom-blur') {
        drawSingleScene(prevScene, 1 + trP * 0.25, 1 - trP);
        drawSingleScene(scene, eased, trP);
      } else {
        drawSingleScene(prevScene, 1, 1 - trP);
        drawSingleScene(scene, eased, trP);
      }
    } else {
      drawSingleScene(scene, eased, 1);
    }

    // Atmospheric effects layer
    if (scene.atmosphere === 'golden-dust') {
      ctx.save();
      for (const pt of particlesRef.current) {
        const px = ((pt.x + timeSec * pt.vx * 18) % 1 + 1) % 1;
        const py = ((pt.y + timeSec * pt.vy * 18) % 1 + 1) % 1;
        ctx.fillStyle = `rgba(251, 191, 36, ${pt.a * (0.65 + 0.35 * Math.sin(timeSec * 3 + pt.r))})`;
        ctx.beginPath();
        ctx.arc(px * w, py * h, pt.r * (w / 960), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    } else if (scene.atmosphere === 'soft-rain') {
      ctx.save();
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.22)';
      ctx.lineWidth = 1.2;
      for (const pt of particlesRef.current) {
        const px = ((pt.x + timeSec * 0.08) % 1) * w;
        const py = ((pt.y + timeSec * 0.9) % 1) * h;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px - 6, py + 22);
        ctx.stroke();
      }
      ctx.restore();
    } else if (scene.atmosphere === 'light-leak') {
      ctx.save();
      const leakX = w * (0.2 + 0.6 * Math.sin(timeSec * 0.55));
      const grad = ctx.createRadialGradient(leakX, h * 0.2, 10, leakX, h * 0.2, w * 0.55);
      grad.addColorStop(0, 'rgba(245, 158, 11, 0.28)');
      grad.addColorStop(0.5, 'rgba(249, 115, 22, 0.1)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    } else if (scene.atmosphere === 'film-grain') {
      ctx.save();
      ctx.fillStyle = 'rgba(255,255,255,0.035)';
      for (let i = 0; i < 90; i++) {
        const gx = ((Math.sin(i * 91.7 + timeSec * 24) * 43758.5453) % 1 + 1) % 1;
        const gy = ((Math.cos(i * 47.3 + timeSec * 19) * 19283.12) % 1 + 1) % 1;
        ctx.fillRect(gx * w, gy * h, 2, 2);
      }
      ctx.restore();
    }

    // Bottom contrast scrim for legible kinetic typography
    const scrim = ctx.createLinearGradient(0, h * 0.55, 0, h);
    scrim.addColorStop(0, 'rgba(0, 0, 0, 0)');
    scrim.addColorStop(1, 'rgba(7, 10, 16, 0.86)');
    ctx.fillStyle = scrim;
    ctx.fillRect(0, h * 0.55, w, h * 0.45);

    // Animated kinetic headline & subtext
    if (scene.headline || scene.subtext) {
      const enterAlpha = Math.min(1, localTime / 0.6);
      const exitAlpha = Math.min(1, (sceneDur - localTime) / 0.5);
      const textAlpha = Math.max(0, Math.min(enterAlpha, exitAlpha));
      const slideY = (1 - enterAlpha) * 18;

      ctx.save();
      ctx.globalAlpha = textAlpha;
      const padX = Math.round(w * 0.075);
      const baseY = Math.round(h * 0.83) + slideY;

      if (scene.headline) {
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `700 ${Math.round(Math.min(w, h) * 0.058)}px "Plus Jakarta Sans", sans-serif`;
        ctx.textAlign = 'left';
        ctx.fillText(scene.headline.slice(0, 46), padX, baseY);
      }
      if (scene.subtext) {
        ctx.fillStyle = 'rgba(226, 232, 240, 0.85)';
        ctx.font = `400 ${Math.round(Math.min(w, h) * 0.031)}px "DM Sans", sans-serif`;
        ctx.fillText(scene.subtext.slice(0, 74), padX, baseY + Math.round(Math.min(w, h) * 0.05));
      }
      ctx.restore();
    }
  };

  // Continuous preview loop
  useEffect(() => {
    const cfg = ASPECT_RATIOS[aspectRatio];
    let rafId = 0;

    const tick = (now: number) => {
      const canvas = canvasRef.current;
      if (canvas) {
        if (canvas.width !== cfg.width || canvas.height !== cfg.height) {
          canvas.width = cfg.width;
          canvas.height = cfg.height;
        }
        const ctx = canvas.getContext('2d');
        if (ctx) {
          if (isPlayingRef.current && totalDuration > 0) {
            const elapsed = (now - playStartRef.current) / 1000;
            const looped = elapsed % totalDuration;
            currentTimeRef.current = looped;
            setCurrentTime(looped);
          }
          drawFrameAt(ctx, canvas.width, canvas.height, currentTimeRef.current);
        }
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  });

  const togglePlayback = () => {
    if (isPlaying) {
      isPlayingRef.current = false;
      setIsPlaying(false);
    } else {
      playStartRef.current = performance.now() - currentTimeRef.current * 1000;
      isPlayingRef.current = true;
      setIsPlaying(true);
    }
  };

  const handleUploadImages = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const added: MotionScene[] = Array.from(files).map((file, idx) => ({
      id: `upload-${Date.now()}-${idx}`,
      imageUrl: URL.createObjectURL(file),
      label: file.name.replace(/\.[^.]+$/, ''),
      motion: idx % 2 === 0 ? 'zoom-in' : 'pan-right',
      intensity: 0.7,
      duration: 4.5,
      atmosphere: 'golden-dust',
      colorGrade: 'cinematic-warm',
      transition: 'crossfade',
      headline: file.name.replace(/\.[^.]+$/, '').slice(0, 32),
      subtext: 'Animasi Image-to-Video',
    }));
    setScenes((prev) => [...prev, ...added]);
    setSelectedSceneId(added[0].id);
  };

  const addStarterScene = (starter: (typeof STARTER_IMAGES)[number]) => {
    const next: MotionScene = {
      id: `starter-${Date.now()}`,
      imageUrl: starter.url,
      label: starter.label,
      motion: 'zoom-in',
      intensity: 0.7,
      duration: 4.5,
      atmosphere: 'golden-dust',
      colorGrade: 'cinematic-warm',
      transition: 'crossfade',
      headline: starter.label,
      subtext: starter.category,
    };
    setScenes((prev) => [...prev, next]);
    setSelectedSceneId(next.id);
  };

  const updateSelectedScene = (patch: Partial<MotionScene>) => {
    if (!selectedScene) return;
    setScenes((prev) => prev.map((s) => (s.id === selectedScene.id ? {...s, ...patch} : s)));
  };

  const removeScene = (id: string) => {
    if (scenes.length <= 1) return;
    setScenes((prev) => {
      const next = prev.filter((s) => s.id !== id);
      if (selectedSceneId === id && next[0]) setSelectedSceneId(next[0].id);
      return next;
    });
  };

  const handleAIDirectAnimation = async () => {
    if (!prompt.trim()) {
      setErrorMsg('Tuliskan deskripsi animasi yang ingin Anda buat.');
      return;
    }
    setErrorMsg(null);
    setIsDirecting(true);
    try {
      let imageBase64: string | undefined;
      if (selectedScene) {
        try {
          const encoded = await imageUrlToBase64(selectedScene.imageUrl);
          imageBase64 = encoded.base64;
        } catch {
          // Proceed text-only if image encoding fails
        }
      }

      const res = await fetch('/api/director/image-to-video', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          prompt: prompt.trim(),
          sceneCount: scenes.length,
          imageBase64,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal merancang animasi AI.');

      if (data.directorNote) setDirectorNote(data.directorNote);
      if (Array.isArray(data.scenes) && data.scenes.length > 0) {
        setScenes((prev) =>
          prev.map((sc, idx) => {
            const aiSc = data.scenes[idx] || data.scenes[0];
            return {
              ...sc,
              motion: aiSc.motion || sc.motion,
              intensity: typeof aiSc.intensity === 'number' ? aiSc.intensity : sc.intensity,
              duration:
                typeof aiSc.duration === 'number'
                  ? Math.min(8, Math.max(2.5, aiSc.duration))
                  : sc.duration,
              atmosphere: aiSc.atmosphere || sc.atmosphere,
              colorGrade: aiSc.colorGrade || sc.colorGrade,
              transition: aiSc.transition || sc.transition,
              headline: aiSc.headline || sc.headline,
              subtext: aiSc.subtext || sc.subtext,
            };
          })
        );
      }

      // Start playback right away to showcase AI direction
      currentTimeRef.current = 0;
      playStartRef.current = performance.now();
      isPlayingRef.current = true;
      setIsPlaying(true);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menghubungi AI Director.');
    } finally {
      setIsDirecting(false);
    }
  };

  const handleRenderVideo = async () => {
    const canvas = canvasRef.current;
    if (!canvas || scenes.length === 0) return;

    setErrorMsg(null);
    setIsRendering(true);
    setRenderProgress(0);
    isPlayingRef.current = false;
    setIsPlaying(false);

    let bgAudioEl: HTMLAudioElement | null = null;
    let audioCtx: AudioContext | null = null;

    try {
      const cfg = ASPECT_RATIOS[aspectRatio];
      canvas.width = cfg.width;
      canvas.height = cfg.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas tidak tersedia.');

      const canvasStream = canvas.captureStream(30);
      const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];

      // Optional voiceover track from studio media bin
      if (selectedAudio) {
        bgAudioEl = new Audio(selectedAudio.url);
        bgAudioEl.crossOrigin = 'anonymous';
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as {webkitAudioContext: typeof AudioContext}).webkitAudioContext;
        audioCtx = new AudioCtx();
        const src = audioCtx.createMediaElementSource(bgAudioEl);
        const dest = audioCtx.createMediaStreamDestination();
        src.connect(dest);
        src.connect(audioCtx.destination);
        tracks.push(...dest.stream.getAudioTracks());
      }

      const stream = new MediaStream(tracks);
      const {mimeType} = getSupportedVideoMimeType();
      const recorder = new MediaRecorder(stream, {
        mimeType,
        videoBitsPerSecond: 5_000_000,
      });
      const chunks: Blob[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };

      const done = new Promise<Blob>((resolve) => {
        recorder.onstop = () => resolve(new Blob(chunks, {type: mimeType}));
      });

      const targetDur = Math.max(2, totalDuration);
      recorder.start(250);
      if (bgAudioEl) {
        await bgAudioEl.play().catch(() => {});
      }

      const startTs = performance.now();
      await new Promise<void>((resolve) => {
        const step = (now: number) => {
          const elapsed = (now - startTs) / 1000;
          const clamped = Math.min(targetDur, elapsed);
          currentTimeRef.current = clamped;
          setCurrentTime(clamped);
          setRenderProgress(Math.min(99, Math.round((clamped / targetDur) * 100)));
          drawFrameAt(ctx, canvas.width, canvas.height, clamped);

          if (elapsed < targetDur) {
            requestAnimationFrame(step);
          } else {
            resolve();
          }
        };
        requestAnimationFrame(step);
      });

      if (bgAudioEl) bgAudioEl.pause();
      recorder.stop();
      const blob = await done;
      if (audioCtx) await audioCtx.close().catch(() => {});

      const url = URL.createObjectURL(blob);
      const thumbUrl = canvas.toDataURL('image/jpeg', 0.82);

      const asset: StudioMediaAsset = {
        id: `i2v-${Date.now()}`,
        kind: 'video',
        title: scenes[0]?.headline || 'Animasi Gambar ke Video',
        url,
        blob,
        mimeType,
        duration: targetDur,
        createdAt: Date.now(),
        sourceModule: 'image-to-video',
        transcript: scenes.map((s) => `${s.headline}. ${s.subtext}`).join(' '),
        aspectRatio,
        thumbnailUrl: thumbUrl,
      };

      setRenderProgress(100);
      setRenderedVideo(asset);
      onAssetCreated(asset);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal merender animasi video.');
    } finally {
      setIsRendering(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left AI Animation Prompt & Scene Inspector */}
      <div className="lg:col-span-4 space-y-5">
        <div className="bg-[#12161F] border border-white/[0.08] rounded-xl p-5 space-y-4">
          <div>
            <h1 className="text-lg font-semibold text-white">Image-to-Video Generator</h1>
            <p className="text-xs text-slate-400 mt-1">
              Buat animasi kamera sinematik, efek atmosfer, dan teks kinetik dari gambar & prompt
            </p>
          </div>

          <div className="space-y-2">
            <label htmlFor="i2v-prompt" className="text-xs font-medium text-slate-300 block">
              Prompt Animasi & Cerita
            </label>
            <textarea
              id="i2v-prompt"
              rows={3}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Deskripsikan suasana, arah kamera, dan teks cerita yang diinginkan..."
              className="w-full bg-[#0B0E14] border border-white/[0.08] rounded-lg p-3 text-xs leading-relaxed text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-500/70 resize-none"
            />
            <button
              type="button"
              onClick={handleAIDirectAnimation}
              disabled={isDirecting}
              className="w-full py-2.5 px-4 bg-[#1B2230] hover:bg-[#242D40] border border-white/[0.08] text-white text-xs font-medium rounded-lg transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {isDirecting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5 text-amber-400" />
              )}
              Rancang Animasi Otomatis dengan AI
            </button>
            {directorNote && (
              <p className="text-xs text-amber-200/90 bg-amber-500/10 border border-amber-500/25 rounded-lg p-2.5 leading-relaxed">
                {directorNote}
              </p>
            )}
          </div>

          {/* Aspect Ratio & Optional Audio */}
          <div className="space-y-3 pt-3 border-t border-white/[0.06]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-300">Rasio Video</span>
              <div className="flex items-center gap-1">
                {(Object.keys(ASPECT_RATIOS) as AspectRatioKey[]).map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setAspectRatio(key)}
                    className={`px-2 py-1 text-xs font-mono rounded border transition-colors ${
                      aspectRatio === key
                        ? 'bg-amber-500/20 border-amber-500/60 text-amber-300'
                        : 'bg-[#0B0E14] border-white/[0.06] text-slate-400 hover:text-white'
                    }`}
                  >
                    {key}
                  </button>
                ))}
              </div>
            </div>

            {audioAssets.length > 0 && (
              <div className="space-y-1.5">
                <label htmlFor="i2v-audio" className="text-xs font-medium text-slate-300 block">
                  Tambahkan Suara Narasi (Opsional)
                </label>
                <select
                  id="i2v-audio"
                  value={selectedAudioId}
                  onChange={(e) => setSelectedAudioId(e.target.value)}
                  className="w-full bg-[#0B0E14] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-amber-500/70"
                >
                  <option value="">Tanpa audio latar</option>
                  {audioAssets.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.title} ({formatTimecode(a.duration)})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Selected Scene Properties */}
          {selectedScene && (
            <div className="space-y-3 pt-3 border-t border-white/[0.06]">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-white">
                  Pengaturan Adegan Terpilih
                </span>
                <span className="text-xs font-mono tabular-nums text-slate-400">
                  {selectedScene.duration.toFixed(1)} dtk
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] text-slate-400 block mb-1">Gerakan Kamera</label>
                  <select
                    value={selectedScene.motion}
                    onChange={(e) =>
                      updateSelectedScene({motion: e.target.value as CameraMotion})
                    }
                    className="w-full bg-[#0B0E14] border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none"
                  >
                    {MOTION_OPTIONS.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[11px] text-slate-400 block mb-1">Atmosfer</label>
                  <select
                    value={selectedScene.atmosphere}
                    onChange={(e) =>
                      updateSelectedScene({atmosphere: e.target.value as AtmosphereEffect})
                    }
                    className="w-full bg-[#0B0E14] border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none"
                  >
                    {ATMOSPHERE_OPTIONS.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] text-slate-400 block mb-1">Tone Warna</label>
                  <select
                    value={selectedScene.colorGrade}
                    onChange={(e) =>
                      updateSelectedScene({colorGrade: e.target.value as ColorGradePreset})
                    }
                    className="w-full bg-[#0B0E14] border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none"
                  >
                    {GRADE_OPTIONS.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[11px] text-slate-400 block mb-1">Transisi</label>
                  <select
                    value={selectedScene.transition}
                    onChange={(e) =>
                      updateSelectedScene({transition: e.target.value as TransitionStyle})
                    }
                    className="w-full bg-[#0B0E14] border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none"
                  >
                    {TRANSITION_OPTIONS.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="flex justify-between text-[11px] text-slate-400 mb-1">
                    <span>Durasi</span>
                    <span className="font-mono tabular-nums">{selectedScene.duration.toFixed(1)}s</span>
                  </div>
                  <input
                    type="range"
                    min={2.5}
                    max={8}
                    step={0.5}
                    value={selectedScene.duration}
                    onChange={(e) => updateSelectedScene({duration: Number(e.target.value)})}
                    className="studio-slider w-full"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[11px] text-slate-400 mb-1">
                    <span>Intensitas Gerak</span>
                    <span className="font-mono tabular-nums">
                      {Math.round(selectedScene.intensity * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.2}
                    max={1}
                    step={0.05}
                    value={selectedScene.intensity}
                    onChange={(e) => updateSelectedScene({intensity: Number(e.target.value)})}
                    className="studio-slider w-full"
                  />
                </div>
              </div>

              <input
                type="text"
                value={selectedScene.headline}
                onChange={(e) => updateSelectedScene({headline: e.target.value})}
                placeholder="Judul teks animasi..."
                className="w-full bg-[#0B0E14] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500/70"
              />
              <input
                type="text"
                value={selectedScene.subtext}
                onChange={(e) => updateSelectedScene({subtext: e.target.value})}
                placeholder="Subjudul adegan..."
                className="w-full bg-[#0B0E14] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-slate-300 focus:outline-none focus:border-amber-500/70"
              />
            </div>
          )}
        </div>
      </div>

      {/* Right Stage & Multi-Scene Storyboard */}
      <div className="lg:col-span-8 space-y-5">
        <div className="bg-[#12161F] border border-white/[0.08] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="text-xs text-slate-400 flex items-center gap-2">
              <span className="text-slate-200 font-medium">Pratinjau Animasi 60fps</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {scenes.length} adegan · {formatTimecode(totalDuration)}
              </span>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {ASPECT_RATIOS[aspectRatio].width}×{ASPECT_RATIOS[aspectRatio].height}
            </span>
          </div>

          <div className="w-full bg-[#07090D] border border-white/[0.06] rounded-lg p-4 flex items-center justify-center min-h-[340px]">
            <canvas
              ref={canvasRef}
              className="max-w-full max-h-[450px] w-auto h-auto rounded-md shadow-2xl"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3 flex-1 min-w-[220px]">
              <button
                type="button"
                onClick={togglePlayback}
                disabled={isRendering}
                aria-label={isPlaying ? 'Jeda animasi' : 'Putar animasi'}
                className="w-10 h-10 rounded-lg bg-[#1B2230] hover:bg-[#252F42] border border-white/[0.08] text-white flex items-center justify-center transition-colors shrink-0"
              >
                {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
              </button>
              <div className="flex-1 space-y-1">
                <input
                  type="range"
                  min={0}
                  max={Math.max(0.1, totalDuration)}
                  step={0.05}
                  value={currentTime}
                  disabled={isRendering}
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    currentTimeRef.current = next;
                    playStartRef.current = performance.now() - next * 1000;
                    setCurrentTime(next);
                  }}
                  className="studio-slider w-full"
                />
                <div className="flex justify-between text-[11px] font-mono tabular-nums text-slate-500">
                  <span>{formatTimecode(currentTime)}</span>
                  <span>{formatTimecode(totalDuration)}</span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleRenderVideo}
              disabled={isRendering || scenes.length === 0}
              className="px-5 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs rounded-lg transition-colors flex items-center gap-2 whitespace-nowrap shrink-0 disabled:opacity-40"
            >
              {isRendering ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Merender Animasi {renderProgress}%
                </>
              ) : (
                <>
                  <Film className="w-4 h-4" />
                  Ekspor Video Animasi
                </>
              )}
            </button>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-200">
              {errorMsg}
            </div>
          )}

          {renderedVideo && (
            <div className="p-4 bg-[#0B0E14] border border-amber-500/30 rounded-lg flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-amber-300">
                  Animasi Video Siap Diunduh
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
                      `suaraframe-animasi.${renderedVideo.mimeType.includes('mp4') ? 'mp4' : 'webm'}`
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

        {/* Storyboard Strip */}
        <div className="bg-[#12161F] border border-white/[0.08] rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-white">Storyboard Adegan</h2>
              <p className="text-xs text-slate-500">
                Klik adegan untuk mengatur gerakan, atau unggah gambar tambahan
              </p>
            </div>
            <label className="cursor-pointer px-3.5 py-2 bg-[#0B0E14] hover:bg-[#1A202E] border border-white/[0.08] text-xs font-medium text-white rounded-lg flex items-center gap-1.5 transition-colors whitespace-nowrap">
              <ImagePlus className="w-3.5 h-3.5 text-amber-400" />
              Unggah Gambar
              <input
                type="file"
                accept="image/*"
                multiple
                onChange={handleUploadImages}
                className="hidden"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {scenes.map((sc, idx) => {
              const active = sc.id === selectedScene?.id;
              return (
                <div
                  key={sc.id}
                  onClick={() => setSelectedSceneId(sc.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') setSelectedSceneId(sc.id);
                  }}
                  className={`group rounded-lg overflow-hidden border transition-colors cursor-pointer bg-[#0B0E14] ${
                    active ? 'border-amber-500' : 'border-white/[0.07] hover:border-white/[0.18]'
                  }`}
                >
                  <div className="relative aspect-video bg-slate-900 overflow-hidden">
                    <img
                      src={sc.imageUrl}
                      alt={sc.headline || sc.label}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent px-2 py-1 flex items-center justify-between">
                      <span className="text-[11px] font-mono tabular-nums text-white">
                        {String(idx + 1).padStart(2, '0')} · {sc.duration.toFixed(1)}s
                      </span>
                      {scenes.length > 1 && (
                        <button
                          type="button"
                          onClick={(ev) => {
                            ev.stopPropagation();
                            removeScene(sc.id);
                          }}
                          aria-label="Hapus adegan"
                          className="p-1 text-slate-300 hover:text-red-400 transition-colors"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="px-2.5 py-2">
                    <div className="text-xs font-medium text-slate-200 truncate">
                      {sc.headline || sc.label}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">{sc.motion}</div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Starter Template Quick Add */}
          <div className="pt-3 border-t border-white/[0.06] flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-500 mr-1">Tambah gambar contoh:</span>
            {STARTER_IMAGES.map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => addStarterScene(st)}
                className="px-2.5 py-1 text-xs bg-[#0B0E14] hover:bg-[#19202D] border border-white/[0.07] text-slate-300 rounded-md transition-colors whitespace-nowrap"
              >
                + {st.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
