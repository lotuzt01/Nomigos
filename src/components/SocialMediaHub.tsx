import React, {useEffect, useState} from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  Loader2,
  Share2,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  SavedSocialPreset,
  SocialPackageItem,
  SocialPlatformId,
  StudioMediaAsset,
} from '../types/studio';
import {STARTER_IMAGES, downloadBlob, formatTimecode} from '../utils/media';

interface SocialMediaHubProps {
  incomingVideo: StudioMediaAsset | null;
  videoAssets: StudioMediaAsset[];
}

interface PlatformMeta {
  id: SocialPlatformId;
  name: string;
  aspect: string;
  aspectClass: string;
  uploadUrl: string;
  uploadLabel: string;
  safeZoneHint: string;
}

const PLATFORMS: PlatformMeta[] = [
  {
    id: 'tiktok',
    name: 'TikTok',
    aspect: '9:16',
    aspectClass: 'aspect-[9/16] max-w-[270px]',
    uploadUrl: 'https://www.tiktok.com/tiktokstudio/upload',
    uploadLabel: 'Buka TikTok Studio',
    safeZoneHint: 'Sisakan 20% bawah & kanan untuk tombol interaksi TikTok',
  },
  {
    id: 'instagram',
    name: 'Instagram Reels',
    aspect: '9:16',
    aspectClass: 'aspect-[9/16] max-w-[270px]',
    uploadUrl: 'https://www.instagram.com/',
    uploadLabel: 'Buka Instagram',
    safeZoneHint: 'Hindari teks di 15% atas dan 22% bawah layar Reels',
  },
  {
    id: 'youtube_shorts',
    name: 'YouTube Shorts',
    aspect: '9:16',
    aspectClass: 'aspect-[9/16] max-w-[270px]',
    uploadUrl: 'https://studio.youtube.com/',
    uploadLabel: 'Buka YouTube Studio',
    safeZoneHint: 'Zona aman tengah menjaga judul tidak tertutup tombol Shorts',
  },
  {
    id: 'youtube',
    name: 'YouTube Video',
    aspect: '16:9',
    aspectClass: 'aspect-video w-full max-w-[460px]',
    uploadUrl: 'https://studio.youtube.com/',
    uploadLabel: 'Unggah di YouTube Studio',
    safeZoneHint: 'Format 16:9 Full HD optimal untuk tontonan desktop & TV',
  },
  {
    id: 'x',
    name: 'X (Twitter)',
    aspect: '16:9',
    aspectClass: 'aspect-video w-full max-w-[460px]',
    uploadUrl: 'https://x.com/compose/post',
    uploadLabel: 'Buat Post di X',
    safeZoneHint: 'Hook visual di 2 detik pertama meningkatkan retensi di feed X',
  },
  {
    id: 'linkedin',
    name: 'LinkedIn',
    aspect: '1:1',
    aspectClass: 'aspect-square max-w-[340px]',
    uploadUrl: 'https://www.linkedin.com/feed/',
    uploadLabel: 'Bagikan di LinkedIn',
    safeZoneHint: 'Rasio 1:1 atau 16:9 dengan subtitle jelas ideal untuk autoplay bisu',
  },
];

const STORAGE_KEY = 'suaraframe_social_history_v1';

