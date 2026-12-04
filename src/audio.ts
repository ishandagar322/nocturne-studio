import { isDrum, scales } from "./model";
import type { Effect, Project, Sound, Track } from "./model";

type Ctx = AudioContext | OfflineAudioContext;
export const audioAssets = new Map<string, AudioBuffer>();
const cache = new Map<string, AudioBuffer>();
export const frequency = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
function noise(seed: number) {
  let s = seed | 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) | 0;
    return (s >>> 0) / 2147483648 - 1;
  };
}
export function synthBuffer(
  ctx: BaseAudioContext,
  instrument: string,
  pitch: number,
  duration: number,
  variant = 0,
): AudioBuffer {
  const sr = ctx.sampleRate;
  const drum = isDrum(instrument);
  const len = Math.min(
    12,
    Math.max(
      0.12,
      drum
        ? {
            kick: 0.65,
            snare: 0.32,
            clap: 0.25,
            hat: 0.1,
            openhat: 0.65,
            cymbal: 1.7,
            perc: 0.23,
            rim: 0.11,
          }[instrument] || 0.4
        : duration + 0.5,
    ),
  );
  const key = `${sr}-${instrument}-${pitch.toFixed(2)}-${len.toFixed(2)}-${variant}`;
  if (cache.has(key)) return cache.get(key)!;
  const b = ctx.createBuffer(1, Math.ceil(sr * len), sr),
    data = b.getChannelData(0),
    rnd = noise(3719 + variant * 7919);
  const f = frequency(pitch) * (1 + variant * 0.002),
    pi = Math.PI * 2,
    brightness = 1 + variant * 0.11;
  let prev = 0,
    filtered = 0;
  for (let i = 0; i < data.length; i++) {
    const t = i / sr,
      p = pi * f * t,
      r = rnd(),
      high = r - prev;
    prev = r;
    filtered += 0.045 * (r - filtered);
    let x = 0;
    if (instrument === "kick" || instrument === "impact")
      x =
        Math.sin(
          pi *
            ((43 + variant * 2) * t + 95 * 0.018 * (1 - Math.exp(-t / 0.018))),
        ) *
          Math.exp(-t * (instrument === "impact" ? 3 : 9)) +
        high * Math.exp(-t * 170) * 0.2;
    else if (instrument === "snare")
      x = (0.75 * high + 0.25 * Math.sin(pi * 180 * t)) * Math.exp(-t * 18);
    else if (instrument === "clap")
      x =
        high *
        (Math.exp(-t * 24) +
          (t > 0.014 ? 0.55 * Math.exp(-(t - 0.014) * 95) : 0) +
          (t > 0.027 ? 0.6 * Math.exp(-(t - 0.027) * 42) : 0)) *
        0.6;
    else if (["hat", "openhat", "cymbal"].includes(instrument))
      x =
        (high * 0.55 +
          [3181, 4577, 6031, 7919].reduce(
            (a, z) => a + Math.sin(pi * z * t * brightness),
            0,
          ) *
            0.06) *
        Math.exp(
          -t * (instrument === "hat" ? 65 : instrument === "openhat" ? 9 : 3.5),
        );
    else if (instrument === "perc" || instrument === "rim")
      x =
        (Math.sin(pi * (instrument === "rim" ? 1120 : 330) * t) +
          0.3 * Math.sin(pi * 1820 * t)) *
        Math.exp(-t * 45);
    else if (instrument === "vinyl")
      x = filtered * 0.45 + (Math.abs(r) > 0.999 ? r * 0.12 : 0);
    else if (instrument === "riser") x = high * Math.min(1, t / len) * 0.3;
    else if (instrument === "808" || instrument === "sub")
      x =
        Math.tanh(
          (Math.sin(
            p + (instrument === "808" ? 0.9 * (1 - Math.exp(-t * 30)) : 0),
          ) +
            0.1 * Math.sin(p * 2)) *
            (instrument === "808" ? 1.8 : 1),
        ) * 0.8;
    else if (
      ["grand", "electric", "rhodes", "vintage", "synthpiano"].includes(
        instrument,
      )
    ) {
      const fm =
        instrument === "rhodes"
          ? 1.4 * Math.exp(-t * 5)
          : instrument === "electric"
            ? 0.8
            : 0.08;
      x =
        Math.sin(p + fm * Math.sin(p * 2)) * Math.exp(-t * 1.3) +
        0.3 * Math.sin(p * 2.002) * Math.exp(-t * 3.3) +
        0.12 * Math.sin(p * 3.001) * Math.exp(-t * 5) +
        0.07 * Math.sin(p * 7) * Math.exp(-t * 12);
      if (instrument === "vintage") x = Math.tanh(x * 1.6) * 0.7;
    } else if (
      ["bells", "digital", "synthpiano", "mallet"].includes(instrument)
    )
      x =
        Math.sin(
          p +
            Math.sin(p * (instrument === "mallet" ? 3 : 2.76)) *
              2.3 *
              Math.exp(-t * 3),
        ) * Math.exp(-t * (instrument === "mallet" ? 6 : 1.5));
    else if (["pluck", "acoustic", "guitar"].includes(instrument)) {
      for (let h = 1; h < 10; h++)
        x +=
          (Math.sin(p * h + 0.02 * Math.sin(t * 17)) / (h * h ** 0.3)) *
          Math.exp(-t * h * (instrument === "guitar" ? 1.1 : 2.6));
      x *= 0.6;
    } else if (["choir", "vocal"].includes(instrument)) {
      for (let h = 1; h < 22; h++) {
        const hz = f * h;
        const formant =
          Math.exp(
            -(((hz - (instrument === "vocal" ? 800 : 550)) / 220) ** 2),
          ) +
          0.5 * Math.exp(-(((hz - 1300) / 330) ** 2));
        x +=
          (Math.sin(p * h + 0.015 * h * Math.sin(t * 29)) * formant) /
          Math.sqrt(h);
      }
      x *= 0.25;
    } else {
      const soft = ["ambient", "pad", "strings", "orchestra"].includes(
        instrument,
      );
      for (let h = 1; h < (soft ? 9 : 15); h++) {
        if (f * h > sr / 2) break;
        x +=
          (Math.sin(p * h + t * 0.7) + 0.5 * Math.sin(p * h * 1.004)) /
          h ** (soft ? 2 : 1.5);
      }
      if (instrument === "wavetable")
        x =
          x * Math.cos(t * 2) +
          Math.sin(p + Math.sin(p * 3) * (1 + Math.sin(t * 3))) * 0.3;
      if (instrument === "reese")
        x = Math.tanh(x * 2) + 0.3 * Math.sin(p * 0.997);
      if (instrument === "ambient") x += filtered * 0.12;
      x *= 0.45;
    }
    const attack = drum
      ? Math.min(1, t / 0.001)
      : Math.min(
          1,
          t /
            (["pad", "ambient", "strings", "orchestra", "choir"].includes(
              instrument,
            )
              ? 0.18
              : 0.005),
        );
    const release = drum
      ? 1
      : Math.min(1, Math.max(0, (len - t) / 0.4)) *
        (t > duration ? Math.exp(-(t - duration) * 8) : 1);
    data[i] = Math.max(-0.95, Math.min(0.95, x * attack * release * 0.65));
  }
  if (cache.size > 400) cache.delete(cache.keys().next().value!);
  cache.set(key, b);
  return b;
}

