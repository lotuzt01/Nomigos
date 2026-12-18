import React, {useMemo, useState} from 'react';
import {
  ArrowRight,
  Download,
  FileAudio,
  Film,
  FolderOpen,
  X,
} from 'lucide-react';
import AudioToVideoStudio from './components/AudioToVideoStudio';
import ImageToVideoStudio from './components/ImageToVideoStudio';
import {OfflineIndicator, PWAInstallButton} from './components/PWAInstallButton';
import SocialMediaHub from './components/SocialMediaHub';
import StoryboardStudio from './components/StoryboardStudio';
import TextToVoiceStudio from './components/TextToVoiceStudio';
import VideoEnhancerStudio from './components/VideoEnhancerStudio';
import type {
  HandoffScriptPayload,
  StoryboardProject,
  StudioMediaAsset,
  StudioTab,
} from './types/studio';
import {downloadBlob, formatTimecode} from './utils/media';

const NAV_ITEMS: Array<{id: StudioTab; label: string}> = [
  {id: 'storyboard', label: 'Storyboard AI'},
  {id: 'audio-to-video', label: 'Audio ke Video'},
  {id: 'text-to-voice', label: 'Teks ke Suara'},
  {id: 'image-to-video', label: 'Gambar ke Video'},
  {id: 'video-enhancer', label: 'AI Enhancer'},
  {id: 'social-hub', label: 'Media Sosial'},
];

