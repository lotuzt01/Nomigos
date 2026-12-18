import React, {useEffect, useMemo, useState} from 'react';
import {
  ArrowRight,
  Check,
  Clapperboard,
  Copy,
  Download,
  Lightbulb,
  Loader2,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  AspectRatioKey,
  CameraMotion,
  ColorGradePreset,
  HandoffScriptPayload,
  StoryboardIdea,
  StoryboardProject,
  StoryboardScene,
} from '../types/studio';
import {ASPECT_RATIOS, downloadBlob} from '../utils/media';

interface StoryboardStudioProps {
  onSendScriptToTTS: (payload: HandoffScriptPayload) => void;
  onSendStoryboardToVideo: (project: StoryboardProject) => void;
}

const FORMAT_OPTIONS = [
  'Video Pendek Vertikal (30-60 detik)',
  'YouTube Explainer (2-3 menit)',
  'Iklan Produk Komersial (15-30 detik)',
  'Dokumenter Mini Sinematik (1-2 menit)',
  'Cerita Motivasi / Storytelling',
];

const VISUAL_STYLES = [
  'Sinematik Realistis 35mm',
  'Animasi 3D Studio Hangat',
  'Ilustrasi Anime Sinematik',
  'Dokumenter Editorial Natural',
  'Minimalis Komersial Mewah',
  'Fantasi Epik Gelap',
];

const QUICK_NICHES = [
  'Bisnis kopi & UMKM lokal',
  'Fakta unik sejarah Nusantara',
  'Tips produktivitas pekerja kreatif',
  'Review produk & teknologi harian',
  'Cerita inspiratif pagi hari',
];

const STORAGE_KEY = 'suaraframe_storyboards_v1';

