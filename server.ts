import 'dotenv/config';
import express, {type Request, type Response} from 'express';
import fs from 'fs';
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

function formatGeminiError(err: unknown): {status: number; message: string} {
  const raw = err instanceof Error ? err.message : String(err);
  if (/API_KEY_INVALID|PERMISSION_DENIED|403/i.test(raw)) {
    return {
      status: 403,
      message:
        'API key Gemini belum aktif atau tidak memiliki izin. Silakan periksa Settings > Secrets.',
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

      const interaction = await ai.interactions.create({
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
      const cueInteraction = await ai.interactions.create({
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

      const interaction = await ai.interactions.create({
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

      const interaction = await ai.interactions.create({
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

      const interaction = await ai.interactions.create({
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

  // Mount Vite middleware in development or static dist in production
  if (process.env.NODE_ENV !== 'production') {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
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

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SuaraFrame Studio server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
