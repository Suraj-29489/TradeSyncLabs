'use client';

export type LiveCallState = 'idle' | 'connecting' | 'connected' | 'listening' | 'speaking' | 'error';

export interface LiveCallCallbacks {
  onStateChange: (state: LiveCallState) => void;
  onError: (message: string) => void;
  onUsage?: (usage: { promptTokens: number; outputTokens: number; totalTokens: number }, model: string) => void;
}

function float32ToPcm16Base64(input: Float32Array, inputSampleRate: number, targetRate = 16000): string {
  let samples: Float32Array;
  if (inputSampleRate === targetRate) {
    samples = input;
  } else {
    const ratio = inputSampleRate / targetRate;
    const outLength = Math.max(1, Math.floor(input.length / ratio));
    samples = new Float32Array(outLength);
    for (let i = 0; i < outLength; i++) {
      const idx = Math.min(input.length - 1, Math.floor(i * ratio));
      samples[i] = input[idx];
    }
  }

  const buffer = new ArrayBuffer(samples.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }

  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64Pcm24ToAudioBuffer(ctx: AudioContext, base64: string, sampleRate = 24000): AudioBuffer {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const int16 = new Int16Array(bytes.buffer);
  const audioBuffer = ctx.createBuffer(1, int16.length, sampleRate);
  const channel = audioBuffer.getChannelData(0);
  for (let i = 0; i < int16.length; i++) {
    channel[i] = int16[i] / 0x8000;
  }
  return audioBuffer;
}

export class ParrotLiveClient {
  private ws: WebSocket | null = null;
  private inputCtx: AudioContext | null = null;
  private outputCtx: AudioContext | null = null;
  private mediaStream: MediaStream | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private processorNode: ScriptProcessorNode | null = null;
  private activePlaybackNodes: Set<AudioBufferSourceNode> = new Set();
  private nextPlayTime = 0;
  private isSpeaking = false;
  private micResumeAt = 0;
  private closed = false;
  private callbacks: LiveCallCallbacks;
  private activeModel = 'models/gemini-2.5-flash-native-audio-latest';

  constructor(callbacks: LiveCallCallbacks) {
    this.callbacks = callbacks;
  }

  async connect(systemInstruction: string): Promise<void> {
    this.closed = false;
    this.callbacks.onStateChange('connecting');

    // 1. Mint short-lived ephemeral token from our Next.js server route
    const tokenRes = await fetch('/api/ai/parrot-live-token', { method: 'POST' });
    const tokenData = await tokenRes.json().catch(() => null);
    if (!tokenRes.ok || !tokenData?.ok || !tokenData?.token) {
      throw new Error(tokenData?.error || 'Could not authorize live voice call.');
    }

    const token: string = tokenData.token;
    const model: string = tokenData.model || 'models/gemini-2.5-flash-native-audio-latest';
    this.activeModel = model;

    // 2. Request microphone access immediately (so permission errors fail fast)
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('Microphone access is not supported in this browser.');
    }
    this.mediaStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });

    // 3. Prepare output AudioContext (24kHz PCM playback from Gemini Live)
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) {
      throw new Error('Web Audio API is not supported in this browser.');
    }
    this.outputCtx = new AudioCtx({ sampleRate: 24000 });
    if (this.outputCtx.state === 'suspended') {
      await this.outputCtx.resume().catch(() => {});
    }
    this.nextPlayTime = this.outputCtx.currentTime;

    // 4. Open constrained bidirectional WebSocket using the ephemeral token
    const wsUrl = `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1alpha.GenerativeService.BidiGenerateContentConstrained?access_token=${encodeURIComponent(token)}`;
    const ws = new WebSocket(wsUrl);
    this.ws = ws;

    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error('Live voice connection timed out.'));
      }, 10000);

      ws.onopen = () => {
        clearTimeout(timeout);
        const setupMsg = {
          setup: {
            model,
            generationConfig: {
              responseModalities: ['AUDIO'],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: {
                    voiceName: 'Aoede',
                  },
                },
              },
            },
            realtimeInputConfig: {
              automaticActivityDetection: {
                disabled: false,
                startOfSpeechSensitivity: 'START_SENSITIVITY_HIGH',
                endOfSpeechSensitivity: 'END_SENSITIVITY_HIGH',
                silenceDurationMs: 550,
              },
              activityHandling: 'NO_INTERRUPTION',
            },
            systemInstruction: {
              parts: [{ text: systemInstruction }],
            },
          },
        };
        ws.send(JSON.stringify(setupMsg));
        this.callbacks.onStateChange('connected');
        resolve();
      };

      ws.onerror = () => {
        clearTimeout(timeout);
        reject(new Error('Failed to open live audio WebSocket.'));
      };

      ws.onmessage = (event) => {
        void this.handleServerMessage(event.data);
      };

      ws.onclose = () => {
        if (!this.closed) {
          this.disconnect();
        }
      };
    });

    // 5. Start continuous 16kHz PCM mic streaming
    this.startMicStream(AudioCtx);
    this.callbacks.onStateChange('listening');
  }

  private startMicStream(AudioCtx: typeof AudioContext) {
    if (!this.mediaStream || !this.ws) return;
    this.inputCtx = new AudioCtx();
    const inputRate = this.inputCtx.sampleRate;
    this.sourceNode = this.inputCtx.createMediaStreamSource(this.mediaStream);
    // Tighter 1024-sample buffer for lower latency continuous PCM streaming
    this.processorNode = this.inputCtx.createScriptProcessor(1024, 1, 1);

    this.processorNode.onaudioprocess = (event) => {
      if (this.closed || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;

      // Strict turn-taking (no barge-in): mute mic frames while Kiki speaks + 200ms echo guard
      if (this.isSpeaking || Date.now() < this.micResumeAt) {
        return;
      }

      const input = event.inputBuffer.getChannelData(0);
      const b64 = float32ToPcm16Base64(input, inputRate, 16000);
      this.ws.send(
        JSON.stringify({
          realtimeInput: {
            mediaChunks: [
              {
                mimeType: 'audio/pcm;rate=16000',
                data: b64,
              },
            ],
          },
        })
      );
    };

    this.sourceNode.connect(this.processorNode);
    this.processorNode.connect(this.inputCtx.destination);
  }

  private async handleServerMessage(rawData: unknown) {
    try {
      const text =
        typeof rawData === 'string'
          ? rawData
          : rawData instanceof Blob
            ? await rawData.text()
            : '';
      if (!text) return;

      const msg = JSON.parse(text);
      const um = msg?.usageMetadata || msg?.serverContent?.usageMetadata;
      if (um && this.callbacks.onUsage) {
        const promptTokens = Number(um.promptTokenCount) || 0;
        const outputTokens = Number(um.responseTokenCount ?? um.candidatesTokenCount) || 0;
        const totalTokens = Number(um.totalTokenCount) || promptTokens + outputTokens;
        if (totalTokens > 0 || promptTokens > 0 || outputTokens > 0) {
          this.callbacks.onUsage(
            { promptTokens, outputTokens, totalTokens },
            this.activeModel.replace(/^models\//, '')
          );
        }
      }
      const serverContent = msg?.serverContent;
      if (!serverContent) return;

      // Ignore server interruption events so Kiki always finishes her talk
      const parts = serverContent.modelTurn?.parts;
      if (Array.isArray(parts) && this.outputCtx) {
        for (const part of parts) {
          const inline = part?.inlineData;
          if (inline?.data && typeof inline.mimeType === 'string' && inline.mimeType.includes('audio/pcm')) {
            this.enqueuePcmChunk(inline.data);
          }
        }
      }

      if (serverContent.turnComplete) {
        if (this.activePlaybackNodes.size === 0) {
          this.isSpeaking = false;
          this.micResumeAt = Date.now() + 200;
          this.callbacks.onStateChange('listening');
        }
      }
    } catch (err) {
      console.error('[Parrot Live] Message parse error:', err);
    }
  }

  private enqueuePcmChunk(base64: string) {
    const ctx = this.outputCtx;
    if (!ctx || this.closed) return;

    const buffer = base64Pcm24ToAudioBuffer(ctx, base64, 24000);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);

    const now = ctx.currentTime;
    // Start the very first incoming chunk immediately with zero artificial buffering delay
    if (this.nextPlayTime < now) {
      this.nextPlayTime = now;
    }

    source.start(this.nextPlayTime);
    this.nextPlayTime += buffer.duration;
    this.activePlaybackNodes.add(source);
    if (!this.isSpeaking) {
      this.isSpeaking = true;
      this.callbacks.onStateChange('speaking');
    }

    source.onended = () => {
      this.activePlaybackNodes.delete(source);
      if (this.activePlaybackNodes.size === 0 && !this.closed) {
        this.isSpeaking = false;
        // 200ms buffer before resuming mic so speaker echo doesn't re-trigger Kiki
        this.micResumeAt = Date.now() + 200;
        this.callbacks.onStateChange('listening');
      }
    };
  }

  private stopPlaybackQueue() {
    for (const node of this.activePlaybackNodes) {
      try {
        node.stop();
        node.disconnect();
      } catch {}
    }
    this.activePlaybackNodes.clear();
    if (this.outputCtx) {
      this.nextPlayTime = this.outputCtx.currentTime;
    }
    this.isSpeaking = false;
  }

  disconnect(): void {
    this.closed = true;
    this.stopPlaybackQueue();

    if (this.processorNode) {
      try {
        this.processorNode.disconnect();
        this.processorNode.onaudioprocess = null;
      } catch {}
      this.processorNode = null;
    }
    if (this.sourceNode) {
      try {
        this.sourceNode.disconnect();
      } catch {}
      this.sourceNode = null;
    }
    if (this.mediaStream) {
      for (const track of this.mediaStream.getTracks()) {
        try {
          track.stop();
        } catch {}
      }
      this.mediaStream = null;
    }
    if (this.inputCtx) {
      void this.inputCtx.close().catch(() => {});
      this.inputCtx = null;
    }
    if (this.outputCtx) {
      void this.outputCtx.close().catch(() => {});
      this.outputCtx = null;
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch {}
      this.ws = null;
    }
    this.callbacks.onStateChange('idle');
  }
}