export default function App() {
  const [activeTab, setActiveTab] = useState<StudioTab>('audio-to-video');
  const [mediaBin, setMediaBin] = useState<StudioMediaAsset[]>([]);
  const [binOpen, setBinOpen] = useState(false);

  // Seamless handoff states between studio modules
  const [incomingScriptForTTS, setIncomingScriptForTTS] =
    useState<HandoffScriptPayload | null>(null);
  const [incomingStoryboardForVideo, setIncomingStoryboardForVideo] =
    useState<StoryboardProject | null>(null);
  const [incomingAudioForVideo, setIncomingAudioForVideo] =
    useState<StudioMediaAsset | null>(null);
  const [incomingVideoForEnhancer, setIncomingVideoForEnhancer] =
    useState<StudioMediaAsset | null>(null);
  const [incomingVideoForSocial, setIncomingVideoForSocial] =
    useState<StudioMediaAsset | null>(null);

  const audioAssets = useMemo(
    () => mediaBin.filter((m) => m.kind === 'audio'),
    [mediaBin]
  );
  const videoAssets = useMemo(
    () => mediaBin.filter((m) => m.kind === 'video'),
    [mediaBin]
  );

  const handleAssetCreated = (asset: StudioMediaAsset) => {
    setMediaBin((prev) => [asset, ...prev.filter((p) => p.id !== asset.id)]);
  };

  const routeScriptToTTS = (payload: HandoffScriptPayload) => {
    setIncomingScriptForTTS(payload);
    setActiveTab('text-to-voice');
  };

  const routeStoryboardToVideo = (project: StoryboardProject) => {
    setIncomingStoryboardForVideo(project);
    setActiveTab('image-to-video');
  };

  const routeToAudioVideo = (asset: StudioMediaAsset) => {
    setIncomingAudioForVideo(asset);
    setActiveTab('audio-to-video');
    setBinOpen(false);
  };

  const routeToEnhancer = (asset: StudioMediaAsset) => {
    setIncomingVideoForEnhancer(asset);
    setActiveTab('video-enhancer');
    setBinOpen(false);
  };

  const routeToSocial = (asset: StudioMediaAsset) => {
    setIncomingVideoForSocial(asset);
    setActiveTab('social-hub');
    setBinOpen(false);
  };

  return (
    <div className="min-h-screen bg-[#0B0E14] text-[#F4F6FA] flex flex-col">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-[#0B0E14]/95 backdrop-blur-md border-b border-white/[0.08]">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line brand wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('audio-to-video')}
            className="text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 font-[var(--font-display)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 rounded"
          >
            SuaraFrame
          </button>

          {/* Zone 2: Clean single-line typography navigation links */}
          <nav
            aria-label="Navigasi Studio"
            className="hidden md:flex items-center gap-5 lg:gap-7 text-sm font-medium"
          >
            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`py-5 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'border-amber-500 text-white'
                      : 'border-transparent text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={() => setBinOpen(true)}
              className="px-4 py-2 text-xs font-semibold text-slate-950 bg-amber-500 hover:bg-amber-400 rounded-lg transition-colors whitespace-nowrap shrink-0 flex items-center gap-2"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              Galeri Aset{mediaBin.length > 0 ? ` (${mediaBin.length})` : ''}
            </button>
          </div>
        </div>

        {/* Mobile scrollable module bar */}
        <div className="md:hidden border-t border-white/[0.06] overflow-x-auto">
          <div className="flex items-center gap-1 px-3 py-1.5 min-w-max">
            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? 'bg-amber-500/15 text-amber-300'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* Main Studio Workspace */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-6">
        <div className={activeTab === 'storyboard' ? 'block' : 'hidden'}>
          <StoryboardStudio
            onSendScriptToTTS={routeScriptToTTS}
            onSendStoryboardToVideo={routeStoryboardToVideo}
          />
        </div>

        <div className={activeTab === 'audio-to-video' ? 'block' : 'hidden'}>
          <AudioToVideoStudio
            incomingAudio={incomingAudioForVideo}
            onAssetCreated={handleAssetCreated}
            onSendToEnhancer={routeToEnhancer}
            onSendToSocial={routeToSocial}
          />
        </div>

        <div className={activeTab === 'text-to-voice' ? 'block' : 'hidden'}>
          <TextToVoiceStudio
            incomingScript={incomingScriptForTTS}
            onAssetCreated={handleAssetCreated}
            onSendToAudioVideo={routeToAudioVideo}
          />
        </div>

        <div className={activeTab === 'image-to-video' ? 'block' : 'hidden'}>
          <ImageToVideoStudio
            incomingStoryboard={incomingStoryboardForVideo}
            audioAssets={audioAssets}
            onAssetCreated={handleAssetCreated}
            onSendToEnhancer={routeToEnhancer}
            onSendToSocial={routeToSocial}
          />
        </div>

        <div className={activeTab === 'video-enhancer' ? 'block' : 'hidden'}>
          <VideoEnhancerStudio
            incomingVideo={incomingVideoForEnhancer}
            videoAssets={videoAssets}
            onAssetCreated={handleAssetCreated}
            onSendToSocial={routeToSocial}
          />
        </div>

        <div className={activeTab === 'social-hub' ? 'block' : 'hidden'}>
          <SocialMediaHub
            incomingVideo={incomingVideoForSocial}
            videoAssets={videoAssets}
          />
        </div>
      </main>

      {/* Quiet, Clean Footer */}
      <footer className="border-t border-white/[0.06] mt-8">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
          <span>SuaraFrame Studio · Produksi Audio, Suara AI & Video Gratis</span>
          <div className="flex flex-wrap items-center gap-4">
            <PWAInstallButton />
            <button
              type="button"
              onClick={() => setActiveTab('text-to-voice')}
              className="hover:text-slate-300 transition-colors"
            >
              Buat Suara AI
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('image-to-video')}
              className="hover:text-slate-300 transition-colors"
            >
              Animasi Gambar
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('video-enhancer')}
              className="hover:text-slate-300 transition-colors"
            >
              AI Enhancer
            </button>
          </div>
        </div>
      </footer>

      <OfflineIndicator />

      {/* Project Media Bin Slide-over Drawer */}
      {binOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs"
          onClick={() => setBinOpen(false)}
        >
          <aside
            className="w-full max-w-md bg-[#12161F] border-l border-white/[0.08] h-full flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-white">Galeri Aset Sesi Ini</h2>
                <p className="text-xs text-slate-400">
                  Kirim audio atau video antar modul studio dengan satu klik
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBinOpen(false)}
                aria-label="Tutup galeri aset"
                className="p-2 text-slate-400 hover:text-white rounded-lg transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-3">
              {mediaBin.length === 0 ? (
                <div className="py-12 px-4 text-center border border-dashed border-white/[0.08] rounded-lg space-y-2">
                  <p className="text-sm font-medium text-slate-300">Galeri masih kosong</p>
                  <p className="text-xs text-slate-500">
                    Hasil suara AI, animasi Image-to-Video, dan video yang ditingkatkan akan tersimpan otomatis di sini.
                  </p>
                </div>
              ) : (
                mediaBin.map((asset) => (
                  <div
                    key={asset.id}
                    className="bg-[#0B0E14] border border-white/[0.07] rounded-lg p-3.5 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-9 h-9 rounded-lg bg-[#161C28] border border-white/[0.06] flex items-center justify-center shrink-0">
                          {asset.kind === 'audio' ? (
                            <FileAudio className="w-4 h-4 text-amber-400" />
                          ) : (
                            <Film className="w-4 h-4 text-amber-400" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-white truncate">
                            {asset.title}
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                            {asset.kind === 'audio' ? 'Audio WAV' : 'Video'} ·{' '}
                            {formatTimecode(asset.duration)} ·{' '}
                            {(asset.blob.size / (1024 * 1024)).toFixed(2)} MB
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          downloadBlob(
                            asset.blob,
                            `${asset.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.${
                              asset.kind === 'audio'
                                ? 'wav'
                                : asset.mimeType.includes('mp4')
                                  ? 'mp4'
                                  : 'webm'
                            }`
                          )
                        }
                        aria-label="Unduh aset"
                        className="p-2 text-slate-400 hover:text-white transition-colors"
                      >
                        <Download className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {asset.kind === 'audio' ? (
                        <button
                          type="button"
                          onClick={() => routeToAudioVideo(asset)}
                          className="px-2.5 py-1.5 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-xs font-medium rounded-md flex items-center gap-1 transition-colors"
                        >
                          Buka di Audio ke Video
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => routeToEnhancer(asset)}
                            className="px-2.5 py-1.5 bg-[#1B2230] hover:bg-[#242D40] text-slate-200 text-xs font-medium rounded-md flex items-center gap-1 transition-colors"
                          >
                            AI Enhancer
                            <ArrowRight className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => routeToSocial(asset)}
                            className="px-2.5 py-1.5 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-xs font-medium rounded-md flex items-center gap-1 transition-colors"
                          >
                            Media Sosial
                            <ArrowRight className="w-3 h-3" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
