import React, {useEffect, useRef, useState} from 'react';
import {
  ArrowRight,
  Download,
  Loader2,
  Mic,
  Pause,
  Play,
  Plus,
  Sparkles,
  Trash2,
  Users,
  Volume2,
} from 'lucide-react';
import type {DialogueLine, HandoffScriptPayload, StudioMediaAsset} from '../types/studio';
import {base64ToBlob, downloadBlob, formatTimecode, getAudioDuration} from '../utils/media';

interface TextToVoiceStudioProps {
  incomingScript?: HandoffScriptPayload | null;
  onAssetCreated: (asset: StudioMediaAsset) => void;
  onSendToAudioVideo: (asset: StudioMediaAsset) => void;
}

const VOICE_OPTIONS = [
  {id: 'Kore', name: 'Kore', role: 'Jernih & Profesional', gender: 'Wanita'},
  {id: 'Puck', name: 'Puck', role: 'Ceria & Dinamis', gender: 'Pria'},
  {id: 'Charon', name: 'Charon', role: 'Dalam & Sinematik', gender: 'Pria'},
  {id: 'Fenrir', name: 'Fenrir', role: 'Tegas & Dokumenter', gender: 'Pria'},
  {id: 'Zephyr', name: 'Zephyr', role: 'Hangat & Ramah', gender: 'Wanita'},
];

const LANGUAGES = [
  {code: 'id-ID', label: 'Bahasa Indonesia'},
  {code: 'en-US', label: 'English (US)'},
  {code: 'ms-MY', label: 'Bahasa Melayu'},
  {code: 'ja-JP', label: '日本語 (Jepang)'},
  {code: 'ko-KR', label: '한국어 (Korea)'},
];

const STYLE_PRESETS = [
  {label: 'Narator Dokumenter', value: 'Tenang, berwibawa, intonasi dokumenter sinematik'},
  {label: 'Host Podcast Santai', value: 'Hangat, akrab, ritme percakapan alami'},
  {label: 'Iklan Energik', value: 'Antusias, jernih, penuh energi promosi modern'},
  {label: 'Pembaca Berita', value: 'Artikulasi tajam, netral, profesional siaran berita'},
  {label: 'Storyteller Hangat', value: 'Lembut, ekspresif, penuh emosi seperti bercerita'},
];

const VOCAL_TAGS = ['<breath>', '<laugh>', '<gasp>', '|mhm|', '|yeah|'];

