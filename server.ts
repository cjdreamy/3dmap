import 'dotenv/config';
import express from 'express';
import { createServer as createHttpServer } from 'node:http';
import { closeSync, openSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocket, WebSocketServer } from 'ws';
import { GoogleGenAI, Type, type FunctionDeclaration } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const ESP32_WS_PORT = Number(process.env.ESP32_WS_PORT) || 8080;
const SERVER_LOCK_FILE = path.join(__dirname, '.shambatwin-server.lock');
const MODEL_NAME = 'gemini-4-hydrogen';

function acquireServerLock(): boolean {
  try {
    const fd = openSync(SERVER_LOCK_FILE, 'wx', 0o600);
    try {
      writeFileSync(fd, String(process.pid));
    } finally {
      closeSync(fd);
    }
    process.once('exit', () => {
      try {
        if (readFileSync(SERVER_LOCK_FILE, 'utf8').trim() === String(process.pid)) {
          unlinkSync(SERVER_LOCK_FILE);
        }
      } catch {
        // The lock may already have been removed during shutdown.
      }
    });
    return true;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;

    let existingPid = 0;
    try {
      existingPid = Number(readFileSync(SERVER_LOCK_FILE, 'utf8').trim());
      if (existingPid > 0) {
        process.kill(existingPid, 0);
        console.log(
          `ShambaTwin is already running (PID ${existingPid}) on http://localhost:${PORT} with the ESP32 relay on port ${ESP32_WS_PORT}. Stop that instance with Ctrl+C before starting another.`
        );
        return false;
      }
    } catch (checkErr) {
      if ((checkErr as NodeJS.ErrnoException).code !== 'ESRCH' && existingPid > 0) throw checkErr;
    }

    // Recover a stale lock left behind by a crashed process, then retry once.
    try {
      unlinkSync(SERVER_LOCK_FILE);
      return acquireServerLock();
    } catch (unlinkErr) {
      if ((unlinkErr as NodeJS.ErrnoException).code === 'ENOENT') return acquireServerLock();
      throw unlinkErr;
    }
  }
}

function extractErrorMessage(err: unknown, fallback: string): string {
  if (!(err instanceof Error)) return fallback;
  const raw = err.message.trim();
  if (raw.startsWith('{')) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed?.error?.message) return String(parsed.error.message);
    } catch {
      // fall through
    }
  }
  return raw || fallback;
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY is not configured in the server environment.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const copilotTools: FunctionDeclaration[] = [
  {
    name: 'set_valve_state',
    description:
      'Turn a farm zone drip-irrigation solenoid valve ON or OFF. Optionally specify an auto-shutoff duration in seconds (e.g. 10 seconds for a short irrigation pulse).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        zoneId: {
          type: Type.STRING,
          description: 'Target farm zone identifier: "zone_a", "zone_b", or "zone_c".',
        },
        active: {
          type: Type.BOOLEAN,
          description: 'True to open the drip irrigation valve, false to close it.',
        },
        durationSeconds: {
          type: Type.NUMBER,
          description: 'Optional auto-shutoff timer in seconds when turning the valve ON (3 to 60).',
        },
      },
      required: ['zoneId', 'active'],
    },
  },
  {
    name: 'set_weather_mode',
    description: 'Change the 3D farm simulation weather mode.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        mode: {
          type: Type.STRING,
          description: 'One of "sunny", "heatwave", or "rainstorm".',
        },
      },
      required: ['mode'],
    },
  },
  {
    name: 'simulate_drought',
    description:
      'Fast-forward soil moisture evaporation to simulate a multi-hour drought or dry spell (e.g. 24, 48, or 72 hours), automatically switching weather to heatwave.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        hours: {
          type: Type.NUMBER,
          description: 'Duration of the drought to simulate in hours (6 to 168).',
        },
      },
      required: ['hours'],
    },
  },
  {
    name: 'change_crop_type',
    description: 'Replant a specific zone with a different crop in the 3D digital twin.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        zoneId: {
          type: Type.STRING,
          description: 'Target zone: "zone_a", "zone_b", or "zone_c".',
        },
        cropType: {
          type: Type.STRING,
          description: 'New crop: "maize", "tomatoes", "kale_sukuma", or "coffee".',
        },
      },
      required: ['zoneId', 'cropType'],
    },
  },
  {
    name: 'focus_camera',
    description: 'Smoothly pan the 3D camera to inspect a specific zone or structure.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        preset: {
          type: Type.STRING,
          description: 'One of "overview", "zone_a", "zone_b", "zone_c", or "pump_house".',
        },
      },
      required: ['preset'],
    },
  },
];

