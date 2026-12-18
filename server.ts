import 'dotenv/config';
import express, {type Request, type Response} from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import {fileURLToPath} from 'url';
import {GoogleGenAI} from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

// Shared standard Gemini client (free-tier gemini-4-hydrogen text & multimodal)
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {headers: {'User-Agent': 'aistudio-build'}},
});

// Dedicated v1beta audio client for TTS & transcription models
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {headers: {'User-Agent': 'aistudio-build'}},
});

let hydrogenCooldownUntil = 0;

function isTransientGeminiError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err);
  const status = (err as {status?: number})?.status;
  return (
    status === 503 ||
    status === 429 ||
    /503|429|UNAVAILABLE|RESOURCE_EXHAUSTED|high demand|overloaded|temporarily/i.test(raw)
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

type InteractionCreateParams = Parameters<typeof ai.interactions.create>[0];
type NonStreamingInteraction = Extract<
  Awaited<ReturnType<typeof ai.interactions.create>>,
  {output_text?: string}
>;

async function createTextInteraction(
  params: InteractionCreateParams
): Promise<NonStreamingInteraction> {
  const primaryModel = 'model' in params ? params.model : 'gemini-4-hydrogen';
  const useBackupFirst =
    primaryModel === 'gemini-4-hydrogen' && Date.now() < hydrogenCooldownUntil;

  const modelQueue =
    primaryModel === 'gemini-4-hydrogen'
      ? useBackupFirst
        ? ['gemini-3.5-flash-lite', 'gemini-4-hydrogen']
        : ['gemini-4-hydrogen', 'gemini-3.5-flash-lite']
      : [primaryModel];

  let lastErr: unknown;

  for (const modelName of modelQueue) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const nextParams = {
          ...params,
          model: modelName,
          stream: false,
        } as InteractionCreateParams;

        // Omit thinking_level when falling back to gemini-3.5-flash-lite (defaults to minimal)
        if (
          modelName === 'gemini-3.5-flash-lite' &&
          'generation_config' in nextParams &&
          nextParams.generation_config &&
          typeof nextParams.generation_config === 'object'
        ) {
          const restConfig = {...nextParams.generation_config};
          delete (restConfig as {thinking_level?: unknown}).thinking_level;
          (nextParams as {generation_config?: unknown}).generation_config = restConfig;
        }

        return (await ai.interactions.create(nextParams)) as NonStreamingInteraction;
      } catch (err) {
        lastErr = err;
        if (!isTransientGeminiError(err)) {
          throw err;
        }
        if (modelName === 'gemini-4-hydrogen') {
          hydrogenCooldownUntil = Date.now() + 120_000;
          break; // Immediately fail over to backup model without extra delay
        }
        if (attempt === 0) {
          await sleep(1200);
        }
      }
    }
  }

  throw lastErr;
}

function formatGeminiError(err: unknown): {status: number; message: string} {
  const raw = err instanceof Error ? err.message : String(err);
  if (/API_KEY_INVALID|PERMISSION_DENIED|403/i.test(raw)) {
    return {
      status: 403,
      message:
        'API key Gemini belum aktif atau tidak memiliki izin. Silakan periksa Settings > Secrets.',
    };
  }
  if (/503|UNAVAILABLE|high demand|overloaded/i.test(raw)) {
    return {
      status: 503,
      message:
        'Server AI sedang mengalami lonjakan trafik sementara (503). Silakan coba lagi beberapa detik lagi.',
    };
  }
  if (/RESOURCE_EXHAUSTED|429/i.test(raw)) {
    return {
      status: 429,
      message:
        'Batas permintaan sementara tercapai. Tunggu beberapa detik lalu coba lagi.',
    };
  }
  if (/NOT_FOUND|404/i.test(raw)) {
    return {
      status: 404,
      message: `Model AI tidak ditemukan: ${raw}`,
    };
  }
  return {
    status: 500,
    message: raw || 'Terjadi kesalahan pada layanan AI.',
  };
}

function parseJsonSafe<T>(text: string | undefined, fallback: T): T {
  if (!text) return fallback;
  const cleaned = text
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/, '');
  return JSON.parse(cleaned) as T;
}