export function soundBuffer(ctx: BaseAudioContext, sound: Sound): AudioBuffer {
  const key = `lib-${ctx.sampleRate}-${sound.id}`;
  if (cache.has(key)) return cache.get(key)!;
  if (!sound.loop)
    return synthBuffer(
      ctx,
      sound.instrument,
      sound.category === "Bass" ? 33 + sound.key : 48,
      1.8,
      sound.variant,
    );
  const beat = 60 / sound.bpm,
    len = 8 * beat,
    b = ctx.createBuffer(
      1,
      Math.ceil((len + 0.3) * ctx.sampleRate),
      ctx.sampleRate,
    ),
    data = b.getChannelData(0);
  const seq = [0, 7, 3, 10, 2, 5, 7, 3],
    root = 48 + sound.key;
  for (let j = 0; j < 8; j++) {
    const pitch =
      root + seq[(j + sound.variant) % 8] + (sound.variant % 3 === 0 ? 12 : 0);
    const source = synthBuffer(
        ctx,
        sound.instrument,
        pitch,
        beat * 0.8,
        sound.variant,
      ).getChannelData(0),
      offset = Math.floor(j * beat * ctx.sampleRate);
    for (let k = 0; k < source.length && offset + k < data.length; k++)
      data[offset + k] += source[k] * 0.65;
  }
  cache.set(key, b);
  return b;
}

