export type StudioTab =
  | 'audio-to-video'
  | 'text-to-voice'
  | 'image-to-video'
  | 'video-enhancer'
  | 'social-hub';

export type AspectRatioKey = '16:9' | '9:16' | '1:1' | '4:5';

export interface AspectRatioConfig {
  key: AspectRatioKey;
  label: string;
  platformHint: string;
  width: number;
  height: number;
}

export interface SubtitleCue {
  id: string;
  start: number;
  end: number;
  text: string;
}

export interface StudioMediaAsset {
  id: string;
  kind: 'audio' | 'video';
  title: string;
  url: string;
  blob: Blob;
  mimeType: string;
  duration: number;
  createdAt: number;
  sourceModule: StudioTab;
  transcript?: string;
  aspectRatio?: AspectRatioKey;
  thumbnailUrl?: string;
}

export interface DialogueLine {
  id: string;
  speaker: string;
  text: string;
  style: string;
}

export type VisualizerMode = 'bars' | 'wave' | 'radial' | 'kinetic';

export type CameraMotion =
  | 'zoom-in'
  | 'zoom-out'
  | 'pan-left'
  | 'pan-right'
  | 'tilt-up'
  | 'drift';

export type AtmosphereEffect =
  | 'none'
  | 'golden-dust'
  | 'soft-rain'
  | 'film-grain'
  | 'light-leak';

export type ColorGradePreset =
  | 'natural'
  | 'cinematic-warm'
  | 'moody-teal'
  | 'noir'
  | 'vivid';

export type TransitionStyle = 'crossfade' | 'slide' | 'zoom-blur';

export interface MotionScene {
  id: string;
  imageUrl: string;
  label: string;
  motion: CameraMotion;
  intensity: number;
  duration: number;
  atmosphere: AtmosphereEffect;
  colorGrade: ColorGradePreset;
  transition: TransitionStyle;
  headline: string;
  subtext: string;
}

export interface EnhanceParams {
  exposure: number; // -30..30
  contrast: number; // -25..40
  saturation: number; // -20..40
  sharpen: number; // 0..100
  denoise: number; // 0..60
  warmth: number; // -30..30
  vignette: number; // 0..50
  hdrBoost: number; // 0..50
}

export interface EnhanceAnalysisResult {
  presetName: string;
  diagnosis: string;
  issuesDetected: string[];
  params: EnhanceParams;
}

export type SocialPlatformId =
  | 'tiktok'
  | 'instagram'
  | 'youtube_shorts'
  | 'youtube'
  | 'x'
  | 'linkedin';

export interface SocialPackageItem {
  platform: string;
  title: string;
  hook3s: string;
  caption: string;
  hashtags: string[];
  cta: string;
  bestTime: string;
}

export interface SavedSocialPreset {
  id: string;
  topic: string;
  createdAt: number;
  packages: SocialPackageItem[];
}