export default function TextToVoiceStudio({
  incomingScript,
  onAssetCreated,
  onSendToAudioVideo,
}: TextToVoiceStudioProps) {
  const [mode, setMode] = useState<'single' | 'dialogue'>('single');
  const [language, setLanguage] = useState('id-ID');
  const [voice, setVoice] = useState('Kore');
  const [style, setStyle] = useState(STYLE_PRESETS[0].value);
  const [text, setText] = useState(
    'Selamat datang di SuaraFrame Studio. Ubah setiap ide tulisan menjadi narasi suara AI yang alami, lalu sulap langsung menjadi video siap tayang untuk media sosial Anda.'
  );

  // Multi-speaker podcast state
  const [speaker1Name, setSpeaker1Name] = useState('Raka');
  const [speaker1Voice, setSpeaker1Voice] = useState('Puck');
  const [speaker2Name, setSpeaker2Name] = useState('Nadia');
  const [speaker2Voice, setSpeaker2Voice] = useState('Zephyr');
  const [dialogueLines, setDialogueLines] = useState<DialogueLine[]>([
    {
      id: 'd1',
      speaker: 'Raka',
      text: 'Halo semuanya! <breath> Hari ini kita bakal bahas gimana bikin konten audio jadi video keren cuma dalam hitungan menit.',
      style: 'Antusias, hangat, host podcast modern',
    },
    {
      id: 'd2',
      speaker: 'Nadia',
      text: 'Betul banget, |yeah| apalagi sekarang suara AI-nya terdengar sangat natural sampai susah dibedakan dari rekaman studio.',
      style: 'Ceria, ekspresif, co-host ramah',
    },
  ]);

  // AI Script Generator state
  const [scriptTopic, setScriptTopic] = useState('');
  const [isWritingScript, setIsWritingScript] = useState(false);

  // Generation & playback state
  const [isGenerating, setIsGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [generatedAsset, setGeneratedAsset] = useState<StudioMediaAsset | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const waveCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const peaksRef = useRef<number[]>([]);

  useEffect(() => {
    if (!incomingScript) return;
    setMode('single');
    setText(incomingScript.text);
    if (incomingScript.style) {
      setStyle(incomingScript.style);
    }
    setScriptTopic(incomingScript.title);
    setErrorMsg(null);
  }, [incomingScript]);

  // Draw static decoded waveform + live playhead
  const drawWaveform = (progressRatio: number) => {
    const canvas = waveCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const peaks = peaksRef.current.length > 0 ? peaksRef.current : Array.from({length: 90}, () => 0.15);
    const barGap = 3;
    const barWidth = Math.max(2, (w - barGap * peaks.length) / peaks.length);
    const midY = h / 2;

    peaks.forEach((amp, i) => {
      const ratio = i / peaks.length;
      const barH = Math.max(4, amp * (h * 0.82));
      const x = i * (barWidth + barGap);
      ctx.fillStyle = ratio <= progressRatio ? '#F59E0B' : 'rgba(148, 163, 184, 0.28)';
      ctx.beginPath();
      ctx.roundRect(x, midY - barH / 2, barWidth, barH, 2);
      ctx.fill();
    });
  };

  useEffect(() => {
    if (!generatedAsset) {
      peaksRef.current = [];
      drawWaveform(0);
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const buffer = await generatedAsset.blob.arrayBuffer();
        const AudioCtx = window.AudioContext || (window as unknown as {webkitAudioContext: typeof AudioContext}).webkitAudioContext;
        const ctx = new AudioCtx();
        const decoded = await ctx.decodeAudioData(buffer.slice(0));
        const raw = decoded.getChannelData(0);
        const samples = 96;
        const blockSize = Math.max(1, Math.floor(raw.length / samples));
        const peaks: number[] = [];
        for (let i = 0; i < samples; i++) {
          let max = 0;
          const start = i * blockSize;
          for (let j = 0; j < blockSize && start + j < raw.length; j += 4) {
            const val = Math.abs(raw[start + j]);
            if (val > max) max = val;
          }
          peaks.push(Math.min(1, Math.max(0.08, max * 1.35)));
        }
        await ctx.close();
        if (!cancelled) {
          peaksRef.current = peaks;
          drawWaveform(0);
        }
      } catch {
        if (!cancelled) {
          peaksRef.current = Array.from({length: 96}, (_, i) => 0.2 + Math.abs(Math.sin(i * 0.45)) * 0.55);
          drawWaveform(0);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [generatedAsset]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate]);

  const handleWriteScript = async () => {
    if (!scriptTopic.trim()) {
      setErrorMsg('Tulis topik singkat terlebih dahulu untuk dibuatkan naskah AI.');
      return;
    }
    setErrorMsg(null);
    setIsWritingScript(true);
    try {
      const langLabel = LANGUAGES.find((l) => l.code === language)?.label || 'Bahasa Indonesia';
      const res = await fetch('/api/tts/script', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          topic: scriptTopic.trim(),
          mode,
          language: langLabel,
          tone: style,
          durationSec: 25,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal membuat naskah AI.');

      if (mode === 'single' && data.singleText) {
        setText(data.singleText);
      } else if (mode === 'dialogue' && Array.isArray(data.dialogueLines) && data.dialogueLines.length > 0) {
        setDialogueLines(
          data.dialogueLines.map((line: {speaker: string; text: string; style: string}, idx: number) => ({
            id: `ai-${Date.now()}-${idx}`,
            speaker: idx % 2 === 0 ? speaker1Name : speaker2Name,
            text: line.text,
            style: line.style || 'Natural, ramah',
          }))
        );
      }
      if (data.recommendedStyle) {
        setStyle(data.recommendedStyle);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membuat naskah.');
    } finally {
      setIsWritingScript(false);
    }
  };

  const handleGenerateVoice = async () => {
    setErrorMsg(null);
    setIsGenerating(true);
    try {
      const endpoint = mode === 'single' ? '/api/tts/single' : '/api/tts/dialogue';
      const payload =
        mode === 'single'
          ? {text, voice, language, style}
          : {
              lines: dialogueLines.map((l) => ({
                speaker: l.speaker,
                text: l.text,
                style: l.style,
              })),
              speakers: [
                {speaker: speaker1Name, voice: speaker1Voice},
                {speaker: speaker2Name, voice: speaker2Voice},
              ],
            };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal menghasilkan suara AI.');

      const mimeType = data.mimeType || 'audio/wav';
      const blob = base64ToBlob(data.audioBase64, mimeType);
      const url = URL.createObjectURL(blob);
      const dur = await getAudioDuration(url);

      const fullTranscript =
        mode === 'single'
          ? text
          : dialogueLines.map((l) => `${l.speaker}: ${l.text}`).join(' ');

      const asset: StudioMediaAsset = {
        id: `tts-${Date.now()}`,
        kind: 'audio',
        title:
          mode === 'single'
            ? `Narasi AI (${voice})`
            : `Podcast ${speaker1Name} & ${speaker2Name}`,
        url,
        blob,
        mimeType,
        duration: dur,
        createdAt: Date.now(),
        sourceModule: 'text-to-voice',
        transcript: fullTranscript,
      };

      setGeneratedAsset(asset);
      setDuration(dur);
      setCurrentTime(0);
      setIsPlaying(false);
      onAssetCreated(asset);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menghasilkan audio.');
    } finally {
      setIsGenerating(false);
    }
  };

  const togglePlay = () => {
    const el = audioRef.current;
    if (!el || !generatedAsset) return;
    if (el.paused) {
      el.play();
      setIsPlaying(true);
    } else {
      el.pause();
      setIsPlaying(false);
    }
  };

  const handleWaveSeek = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const el = audioRef.current;
    const canvas = waveCanvasRef.current;
    if (!el || !canvas || !duration) return;
    const rect = canvas.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    el.currentTime = ratio * duration;
    setCurrentTime(el.currentTime);
    drawWaveform(ratio);
  };

  const updateDialogueLine = (id: string, patch: Partial<DialogueLine>) => {
    setDialogueLines((prev) => prev.map((l) => (l.id === id ? {...l, ...patch} : l)));
  };

  const addDialogueLine = () => {
    const nextSpeaker =
      dialogueLines.length % 2 === 0 ? speaker1Name : speaker2Name;
    setDialogueLines((prev) => [
      ...prev,
      {
        id: `d-${Date.now()}`,
        speaker: nextSpeaker,
        text: '',
        style: 'Natural, percakapan santai',
      },
    ]);
  };

  const removeDialogueLine = (id: string) => {
    if (dialogueLines.length <= 1) return;
    setDialogueLines((prev) => prev.filter((l) => l.id !== id));
  };

  const insertVocalTag = (lineId: string, tag: string) => {
    setDialogueLines((prev) =>
      prev.map((l) => (l.id === lineId ? {...l, text: `${l.text.trim()} ${tag} `} : l))
    );
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left Editor & Script Panel */}
      <div className="lg:col-span-7 space-y-6">
        <div className="bg-[#12161F] border border-white/[0.08] rounded-xl p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.06] pb-4">
            <div>
              <h1 className="text-xl font-semibold text-white tracking-tight">
                AI Text-to-Voice Natural
              </h1>
              <p className="text-sm text-slate-400 mt-1">
                Sintesis suara manusia yang ekspresif · Gratis tanpa batas kuota lokal
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-[#0B0E14] rounded-lg border border-white/[0.06]">
              <button
                type="button"
                onClick={() => setMode('single')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                  mode === 'single'
                    ? 'bg-amber-500 text-slate-950 font-semibold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Mic className="w-3.5 h-3.5" />
                Narator Tunggal
              </button>
              <button
                type="button"
                onClick={() => setMode('dialogue')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                  mode === 'dialogue'
                    ? 'bg-amber-500 text-slate-950 font-semibold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                Podcast 2 Pembicara
              </button>
            </div>
          </div>

          {/* AI Script Assistant Row */}
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              value={scriptTopic}
              onChange={(e) => setScriptTopic(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleWriteScript();
              }}
              placeholder="Bantu tulis naskah AI... misal: 3 rahasia tidur nyenyak untuk pekerja kreatif"
              className="flex-1 bg-[#0B0E14] border border-white/[0.08] rounded-lg px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-500/70"
            />
            <button
              type="button"
              onClick={handleWriteScript}
              disabled={isWritingScript}
              className="px-4 py-2.5 bg-[#1B2230] hover:bg-[#242D40] border border-white/[0.08] text-slate-100 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {isWritingScript ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5 text-amber-400" />
              )}
              Tulis Naskah AI
            </button>
          </div>

          {mode === 'single' ? (
            <div className="space-y-4">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label htmlFor="tts-single-input" className="text-xs font-medium text-slate-300">
                    Naskah Suara
                  </label>
                  <span className="text-xs font-mono tabular-nums text-slate-500">
                    {text.length} / 4000 karakter
                  </span>
                </div>
                <textarea
                  id="tts-single-input"
                  rows={6}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  maxLength={4000}
                  placeholder="Ketik atau tempel naskah yang ingin diubah menjadi suara natural..."
                  className="w-full bg-[#0B0E14] border border-white/[0.08] rounded-lg p-4 text-sm leading-relaxed text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-500/70 resize-y"
                />
              </div>

              <div>
                <label htmlFor="tts-style-input" className="block text-xs font-medium text-slate-300 mb-2">
                  Arahan Intonasi & Gaya Bicara
                </label>
                <div className="flex flex-wrap gap-1.5 mb-2.5">
                  {STYLE_PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => setStyle(preset.value)}
                      className={`px-2.5 py-1 text-xs rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                        style === preset.value
                          ? 'bg-amber-500/15 border-amber-500/50 text-amber-300'
                          : 'bg-[#0B0E14] border-white/[0.07] text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
                <input
                  id="tts-style-input"
                  type="text"
                  value={style}
                  onChange={(e) => setStyle(e.target.value)}
                  className="w-full bg-[#0B0E14] border border-white/[0.08] rounded-lg px-3.5 py-2 text-sm text-slate-200 focus:outline-none focus:border-amber-500/70"
                />
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Speaker Setup */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pb-4 border-b border-white/[0.06]">
                <div className="space-y-2">
                  <span className="text-xs font-medium text-slate-400">Pembicara 1</span>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={speaker1Name}
                      onChange={(e) => {
                        const oldName = speaker1Name;
                        const nextName = e.target.value;
                        setSpeaker1Name(nextName);
                        setDialogueLines((prev) =>
                          prev.map((l) => (l.speaker === oldName ? {...l, speaker: nextName} : l))
                        );
                      }}
                      className="w-28 bg-[#0B0E14] border border-white/[0.08] rounded-lg px-2.5 py-2 text-xs text-white focus:outline-none focus:border-amber-500/70"
                    />
                    <select
                      value={speaker1Voice}
                      onChange={(e) => setSpeaker1Voice(e.target.value)}
                      className="flex-1 bg-[#0B0E14] border border-white/[0.08] rounded-lg px-2.5 py-2 text-xs text-slate-200 focus:outline-none focus:border-amber-500/70"
                    >
                      {VOICE_OPTIONS.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.name} — {v.role}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="space-y-2">
                  <span className="text-xs font-medium text-slate-400">Pembicara 2</span>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={speaker2Name}
                      onChange={(e) => {
                        const oldName = speaker2Name;
                        const nextName = e.target.value;
                        setSpeaker2Name(nextName);
                        setDialogueLines((prev) =>
                          prev.map((l) => (l.speaker === oldName ? {...l, speaker: nextName} : l))
                        );
                      }}
                      className="w-28 bg-[#0B0E14] border border-white/[0.08] rounded-lg px-2.5 py-2 text-xs text-white focus:outline-none focus:border-amber-500/70"
                    />
                    <select
                      value={speaker2Voice}
                      onChange={(e) => setSpeaker2Voice(e.target.value)}
                      className="flex-1 bg-[#0B0E14] border border-white/[0.08] rounded-lg px-2.5 py-2 text-xs text-slate-200 focus:outline-none focus:border-amber-500/70"
                    >
                      {VOICE_OPTIONS.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.name} — {v.role}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* Dialogue Turns */}
              <div className="space-y-3 max-h-[380px] overflow-y-auto pr-1">
                {dialogueLines.map((line, index) => (
                  <div
                    key={line.id}
                    className="bg-[#0B0E14] border border-white/[0.07] rounded-lg p-3.5 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-mono text-slate-500 tabular-nums">
                          {String(index + 1).padStart(2, '0')}
                        </span>
                        <select
                          value={line.speaker}
                          onChange={(e) => updateDialogueLine(line.id, {speaker: e.target.value})}
                          className="bg-[#151B26] border border-white/[0.08] rounded px-2 py-1 text-xs font-medium text-amber-300 focus:outline-none"
                        >
                          <option value={speaker1Name}>{speaker1Name}</option>
                          <option value={speaker2Name}>{speaker2Name}</option>
                        </select>
                        <input
                          type="text"
                          value={line.style}
                          onChange={(e) => updateDialogueLine(line.id, {style: e.target.value})}
                          placeholder="Gaya bicara..."
                          className="hidden sm:block w-48 bg-transparent border-b border-white/[0.08] px-1.5 py-0.5 text-xs text-slate-400 focus:outline-none focus:border-amber-500/60"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => removeDialogueLine(line.id)}
                        disabled={dialogueLines.length <= 1}
                        aria-label="Hapus baris dialog"
                        className="p-1.5 text-slate-500 hover:text-red-400 disabled:opacity-30 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <textarea
                      rows={2}
                      value={line.text}
                      onChange={(e) => updateDialogueLine(line.id, {text: e.target.value})}
                      placeholder="Ketik dialog..."
                      className="w-full bg-transparent text-sm text-white placeholder:text-slate-600 focus:outline-none resize-none"
                    />
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <span className="text-[11px] text-slate-500 mr-1">Ekspresi vokal:</span>
                      {VOCAL_TAGS.map((tag) => (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => insertVocalTag(line.id, tag)}
                          className="px-2 py-0.5 text-[11px] font-mono bg-[#151B26] hover:bg-[#1E2738] text-slate-300 rounded border border-white/[0.06] transition-colors"
                        >
                          {tag}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={addDialogueLine}
                className="w-full py-2.5 border border-dashed border-white/[0.14] hover:border-amber-500/50 rounded-lg text-xs font-medium text-slate-300 hover:text-amber-300 transition-colors flex items-center justify-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                Tambah Giliran Dialog
              </button>
            </div>
          )}

          {errorMsg && (
            <div className="p-3.5 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-200">
              {errorMsg}
            </div>
          )}
        </div>
      </div>

      {/* Right Voice Selection & Audio Output Stage */}
      <div className="lg:col-span-5 space-y-6">
        <div className="bg-[#12161F] border border-white/[0.08] rounded-xl p-6 space-y-5">
          {mode === 'single' && (
            <>
              <div>
                <label htmlFor="tts-language" className="block text-xs font-medium text-slate-300 mb-2">
                  Bahasa Pengucapan
                </label>
                <select
                  id="tts-language"
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  className="w-full bg-[#0B0E14] border border-white/[0.08] rounded-lg px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-amber-500/70"
                >
                  {LANGUAGES.map((lang) => (
                    <option key={lang.code} value={lang.code}>
                      {lang.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <span className="block text-xs font-medium text-slate-300 mb-2">
                  Pilih Karakter Suara AI
                </span>
                <div className="space-y-1.5">
                  {VOICE_OPTIONS.map((v) => {
                    const active = voice === v.id;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => setVoice(v.id)}
                        className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg border text-left transition-colors ${
                          active
                            ? 'bg-amber-500/12 border-amber-500/60 text-white'
                            : 'bg-[#0B0E14] border-white/[0.06] text-slate-300 hover:border-white/[0.14]'
                        }`}
                      >
                        <div>
                          <div className="text-sm font-medium flex items-center gap-2">
                            <span>{v.name}</span>
                            <span className="text-xs text-slate-500 font-normal">· {v.gender}</span>
                          </div>
                          <div className="text-xs text-slate-400">{v.role}</div>
                        </div>
                        <Volume2
                          className={`w-4 h-4 ${active ? 'text-amber-400' : 'text-slate-600'}`}
                        />
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          <button
            type="button"
            onClick={handleGenerateVoice}
            disabled={isGenerating}
            className="w-full py-3 px-5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm rounded-lg transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
          >
            {isGenerating ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Menyintesis Suara Natural...
              </>
            ) : (
              <>
                <Volume2 className="w-4 h-4" />
                {mode === 'single' ? 'Ubah Teks Menjadi Suara' : 'Hasilkan Audio Podcast'}
              </>
            )}
          </button>
        </div>

        {/* Audio Result & Studio Pipeline Handoff */}
        <div className="bg-[#12161F] border border-white/[0.08] rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">Pratinjau & Ekspor Audio</h2>
            {generatedAsset && (
              <span className="text-xs font-mono tabular-nums text-slate-400">
                24 kHz WAV · {formatTimecode(duration)}
              </span>
            )}
          </div>

          {generatedAsset ? (
            <div className="space-y-4">
              <audio
                ref={audioRef}
                src={generatedAsset.url}
                onTimeUpdate={(e) => {
                  const t = e.currentTarget.currentTime;
                  setCurrentTime(t);
                  if (duration > 0) drawWaveform(t / duration);
                }}
                onEnded={() => {
                  setIsPlaying(false);
                  drawWaveform(1);
                }}
                className="hidden"
              />

              <div className="bg-[#0B0E14] border border-white/[0.06] rounded-lg p-3.5 space-y-3">
                <canvas
                  ref={waveCanvasRef}
                  width={440}
                  height={76}
                  onClick={handleWaveSeek}
                  className="w-full h-[76px] cursor-pointer block"
                />
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={togglePlay}
                      aria-label={isPlaying ? 'Jeda audio' : 'Putar audio'}
                      className="w-10 h-10 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 flex items-center justify-center transition-colors"
                    >
                      {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
                    </button>
                    <div className="text-xs font-mono tabular-nums text-slate-300">
                      {formatTimecode(currentTime)}{' '}
                      <span className="text-slate-500">/ {formatTimecode(duration)}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    {[0.9, 1, 1.15].map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setPlaybackRate(r)}
                        className={`px-2 py-1 text-xs font-mono rounded transition-colors ${
                          playbackRate === r
                            ? 'bg-white/10 text-amber-300'
                            : 'text-slate-500 hover:text-slate-300'
                        }`}
                      >
                        {r}x
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() =>
                    downloadBlob(
                      generatedAsset.blob,
                      `suaraframe-${mode}-${Date.now()}.wav`
                    )
                  }
                  className="py-2.5 px-4 bg-[#1B2230] hover:bg-[#242D40] border border-white/[0.08] text-white text-xs font-medium rounded-lg transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  Unduh WAV
                </button>
                <button
                  type="button"
                  onClick={() => onSendToAudioVideo(generatedAsset)}
                  className="py-2.5 px-4 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-xs font-semibold rounded-lg transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
                >
                  Jadikan Video
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ) : (
            <div className="py-10 px-4 text-center border border-dashed border-white/[0.08] rounded-lg space-y-2">
              <p className="text-sm font-medium text-slate-300">Belum ada audio yang dihasilkan</p>
              <p className="text-xs text-slate-500 max-w-xs mx-auto">
                Tulis naskah di sebelah kiri lalu klik tombol sintesis untuk mendengar hasil suara AI natural.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
