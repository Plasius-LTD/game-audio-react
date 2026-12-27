import { createContext, createElement, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createGameAudioSystemCue, GAME_AUDIO_REDUCED_INTENSITY_VOLUMES, type GameAudioSystemCueInput, type GameAudioBus, type GameAudioCommand, type GameAudioFlags, type GameAudioSpatialParameters } from "@plasius/game-audio";
import { sampleAcousticScene, type AcousticObstacleBounds, type AcousticPosition } from "@plasius/game-audio-spatial";
import { GAME_AUDIO_CONTROLS_CAPABILITY_ID, GAME_AUDIO_DIAGNOSTICS_CAPABILITY_ID, projectGameAudioDiagnostics, type GameAudioCapabilities } from "./access.js";

/** Structural adapter port keeps React independent from browser implementation imports. */
export interface GameAudioRuntimePort {
  activate(hasUserActivation: boolean): Promise<{ readonly status: string }>;
  execute(command: GameAudioCommand): Promise<{ readonly status: string }>;
  setMuted(muted: boolean): void;
  setVolume(bus: GameAudioBus, volume: number): void;
  setFlags(flags: GameAudioFlags): void;
  updateSpatial(commandId: string, parameters: GameAudioSpatialParameters): void;
  stopAll(): number;
  dispose(): Promise<void>;
  snapshot?(): unknown;
}
export interface GameAudioProviderProps {
  readonly children?: ReactNode;
  readonly flags: GameAudioFlags;
  readonly createRuntime: (onCaption: (event: { readonly caption: string }) => void) => GameAudioRuntimePort;
  readonly obstacles?: readonly AcousticObstacleBounds[];
  readonly onCaption?: (caption: string) => void;
  readonly capabilities?: GameAudioCapabilities;
}
interface AudioContextValue {
  readonly caption: string;
  readonly muted: boolean;
  activate(hasUserActivation: boolean): Promise<{ readonly status: string }>;
  execute(command: GameAudioCommand, emitterId?: string): Promise<{ readonly status: string }>;
  setMuted(value: boolean): void;
  setVolume(bus: GameAudioBus, volume: number): void;
  stopAll(): void;
  setListener(position: AcousticPosition): () => void;
  registerEmitter(id: string, position: AcousticPosition): () => void;
  updateEmitter(id: string, position: AcousticPosition): void;
  readonly controlsAllowed: boolean;
  readonly diagnosticsAllowed: boolean;
  canControl(): boolean;
  readDiagnostics(): ReturnType<typeof projectGameAudioDiagnostics>;
}
const Context = createContext<AudioContextValue | undefined>(undefined);

function stopEmitterCommand(port: GameAudioRuntimePort, commandId: string) {
  return port.execute({
    type: "stop", commandId: `stop-${commandId}`.slice(0, 100),
    category: "sfx", priority: "normal", issuedAtEpochMs: Date.now(), targetCommandId: commandId,
  });
}