function curve(amount: number, kind: string) {
  const c = new Float32Array(4096);
  for (let i = 0; i < c.length; i++) {
    const x = (i * 2) / (c.length - 1) - 1;
    c[i] =
      kind === "Bitcrusher"
        ? Math.round(x * 2 ** (10 - amount * 8)) / 2 ** (10 - amount * 8)
        : kind === "Noise gate"
          ? x * Math.min(1, Math.abs(x) / (0.005 + amount * 0.08))
          : Math.tanh(x * (1 + amount * 25)) / (1 + amount * 2);
  }
  return c;
}
type Channel = {
  input: GainNode;
  gain: GainNode;
  mute: GainNode;
  pan: StereoPannerNode;
  analyser?: AnalyserNode;
  filter: BiquadFilterNode;
  send?: GainNode;
  nodes: AudioNode[];
  destination: GainNode;
  inserts: ReturnType<AudioEngine["insertChain"]>;
};
const insertKey = (effects: Effect[]) =>
  JSON.stringify(effects.map(({ id, type, enabled }) => [id, type, enabled]));

// A compressor has attack time and cannot guarantee a sample-peak ceiling.
// Reduce the whole stereo master by one gain, never hard-clip individual samples.
export function protectMaster(buffer: AudioBuffer) {
  let peak = 0;
  for (let c = 0; c < buffer.numberOfChannels; c++)
    for (const sample of buffer.getChannelData(c)) {
      if (!Number.isFinite(sample))
        throw new Error("The mix contains invalid audio.");
      peak = Math.max(peak, Math.abs(sample));
    }
  const ceiling = 10 ** (-1 / 20);
  if (peak > ceiling) {
    const gain = ceiling / peak;
    for (let c = 0; c < buffer.numberOfChannels; c++) {
      const data = buffer.getChannelData(c);
      for (let i = 0; i < data.length; i++) data[i] *= gain;
    }
  }
  return buffer;
}
export class AudioEngine {
  ctx: AudioContext | null = null;
  channels = new Map<string, Channel>();
  sources = new Set<AudioBufferSourceNode>();
  master: GainNode | null = null;
  masterAnalyser: AnalyserNode | null = null;
  timer = 0;
  project: Project | null = null;
  playing = false;
  startTime = 0;
  startBeat = 0;
  scheduledUntil = 0;
  metronome = false;
  cycle = 0;
  async init() {
    if (!this.ctx) this.ctx = new AudioContext({ latencyHint: "interactive" });
    if (this.ctx.state === "suspended") await this.ctx.resume();
    return this.ctx;
  }
  build(ctx: Ctx, project: Project, meters = false) {
    const master = ctx.createGain();
    master.gain.value = project.master;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -1;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.1;
    master.connect(limiter);
    if (meters && ctx instanceof AudioContext) {
      this.masterAnalyser = ctx.createAnalyser();
      this.masterAnalyser.fftSize = 256;
      limiter.connect(this.masterAnalyser);
      this.masterAnalyser.connect(ctx.destination);
    } else limiter.connect(ctx.destination);
    const channels = new Map<string, Channel>();
    const base = { ...project.tracks[0], cutoff: 20000, pan: 0, effects: [] };
    for (let bus = 1; bus <= 4; bus++)
      channels.set(
        `bus-${bus}`,
        this.channel(
          ctx,
          { ...base, volume: project.buses?.[bus - 1] ?? 1 },
          master,
          meters,
        ),
      );
    const reverb = this.channel(
      ctx,
      {
        ...base,
        volume: 1,
        effects: [
          { id: "shared-reverb", type: "Reverb", amount: 0.8, enabled: true },
        ],
      },
      master,
      false,
      true,
    );
    channels.set("send-return", reverb);
    for (const track of project.tracks) {
      const channel = this.channel(
        ctx,
        track,
        track.bus > 0 ? channels.get(`bus-${track.bus}`)!.input : master,
        meters,
      );
      const send = ctx.createGain();
      send.gain.value = track.send ?? 0;
      channel.pan.connect(send).connect(reverb.input);
      channel.send = send;
      channel.nodes.push(send);
      channels.set(track.id, channel);
    }
    return { master, channels };
  }
  channel(
    ctx: Ctx,
    track: Track,
    master: GainNode,
    meters: boolean,
    wetOnly = false,
  ): Channel {
    const input = ctx.createGain(),
      gain = ctx.createGain(),
      mute = ctx.createGain(),
      pan = ctx.createStereoPanner(),
      filter = ctx.createBiquadFilter(),
      nodes: AudioNode[] = [input, gain, mute, pan, filter];
    gain.gain.value = track.volume;
    pan.pan.value = track.pan;
    filter.frequency.value = track.cutoff;
    filter.Q.value = 0.6;
    input.connect(filter);
    const inserts = this.insertChain(ctx, track.effects, filter, gain, wetOnly);
    gain.connect(mute).connect(pan);
    let analyser: AnalyserNode | undefined;
    if (meters) {
      analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      pan.connect(analyser).connect(master);
    } else pan.connect(master);
    return {
      input,
      gain,
      mute,
      pan,
      analyser,
      filter,
      nodes,
      destination: master,
      inserts,
    };
  }
  insertChain(
    ctx: Ctx,
    effects: Effect[],
    input: AudioNode,
    output: AudioNode,
    wetOnly = false,
  ) {
    const nodes: AudioNode[] = [],
      modulation: OscillatorNode[] = [],
      updates: ((amount: number, at?: number) => void)[] = [],
      active = effects.filter((e) => e.enabled);
    let last = input;
    const set = (param: AudioParam, value: number, at?: number) => {
      if (at === undefined) param.value = value;
      else param.setTargetAtTime(value, at, 0.015);
    };
    for (const effect of active) {
      let update: (amount: number, at?: number) => void;
      if (["Reverb", "Delay", "Chorus", "Flanger"].includes(effect.type)) {
        const dry = ctx.createGain(),
          wet = ctx.createGain(),
          merge = ctx.createGain();
        dry.gain.value = wetOnly ? 0 : 1;
        const controls: ((a: number, at?: number) => void)[] = [
          (a, at) => set(wet.gain, a * 0.65, at),
        ];
        last.connect(dry).connect(merge);
        if (effect.type === "Reverb") {
          const conv = ctx.createConvolver(),
            impulse = ctx.createBuffer(2, ctx.sampleRate * 2, ctx.sampleRate),
            rnd = noise(871);
          for (let ch = 0; ch < 2; ch++) {
            const d = impulse.getChannelData(ch);
            for (let i = 0; i < d.length; i++)
              d[i] = rnd() * (1 - i / d.length) ** 3 * 0.5;
          }
          conv.buffer = impulse;
          last.connect(conv).connect(wet).connect(merge);
          nodes.push(conv);
        } else {
          const delay = ctx.createDelay(2),
            feedback = ctx.createGain();
          delay.delayTime.value =
            effect.type === "Delay"
              ? 0.375
              : effect.type === "Chorus"
                ? 0.02
                : 0.005;
          controls.push((a, at) =>
            set(feedback.gain, effect.type === "Delay" ? a * 0.55 : 0.15, at),
          );
          last.connect(delay).connect(wet).connect(merge);
          delay.connect(feedback).connect(delay);
          nodes.push(delay, feedback);
          if (effect.type !== "Delay") {
            const lfo = ctx.createOscillator(),
              depth = ctx.createGain();
            lfo.frequency.value = effect.type === "Chorus" ? 0.8 : 0.18;
            controls.push((a, at) => set(depth.gain, a * 0.004, at));
            lfo.connect(depth).connect(delay.delayTime);
            lfo.start();
            modulation.push(lfo);
            nodes.push(depth);
          }
        }
        last = merge;
        nodes.push(dry, wet, merge);
        update = (a, at) => controls.forEach((control) => control(a, at));
      } else if (["Compressor", "Limiter", "Transient"].includes(effect.type)) {
        const comp = ctx.createDynamicsCompressor();
        comp.attack.value = effect.type === "Transient" ? 0.05 : 0.005;
        update = (a, at) => {
          set(
            comp.threshold,
            effect.type === "Limiter" ? -a * 16 : -8 - a * 32,
            at,
          );
          set(comp.ratio, effect.type === "Limiter" ? 20 : 2 + a * 8, at);
          set(comp.release, 0.08 + a * 0.3, at);
        };
        last.connect(comp);
        last = comp;
        nodes.push(comp);
      } else if (
        ["Distortion", "Saturation", "Bitcrusher", "Noise gate"].includes(
          effect.type,
        )
      ) {
        const ws = ctx.createWaveShaper();
        update = (a) => {
          ws.curve = curve(
            effect.type === "Saturation" ? a * 0.2 : a,
            effect.type,
          );
        };
        ws.oversample = "2x";
        last.connect(ws);
        last = ws;
        nodes.push(ws);
      } else if (effect.type === "Stereo width") {
        const delay = ctx.createDelay(0.1),
          split = ctx.createChannelSplitter(2),
          merge = ctx.createChannelMerger(2);
        update = (a, at) => set(delay.delayTime, a * 0.025, at);
        last.connect(split);
        split.connect(merge, 0, 0);
        split.connect(delay, 0);
        delay.connect(merge, 0, 1);
        last = merge;
        nodes.push(delay, split, merge);
      } else {
        const eq = ctx.createBiquadFilter();
        eq.type =
          effect.type === "Filter"
            ? "lowpass"
            : effect.type === "Phaser"
              ? "allpass"
              : effect.type === "De-esser"
                ? "peaking"
                : "lowshelf";
        const controls: ((a: number, at?: number) => void)[] = [
          (a, at) => {
            set(
              eq.frequency,
              effect.type === "Filter"
                ? 200 + (1 - a) * 17000
                : effect.type === "De-esser"
                  ? 6500
                  : effect.type === "Phaser"
                    ? 200 + a * 3000
                    : 250,
              at,
            );
            set(
              eq.gain,
              effect.type === "De-esser" ? -a * 18 : (a - 0.5) * 24,
              at,
            );
          },
        ];
        eq.Q.value = effect.type === "De-esser" ? 2 : 0.8;
        last.connect(eq);
        last = eq;
        nodes.push(eq);
        if (effect.type === "Phaser") {
          const lfo = ctx.createOscillator(),
            depth = ctx.createGain();
          lfo.frequency.value = 0.3;
          controls.push((a, at) => set(depth.gain, a * 1000, at));
          lfo.connect(depth).connect(eq.frequency);
          lfo.start();
          modulation.push(lfo);
          nodes.push(depth);
        }
        update = (a, at) => controls.forEach((control) => control(a, at));
      }
      update(effect.amount);
      updates.push(update);
    }
    last.connect(output);
    let amounts = active.map((e) => e.amount);
    return {
      key: insertKey(effects),
      update(next: Effect[]) {
        const enabled = next.filter((e) => e.enabled);
        enabled.forEach((e, i) => {
          if (e.amount !== amounts[i]) updates[i](e.amount, ctx.currentTime);
        });
        amounts = enabled.map((e) => e.amount);
      },
      dispose() {
        input.disconnect();
        modulation.forEach((o) => {
          o.stop();
          o.disconnect();
        });
        nodes.forEach((node) => node.disconnect());
      },
    };
  }
  disposeGraph() {
    for (const c of this.channels.values()) {
      c.inserts.dispose();
      c.nodes.forEach((n) => n.disconnect());
      c.analyser?.disconnect();
    }
    this.channels.clear();
    this.master?.disconnect();
    this.masterAnalyser?.disconnect();
  }
  sync(project: Project) {
    this.project = project;
    if (!this.ctx || !this.master) return;
    this.master.gain.setTargetAtTime(
      project.master,
      this.ctx.currentTime,
      0.015,
    );
    const solo = project.tracks.some((t) => t.solo);
    for (let i = 1; i <= 4; i++)
      this.channels
        .get(`bus-${i}`)
        ?.gain.gain.setTargetAtTime(
          project.buses?.[i - 1] ?? 1,
          this.ctx.currentTime,
          0.015,
        );
    for (const t of project.tracks) {
      const c = this.channels.get(t.id);
      if (c) {
        if (c.inserts.key !== insertKey(t.effects)) {
          c.inserts.dispose();
          c.inserts = this.insertChain(this.ctx, t.effects, c.filter, c.gain);
        } else c.inserts.update(t.effects);
        const destination =
          t.bus > 0 ? this.channels.get(`bus-${t.bus}`)!.input : this.master;
        if (destination !== c.destination) {
          const output = c.analyser ?? c.pan;
          output.disconnect(c.destination);
          output.connect(destination);
          c.destination = destination;
        }
        c.mute.gain.setTargetAtTime(
          t.mute || (solo && !t.solo) ? 0 : 1,
          this.ctx.currentTime,
          0.015,
        );
        // Editing inserts/other channels must not overwrite a scheduled ramp.
        const automated = t.automation?.points.length
          ? t.automation.parameter
          : undefined;
        if (automated !== "volume")
          c.gain.gain.setTargetAtTime(t.volume, this.ctx.currentTime, 0.015);
        if (automated !== "pan")
          c.pan.pan.setTargetAtTime(t.pan, this.ctx.currentTime, 0.015);
        c.send?.gain.setTargetAtTime(t.send ?? 0, this.ctx.currentTime, 0.015);
        if (automated !== "cutoff")
          c.filter.frequency.setTargetAtTime(
            t.cutoff,
            this.ctx.currentTime,
            0.015,
          );
      }
    }
  }
  position() {
    return this.playing && this.ctx && this.project
      ? this.startBeat +
          ((this.ctx.currentTime - this.startTime) * this.project.bpm) / 60
      : this.startBeat;
  }
  async play(project: Project, beat = 0) {
    this.stop();
    const ctx = await this.init();
    this.disposeGraph();
    this.project = project;
    const graph = this.build(ctx, project, true);
    this.master = graph.master;
    this.channels = graph.channels;
    this.sync(project);
    this.startBeat = beat;
    this.startTime = ctx.currentTime + 0.06;
    this.scheduledUntil = beat;
    this.playing = true;
    this.cycle = 0;
    this.tick();
    this.timer = window.setInterval(() => this.tick(), 25);
  }
  stop() {
    this.playing = false;
    window.clearInterval(this.timer);
    this.sources.forEach((s) => {
      try {
        s.stop();
      } catch {
        /* already ended */
      }
    });
    this.sources.clear();
  }
  tick() {
    if (!this.playing || !this.ctx || !this.project) return;
    const p = this.project,
      position = this.position();
    const end = p.loop ? p.loopEnd : p.bars * p.beatsPerBar;
    if (position >= end) {
      if (!p.loop) {
        this.startBeat = 0;
        this.stop();
        return;
      }
      this.startTime += ((end - this.startBeat) * 60) / p.bpm;
      this.startBeat = p.loopStart;
      this.scheduledUntil = p.loopStart;
      this.cycle++;
    }
    const until = Math.min(end, this.position() + (0.18 * p.bpm) / 60);
    this.schedule(
      this.ctx,
      p,
      this.channels,
      this.scheduledUntil,
      until,
      (beat) => this.startTime + ((beat - this.startBeat) * 60) / p.bpm,
      this.sources,
      this.cycle,
    );
    if (this.metronome)
      for (let b = Math.ceil(this.scheduledUntil); b < until; b++) {
        const buf = synthBuffer(this.ctx, "rim", 80, 0.1),
          src = this.ctx.createBufferSource();
        src.buffer = buf;
        const gain = this.ctx.createGain();
        gain.gain.value = b % p.beatsPerBar === 0 ? 0.4 : 0.2;
        src.connect(gain).connect(this.master!);
        const at = this.startTime + ((b - this.startBeat) * 60) / p.bpm;
        src.start(Math.max(at, this.ctx.currentTime));
        this.sources.add(src);
        src.onended = () => {
          this.sources.delete(src);
          gain.disconnect();
        };
      }
    this.scheduledUntil = until;
  }
  schedule(
    ctx: Ctx,
    p: Project,
    channels: Map<string, Channel>,
    from: number,
    to: number,
    time: (beat: number) => number,
    sources?: Set<AudioBufferSourceNode>,
    cycle = 0,
  ) {
    const spb = 60 / p.bpm,
      solo = p.tracks.some((t) => t.solo);
    for (const track of p.tracks) {
      if (track.mute || (solo && !track.solo)) continue;
      const channel = channels.get(track.id);
      if (!channel) continue;
      const automation = track.automation;
      if (automation?.points.length) {
        const points = automation.points,
          param =
            automation.parameter === "pan"
              ? channel.pan.pan
              : automation.parameter === "cutoff"
                ? channel.filter.frequency
                : channel.gain.gain;
        const convert = (value: number) =>
          automation.parameter === "pan"
            ? value * 2 - 1
            : automation.parameter === "cutoff"
              ? 100 * 200 ** value
              : value * track.volume;
        const interpolate = (beat: number) => {
          if (beat <= points[0].beat) return points[0].value;
          for (let i = 1; i < points.length; i++)
            if (beat < points[i].beat) {
              const a = points[i - 1],
                b = points[i];
              return (
                a.value +
                ((b.value - a.value) * (beat - a.beat)) / (b.beat - a.beat)
              );
            }
          return points[points.length - 1].value;
        };
        param.setValueAtTime(
          convert(interpolate(from)),
          Math.max(0, time(from)),
        );
        for (const point of points)
          if (point.beat > from && point.beat < to)
            param.linearRampToValueAtTime(
              convert(point.value),
              Math.max(0, time(point.beat)),
            );
        param.linearRampToValueAtTime(
          convert(interpolate(to)),
          Math.max(0, time(to)),
        );
      }
      for (const clip of track.clips) {
        if (clip.start >= to || clip.start + clip.length <= from) continue;
        if (clip.audio) {
          const raw = this.asset(clip.audio);
          if (!raw) continue;
          const at = Math.max(clip.start, from),
            isResume = from === this.startBeat || from === 0;
          if (clip.start < from && !isResume) continue;
          const rate = clip.speed * 2 ** (clip.pitch / 12),
            offset = clip.offset * spb + (at - clip.start) * spb * clip.speed;
          let buffer = raw;
          if (clip.reverse) {
            const id = `reverse-${clip.audio}`;
            if (!audioAssets.has(id)) {
              const reversed = ctx.createBuffer(
                raw.numberOfChannels,
                raw.length,
                raw.sampleRate,
              );
              for (let c = 0; c < raw.numberOfChannels; c++)
                reversed
                  .getChannelData(c)
                  .set(raw.getChannelData(c).slice().reverse());
              audioAssets.set(id, reversed);
            }
            buffer = audioAssets.get(id)!;
          }
          if (offset >= buffer.duration) continue;
          this.source(
            ctx,
            buffer,
            channel.input,
            Math.max(ctx.currentTime, time(at)),
            Math.min(
              (clip.start + clip.length - at) * spb,
              (buffer.duration - offset) / rate,
            ),
            1,
            track,
            rate,
            offset,
            sources,
            clip.fade,
          );
        } else {
          const pattern = track.patterns.find((x) => x.id === clip.pattern);
          if (!pattern) continue;
          const first = Math.floor(clip.offset / pattern.length);
          const repeats = Math.ceil(
            (clip.length + clip.offset) / pattern.length,
          );
          for (let r = first; r < repeats; r++)
            for (const note of pattern.notes) {
              const at =
                clip.start +
                r * pattern.length +
                note.start -
                clip.offset +
                (Math.round(note.start * 4) % 2 ? p.swing * 0.25 : 0);
              if (
                at < from ||
                at >= to ||
                at < clip.start ||
                at >= clip.start + clip.length
              )
                continue;
              const hash = Math.abs(
                Math.sin(
                  note.pitch * 119 + r * 13 + cycle * 29 + note.start * 97,
                ),
              );
              if (note.probability < hash) continue;
              const dur =
                Math.min(note.length, clip.start + clip.length - at) * spb;
              const buf = synthBuffer(
                ctx,
                track.instrument,
                note.pitch + clip.pitch + track.detune / 100,
                dur + track.release,
              );
              this.source(
                ctx,
                buf,
                channel.input,
                Math.max(ctx.currentTime, time(at)),
                isDrum(track.instrument) ? buf.duration : dur + track.release,
                note.velocity,
                track,
                1,
                0,
                sources,
              );
            }
        }
      }
    }
  }
  source(
    ctx: Ctx,
    buffer: AudioBuffer,
    dest: AudioNode,
    at: number,
    duration: number,
    velocity: number,
    track: Track,
    rate = 1,
    offset = 0,
    sources?: Set<AudioBufferSourceNode>,
    fade?: number,
  ) {
    const src = ctx.createBufferSource(),
      amp = ctx.createGain();
    src.buffer = buffer;
    src.playbackRate.value = rate;
    const d = Math.max(0.01, duration),
      attack = Math.min(d / 3, fade ?? track.attack),
      release = Math.min(d / 3, fade ?? track.release);
    const decay = Math.min(
        track.decay ?? 0.15,
        Math.max(0, d - attack - release),
      ),
      sustain = fade === undefined ? (track.sustain ?? 1) : 1;
    amp.gain.setValueAtTime(0, at);
    amp.gain.linearRampToValueAtTime(velocity, at + Math.max(0.001, attack));
    amp.gain.linearRampToValueAtTime(velocity * sustain, at + attack + decay);
    amp.gain.setValueAtTime(
      velocity * sustain,
      Math.max(at + attack + decay, at + d - release),
    );
    amp.gain.linearRampToValueAtTime(0, at + d);
    src.connect(amp).connect(dest);
    src.start(at, offset);
    src.stop(at + d);
    sources?.add(src);
    src.onended = () => {
      sources?.delete(src);
      src.disconnect();
      amp.disconnect();
    };
    return src;
  }
  asset(id: string) {
    if (audioAssets.has(id)) return audioAssets.get(id);
    return undefined;
  }
  async preview(instrument: string, pitch = 60, duration = 0.7) {
    const ctx = await this.init();
    const t = { ...({} as Track), attack: 0.003, release: 0.2 };
    this.source(
      ctx,
      synthBuffer(ctx, instrument, pitch, duration),
      ctx.destination,
      ctx.currentTime,
      duration + 0.3,
      0.45,
      t,
    );
  }
  previewSource: AudioBufferSourceNode | null = null;
  async previewSound(sound: Sound) {
    const ctx = await this.init();
    try {
      this.previewSource?.stop();
    } catch {
      /* ended */
    }
    const src = ctx.createBufferSource(),
      gain = ctx.createGain();
    src.buffer = soundBuffer(ctx, sound);
    gain.gain.value = 0.6;
    src.connect(gain).connect(ctx.destination);
    src.start();
    this.previewSource = src;
    src.onended = () => gain.disconnect();
  }
  async importAudio(file: Blob, id: string) {
    const ctx = await this.init();
    const buf = await ctx.decodeAudioData(await file.arrayBuffer());
    audioAssets.set(id, buf);
    return buf;
  }
  async render(
    project: Project,
    start: number,
    end: number,
    sampleRate = 44100,
    onlyTrack?: string,
  ) {
    const p = structuredClone(project);
    if (onlyTrack)
      p.tracks = p.tracks
        .filter((t) => t.id === onlyTrack)
        .map((t) => ({ ...t, mute: false, solo: false }));
    const duration = Math.min(3600, ((end - start) * 60) / p.bpm + 2),
      ctx = new OfflineAudioContext(
        2,
        Math.ceil(duration * sampleRate),
        sampleRate,
      );
    const { channels } = this.build(ctx, p);
    const oldBeat = this.startBeat;
    this.startBeat = start;
    this.schedule(
      ctx,
      p,
      channels,
      start,
      end,
      (beat) => ((beat - start) * 60) / p.bpm,
    );
    this.startBeat = oldBeat;
    const buffer = await ctx.startRendering();
    // Stems keep their relative levels; only the final master gets peak protection.
    return onlyTrack ? buffer : protectMaster(buffer);
  }
}
export const engine = new AudioEngine();
export function wav(buffer: AudioBuffer, bits = 24) {
  const bytes = bits / 8,
    channels = buffer.numberOfChannels,
    length = buffer.length * channels * bytes,
    arr = new ArrayBuffer(44 + length),
    v = new DataView(arr);
  const str = (o: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i));
  };
  str(0, "RIFF");
  v.setUint32(4, length + 36, true);
  str(8, "WAVE");
  str(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, channels, true);
  v.setUint32(24, buffer.sampleRate, true);
  v.setUint32(28, buffer.sampleRate * channels * bytes, true);
  v.setUint16(32, channels * bytes, true);
  v.setUint16(34, bits, true);
  str(36, "data");
  v.setUint32(40, length, true);
  const data = Array.from({ length: channels }, (_, c) =>
    buffer.getChannelData(c),
  );
  let o = 44;
  for (let i = 0; i < buffer.length; i++)
    for (let c = 0; c < channels; c++) {
      const x = Math.max(-1, Math.min(1, data[c][i]));
      if (bits === 16) {
        v.setInt16(o, Math.round(x * (x < 0 ? 32768 : 32767)), true);
        o += 2;
      } else {
        const n = Math.round(x * (x < 0 ? 8388608 : 8388607));
        v.setUint8(o++, n & 255);
        v.setUint8(o++, (n >> 8) & 255);
        v.setUint8(o++, (n >> 16) & 255);
      }
    }
  return new Blob([arr], { type: "audio/wav" });
}
export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function nearestScale(pitch: number, root: number, scale: string) {
  pitch = Math.max(0, Math.min(127, pitch));
  const tones = scales[scale] || scales.Minor;
  let best = pitch,
    distance = 100;
  for (
    let n = Math.max(0, Math.floor(pitch) - 6);
    n <= Math.min(127, Math.ceil(pitch) + 6);
    n++
  )
    if (
      tones.includes((((n - root) % 12) + 12) % 12) &&
      Math.abs(n - pitch) < distance
    ) {
      best = n;
      distance = Math.abs(n - pitch);
    }
  return best;
}