async function startServer() {
  const app = express();

  app.use(express.json({limit: '50mb'}));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({status: 'ok', hasKey: Boolean(process.env.GEMINI_API_KEY)});
  });

  // 1. Single-speaker Natural AI Text-to-Voice (gemini-3.8-flash-lite-tts)
  app.post('/api/tts/single', async (req: Request, res: Response) => {
    try {
      const {
        text,
        voice = 'Kore',
        language = 'id-ID',
        style = 'Natural, jelas, ekspresif dan profesional',
      } = req.body as {
        text?: string;
        voice?: string;
        language?: string;
        style?: string;
      };

      if (!text || !text.trim()) {
        res.status(400).json({error: 'Teks narasi tidak boleh kosong.'});
        return;
      }

      const interaction = await audioAi.interactions.create({
        model: 'gemini-3.8-flash-lite-tts',
        input: [
          {
            type: 'text',
            text: text.trim().slice(0, 4000),
            annotations: [
              {
                type: 'speech_metadata',
                style: style.trim() || 'Natural, jelas, dan ekspresif',
              },
            ],
          },
        ],
        response_format: {type: 'audio'},
        generation_config: {
          speech_config: [
            {
              language,
              voice,
            },
          ],
        },
        store: false,
      });

      const audio = interaction.output_audio;
      if (!audio?.data) {
        res.status(502).json({error: 'Model TTS tidak mengembalikan data audio.'});
        return;
      }

      res.json({
        audioBase64: audio.data,
        mimeType: audio.mime_type || 'audio/wav',
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({error: formatted.message});
    }
  });

  // 2. Multi-speaker Podcast / Dialogue TTS (gemini-3.8-flash-tts)
  app.post('/api/tts/dialogue', async (req: Request, res: Response) => {
    try {
      const {lines, speakers} = req.body as {
        lines?: Array<{speaker: string; text: string; style?: string}>;
        speakers?: Array<{speaker: string; voice: string}>;
      };

      if (!lines || lines.length === 0 || !speakers || speakers.length === 0) {
        res.status(400).json({error: 'Daftar dialog dan pembicara wajib diisi.'});
        return;
      }

      const inputBlocks = lines
        .filter((l) => l.text && l.text.trim())
        .slice(0, 20)
        .map((line) => ({
          type: 'text' as const,
          text: `${line.speaker}: ${line.text.trim()}`,
          annotations: [
            {
              type: 'speech_metadata' as const,
              speaker: line.speaker,
              style: line.style || 'Natural, ramah, percakapan mengalir',
            },
          ],
        }));

      if (inputBlocks.length === 0) {
        res.status(400).json({error: 'Minimal satu baris dialog harus berisi teks.'});
        return;
      }

      const interaction = await audioAi.interactions.create({
        model: 'gemini-3.8-flash-tts',
        input: inputBlocks,
        response_format: {type: 'audio'},
        generation_config: {
          speech_config: {
            speakers: speakers.map((s) => ({
              speaker: s.speaker,
              voice: s.voice,
            })),
          },
        },
        store: false,
      });

      const audio = interaction.output_audio;
      if (!audio?.data) {
        res.status(502).json({error: 'Model TTS dialog tidak mengembalikan audio.'});
        return;
      }

      res.json({
        audioBase64: audio.data,
        mimeType: audio.mime_type || 'audio/wav',
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({error: formatted.message});
    }
  });

  // 3. AI Script Writer for TTS & Audio-to-Video (gemini-4-hydrogen)
  app.post('/api/tts/script', async (req: Request, res: Response) => {
    try {
      const {
        topic,
        mode = 'single',
        language = 'Bahasa Indonesia',
        tone = 'Hangat & informatif',
        durationSec = 30,
      } = req.body as {
        topic?: string;
        mode?: 'single' | 'dialogue';
        language?: string;
        tone?: string;
        durationSec?: number;
      };

      if (!topic || !topic.trim()) {
        res.status(400).json({error: 'Topik naskah wajib diisi.'});
        return;
      }

      const prompt =
        mode === 'dialogue'
          ? `Buatkan naskah podcast/dialog 2 pembicara bernama "Raka" dan "Nadia" dalam ${language} tentang: "${topic}". Gaya bicara: ${tone}. Target durasi sekitar ${durationSec} detik (4-6 giliran bicara). Sertakan tanda ekspresi vokal alami secara wajar seperti <breath> atau <laugh> di tempat yang cocok.`
          : `Buatkan naskah voiceover narator tunggal yang sangat natural untuk dibacakan oleh AI dalam ${language} tentang: "${topic}". Gaya bicara: ${tone}. Target durasi sekitar ${durationSec} detik (sekitar ${Math.round(durationSec * 2.2)} kata). Tulis langsung kalimat yang siap dibaca tanpa label panggung.`;

      const interaction = await createTextInteraction({
        model: 'gemini-4-hydrogen',
        input: prompt,
        system_instruction:
          'Kamu adalah penulis naskah audio-visual profesional. Hasilkan kalimat yang mengalir alami saat diucapkan.',
        generation_config: {thinking_level: 'low'},
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              title: {type: 'string'},
              recommendedStyle: {type: 'string'},
              singleText: {type: 'string'},
              dialogueLines: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    speaker: {type: 'string'},
                    text: {type: 'string'},
                    style: {type: 'string'},
                  },
                  required: ['speaker', 'text', 'style'],
                },
              },
            },
            required: ['title', 'recommendedStyle', 'singleText', 'dialogueLines'],
          },
        },
        store: false,
      });

      const data = parseJsonSafe(interaction.output_text, {
        title: topic,
        recommendedStyle: tone,
        singleText: '',
        dialogueLines: [],
      });

      res.json(data);
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({error: formatted.message});
    }
  });

  // 4. Audio Transcription + Timed Subtitle Cues (gemini-3.5-transcribe + gemini-4-hydrogen)
  app.post('/api/audio/transcribe', async (req: Request, res: Response) => {
    try {
      const {audioBase64, mimeType = 'audio/wav', durationSec = 15} = req.body as {
        audioBase64?: string;
        mimeType?: string;
        durationSec?: number;
      };

      if (!audioBase64) {
        res.status(400).json({error: 'File audio tidak ditemukan.'});
        return;
      }

      const transcriptionInteraction = await audioAi.interactions.create({
        model: 'gemini-3.5-transcribe',
        input: [
          {
            type: 'audio',
            data: audioBase64,
            mime_type: mimeType,
          },
          {
            type: 'text',
            text: 'Transkripsikan audio ini secara akurat sesuai bahasa yang diucapkan.',
          },
        ],
        store: false,
      });

      const transcript = (transcriptionInteraction.output_text || '').trim();
      if (!transcript) {
        res.status(422).json({error: 'Tidak ada ucapan yang terdeteksi pada audio.'});
        return;
      }

      // Segment transcript into crisp subtitle cues + visual direction
      const cueInteraction = await createTextInteraction({
        model: 'gemini-4-hydrogen',
        input: `Pecah transkrip berikut menjadi potongan subtitle pendek (maksimal 8 kata per baris) yang terdistribusi merata sepanjang durasi audio ${durationSec.toFixed(1)} detik, dan sarankan judul singkat serta gaya visualizer yang cocok.\n\nTranskrip:\n"${transcript}"`,
        generation_config: {thinking_level: 'low'},
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              suggestedTitle: {type: 'string'},
              suggestedVisualizer: {
                type: 'string',
                enum: ['bars', 'wave', 'radial', 'kinetic'],
              },
              suggestedAccent: {type: 'string'},
              cues: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    start: {type: 'number'},
                    end: {type: 'number'},
                    text: {type: 'string'},
                  },
                  required: ['start', 'end', 'text'],
                },
              },
            },
            required: ['suggestedTitle', 'suggestedVisualizer', 'suggestedAccent', 'cues'],
          },
        },
        store: false,
      });

      const structured = parseJsonSafe(cueInteraction.output_text, {
        suggestedTitle: 'Audio Studio Clip',
        suggestedVisualizer: 'bars' as const,
        suggestedAccent: '#F59E0B',
        cues: [{start: 0, end: durationSec, text: transcript}],
      });

      res.json({
        transcript,
        ...structured,
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({error: formatted.message});
    }
  });

  // 5. Image-to-Video AI Motion & Animation Director (gemini-4-hydrogen multimodal)
  app.post('/api/director/image-to-video', async (req: Request, res: Response) => {
    try {
      const {prompt, sceneCount = 1, imageBase64, mimeType = 'image/jpeg'} = req.body as {
        prompt?: string;
        sceneCount?: number;
        imageBase64?: string;
        mimeType?: string;
      };

      if (!prompt || !prompt.trim()) {
        res.status(400).json({error: 'Prompt animasi wajib diisi.'});
        return;
      }

      const inputContent: Array<
        | {type: 'image'; mime_type: string; data: string}
        | {type: 'text'; text: string}
      > = [];

      if (imageBase64) {
        inputContent.push({
          type: 'image',
          mime_type: mimeType,
          data: imageBase64,
        });
      }

      inputContent.push({
        type: 'text',
        text: `Kamu adalah sutradara motion graphics dan animasi sinematik. Berdasarkan arahan pengguna: "${prompt}" untuk ${sceneCount} adegan gambar, buatkan koreografi animasi video yang dramatis dalam Bahasa Indonesia (kecuali jika prompt berbahasa Inggris). Berikan arahan per adegan: gerakan kamera, intensitas (0.3-1.0), efek atmosfer, color grade, transisi, durasi (3-7 detik), judul utama singkat, dan subjudul puitis.`,
      });

      const interaction = await createTextInteraction({
        model: 'gemini-4-hydrogen',
        input: inputContent,
        generation_config: {thinking_level: 'low'},
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              projectTitle: {type: 'string'},
              directorNote: {type: 'string'},
              scenes: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    motion: {
                      type: 'string',
                      enum: [
                        'zoom-in',
                        'zoom-out',
                        'pan-left',
                        'pan-right',
                        'tilt-up',
                        'drift',
                      ],
                    },
                    intensity: {type: 'number'},
                    duration: {type: 'number'},
                    atmosphere: {
                      type: 'string',
                      enum: ['none', 'golden-dust', 'soft-rain', 'film-grain', 'light-leak'],
                    },
                    colorGrade: {
                      type: 'string',
                      enum: ['natural', 'cinematic-warm', 'moody-teal', 'noir', 'vivid'],
                    },
                    transition: {
                      type: 'string',
                      enum: ['crossfade', 'slide', 'zoom-blur'],
                    },
                    headline: {type: 'string'},
                    subtext: {type: 'string'},
                  },
                  required: [
                    'motion',
                    'intensity',
                    'duration',
                    'atmosphere',
                    'colorGrade',
                    'transition',
                    'headline',
                    'subtext',
                  ],
                },
              },
            },
            required: ['projectTitle', 'directorNote', 'scenes'],
          },
        },
        store: false,
      });

      const directed = parseJsonSafe(interaction.output_text, {
        projectTitle: 'Klip Animasi Sinematik',
        directorNote: 'Koreografi kamera halus dengan pencahayaan hangat.',
        scenes: [],
      });

      res.json(directed);
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({error: formatted.message});
    }
  });

  // 6. AI Video Enhancer Multimodal Frame Analyzer (gemini-4-hydrogen)
  app.post('/api/enhance/analyze', async (req: Request, res: Response) => {
    try {
      const {frameBase64, mimeType = 'image/jpeg', goal = 'auto'} = req.body as {
        frameBase64?: string;
        mimeType?: string;
        goal?: string;
      };

      if (!frameBase64) {
        res.status(400).json({error: 'Frame video untuk dianalisis tidak ditemukan.'});
        return;
      }

      const interaction = await createTextInteraction({
        model: 'gemini-4-hydrogen',
        input: [
          {
            type: 'image',
            mime_type: mimeType,
            data: frameBase64,
          },
          {
            type: 'text',
            text: `Kamu adalah colorist dan insinyur restorasi video profesional. Analisis kualitas frame video ini (pencahayaan, kontras, ketajaman, noise, keseimbangan warna). Fokus target peningkatan: "${goal}". Berikan diagnosis singkat dalam Bahasa Indonesia dan kalibrasi parameter peningkatan video yang akurat dan alami (tidak berlebihan). Rentang nilai: exposure (-30 s/d 30), contrast (-25 s/d 40), saturation (-20 s/d 40), sharpen (0 s/d 100), denoise (0 s/d 60), warmth (-30 s/d 30), vignette (0 s/d 50), hdrBoost (0 s/d 50).`,
          },
        ],
        generation_config: {thinking_level: 'low'},
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              presetName: {type: 'string'},
              diagnosis: {type: 'string'},
              issuesDetected: {
                type: 'array',
                items: {type: 'string'},
              },
              params: {
                type: 'object',
                properties: {
                  exposure: {type: 'number'},
                  contrast: {type: 'number'},
                  saturation: {type: 'number'},
                  sharpen: {type: 'number'},
                  denoise: {type: 'number'},
                  warmth: {type: 'number'},
                  vignette: {type: 'number'},
                  hdrBoost: {type: 'number'},
                },
                required: [
                  'exposure',
                  'contrast',
                  'saturation',
                  'sharpen',
                  'denoise',
                  'warmth',
                  'vignette',
                  'hdrBoost',
                ],
              },
            },
            required: ['presetName', 'diagnosis', 'issuesDetected', 'params'],
          },
        },
        store: false,
      });

      const analysis = parseJsonSafe(interaction.output_text, {
        presetName: 'Kalibrasi Studio AI',
        diagnosis: 'Keseimbangan kontras dan ketajaman detail telah disesuaikan.',
        issuesDetected: ['Kontras datar', 'Detail halus perlu penajaman'],
        params: {
          exposure: 6,
          contrast: 16,
          saturation: 12,
          sharpen: 42,
          denoise: 15,
          warmth: 5,
          vignette: 12,
          hdrBoost: 20,
        },
      });

      res.json(analysis);
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({error: formatted.message});
    }
  });

  // 7. Social Media Package & Viral Copywriter (gemini-4-hydrogen)
  app.post('/api/social/package', async (req: Request, res: Response) => {
    try {
      const {
        topic,
        platforms = ['tiktok', 'instagram', 'youtube_shorts'],
        language = 'Bahasa Indonesia',
        audience = 'Umum & kreator digital',
        thumbnailBase64,
      } = req.body as {
        topic?: string;
        platforms?: string[];
        language?: string;
        audience?: string;
        thumbnailBase64?: string;
      };

      if (!topic || !topic.trim()) {
        res.status(400).json({error: 'Deskripsi konten video wajib diisi.'});
        return;
      }

      const inputContent: Array<
        | {type: 'image'; mime_type: string; data: string}
        | {type: 'text'; text: string}
      > = [];

      if (thumbnailBase64) {
        inputContent.push({
          type: 'image',
          mime_type: 'image/jpeg',
          data: thumbnailBase64,
        });
      }

      inputContent.push({
        type: 'text',
        text: `Buatkan paket publikasi media sosial siap unggah dalam ${language} untuk video dengan topik/naskah: "${topic}". Target audiens: ${audience}. Platform yang diminta: ${platforms.join(', ')}. Untuk setiap platform, buatkan judul/headline yang kuat, hook 3 detik pertama, caption siap salin yang natural, 6-8 hashtag relevan, call-to-action, dan rekomendasi jam unggah terbaik WIB.`,
      });

      const interaction = await createTextInteraction({
        model: 'gemini-4-hydrogen',
        input: inputContent,
        generation_config: {thinking_level: 'low'},
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              packages: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    platform: {type: 'string'},
                    title: {type: 'string'},
                    hook3s: {type: 'string'},
                    caption: {type: 'string'},
                    hashtags: {
                      type: 'array',
                      items: {type: 'string'},
                    },
                    cta: {type: 'string'},
                    bestTime: {type: 'string'},
                  },
                  required: [
                    'platform',
                    'title',
                    'hook3s',
                    'caption',
                    'hashtags',
                    'cta',
                    'bestTime',
                  ],
                },
              },
            },
            required: ['packages'],
          },
        },
        store: false,
      });

      const result = parseJsonSafe(interaction.output_text, {packages: []});
      res.json(result);
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({error: formatted.message});
    }
  });

  // 8. AI Idea & Title Brainstormer (gemini-4-hydrogen)
  app.post('/api/storyboard/ideas', async (req: Request, res: Response) => {
    try {
      const {
        niche,
        format = 'Video Pendek Vertikal (30-60 detik)',
        visualStyle = 'Sinematik Realistis 35mm',
        language = 'Bahasa Indonesia',
      } = req.body as {
        niche?: string;
        format?: string;
        visualStyle?: string;
        language?: string;
      };

      if (!niche || !niche.trim()) {
        res.status(400).json({error: 'Masukkan topik, niche, atau kata kunci terlebih dahulu.'});
        return;
      }

      const interaction = await createTextInteraction({
        model: 'gemini-4-hydrogen',
        input: `Buatkan 5 ide konten video yang segar, kuat, dan layak tayang berdasarkan topik/niche: "${niche.trim()}". Format: ${format}. Gaya visual: ${visualStyle}. Bahasa keluaran: ${language}. Untuk setiap ide, berikan judul yang menarik, premis singkat, hook 3 detik pertama, sudut penceritaan, dan estimasi durasi.`,
        system_instruction:
          'Kamu adalah creative director & penulis naskah video profesional. Berikan ide orisinal, konkret, dan langsung dapat diproduksi.',
        generation_config: {thinking_level: 'low'},
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              ideas: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    title: {type: 'string'},
                    premise: {type: 'string'},
                    hook3s: {type: 'string'},
                    angle: {type: 'string'},
                    estimatedDuration: {type: 'string'},
                  },
                  required: ['title', 'premise', 'hook3s', 'angle', 'estimatedDuration'],
                },
              },
            },
            required: ['ideas'],
          },
        },
        store: false,
      });

      const data = parseJsonSafe(interaction.output_text, {ideas: []});
      res.json(data);
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({error: formatted.message});
    }
  });

  // 9. AI Full Storyboard Script + Image Prompt per Scene (gemini-4-hydrogen)
  app.post('/api/storyboard/generate', async (req: Request, res: Response) => {
    try {
      const {
        title,
        concept,
        sceneCount = 5,
        visualStyle = 'Sinematik Realistis 35mm',
        aspectRatio = '9:16',
        language = 'Bahasa Indonesia',
      } = req.body as {
        title?: string;
        concept?: string;
        sceneCount?: number;
        visualStyle?: string;
        aspectRatio?: string;
        language?: string;
      };

      if ((!title || !title.trim()) && (!concept || !concept.trim())) {
        res.status(400).json({error: 'Judul atau konsep video wajib diisi.'});
        return;
      }

      const clampedScenes = Math.min(10, Math.max(3, Number(sceneCount) || 5));

      const interaction = await createTextInteraction({
        model: 'gemini-4-hydrogen',
        input: `Buatkan naskah storyboard video produksi lengkap sebanyak tepat ${clampedScenes} adegan (scene) untuk:
Judul: "${(title || '').trim() || 'Buat judul terbaik otomatis'}"
Konsep/Ide: "${(concept || title || '').trim()}"
Gaya Visual: ${visualStyle}
Rasio Layar: ${aspectRatio}
Bahasa Naskah: ${language}

Untuk setiap adegan sertakan:
1. sceneNumber (1..${clampedScenes})
2. sceneTitle (judul singkat adegan)
3. durationSec (durasi ideal dalam detik, 3-8)
4. narration (naskah voiceover natural yang siap dibacakan AI TTS dalam ${language})
5. visualAction (deskripsi visual & aksi di layar dalam ${language})
6. cameraShot (jenis shot, misal Close-up, Wide Establishing, Tracking Shot)
7. cameraMotion (pilih salah satu: zoom-in, zoom-out, pan-left, pan-right, tilt-up, drift)
8. moodLighting (pencahayaan & nuansa warna)
9. colorGrade (pilih salah satu: natural, cinematic-warm, moody-teal, noir, vivid)
10. imagePromptEN (prompt gambar berbahasa Inggris yang sangat detail dan siap pakai untuk generator gambar AI: jelaskan subjek konsisten, latar, komposisi, lensa, pencahayaan, tekstur, gaya "${visualStyle}", dan format ${aspectRatio})
11. imagePromptID (terjemahan/versi Bahasa Indonesia dari prompt gambar tersebut)

Sertakan juga recommendedVoiceStyle (arahan intonasi narator) dan fullNarration (gabungan naskah mengalir).`,
        system_instruction:
          'Kamu adalah sutradara storyboard dan prompt engineer visual kelas dunia. Pastikan konsistensi karakter, warna, dan gaya visual antar adegan.',
        generation_config: {thinking_level: 'low'},
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              title: {type: 'string'},
              logline: {type: 'string'},
              recommendedVoiceStyle: {type: 'string'},
              fullNarration: {type: 'string'},
              scenes: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    sceneNumber: {type: 'integer'},
                    sceneTitle: {type: 'string'},
                    durationSec: {type: 'number'},
                    narration: {type: 'string'},
                    visualAction: {type: 'string'},
                    cameraShot: {type: 'string'},
                    cameraMotion: {
                      type: 'string',
                      enum: ['zoom-in', 'zoom-out', 'pan-left', 'pan-right', 'tilt-up', 'drift'],
                    },
                    moodLighting: {type: 'string'},
                    colorGrade: {
                      type: 'string',
                      enum: ['natural', 'cinematic-warm', 'moody-teal', 'noir', 'vivid'],
                    },
                    imagePromptEN: {type: 'string'},
                    imagePromptID: {type: 'string'},
                  },
                  required: [
                    'sceneNumber',
                    'sceneTitle',
                    'durationSec',
                    'narration',
                    'visualAction',
                    'cameraShot',
                    'cameraMotion',
                    'moodLighting',
                    'colorGrade',
                    'imagePromptEN',
                    'imagePromptID',
                  ],
                },
              },
            },
            required: ['title', 'logline', 'recommendedVoiceStyle', 'fullNarration', 'scenes'],
          },
        },
        store: false,
      });

      const storyboard = parseJsonSafe(interaction.output_text, {
        title: title || 'Storyboard Studio',
        logline: concept || '',
        recommendedVoiceStyle: 'Natural, hangat, dan ekspresif',
        fullNarration: '',
        scenes: [],
      });

      res.json(storyboard);
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({error: formatted.message});
    }
  });

  // 10. Per-Scene Image Prompt Refiner (gemini-4-hydrogen)
  app.post('/api/storyboard/refine-prompt', async (req: Request, res: Response) => {
    try {
      const {
        sceneTitle,
        narration,
        visualAction,
        visualStyle = 'Sinematik Realistis 35mm',
        aspectRatio = '9:16',
        instruction = 'Tingkatkan detail sinematik, pencahayaan, dan komposisi kamera',
      } = req.body as {
        sceneTitle?: string;
        narration?: string;
        visualAction?: string;
        visualStyle?: string;
        aspectRatio?: string;
        instruction?: string;
      };

      const interaction = await createTextInteraction({
        model: 'gemini-4-hydrogen',
        input: `Sempurnakan image prompt untuk adegan storyboard berikut:
Judul Adegan: ${sceneTitle || '-'}
Narasi: ${narration || '-'}
Visual: ${visualAction || '-'}
Gaya Visual: ${visualStyle}
Rasio: ${aspectRatio}
Arahan Tambahan: ${instruction}

Hasilkan imagePromptEN (bahasa Inggris ultra-detail siap pakai untuk AI image generator) dan imagePromptID (versi Bahasa Indonesia), serta rekomendasi cameraShot dan moodLighting.`,
        generation_config: {thinking_level: 'low'},
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              imagePromptEN: {type: 'string'},
              imagePromptID: {type: 'string'},
              cameraShot: {type: 'string'},
              moodLighting: {type: 'string'},
            },
            required: ['imagePromptEN', 'imagePromptID', 'cameraShot', 'moodLighting'],
          },
        },
        store: false,
      });

      const refined = parseJsonSafe(interaction.output_text, {
        imagePromptEN: '',
        imagePromptID: '',
        cameraShot: '',
        moodLighting: '',
      });

      res.json(refined);
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({error: formatted.message});
    }
  });

  const httpServer = http.createServer(app);

  // Mount Vite middleware in development or static dist in production
  if (process.env.NODE_ENV !== 'production') {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: {
          server: httpServer,
        },
      },
      appType: 'spa',
    });
    app.use((req, res, next) => {
      if (req.method === 'GET' && (req.path === '/' || req.path.endsWith('.html'))) {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      }
      next();
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`SuaraFrame Studio server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
