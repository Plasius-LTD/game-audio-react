import { GAME_AUDIO_BUSES, type GameAudioBus } from "@plasius/game-audio";

export const GAME_AUDIO_CONTROLS_CAPABILITY_ID = "game.audio.controls";
export const GAME_AUDIO_DIAGNOSTICS_CAPABILITY_ID = "game.audio.diagnostics";
/** Evaluated remote decisions, never inferred from another product capability. */
export type GameAudioCapabilities = Readonly<Partial<Record<typeof GAME_AUDIO_CONTROLS_CAPABILITY_ID | typeof GAME_AUDIO_DIAGNOSTICS_CAPABILITY_ID, boolean>>>;
/** Content-free diagnostic projection. */
export interface GameAudioDiagnostics {
  readonly muted: boolean; readonly paused: boolean; readonly activeVoices: number;
  readonly queuedVoices: number; readonly ducked: boolean;
  readonly volumes: Readonly<Partial<Record<GameAudioBus, number>>>;
}
/** Whitelist adapter diagnostics instead of spreading host metadata. */
export function projectGameAudioDiagnostics(value: unknown): GameAudioDiagnostics | null {
  if (!value || typeof value !== "object") return null;
  const input = value as Record<string, unknown>;
  const count = (number: unknown) => typeof number === "number" && Number.isInteger(number) && number >= 0 && number <= 64 ? number : 0;
  const volumes: Partial<Record<GameAudioBus, number>> = {};
  if (input.volumes && typeof input.volumes === "object") for (const bus of GAME_AUDIO_BUSES) {
    const volume = (input.volumes as Record<string, unknown>)[bus];
    if (typeof volume === "number" && Number.isFinite(volume) && volume >= 0 && volume <= 1) volumes[bus] = volume;
  }
  return Object.freeze({ muted: input.muted === true, paused: input.paused === true, activeVoices: count(input.activeVoices), queuedVoices: count(input.queuedVoices), ducked: input.ducked === true, volumes: Object.freeze(volumes) });
}
