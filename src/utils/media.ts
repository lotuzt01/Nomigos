import type {AspectRatioConfig, AspectRatioKey, ColorGradePreset, EnhanceParams} from '../types/studio';

export const ASPECT_RATIOS: Record<AspectRatioKey, AspectRatioConfig> = {
  '16:9': {
    key: '16:9',
    label: '16:9 Lanskap',
    platformHint: 'YouTube & Presentasi',
    width: 1280,
    height: 720,
  },
  '9:16': {
    key: '9:16',
    label: '9:16 Vertikal',
    platformHint: 'TikTok, Reels & Shorts',
    width: 720,
    height: 1280,
  },
  '1:1': {
    key: '1:1',
    label: '1:1 Persegi',
    platformHint: 'Instagram & LinkedIn',
    width: 960,
    height: 960,
  },
  '4:5': {
    key: '4:5',
    label: '4:5 Potret',
    platformHint: 'Feed Instagram',
    width: 864,
    height: 1080,
  },
};

export interface StarterImage {
  id: string;
  label: string;
  category: string;
  aspect: string;
  url: string;
  alt: string;
}

export const STARTER_IMAGES: StarterImage[] = [
  {
    id: 'podcast-stage',
    label: 'Studio Podcast Hangat',
    category: 'Audio & Podcast',
    aspect: '16:9',
    url: '/src/assets/images/sample_podcast_stage_1797600603156.jpg',
    alt: 'Meja studio rekaman gelap dengan mikrofon kondensor dan lampu hangat',
  },
  {
    id: 'cinematic-bali',
    label: 'Fajar Terasering Ubud',
    category: 'Alam & Travel',
    aspect: '16:9',
    url: '/src/assets/images/sample_cinematic_bali_1797600600585.jpg',
    alt: 'Pemandangan matahari terbit di terasering sawah hijau berkabut di Bali',
  },
  {
    id: 'jakarta-dusk',
    label: 'Senja Cakrawala Kota',
    category: 'Urban Vertikal',
    aspect: '9:16',
    url: '/src/assets/images/sample_jakarta_dusk_1797600600695.jpg',
    alt: 'Pemandangan vertikal gedung pencakar langit modern saat senja keemasan',
  },
  {
    id: 'studio-coffee',
    label: 'Espresso Artisan',
    category: 'Produk & Kuliner',
    aspect: '1:1',
    url: '/src/assets/images/sample_studio_coffee_1797600602217.jpg',
    alt: 'Foto close-up espresso dituangkan ke cangkir keramik gelap dengan uap hangat',
  },
];

export const DEFAULT_ENHANCE_PARAMS: EnhanceParams = {
  exposure: 0,
  contrast: 0,
  saturation: 0,
  sharpen: 0,
  denoise: 0,
  warmth: 0,
  vignette: 0,
  hdrBoost: 0,
};

export function base64ToBlob(base64: string, mimeType: string): Blob {
  const byteChars = atob(base64);
  const byteNumbers = new Array<number>(byteChars.length);
  for (let i = 0; i < byteChars.length; i++) {
    byteNumbers[i] = byteChars.charCodeAt(i);
  }
  const byteArray = new Uint8Array(byteNumbers);
  return new Blob([byteArray], {type: mimeType});
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Gagal membaca file media.'));
    reader.readAsDataURL(blob);
  });
}

export function imageUrlToBase64(url: string): Promise<{base64: string; mimeType: string}> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const maxDim = 960;
      const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
      const w = Math.max(1, Math.round(img.naturalWidth * scale));
      const h = Math.max(1, Math.round(img.naturalHeight * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Canvas tidak tersedia.'));
        return;
      }
      ctx.drawImage(img, 0, 0, w, h);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
      resolve({
        base64: dataUrl.split(',')[1] || '',
        mimeType: 'image/jpeg',
      });
    };
    img.onerror = () => reject(new Error('Gagal memuat gambar untuk dianalisis.'));
    img.src = url;
  });
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export function formatTimecode(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00.0';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const tenths = Math.floor((seconds % 1) * 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export function getSupportedVideoMimeType(): {mimeType: string; ext: string} {
  if (typeof MediaRecorder === 'undefined') {
    return {mimeType: 'video/webm', ext: 'webm'};
  }
  const candidates = [
    {mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', ext: 'mp4'},
    {mimeType: 'video/webm;codecs=vp9,opus', ext: 'webm'},
    {mimeType: 'video/webm;codecs=vp8,opus', ext: 'webm'},
    {mimeType: 'video/webm', ext: 'webm'},
  ];
  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c.mimeType)) {
      return c;
    }
  }
  return {mimeType: 'video/webm', ext: 'webm'};
}

export function getAudioDuration(url: string): Promise<number> {
  return new Promise((resolve) => {
    const audio = new Audio();
    audio.preload = 'metadata';
    audio.onloadedmetadata = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        resolve(audio.duration);
      } else {
        resolve(10);
      }
    };
    audio.onerror = () => resolve(10);
    audio.src = url;
  });
}

export function colorGradeToCssFilter(grade: ColorGradePreset): string {
  switch (grade) {
    case 'cinematic-warm':
      return 'contrast(1.08) saturate(1.16) sepia(0.14) brightness(1.02)';
    case 'moody-teal':
      return 'contrast(1.14) saturate(0.92) hue-rotate(-10deg) brightness(0.95)';
    case 'noir':
      return 'grayscale(0.92) contrast(1.28) brightness(0.96)';
    case 'vivid':
      return 'contrast(1.1) saturate(1.32) brightness(1.04)';
    default:
      return 'none';
  }
}