/** Audio resources are created only by activate(); unmount always closes the adapter. */
export function GameAudioProvider(props: GameAudioProviderProps) {
  const settings = useRef(props); settings.current = props;
  const runtime = useRef<GameAudioRuntimePort | undefined>(undefined);
  const emitters = useRef(new Map<string, { position: AcousticPosition; token: object }>());
  const commands = useRef(new Map<string, Set<string>>());
  const listener = useRef<AcousticPosition>([0, 0, 0]);
  const listenerToken = useRef<object | undefined>(undefined);
  const mounted = useRef(true);
  const [caption, setCaption] = useState("");
  const [muted, setMutedState] = useState(false);
  const mutedRef = useRef(false);
  const volumes = useRef<Partial<Record<GameAudioBus, number>>>({});
  const enabled = () => settings.current.flags.foundation === true && settings.current.flags.reactProvider === true;
  const publishCaption = useCallback((value: string) => {
    if (!mounted.current) return;
    setCaption(value);
    try { settings.current.onCaption?.(value); } catch { /* Presentation observers cannot change game outcome. */ }
  }, []);
  const refreshSpatial = useCallback(() => {
    for (const [id, emitter] of emitters.current) {
      const spatial = sampleAcousticScene({ listener: listener.current, emitter: emitter.position, obstacles: settings.current.obstacles ?? [], enabled: settings.current.flags.sfxOcclusion === true });
      for (const commandId of commands.current.get(id) ?? []) runtime.current?.updateSpatial(commandId, spatial);
    }
  }, []);
  const activate = useCallback(async (hasUserActivation: boolean) => {
    if (!enabled()) return { status: "disabled" };
    if (mutedRef.current) return { status: "muted" };
    if (!hasUserActivation) return { status: "waiting-for-user-activation" };
    if (!runtime.current) {
      runtime.current = settings.current.createRuntime(event => publishCaption(event.caption));
      runtime.current.setFlags({ ...settings.current.flags, foundation: enabled() });
      for (const [bus, volume] of Object.entries(volumes.current)) runtime.current.setVolume(bus as GameAudioBus, volume);
    }
    return runtime.current.activate(true);
  }, [publishCaption]);
  const execute = useCallback(async (command: GameAudioCommand, emitterId?: string) => {
    if (command.type === "play" && command.fallback?.caption) publishCaption(command.fallback.caption);
    if (!enabled()) return { status: "disabled" };
    if (!runtime.current) return { status: "waiting-for-user-activation" };
    if (command.type === "play" && emitterId) {
      const emitter = emitters.current.get(emitterId);
      if (!emitter) return { status: "unavailable" };
      const spatial = sampleAcousticScene({ listener: listener.current, emitter: emitter.position, obstacles: settings.current.obstacles ?? [], enabled: settings.current.flags.sfxOcclusion === true });
      const port = runtime.current;
      const { commandId } = command;
      const result = await port.execute({ ...command, spatial });
      if (result.status === "played") {
        if (runtime.current !== port || emitters.current.get(emitterId)?.token !== emitter.token) {
          // A replacement may already own this command ID on the same runtime.
          if (runtime.current !== port || !commands.current.get(emitterId)?.has(commandId)) {
            await stopEmitterCommand(port, commandId);
          }
          return result;
        }
        const ids = commands.current.get(emitterId) ?? new Set<string>();
        ids.add(commandId);
        if (ids.size > 64) ids.delete(ids.values().next().value as string);
        commands.current.set(emitterId, ids);
      }
      return result;
    }
    return runtime.current.execute(command);
  }, [publishCaption]);
  const setMuted = useCallback((value: boolean) => { mutedRef.current = value; setMutedState(value); runtime.current?.setMuted(value); }, []);
  const setVolume = useCallback((bus: GameAudioBus, volume: number) => {
    if (!Number.isFinite(volume) || volume < 0 || volume > 1) throw new RangeError("Invalid volume");
    volumes.current[bus] = volume; runtime.current?.setVolume(bus, volume);
  }, []);
  const stopAll = useCallback(() => { runtime.current?.stopAll(); commands.current.clear(); }, []);
  const setListener = useCallback((position: AcousticPosition) => {
    const token = {}; listenerToken.current = token; listener.current = position; refreshSpatial();
    return () => { if (listenerToken.current === token) { listener.current = [0, 0, 0]; listenerToken.current = undefined; } };
  }, [refreshSpatial]);
  const registerEmitter = useCallback((id: string, position: AcousticPosition) => {
    if (emitters.current.size >= 64 && !emitters.current.has(id)) throw new RangeError("Emitter limit");
    const token = {}; emitters.current.set(id, { position, token }); refreshSpatial();
    return () => {
      if (emitters.current.get(id)?.token !== token) return;
      emitters.current.delete(id);
      if (runtime.current) {
        for (const commandId of commands.current.get(id) ?? []) void stopEmitterCommand(runtime.current, commandId);
      }
      commands.current.delete(id);
    };
  }, [refreshSpatial]);
  const updateEmitter = useCallback((id: string, position: AcousticPosition) => {
    const emitter = emitters.current.get(id);
    if (emitter) { emitter.position = position; refreshSpatial(); }
  }, [refreshSpatial]);
  const flagKey = JSON.stringify(props.flags);
  useEffect(() => { runtime.current?.setFlags({ ...settings.current.flags, foundation: enabled() }); refreshSpatial(); }, [flagKey, refreshSpatial]);
  useEffect(() => { refreshSpatial(); }, [props.obstacles, refreshSpatial]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      const previous = runtime.current; runtime.current = undefined;
      previous?.stopAll(); void previous?.dispose();
      emitters.current.clear(); commands.current.clear();
    };
  }, []);
  const canControl = useCallback(() => enabled() && settings.current.capabilities?.[GAME_AUDIO_CONTROLS_CAPABILITY_ID] === true, []);
  const readDiagnostics = useCallback(() => {
    if (!enabled() || settings.current.capabilities?.[GAME_AUDIO_DIAGNOSTICS_CAPABILITY_ID] !== true) return null;
    try { return projectGameAudioDiagnostics(runtime.current?.snapshot?.()); } catch { return null; }
  }, []);
  const controlsAllowed = enabled() && props.capabilities?.[GAME_AUDIO_CONTROLS_CAPABILITY_ID] === true;
  const diagnosticsAllowed = enabled() && props.capabilities?.[GAME_AUDIO_DIAGNOSTICS_CAPABILITY_ID] === true;
  const value = useMemo(() => ({ caption, muted, activate, execute, setMuted, setVolume, stopAll, setListener, registerEmitter, updateEmitter, controlsAllowed, diagnosticsAllowed, canControl, readDiagnostics }), [caption, muted, activate, execute, setMuted, setVolume, stopAll, setListener, registerEmitter, updateEmitter, controlsAllowed, diagnosticsAllowed, canControl, readDiagnostics]);
  return createElement(Context.Provider, { value }, props.children);
}