export default function StoryboardStudio({
  onSendScriptToTTS,
  onSendStoryboardToVideo,
}: StoryboardStudioProps) {
  // Step 1: Idea & Title Explorer
  const [niche, setNiche] = useState('Cerita inspiratif ritual kopi pagi di kota modern');
  const [format, setFormat] = useState(FORMAT_OPTIONS[0]);
  const [visualStyle, setVisualStyle] = useState(VISUAL_STYLES[0]);
  const [language, setLanguage] = useState('Bahasa Indonesia');
  const [ideas, setIdeas] = useState<StoryboardIdea[]>([]);
  const [isFindingIdeas, setIsFindingIdeas] = useState(false);

  // Step 2: Storyboard Generator inputs
  const [projectTitle, setProjectTitle] = useState('');
  const [projectConcept, setProjectConcept] = useState('');
  const [sceneCount, setSceneCount] = useState(5);
  const [aspectRatio, setAspectRatio] = useState<AspectRatioKey>('9:16');
  const [isGeneratingBoard, setIsGeneratingBoard] = useState(false);

  // Active Storyboard & Prompt UI state
  const [project, setProject] = useState<StoryboardProject | null>(null);
  const [promptLang, setPromptLang] = useState<'en' | 'id'>('en');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [refiningSceneId, setRefiningSceneId] = useState<string | null>(null);
  const [refineNoteByScene, setRefineNoteByScene] = useState<Record<string, string>>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Local history
  const [savedProjects, setSavedProjects] = useState<StoryboardProject[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? (JSON.parse(raw) as StoryboardProject[]) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(savedProjects.slice(0, 12)));
    } catch {
      // Ignore quota limits
    }
  }, [savedProjects]);

  const totalDurationSec = useMemo(
    () => (project ? project.scenes.reduce((sum, s) => sum + (Number(s.durationSec) || 4), 0) : 0),
    [project]
  );

  const handleFindIdeas = async () => {
    if (!niche.trim()) {
      setErrorMsg('Tuliskan topik atau kata kunci untuk mencari ide video.');
      return;
    }
    setErrorMsg(null);
    setIsFindingIdeas(true);
    try {
      const res = await fetch('/api/storyboard/ideas', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          niche: niche.trim(),
          format,
          visualStyle,
          language,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal mencari ide AI.');
      const list: StoryboardIdea[] = Array.isArray(data.ideas) ? data.ideas : [];
      setIdeas(list);
      if (list[0] && !projectTitle.trim()) {
        setProjectTitle(list[0].title);
        setProjectConcept(`${list[0].premise} Hook: ${list[0].hook3s}`);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menghubungi layanan AI.');
    } finally {
      setIsFindingIdeas(false);
    }
  };

  const handleGenerateStoryboard = async (overrideTitle?: string, overrideConcept?: string) => {
    const useTitle = (overrideTitle ?? projectTitle).trim();
    const useConcept = (overrideConcept ?? projectConcept).trim() || niche.trim();
    if (!useTitle && !useConcept) {
      setErrorMsg('Isi judul atau konsep cerita sebelum membuat storyboard.');
      return;
    }
    setErrorMsg(null);
    setIsGeneratingBoard(true);
    try {
      const res = await fetch('/api/storyboard/generate', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          title: useTitle,
          concept: useConcept,
          sceneCount,
          visualStyle,
          aspectRatio,
          language,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal menyusun storyboard AI.');

      const rawScenes = Array.isArray(data.scenes) ? data.scenes : [];
      const builtProject: StoryboardProject = {
        id: `sb-${Date.now()}`,
        title: data.title || useTitle || 'Storyboard Studio',
        logline: data.logline || useConcept,
        visualStyle,
        aspectRatio,
        recommendedVoiceStyle: data.recommendedVoiceStyle || 'Natural, jelas, ekspresif',
        fullNarration:
          data.fullNarration ||
          rawScenes.map((s: {narration?: string}) => s.narration || '').join(' '),
        createdAt: Date.now(),
        scenes: rawScenes.map(
          (
            sc: {
              sceneNumber?: number;
              sceneTitle?: string;
              durationSec?: number;
              narration?: string;
              visualAction?: string;
              cameraShot?: string;
              cameraMotion?: CameraMotion;
              moodLighting?: string;
              colorGrade?: ColorGradePreset;
              imagePromptEN?: string;
              imagePromptID?: string;
            },
            idx: number
          ) => ({
            id: `sc-${Date.now()}-${idx}`,
            sceneNumber: sc.sceneNumber || idx + 1,
            sceneTitle: sc.sceneTitle || `Adegan ${idx + 1}`,
            durationSec: Number(sc.durationSec) || 5,
            narration: sc.narration || '',
            visualAction: sc.visualAction || '',
            cameraShot: sc.cameraShot || 'Medium Shot',
            cameraMotion: sc.cameraMotion || 'zoom-in',
            moodLighting: sc.moodLighting || 'Cahaya natural hangat',
            colorGrade: sc.colorGrade || 'cinematic-warm',
            imagePromptEN: sc.imagePromptEN || '',
            imagePromptID: sc.imagePromptID || '',
          })
        ),
      };

      setProject(builtProject);
      setProjectTitle(builtProject.title);
      setSavedProjects((prev) => [builtProject, ...prev]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membuat storyboard.');
    } finally {
      setIsGeneratingBoard(false);
    }
  };

  const handleRefineScenePrompt = async (scene: StoryboardScene) => {
    if (!project) return;
    setErrorMsg(null);
    setRefiningSceneId(scene.id);
    try {
      const instruction =
        refineNoteByScene[scene.id]?.trim() ||
        'Perkaya detail komposisi, lensa, tekstur, dan pencahayaan sinematik';
      const res = await fetch('/api/storyboard/refine-prompt', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          sceneTitle: scene.sceneTitle,
          narration: scene.narration,
          visualAction: scene.visualAction,
          visualStyle: project.visualStyle,
          aspectRatio: project.aspectRatio,
          instruction,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal menyempurnakan image prompt.');

      updateScene(scene.id, {
        imagePromptEN: data.imagePromptEN || scene.imagePromptEN,
        imagePromptID: data.imagePromptID || scene.imagePromptID,
        cameraShot: data.cameraShot || scene.cameraShot,
        moodLighting: data.moodLighting || scene.moodLighting,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membuat ulang prompt gambar.');
    } finally {
      setRefiningSceneId(null);
    }
  };

  const updateScene = (sceneId: string, patch: Partial<StoryboardScene>) => {
    setProject((prev) => {
      if (!prev) return prev;
      const updated: StoryboardProject = {
        ...prev,
        scenes: prev.scenes.map((sc) => (sc.id === sceneId ? {...sc, ...patch} : sc)),
      };
      updated.fullNarration = updated.scenes
        .map((s) => s.narration.trim())
        .filter(Boolean)
        .join(' ');
      setSavedProjects((hist) => hist.map((h) => (h.id === updated.id ? updated : h)));
      return updated;
    });
  };

  const addEmptyScene = () => {
    setProject((prev) => {
      if (!prev) return prev;
      const nextNum = prev.scenes.length + 1;
      const nextScene: StoryboardScene = {
        id: `sc-${Date.now()}`,
        sceneNumber: nextNum,
        sceneTitle: `Adegan ${nextNum}`,
        durationSec: 5,
        narration: '',
        visualAction: 'Deskripsikan aksi visual di layar...',
        cameraShot: 'Medium Shot',
        cameraMotion: 'zoom-in',
        moodLighting: 'Natural',
        colorGrade: 'cinematic-warm',
        imagePromptEN: '',
        imagePromptID: '',
      };
      const updated = {...prev, scenes: [...prev.scenes, nextScene]};
      setSavedProjects((hist) => hist.map((h) => (h.id === updated.id ? updated : h)));
      return updated;
    });
  };

  const removeScene = (sceneId: string) => {
    setProject((prev) => {
      if (!prev || prev.scenes.length <= 1) return prev;
      const filtered = prev.scenes
        .filter((s) => s.id !== sceneId)
        .map((s, idx) => ({...s, sceneNumber: idx + 1}));
      const updated = {
        ...prev,
        scenes: filtered,
        fullNarration: filtered.map((s) => s.narration.trim()).filter(Boolean).join(' '),
      };
      setSavedProjects((hist) => hist.map((h) => (h.id === updated.id ? updated : h)));
      return updated;
    });
  };

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      setErrorMsg('Gagal menyalin otomatis. Silakan salin teks secara manual.');
    }
  };

  const copyAllImagePrompts = () => {
    if (!project) return;
    const bundle = project.scenes
      .map((s) => {
        const p = promptLang === 'en' ? s.imagePromptEN : s.imagePromptID;
        return `Scene ${String(s.sceneNumber).padStart(2, '0')} — ${s.sceneTitle} (${s.durationSec}s)\n${p}`;
      })
      .join('\n\n');
    copyText('all-prompts', bundle);
  };

  const exportStoryboardText = () => {
    if (!project) return;
    const lines = [
      `JUDUL: ${project.title}`,
      `LOGLINE: ${project.logline}`,
      `GAYA VISUAL: ${project.visualStyle} | RASIO: ${project.aspectRatio} | TOTAL DURASI: ~${totalDurationSec} detik`,
      `ARAHAN SUARA: ${project.recommendedVoiceStyle}`,
      '',
      '=== NASKAH NARASI LENGKAP ===',
      project.fullNarration,
      '',
      '=== STORYBOARD & IMAGE PROMPT PER ADEGAN ===',
      ...project.scenes.map(
        (s) =>
          `\n[${String(s.sceneNumber).padStart(2, '0')}] ${s.sceneTitle} (${s.durationSec} detik)\n` +
          `Narasi: ${s.narration}\n` +
          `Visual: ${s.visualAction}\n` +
          `Kamera: ${s.cameraShot} (${s.cameraMotion}) | Pencahayaan: ${s.moodLighting}\n` +
          `Image Prompt (EN): ${s.imagePromptEN}\n` +
          `Image Prompt (ID): ${s.imagePromptID}`
      ),
    ];
    const blob = new Blob([lines.join('\n')], {type: 'text/plain;charset=utf-8'});
    downloadBlob(
      blob,
      `storyboard-${project.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)}.txt`
    );
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left Column: Idea Brainstormer & Storyboard Builder */}
      <div className="lg:col-span-5 space-y-5">
        {/* Card 1: Cari Ide & Judul */}
        <div className="bg-[#12161F] border border-white/[0.08] rounded-xl p-5 space-y-4">
          <div>
            <h1 className="text-lg font-semibold text-white">
              Ide, Judul & Storyboard AI
            </h1>
            <p className="text-xs text-slate-400 mt-1">
              Temukan ide segar, susun naskah produksi per adegan, dan hasilkan image prompt siap pakai
            </p>
          </div>

          <div className="space-y-3">
            <div>
              <label htmlFor="sb-niche" className="text-xs font-medium text-slate-300 block mb-1.5">
                1. Topik, Niche, atau Kata Kunci
              </label>
              <input
                id="sb-niche"
                type="text"
                value={niche}
                onChange={(e) => setNiche(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleFindIdeas();
                }}
                placeholder="Misal: rahasia sukses kedai kopi lokal, fakta luar angkasa..."
                className="w-full bg-[#0B0E14] border border-white/[0.08] rounded-lg px-3.5 py-2.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-500/70"
              />
              <div className="flex flex-wrap gap-1.5 mt-2">
                {QUICK_NICHES.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => setNiche(q)}
                    className="px-2 py-1 text-[11px] bg-[#0B0E14] hover:bg-[#19202D] border border-white/[0.07] text-slate-400 hover:text-slate-200 rounded transition-colors"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="sb-format" className="text-[11px] text-slate-400 block mb-1">
                  Format Video
                </label>
                <select
                  id="sb-format"
                  value={format}
                  onChange={(e) => setFormat(e.target.value)}
                  className="w-full bg-[#0B0E14] border border-white/[0.08] rounded-lg px-2.5 py-2 text-xs text-slate-200 focus:outline-none focus:border-amber-500/70"
                >
                  {FORMAT_OPTIONS.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="sb-style" className="text-[11px] text-slate-400 block mb-1">
                  Gaya Visual & Image Prompt
                </label>
                <select
                  id="sb-style"
                  value={visualStyle}
                  onChange={(e) => setVisualStyle(e.target.value)}
                  className="w-full bg-[#0B0E14] border border-white/[0.08] rounded-lg px-2.5 py-2 text-xs text-slate-200 focus:outline-none focus:border-amber-500/70"
                >
                  {VISUAL_STYLES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <button
              type="button"
              onClick={handleFindIdeas}
              disabled={isFindingIdeas}
              className="w-full py-2.5 px-4 bg-[#1B2230] hover:bg-[#242D40] border border-white/[0.08] text-white text-xs font-medium rounded-lg transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {isFindingIdeas ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Mencari 5 Ide & Judul AI...
                </>
              ) : (
                <>
                  <Lightbulb className="w-3.5 h-3.5 text-amber-400" />
                  Cari Ide & Judul Otomatis AI
                </>
              )}
            </button>
          </div>

          {/* Generated Ideas List */}
          {ideas.length > 0 && (
            <div className="space-y-2.5 pt-3 border-t border-white/[0.06]">
              <div className="text-xs font-medium text-slate-300">
                Rekomendasi Ide & Judul ({ideas.length})
              </div>
              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {ideas.map((idea, idx) => {
                  const selected = projectTitle === idea.title;
                  return (
                    <div
                      key={`${idea.title}-${idx}`}
                      className={`p-3 rounded-lg border transition-colors space-y-1.5 ${
                        selected
                          ? 'bg-amber-500/10 border-amber-500/50'
                          : 'bg-[#0B0E14] border-white/[0.07] hover:border-white/[0.15]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setProjectTitle(idea.title);
                            setProjectConcept(`${idea.premise}\nHook: ${idea.hook3s}`);
                          }}
                          className="text-left flex-1"
                        >
                          <div className="text-xs font-semibold text-white leading-snug">
                            {String(idx + 1).padStart(2, '0')}. {idea.title}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {idea.angle} · {idea.estimatedDuration}
                          </div>
                        </button>
                        <button
                          type="button"
                          disabled={isGeneratingBoard}
                          onClick={() => {
                            const conceptStr = `${idea.premise} Hook: ${idea.hook3s}`;
                            setProjectTitle(idea.title);
                            setProjectConcept(conceptStr);
                            handleGenerateStoryboard(idea.title, conceptStr);
                          }}
                          className="px-2.5 py-1 bg-amber-500 hover:bg-amber-400 text-slate-950 text-[11px] font-semibold rounded transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
                        >
                          Buat Board
                        </button>
                      </div>
                      <p className="text-[11px] text-slate-300 leading-relaxed">{idea.premise}</p>
                      <p className="text-[11px] text-amber-300/90">Hook: “{idea.hook3s}”</p>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Card 2: Storyboard Generator Form */}
        <div className="bg-[#12161F] border border-white/[0.08] rounded-xl p-5 space-y-4">
          <div className="text-xs font-semibold text-white">
            2. Susun Naskah Storyboard & Image Prompt
          </div>

          <div className="space-y-3">
            <div>
              <label htmlFor="sb-title" className="text-[11px] text-slate-400 block mb-1">
                Judul Video
              </label>
              <input
                id="sb-title"
                type="text"
                value={projectTitle}
                onChange={(e) => setProjectTitle(e.target.value)}
                placeholder="Pilih dari ide di atas atau tulis judul Anda sendiri..."
                className="w-full bg-[#0B0E14] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-500/70"
              />
            </div>

            <div>
              <label htmlFor="sb-concept" className="text-[11px] text-slate-400 block mb-1">
                Premis / Arahan Cerita
              </label>
              <textarea
                id="sb-concept"
                rows={3}
                value={projectConcept}
                onChange={(e) => setProjectConcept(e.target.value)}
                placeholder="Ceritakan alur, pesan utama, atau suasana yang diinginkan..."
                className="w-full bg-[#0B0E14] border border-white/[0.08] rounded-lg p-3 text-xs leading-relaxed text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-500/70 resize-none"
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label htmlFor="sb-count" className="text-[11px] text-slate-400 block mb-1">
                  Jumlah Adegan
                </label>
                <select
                  id="sb-count"
                  value={sceneCount}
                  onChange={(e) => setSceneCount(Number(e.target.value))}
                  className="w-full bg-[#0B0E14] border border-white/[0.08] rounded-lg px-2.5 py-2 text-xs font-mono text-white focus:outline-none"
                >
                  {[4, 5, 6, 8, 10].map((n) => (
                    <option key={n} value={n}>
                      {n} Scene
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="sb-ratio" className="text-[11px] text-slate-400 block mb-1">
                  Rasio Layar
                </label>
                <select
                  id="sb-ratio"
                  value={aspectRatio}
                  onChange={(e) => setAspectRatio(e.target.value as AspectRatioKey)}
                  className="w-full bg-[#0B0E14] border border-white/[0.08] rounded-lg px-2.5 py-2 text-xs font-mono text-white focus:outline-none"
                >
                  {(Object.keys(ASPECT_RATIOS) as AspectRatioKey[]).map((k) => (
                    <option key={k} value={k}>
                      {k}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="sb-lang" className="text-[11px] text-slate-400 block mb-1">
                  Bahasa Naskah
                </label>
                <select
                  id="sb-lang"
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  className="w-full bg-[#0B0E14] border border-white/[0.08] rounded-lg px-2.5 py-2 text-xs text-white focus:outline-none"
                >
                  <option value="Bahasa Indonesia">Indonesia</option>
                  <option value="English">English</option>
                </select>
              </div>
            </div>

            <button
              type="button"
              onClick={() => handleGenerateStoryboard()}
              disabled={isGeneratingBoard}
              className="w-full py-2.5 px-5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs rounded-lg transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {isGeneratingBoard ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Menyusun Storyboard & Image Prompt...
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  Buat Storyboard & Prompt per Adegan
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

        {/* Saved Storyboards History */}
        {savedProjects.length > 0 && (
          <div className="bg-[#12161F] border border-white/[0.08] rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold text-white">Storyboard Tersimpan</h2>
              <button
                type="button"
                onClick={() => setSavedProjects([])}
                className="text-xs text-slate-500 hover:text-red-400 transition-colors"
              >
                Bersihkan
              </button>
            </div>
            <div className="divide-y divide-white/[0.06]">
              {savedProjects.slice(0, 6).map((item) => (
                <div
                  key={item.id}
                  className="py-2 flex items-center justify-between gap-2 text-xs"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setProject(item);
                      setProjectTitle(item.title);
                      setProjectConcept(item.logline);
                    }}
                    className="text-left flex-1 min-w-0 hover:text-amber-300 transition-colors"
                  >
                    <div className="text-slate-200 font-medium truncate">{item.title}</div>
                    <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                      {item.scenes.length} adegan · {item.aspectRatio} · {item.visualStyle}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setSavedProjects((prev) => prev.filter((p) => p.id !== item.id))
                    }
                    aria-label="Hapus storyboard"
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

      {/* Right Column: Interactive Storyboard Production Sheet & Scene Prompts */}
      <div className="lg:col-span-7 space-y-5">
        {project ? (
          <>
            {/* Storyboard Header & Pipeline Actions */}
            <div className="bg-[#12161F] border border-white/[0.08] rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/[0.06] pb-4">
                <div className="space-y-1">
                  <h2 className="text-base font-semibold text-white">{project.title}</h2>
                  <p className="text-xs text-slate-400 leading-relaxed">{project.logline}</p>
                  <div className="text-xs text-slate-500 pt-1 flex flex-wrap items-center gap-2 font-mono tabular-nums">
                    <span>{project.scenes.length} adegan</span>
                    <span aria-hidden="true">·</span>
                    <span>~{totalDurationSec} dtk</span>
                    <span aria-hidden="true">·</span>
                    <span>{project.aspectRatio}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-sans">{project.visualStyle}</span>
                  </div>
                </div>

                {/* Language toggle for image prompts */}
                <div className="flex items-center gap-1 p-1 bg-[#0B0E14] rounded-lg border border-white/[0.06] shrink-0">
                  <button
                    type="button"
                    onClick={() => setPromptLang('en')}
                    className={`px-2.5 py-1 text-xs font-medium rounded transition-colors ${
                      promptLang === 'en'
                        ? 'bg-amber-500 text-slate-950 font-semibold'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Prompt EN
                  </button>
                  <button
                    type="button"
                    onClick={() => setPromptLang('id')}
                    className={`px-2.5 py-1 text-xs font-medium rounded transition-colors ${
                      promptLang === 'id'
                        ? 'bg-amber-500 text-slate-950 font-semibold'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Prompt ID
                  </button>
                </div>
              </div>

              {/* Seamless Pipeline Handoffs */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onSendScriptToTTS({
                      id: `handoff-tts-${Date.now()}`,
                      title: project.title,
                      text: project.fullNarration,
                      style: project.recommendedVoiceStyle,
                    })
                  }
                  className="px-3.5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap"
                >
                  Kirim Naskah ke Teks ke Suara
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onSendStoryboardToVideo(project)}
                  className="px-3.5 py-2 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap"
                >
                  Kirim Adegan ke Gambar ke Video
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={copyAllImagePrompts}
                  className="px-3.5 py-2 bg-[#1B2230] hover:bg-[#242D40] border border-white/[0.08] text-slate-200 text-xs font-medium rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap"
                >
                  {copiedKey === 'all-prompts' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      Semua Prompt Tersalin
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      Salin Semua Prompt
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={exportStoryboardText}
                  className="px-3.5 py-2 bg-[#1B2230] hover:bg-[#242D40] border border-white/[0.08] text-slate-200 text-xs font-medium rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  Unduh Naskah (.txt)
                </button>
              </div>
            </div>

            {/* Scene-by-Scene Storyboard Cards */}
            <div className="space-y-4">
              {project.scenes.map((scene) => {
                const activePrompt =
                  promptLang === 'en' ? scene.imagePromptEN : scene.imagePromptID;
                const copyId = `prompt-${scene.id}-${promptLang}`;
                const isRefining = refiningSceneId === scene.id;

                return (
                  <div
                    key={scene.id}
                    className="bg-[#12161F] border border-white/[0.08] rounded-xl p-5 space-y-4"
                  >
                    {/* Scene Header */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/[0.06]">
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <span className="text-xs font-mono font-semibold text-amber-400 tabular-nums shrink-0">
                          Scene {String(scene.sceneNumber).padStart(2, '0')}
                        </span>
                        <input
                          type="text"
                          value={scene.sceneTitle}
                          onChange={(e) =>
                            updateScene(scene.id, {sceneTitle: e.target.value})
                          }
                          aria-label={`Judul adegan ${scene.sceneNumber}`}
                          className="flex-1 min-w-0 bg-transparent text-sm font-semibold text-white focus:outline-none focus:border-b focus:border-amber-500/60"
                        />
                      </div>

                      <div className="flex items-center gap-3 text-xs text-slate-400 shrink-0">
                        <span className="font-mono tabular-nums">{scene.durationSec} dtk</span>
                        <span aria-hidden="true">·</span>
                        <span>{scene.cameraShot}</span>
                        {project.scenes.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeScene(scene.id)}
                            aria-label="Hapus adegan"
                            className="p-1 text-slate-500 hover:text-red-400 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Narration & Visual Action */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label className="text-[11px] font-medium text-slate-400 block">
                          Naskah Narasi / Voiceover
                        </label>
                        <textarea
                          rows={3}
                          value={scene.narration}
                          onChange={(e) =>
                            updateScene(scene.id, {narration: e.target.value})
                          }
                          className="w-full bg-[#0B0E14] border border-white/[0.07] rounded-lg p-2.5 text-xs leading-relaxed text-white focus:outline-none focus:border-amber-500/60 resize-none"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[11px] font-medium text-slate-400 block">
                          Aksi Visual & Pencahayaan ({scene.moodLighting})
                        </label>
                        <textarea
                          rows={3}
                          value={scene.visualAction}
                          onChange={(e) =>
                            updateScene(scene.id, {visualAction: e.target.value})
                          }
                          className="w-full bg-[#0B0E14] border border-white/[0.07] rounded-lg p-2.5 text-xs leading-relaxed text-slate-300 focus:outline-none focus:border-amber-500/60 resize-none"
                        />
                      </div>
                    </div>

                    {/* Dedicated Image Prompt Block */}
                    <div className="bg-[#0B0E14] border border-white/[0.07] rounded-lg p-3.5 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-medium text-amber-300">
                          Image Prompt ({promptLang === 'en' ? 'English — Siap AI Generator' : 'Bahasa Indonesia'})
                        </span>
                        <button
                          type="button"
                          onClick={() => copyText(copyId, activePrompt)}
                          className="px-2.5 py-1 bg-[#161C28] hover:bg-[#1F2738] border border-white/[0.08] text-xs text-slate-200 rounded-md flex items-center gap-1.5 transition-colors whitespace-nowrap"
                        >
                          {copiedKey === copyId ? (
                            <>
                              <Check className="w-3 h-3 text-emerald-400" />
                              Tersalin
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" />
                              Salin Prompt
                            </>
                          )}
                        </button>
                      </div>

                      <textarea
                        rows={3}
                        value={activePrompt}
                        onChange={(e) =>
                          updateScene(
                            scene.id,
                            promptLang === 'en'
                              ? {imagePromptEN: e.target.value}
                              : {imagePromptID: e.target.value}
                          )
                        }
                        className="w-full bg-transparent text-xs font-mono leading-relaxed text-slate-200 focus:outline-none resize-y"
                      />

                      {/* Per-Scene AI Prompt Refiner */}
                      <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-white/[0.06]">
                        <input
                          type="text"
                          value={refineNoteByScene[scene.id] || ''}
                          onChange={(e) =>
                            setRefineNoteByScene((prev) => ({
                              ...prev,
                              [scene.id]: e.target.value,
                            }))
                          }
                          placeholder="Arahan ubah prompt... misal: ganti sudut bird-eye view saat hujan malam"
                          className="flex-1 bg-[#12161F] border border-white/[0.07] rounded-md px-2.5 py-1.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-500/60"
                        />
                        <button
                          type="button"
                          onClick={() => handleRefineScenePrompt(scene)}
                          disabled={isRefining}
                          className="px-3 py-1.5 bg-[#1B2230] hover:bg-[#242D40] border border-white/[0.08] text-xs font-medium text-slate-200 rounded-md flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
                        >
                          {isRefining ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <RefreshCw className="w-3 h-3 text-amber-400" />
                          )}
                          Sempurnakan Prompt
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}

              <button
                type="button"
                onClick={addEmptyScene}
                className="w-full py-3 border border-dashed border-white/[0.14] hover:border-amber-500/50 rounded-xl text-xs font-medium text-slate-300 hover:text-amber-300 transition-colors flex items-center justify-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                Tambah Adegan Baru
              </button>
            </div>
          </>
        ) : (
          <div className="bg-[#12161F] border border-dashed border-white/[0.1] rounded-xl p-10 text-center space-y-3 min-h-[420px] flex flex-col items-center justify-center">
            <div className="w-12 h-12 rounded-xl bg-[#0B0E14] border border-white/[0.08] flex items-center justify-center">
              <Clapperboard className="w-5 h-5 text-amber-400" />
            </div>
            <div className="space-y-1.5 max-w-md">
              <h2 className="text-base font-semibold text-white">
                Mulai dari Ide hingga Storyboard & Image Prompt
              </h2>
              <p className="text-xs text-slate-400 leading-relaxed">
                Masukkan topik di panel kiri untuk mendapatkan 5 rekomendasi judul dan hook, lalu buat naskah storyboard lengkap dengan image prompt detail di setiap adegan.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