export function buildEnhanceCssFilter(params: EnhanceParams): string {
  const brightness = 1 + params.exposure / 100 + params.hdrBoost / 400;
  const contrast = 1 + params.contrast / 100 + params.hdrBoost / 220;
  const saturate = 1 + params.saturation / 100 + params.hdrBoost / 300;
  const sepia = params.warmth > 0 ? (params.warmth / 100) * 0.45 : 0;
  const hue = params.warmth < 0 ? params.warmth * 0.35 : 0;
  const blur = params.denoise > 12 ? ((params.denoise - 12) / 100) * 0.75 : 0;

  return `brightness(${brightness.toFixed(3)}) contrast(${contrast.toFixed(3)}) saturate(${saturate.toFixed(3)}) sepia(${sepia.toFixed(3)}) hue-rotate(${hue.toFixed(1)}deg) blur(${blur.toFixed(2)}px)`;
}

/**
 * Applies fast 3x3 unsharp-mask convolution sharpening directly to a canvas region.
 * Designed to run smoothly during live preview and full-frame video export.
 */
export function applyCanvasUnsharpMask(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  amountPercent: number
): void {
  if (amountPercent <= 3 || w < 8 || h < 8) return;
  const strength = Math.min(1.4, (amountPercent / 100) * 1.15);
  const imgData = ctx.getImageData(x, y, w, h);
  const src = new Uint8ClampedArray(imgData.data);
  const dst = imgData.data;

  const stride = w * 4;
  for (let row = 1; row < h - 1; row++) {
    const rowOffset = row * stride;
    for (let col = 1; col < w - 1; col++) {
      const idx = rowOffset + col * 4;
      for (let ch = 0; ch < 3; ch++) {
        const c = src[idx + ch];
        const avg =
          (src[idx - 4 + ch] +
            src[idx + 4 + ch] +
            src[idx - stride + ch] +
            src[idx + stride + ch]) *
          0.25;
        const sharpened = c + (c - avg) * strength;
        dst[idx + ch] = sharpened < 0 ? 0 : sharpened > 255 ? 255 : sharpened;
      }
    }
  }
  ctx.putImageData(imgData, x, y);
}

export function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  canvasW: number,
  canvasH: number,
  scale = 1,
  offsetX = 0,
  offsetY = 0
): void {
  const imgRatio = img.naturalWidth / Math.max(1, img.naturalHeight);
  const canvasRatio = canvasW / Math.max(1, canvasH);
  let drawW = canvasW;
  let drawH = canvasH;
  if (imgRatio > canvasRatio) {
    drawH = canvasH * scale;
    drawW = drawH * imgRatio;
  } else {
    drawW = canvasW * scale;
    drawH = drawW / imgRatio;
  }
  const dx = (canvasW - drawW) / 2 + offsetX;
  const dy = (canvasH - drawH) / 2 + offsetY;
  ctx.drawImage(img, dx, dy, drawW, drawH);
}

/**
 * Synthesizes a 5-second low-contrast sample video clip in-browser from a starter photo
 * so users can immediately test AI Video Enhancer before uploading their own video.
 */
export async function createDemoVideoBlob(imageUrl: string): Promise<{blob: Blob; mimeType: string}> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = 'anonymous';
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Gagal memuat gambar demo.'));
    el.src = imageUrl;
  });

  const canvas = document.createElement('canvas');
  canvas.width = 854;
  canvas.height = 480;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas tidak tersedia.');

  const {mimeType} = getSupportedVideoMimeType();
  const stream = canvas.captureStream(24);
  const recorder = new MediaRecorder(stream, {
    mimeType,
    videoBitsPerSecond: 2_400_000,
  });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  const done = new Promise<Blob>((resolve) => {
    recorder.onstop = () => resolve(new Blob(chunks, {type: mimeType}));
  });

  recorder.start();
  const totalMs = 4500;
  const startTs = performance.now();

  await new Promise<void>((resolve) => {
    const renderFrame = (now: number) => {
      const elapsed = now - startTs;
      const progress = Math.min(1, elapsed / totalMs);
      ctx.save();
      // Slightly muted / soft source clip so AI Enhancer improvements are clearly visible
      ctx.filter = 'brightness(0.84) contrast(0.84) saturate(0.76) blur(0.6px)';
      const scale = 1.04 + progress * 0.12;
      const shiftX = (progress - 0.5) * 34;
      drawCoverImage(ctx, img, canvas.width, canvas.height, scale, shiftX, 0);
      ctx.restore();

      if (progress < 1) {
        requestAnimationFrame(renderFrame);
      } else {
        recorder.stop();
        resolve();
      }
    };
    requestAnimationFrame(renderFrame);
  });

  const blob = await done;
  return {blob, mimeType};
}

export function splitTextIntoCues(text: string, durationSec: number): Array<{start: number; end: number; text: string}> {
  const clean = text.replace(/<[^>]+>|\|[^|]+\|/g, ' ').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const words = clean.split(' ');
  const chunks: string[] = [];
  let current: string[] = [];
  for (const w of words) {
    current.push(w);
    if (current.length >= 7 || /[.!?]$/.test(w)) {
      chunks.push(current.join(' '));
      current = [];
    }
  }
  if (current.length > 0) chunks.push(current.join(' '));
  const slice = Math.max(1.2, durationSec / Math.max(1, chunks.length));
  return chunks.map((chunk, idx) => ({
    start: Number((idx * slice).toFixed(2)),
    end: Number(Math.min(durationSec, (idx + 1) * slice).toFixed(2)),
    text: chunk,
  }));
}