export function useGameAudio(): AudioContextValue {
  const context = useContext(Context);
  if (!context) throw new Error("GameAudioProvider is required");
  return context;
}
export function useGameAudioListener(position: AcousticPosition): void {
  const { setListener } = useGameAudio();
  useEffect(() => setListener(position), [setListener, position[0], position[1], position[2]]);
}
export function useGameAudioEmitter(id: string, position: AcousticPosition): void {
  const { registerEmitter, updateEmitter } = useGameAudio();
  useEffect(() => registerEmitter(id, position), [registerEmitter, id]);
  useEffect(() => updateEmitter(id, position), [updateEmitter, id, position[0], position[1], position[2]]);
}

/** Player System adapters dispatch presentation cues; domain state stays in the host. */
export function usePlayerSystemAudioCue() {
  const { execute } = useGameAudio();
  return useCallback((command: Extract<GameAudioCommand, { type: "play" }>) => execute({ ...command, category: "system", bus: "system" }), [execute]);
}

/** Typed Player System presentation with mandatory fallback and shared class policy. */
export function usePlayerSystemCue() {
  const { execute } = useGameAudio();
  return useCallback(async (input: GameAudioSystemCueInput) => execute(createGameAudioSystemCue(input)), [execute]);
}

/** Optional product controls; existing low-level integration remains host-owned. */
export function useGameAudioControls() {
  const audio = useGameAudio();
  return useMemo(() => ({
    allowed: audio.controlsAllowed,
    muted: audio.muted,
    activate: (hasUserActivation: boolean) => audio.canControl() ? audio.activate(hasUserActivation) : Promise.resolve({ status: "denied" }),
    setMuted: (muted: boolean) => { if (!audio.canControl()) return false; audio.setMuted(muted); return true; },
    setVolume: (bus: GameAudioBus, volume: number) => { if (!audio.canControl()) return false; audio.setVolume(bus, volume); return true; },
    stopAll: () => { if (!audio.canControl()) return false; audio.stopAll(); return true; },
    applyReducedIntensity: () => {
      if (!audio.canControl()) return false;
      for (const [bus, volume] of Object.entries(GAME_AUDIO_REDUCED_INTENSITY_VOLUMES)) audio.setVolume(bus as GameAudioBus, volume);
      return true;
    },
  }), [audio]);
}

/** Poll a whitelisted snapshot only while the host's remote permission remains true. */
export function useGameAudioDiagnostics(pollIntervalMs = 1000) {
  if (!Number.isInteger(pollIntervalMs) || pollIntervalMs < 250 || pollIntervalMs > 10000) throw new RangeError("Invalid diagnostic poll interval");
  const { diagnosticsAllowed, readDiagnostics } = useGameAudio();
  const [snapshot, setSnapshot] = useState<ReturnType<typeof projectGameAudioDiagnostics>>(null);
  useEffect(() => {
    if (!diagnosticsAllowed) return;
    setSnapshot(readDiagnostics());
    const timer = setInterval(() => setSnapshot(readDiagnostics()), pollIntervalMs);
    return () => clearInterval(timer);
  }, [diagnosticsAllowed, readDiagnostics, pollIntervalMs]);
  return diagnosticsAllowed ? snapshot : null;
}