export default function SocialMediaHub({
  incomingVideo,
  videoAssets,
}: SocialMediaHubProps) {
  const [selectedVideo, setSelectedVideo] = useState<StudioMediaAsset | null>(incomingVideo);
  const [selectedPlatforms, setSelectedPlatforms] = useState<SocialPlatformId[]>([
    'tiktok',
    'instagram',
    'youtube_shorts',
  ]);
  const [activePreviewPlatform, setActivePreviewPlatform] =
    useState<SocialPlatformId>('tiktok');
  const [showSafeZone, setShowSafeZone] = useState(true);

  const [topic, setTopic] = useState(
    'Video kreatif buatan SuaraFrame Studio: cara cepat mengubah naskah menjadi suara AI natural dan video sinematik gratis.'
  );
  const [audience, setAudience] = useState('Kreator konten, UMKM, dan podcaster Indonesia');
  const [language, setLanguage] = useState('Bahasa Indonesia');

  const [isGenerating, setIsGenerating] = useState(false);
  const [packages, setPackages] = useState<SocialPackageItem[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [savedHistory, setSavedHistory] = useState<SavedSocialPreset[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? (JSON.parse(raw) as SavedSocialPreset[]) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    if (!incomingVideo) return;
    setSelectedVideo(incomingVideo);
    if (incomingVideo.transcript) {
      setTopic(`${incomingVideo.title} — ${incomingVideo.transcript}`);
    } else {
      setTopic(incomingVideo.title);
    }
  }, [incomingVideo]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(savedHistory.slice(0, 12)));
    } catch {
      // Ignore storage quota issues
    }
  }, [savedHistory]);

  const togglePlatform = (id: SocialPlatformId) => {
    setSelectedPlatforms((prev) => {
      if (prev.includes(id)) {
        if (prev.length === 1) return prev;
        return prev.filter((p) => p !== id);
      }
      return [...prev, id];
    });
    setActivePreviewPlatform(id);
  };

  const handleUploadLocalVideo = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    const asset: StudioMediaAsset = {
      id: `local-${Date.now()}`,
      kind: 'video',
      title: file.name.replace(/\.[^.]+$/, ''),
      url,
      blob: file,
      mimeType: file.type || 'video/mp4',
      duration: 0,
      createdAt: Date.now(),
      sourceModule: 'social-hub',
    };
    setSelectedVideo(asset);
    setTopic(asset.title);
  };

  const handleGeneratePackages = async () => {
    if (!topic.trim()) {
      setErrorMsg('Isi deskripsi atau topik video terlebih dahulu.');
      return;
    }
    setErrorMsg(null);
    setIsGenerating(true);
    try {
      const thumbBase64 = selectedVideo?.thumbnailUrl?.includes(',')
        ? selectedVideo.thumbnailUrl.split(',')[1]
        : undefined;

      const platformNames = selectedPlatforms.map(
        (id) => PLATFORMS.find((p) => p.id === id)?.name || id
      );

      const res = await fetch('/api/social/package', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          topic: topic.trim(),
          platforms: platformNames,
          language,
          audience,
          thumbnailBase64: thumbBase64,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal membuat paket publikasi AI.');

      const list: SocialPackageItem[] = Array.isArray(data.packages) ? data.packages : [];
      setPackages(list);

      if (list.length > 0) {
        setSavedHistory((prev) => [
          {
            id: `soc-${Date.now()}`,
            topic: topic.trim().slice(0, 72),
            createdAt: Date.now(),
            packages: list,
          },
          ...prev,
        ]);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menghubungi layanan AI.');
    } finally {
      setIsGenerating(false);
    }
  };

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(key);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      setErrorMsg('Browser memblokir salin otomatis. Silakan salin teks secara manual.');
    }
  };

  const handleNativeShare = async (pkg?: SocialPackageItem) => {
    setShareFeedback(null);
    const shareText = pkg
      ? `${pkg.title}\n\n${pkg.caption}\n\n${pkg.hashtags.join(' ')}`
      : topic;

    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        const shareData: ShareData = {
          title: pkg?.title || selectedVideo?.title || 'SuaraFrame Studio Video',
          text: shareText,
        };

        if (selectedVideo && navigator.canShare) {
          const ext = selectedVideo.mimeType.includes('mp4') ? 'mp4' : 'webm';
          const file = new File(
            [selectedVideo.blob],
            `suaraframe-${activePreviewPlatform}.${ext}`,
            {type: selectedVideo.mimeType}
          );
          if (navigator.canShare({files: [file]})) {
            shareData.files = [file];
          }
        }

        await navigator.share(shareData);
        setShareFeedback('Berhasil membuka menu berbagi perangkat.');
        return;
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
      }
    }

    await copyText('fallback-share', shareText);
    setShareFeedback(
      'Caption & hashtag telah disalin ke clipboard. Unduh video lalu unggah di platform pilihan.'
    );
  };

  const currentMeta =
    PLATFORMS.find((p) => p.id === activePreviewPlatform) || PLATFORMS[0];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left Configuration & Safe-Zone Preview */}
      <div className="lg:col-span-5 space-y-5">
        <div className="bg-[#12161F] border border-white/[0.08] rounded-xl p-5 space-y-5">
          <div>
            <h1 className="text-lg font-semibold text-white">
              Integrasi & Publikasi Media Sosial
            </h1>
            <p className="text-xs text-slate-400 mt-1">
              Siapkan judul viral, hook 3 detik, caption, hashtag, dan pratinjau zona aman tiap platform
            </p>
          </div>

          {/* Video Selection */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-300">Video Siap Tayang</span>
              <label className="text-xs text-amber-400 hover:text-amber-300 cursor-pointer flex items-center gap-1">
                <Upload className="w-3 h-3" />
                Unggah Video
                <input
                  type="file"
                  accept="video/*"
                  onChange={handleUploadLocalVideo}
                  className="hidden"
                />
              </label>
            </div>

            {videoAssets.length > 0 && (
              <select
                value={selectedVideo?.id || ''}
                onChange={(e) => {
                  const found = videoAssets.find((v) => v.id === e.target.value);
                  if (found) {
                    setSelectedVideo(found);
                    if (found.transcript) setTopic(`${found.title} — ${found.transcript}`);
                    else setTopic(found.title);
                  }
                }}
                className="w-full bg-[#0B0E14] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-amber-500/70"
              >
                <option value="">Pilih video dari studio...</option>
                {videoAssets.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.title} ({formatTimecode(v.duration)})
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Live Platform Safe-Zone Frame */}
          <div className="bg-[#07090D] border border-white/[0.06] rounded-lg p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs text-slate-300 font-medium">
                Pratinjau {currentMeta.name}{' '}
                <span className="text-slate-500 font-mono">· {currentMeta.aspect}</span>
              </div>
              <button
                type="button"
                onClick={() => setShowSafeZone((v) => !v)}
                className={`px-2.5 py-1 text-[11px] rounded border transition-colors flex items-center gap-1 ${
                  showSafeZone
                    ? 'bg-amber-500/15 border-amber-500/50 text-amber-300'
                    : 'bg-[#12161F] border-white/[0.08] text-slate-400'
                }`}
              >
                <Eye className="w-3 h-3" />
                Zona Aman
              </button>
            </div>

            <div className="flex justify-center">
              <div
                className={`relative w-full ${currentMeta.aspectClass} bg-black rounded-lg overflow-hidden border border-white/10`}
              >
                {selectedVideo ? (
                  <video
                    src={selectedVideo.url}
                    controls
                    playsInline
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <img
                    src={
                      currentMeta.aspect === '9:16'
                        ? STARTER_IMAGES[2].url
                        : currentMeta.aspect === '1:1'
                          ? STARTER_IMAGES[3].url
                          : STARTER_IMAGES[1].url
                    }
                    alt="Pratinjau bingkai rasio platform"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover opacity-85"
                  />
                )}

                {showSafeZone && (
                  <div className="pointer-events-none absolute inset-0">
                    {currentMeta.aspect === '9:16' ? (
                      <>
                        <div className="absolute inset-x-0 top-0 h-[14%] bg-red-500/15 border-b border-dashed border-red-400/50" />
                        <div className="absolute right-0 top-[44%] bottom-[22%] w-[18%] bg-red-500/15 border-l border-dashed border-red-400/50" />
                        <div className="absolute inset-x-0 bottom-0 h-[22%] bg-red-500/15 border-t border-dashed border-red-400/50" />
                      </>
                    ) : (
                      <div className="absolute inset-4 border border-dashed border-amber-400/50 rounded" />
                    )}
                  </div>
                )}
              </div>
            </div>

            <p className="text-[11px] text-slate-500 text-center">{currentMeta.safeZoneHint}</p>

            {/* Quick Export & Native Share */}
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              {selectedVideo && (
                <button
                  type="button"
                  onClick={() =>
                    downloadBlob(
                      selectedVideo.blob,
                      `suaraframe-${activePreviewPlatform}.${selectedVideo.mimeType.includes('mp4') ? 'mp4' : 'webm'}`
                    )
                  }
                  className="px-3.5 py-2 bg-[#1B2230] hover:bg-[#242D40] border border-white/[0.08] text-white text-xs font-medium rounded-lg flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  Unduh Video
                </button>
              )}
              <button
                type="button"
                onClick={() => handleNativeShare(packages[0])}
                className="px-3.5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold rounded-lg flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Share2 className="w-3.5 h-3.5" />
                Bagikan Langsung
              </button>
              <a
                href={currentMeta.uploadUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3.5 py-2 bg-[#1B2230] hover:bg-[#242D40] border border-white/[0.08] text-slate-200 text-xs font-medium rounded-lg flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                {currentMeta.uploadLabel}
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>

            {shareFeedback && (
              <p className="text-xs text-emerald-300 text-center">{shareFeedback}</p>
            )}
          </div>
        </div>
      </div>

      {/* Right AI Viral Copywriter & Multi-Platform Packages */}
      <div className="lg:col-span-7 space-y-5">
        <div className="bg-[#12161F] border border-white/[0.08] rounded-xl p-5 space-y-4">
          <div className="space-y-2">
            <span className="text-xs font-medium text-slate-300 block">
              Pilih Platform Tujuan
            </span>
            <div className="flex flex-wrap gap-1.5">
              {PLATFORMS.map((p) => {
                const active = selectedPlatforms.includes(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => togglePlatform(p.id)}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-amber-500/15 border-amber-500/60 text-amber-200'
                        : 'bg-[#0B0E14] border-white/[0.07] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {p.name} · {p.aspect}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <label htmlFor="social-topic" className="text-xs font-medium text-slate-300 block mb-1.5">
                Topik / Ringkasan Isi Video
              </label>
              <textarea
                id="social-topic"
                rows={3}
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="Ceritakan isi video Anda agar AI membuatkan hook, caption, dan hashtag terbaik..."
                className="w-full bg-[#0B0E14] border border-white/[0.08] rounded-lg p-3 text-xs leading-relaxed text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-500/70 resize-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="social-audience" className="text-xs font-medium text-slate-300 block mb-1.5">
                  Target Audiens
                </label>
                <input
                  id="social-audience"
                  type="text"
                  value={audience}
                  onChange={(e) => setAudience(e.target.value)}
                  className="w-full bg-[#0B0E14] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500/70"
                />
              </div>
              <div>
                <label htmlFor="social-lang" className="text-xs font-medium text-slate-300 block mb-1.5">
                  Bahasa Caption
                </label>
                <select
                  id="social-lang"
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  className="w-full bg-[#0B0E14] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500/70"
                >
                  <option value="Bahasa Indonesia">Bahasa Indonesia</option>
                  <option value="English">English</option>
                  <option value="Bahasa Indonesia & English (Bilingual)">
                    Bilingual (ID + EN)
                  </option>
                </select>
              </div>
            </div>

            <button
              type="button"
              onClick={handleGeneratePackages}
              disabled={isGenerating}
              className="w-full py-2.5 px-5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs rounded-lg transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Menyusun Paket Publikasi AI...
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  Buat Judul, Hook & Caption Siap Unggah
                </>
              )}
            </button>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-200">
              {errorMsg}
            </div>
          )}
        </div>

        {/* Generated Platform Packages */}
        {packages.length > 0 ? (
          <div className="space-y-4">
            {packages.map((pkg, idx) => {
              const copyKey = `pkg-${idx}`;
              const fullBundle = `${pkg.title}\n\n${pkg.caption}\n\n${pkg.cta}\n\n${pkg.hashtags.join(' ')}`;
              const matchedPlatform = PLATFORMS.find(
                (p) =>
                  p.name.toLowerCase() === pkg.platform.toLowerCase() ||
                  p.id === pkg.platform.toLowerCase()
              );

              return (
                <div
                  key={copyKey}
                  className="bg-[#12161F] border border-white/[0.08] rounded-xl p-5 space-y-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/[0.06]">
                    <div>
                      <h3 className="text-sm font-semibold text-white">{pkg.platform}</h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Waktu unggah optimal: {pkg.bestTime}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => copyText(copyKey, fullBundle)}
                        className="px-3 py-1.5 bg-[#0B0E14] hover:bg-[#1A202E] border border-white/[0.08] text-xs font-medium text-slate-200 rounded-lg flex items-center gap-1.5 transition-colors whitespace-nowrap"
                      >
                        {copiedId === copyKey ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                            Tersalin
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            Salin Semua
                          </>
                        )}
                      </button>
                      {matchedPlatform && (
                        <a
                          href={matchedPlatform.uploadUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3 py-1.5 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-xs font-medium rounded-lg flex items-center gap-1 transition-colors whitespace-nowrap"
                        >
                          Unggah
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  </div>

                  <div className="space-y-2.5 text-xs">
                    <div>
                      <span className="text-slate-500 block mb-0.5">Judul / Headline</span>
                      <p className="text-sm font-medium text-white">{pkg.title}</p>
                    </div>
                    <div>
                      <span className="text-slate-500 block mb-0.5">Hook 3 Detik Pertama</span>
                      <p className="text-amber-200/95">{pkg.hook3s}</p>
                    </div>
                    <div>
                      <span className="text-slate-500 block mb-0.5">Caption</span>
                      <p className="text-slate-300 whitespace-pre-line leading-relaxed">
                        {pkg.caption}
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-500 block mb-0.5">Call-to-Action</span>
                      <p className="text-slate-200">{pkg.cta}</p>
                    </div>
                    <div className="pt-1 text-slate-400 font-mono text-[11px] leading-relaxed">
                      {pkg.hashtags.join(' ')}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="bg-[#12161F] border border-dashed border-white/[0.08] rounded-xl p-8 text-center space-y-1.5">
            <p className="text-sm font-medium text-slate-300">
              Belum ada paket publikasi yang dibuat
            </p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Pilih platform tujuan dan klik tombol di atas untuk menghasilkan hook, caption, hashtag, dan jadwal tayang terbaik otomatis.
            </p>
          </div>
        )}

        {/* Saved Local History */}
        {savedHistory.length > 0 && (
          <div className="bg-[#12161F] border border-white/[0.08] rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white">Riwayat Paket Tersimpan</h2>
              <button
                type="button"
                onClick={() => setSavedHistory([])}
                className="text-xs text-slate-500 hover:text-red-400 transition-colors"
              >
                Bersihkan
              </button>
            </div>
            <div className="divide-y divide-white/[0.06]">
              {savedHistory.slice(0, 5).map((item) => (
                <div
                  key={item.id}
                  className="py-2.5 flex items-center justify-between gap-3 text-xs"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setTopic(item.topic);
                      setPackages(item.packages);
                    }}
                    className="text-left flex-1 min-w-0 hover:text-amber-300 transition-colors"
                  >
                    <div className="text-slate-200 font-medium truncate">{item.topic}</div>
                    <div className="text-slate-500 text-[11px]">
                      {item.packages.map((p) => p.platform).join(' · ')}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setSavedHistory((prev) => prev.filter((h) => h.id !== item.id))
                    }
                    aria-label="Hapus riwayat"
                    className="p-1.5 text-slate-500 hover:text-red-400 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