async function createServer() {
  if (!acquireServerLock()) return;

  const app = express();
  const bridgeHttpServer = createHttpServer();
  const bridgeWss = new WebSocketServer({ server: bridgeHttpServer, maxPayload: 16 * 1024 });

  // Local LAN relay: forward validated JSON frames between browser clients and ESP32.
  bridgeWss.on('connection', (socket, request) => {
    console.log(`[esp32-bridge] client connected (${request.socket.remoteAddress ?? 'unknown'})`);
    socket.on('message', (data, isBinary) => {
      if (isBinary) return;
      const frame = data.toString();
      try {
        const parsed = JSON.parse(frame);
        if (!parsed || typeof parsed !== 'object' || typeof parsed.type !== 'string') return;
      } catch {
        console.warn('[esp32-bridge] ignored invalid JSON frame');
        return;
      }

      for (const peer of bridgeWss.clients) {
        if (peer !== socket && peer.readyState === WebSocket.OPEN) peer.send(frame);
      }
    });
    socket.on('close', () => console.log('[esp32-bridge] client disconnected'));
    socket.on('error', (err) => console.warn('[esp32-bridge] socket error:', err.message));
  });

  bridgeHttpServer.listen(ESP32_WS_PORT, '0.0.0.0', () => {
    console.log(`[esp32-bridge] WebSocket relay listening on ws://0.0.0.0:${ESP32_WS_PORT}`);
  });

  app.use(express.json({ limit: '16mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'shambatwin-3d' });
  });

  // 1. Photo-to-3D Farm Plot Reconstruction (Gemini Multimodal + Strict JSON Schema)
  app.post('/api/analyze-plot', async (req, res) => {
    try {
      const { imageBase64, mimeType } = req.body as {
        imageBase64?: string;
        mimeType?: string;
      };

      if (!imageBase64 || typeof imageBase64 !== 'string') {
        res.status(400).json({ error: 'Missing imageBase64 payload.' });
        return;
      }

      const safeMime =
        typeof mimeType === 'string' && /^image\/(jpeg|jpg|png|webp)$/i.test(mimeType)
          ? mimeType
          : 'image/jpeg';

      // Strip optional data URI prefix if present
      const cleanBase64 = imageBase64.includes(',')
        ? imageBase64.split(',')[1]
        : imageBase64;

      const ai = getGeminiClient();
      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: safeMime,
                data: cleanBase64,
              },
            },
            {
              text: [
                'Analyze this farm plot, garden bed, or terrain sketch for a 3D precision drip-irrigation digital twin (East African / Kenyan agronomy context).',
                'Extract the terrain slope, overall soil moisture condition, and divide the visible growing area into exactly 3 distinct zones: zone_a (left/upper), zone_b (center), and zone_c (right/lower).',
                'For each zone, classify the closest cropType ("maize", "tomatoes", "kale_sukuma", or "coffee"), estimate realistic moisturePercent (0-100) and healthScore (0-100) from visible foliage color/vigor and soil darkness, determine irrigationNeeded (true if moisturePercent < 45), and give a concise, practical aiRecommendation (under 20 words).',
                'Also provide a short 1-sentence plotSummary describing what you saw.',
              ].join(' '),
            },
          ],
        },
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              terrainSlope: {
                type: Type.STRING,
                enum: ['flat', 'gentle_slope', 'terraced', 'hillside'],
                description: 'Dominant slope classification of the farm plot.',
              },
              soilCondition: {
                type: Type.STRING,
                enum: ['dry_cracked', 'moderate', 'moist_dark'],
                description: 'Overall visible soil appearance and moisture condition.',
              },
              plotSummary: {
                type: Type.STRING,
                description: 'Concise 1-sentence summary of the analyzed farm plot.',
              },
              zones: {
                type: Type.ARRAY,
                description: 'Exactly 3 farm zones: zone_a, zone_b, zone_c.',
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: {
                      type: Type.STRING,
                      enum: ['zone_a', 'zone_b', 'zone_c'],
                    },
                    cropType: {
                      type: Type.STRING,
                      enum: ['maize', 'tomatoes', 'kale_sukuma', 'coffee'],
                    },
                    moisturePercent: {
                      type: Type.NUMBER,
                      description: 'Estimated soil moisture percentage from 0 to 100.',
                    },
                    healthScore: {
                      type: Type.NUMBER,
                      description: 'Estimated crop health score from 0 to 100.',
                    },
                    irrigationNeeded: {
                      type: Type.BOOLEAN,
                    },
                    aiRecommendation: {
                      type: Type.STRING,
                      description: 'Short actionable agronomy tip (max 20 words).',
                    },
                  },
                  required: [
                    'id',
                    'cropType',
                    'moisturePercent',
                    'healthScore',
                    'irrigationNeeded',
                    'aiRecommendation',
                  ],
                },
              },
            },
            required: ['terrainSlope', 'soilCondition', 'plotSummary', 'zones'],
          },
        },
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        res.status(502).json({ error: 'Gemini returned an empty analysis response.' });
        return;
      }

      const parsed = JSON.parse(rawText);
      const validSlopes = new Set(['flat', 'gentle_slope', 'terraced', 'hillside']);
      const validSoil = new Set(['dry_cracked', 'moderate', 'moist_dark']);
      const validCrops = new Set(['maize', 'tomatoes', 'kale_sukuma', 'coffee']);
      const zoneIds = ['zone_a', 'zone_b', 'zone_c'] as const;

      const normalizedZones = zoneIds.map((zid, idx) => {
        const src =
          (Array.isArray(parsed.zones)
            ? parsed.zones.find((z: { id?: string }) => z?.id === zid) ?? parsed.zones[idx]
            : null) || {};
        const moisture = Math.max(5, Math.min(100, Math.round(Number(src.moisturePercent) || 50)));
        const health = Math.max(10, Math.min(100, Math.round(Number(src.healthScore) || 65)));
        return {
          id: zid,
          cropType: validCrops.has(src.cropType) ? src.cropType : 'maize',
          moisturePercent: moisture,
          healthScore: health,
          irrigationNeeded:
            typeof src.irrigationNeeded === 'boolean' ? src.irrigationNeeded : moisture < 45,
          aiRecommendation:
            typeof src.aiRecommendation === 'string' && src.aiRecommendation.trim()
              ? src.aiRecommendation.trim()
              : 'Monitor topsoil moisture at dusk and schedule a brief drip pulse.',
        };
      });

      res.json({
        terrainSlope: validSlopes.has(parsed.terrainSlope) ? parsed.terrainSlope : 'gentle_slope',
        soilCondition: validSoil.has(parsed.soilCondition) ? parsed.soilCondition : 'moderate',
        plotSummary:
          typeof parsed.plotSummary === 'string' && parsed.plotSummary.trim()
            ? parsed.plotSummary.trim()
            : 'Reconstructed 3-zone smallholder farm layout from uploaded image.',
        zones: normalizedZones,
      });
    } catch (err: unknown) {
      const message = extractErrorMessage(err, 'Failed to analyze plot image.');
      console.error('[analyze-plot error]', err);
      res.status(500).json({ error: message });
    }
  });

  // 2. AI Agronomist Copilot & "What-If" Simulator (Gemini Function Calling)
  app.post('/api/copilot', async (req, res) => {
    try {
      const { message, farmState, history } = req.body as {
        message?: string;
        farmState?: Record<string, unknown>;
        history?: Array<{ role: 'user' | 'assistant'; text: string }>;
      };

      if (!message || typeof message !== 'string' || !message.trim()) {
        res.status(400).json({ error: 'Missing message.' });
        return;
      }

      const ai = getGeminiClient();

      const systemInstruction = [
        'You are the ShambaTwin 3D AI Agronomist Copilot assisting a Kenyan smallholder precision farmer.',
        'Current live 3D digital twin state is provided as JSON.',
        'Always trigger the appropriate simulation tool calls whenever the user asks to irrigate, stop watering, simulate a drought/dry spell, change weather, switch/replant a crop, or look at a zone.',
        'Keep replies concise (3–5 sentences max), practical, and grounded in quantitative Kenyan drip vs. flood irrigation savings:',
        '- Typical drip irrigation uses ~45–55% less water than furrow/flood irrigation.',
        '- Include explicit estimated water saved in Liters (L) and estimated pumping/water cost saved in Kenyan Shillings (KES, roughly 0.45 KES/L including solar pump depreciation or utility tariff).',
        '- Reference exact zone names (Zone A, Zone B, Zone C) and moisture percentages.',
        'Do not output raw JSON or code blocks in your text reply.',
      ].join('\n');

      const recentHistory = Array.isArray(history) ? history.slice(-6) : [];
      const contents: Array<{
        role: 'user' | 'model';
        parts: Array<Record<string, unknown>>;
      }> = recentHistory.map((h) => ({
        role: h.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: h.text }],
      }));

      contents.push({
        role: 'user',
        parts: [
          {
            text: `Live Farm State:\n${JSON.stringify(farmState ?? {})}\n\nFarmer question: ${message.trim()}`,
          },
        ],
      });

      const firstResponse = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: contents as never,
        config: {
          systemInstruction,
          tools: [{ functionDeclarations: copilotTools }],
        },
      });

      const executedActions: Array<{ name: string; args: Record<string, unknown> }> = [];
      const functionCalls = firstResponse.functionCalls ?? [];

      let finalReply = (firstResponse.text ?? '').trim();

      if (functionCalls.length > 0) {
        const validZoneIds = new Set(['zone_a', 'zone_b', 'zone_c']);
        const validModes = new Set(['sunny', 'heatwave', 'rainstorm']);
        const validCrops = new Set(['maize', 'tomatoes', 'kale_sukuma', 'coffee']);
        const validPresets = new Set(['overview', 'zone_a', 'zone_b', 'zone_c', 'pump_house']);

        const fnResponseParts: Array<Record<string, unknown>> = [];

        for (const call of functionCalls) {
          const args = (call.args ?? {}) as Record<string, unknown>;
          const name = call.name ?? '';

          if (name === 'set_valve_state' && validZoneIds.has(String(args.zoneId))) {
            const cleanArgs = {
              zoneId: String(args.zoneId),
              active: Boolean(args.active),
              ...(args.durationSeconds != null
                ? {
                    durationSeconds: Math.max(
                      3,
                      Math.min(60, Math.round(Number(args.durationSeconds) || 10))
                    ),
                  }
                : {}),
            };
            executedActions.push({ name, args: cleanArgs });
            fnResponseParts.push({
              functionResponse: {
                id: call.id,
                name,
                response: { status: 'executed', applied: cleanArgs },
              },
            });
          } else if (name === 'set_weather_mode' && validModes.has(String(args.mode))) {
            const cleanArgs = { mode: String(args.mode) };
            executedActions.push({ name, args: cleanArgs });
            fnResponseParts.push({
              functionResponse: {
                id: call.id,
                name,
                response: { status: 'executed', applied: cleanArgs },
              },
            });
          } else if (name === 'simulate_drought') {
            const hours = Math.max(6, Math.min(168, Math.round(Number(args.hours) || 48)));
            const cleanArgs = { hours };
            executedActions.push({ name, args: cleanArgs });
            // Estimate projected moisture drop for the follow-up explanation
            const drop = Math.min(48, Math.round(hours * 0.55));
            fnResponseParts.push({
              functionResponse: {
                id: call.id,
                name,
                response: {
                  status: 'executed',
                  hoursSimulated: hours,
                  estimatedMoistureDropPercent: drop,
                  weatherSwitchedTo: 'heatwave',
                },
              },
            });
          } else if (
            name === 'change_crop_type' &&
            validZoneIds.has(String(args.zoneId)) &&
            validCrops.has(String(args.cropType))
          ) {
            const cleanArgs = {
              zoneId: String(args.zoneId),
              cropType: String(args.cropType),
            };
            executedActions.push({ name, args: cleanArgs });
            fnResponseParts.push({
              functionResponse: {
                id: call.id,
                name,
                response: { status: 'executed', applied: cleanArgs },
              },
            });
          } else if (name === 'focus_camera' && validPresets.has(String(args.preset))) {
            const cleanArgs = { preset: String(args.preset) };
            executedActions.push({ name, args: cleanArgs });
            fnResponseParts.push({
              functionResponse: {
                id: call.id,
                name,
                response: { status: 'executed', applied: cleanArgs },
              },
            });
          }
        }

        const prevModelContent = firstResponse.candidates?.[0]?.content;
        if (!finalReply && prevModelContent && fnResponseParts.length > 0) {
          const secondResponse = await ai.models.generateContent({
            model: MODEL_NAME,
            contents: [
              ...contents,
              prevModelContent,
              { role: 'user', parts: fnResponseParts },
            ] as never,
            config: {
              systemInstruction,
              tools: [{ functionDeclarations: copilotTools }],
            },
          });
          finalReply = (secondResponse.text ?? '').trim();
        }
      }

      if (!finalReply) {
        finalReply =
          'Simulation updated. Continue monitoring zone moisture levels and prioritize any bed below 35% moisture with a short drip pulse.';
      }

      res.json({
        reply: finalReply,
        actions: executedActions,
      });
    } catch (err: unknown) {
      const message = extractErrorMessage(err, 'Failed to reach AI Agronomist Copilot.');
      console.error('[copilot error]', err);
      res.status(500).json({ error: message });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ShambaTwin 3D server listening on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
