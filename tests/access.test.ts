// @vitest-environment happy-dom
import { createElement } from "react";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { createGameAudioPolicy } from "@plasius/game-audio";
import { GameAudioProvider, useGameAudio, useGameAudioControls, useGameAudioDiagnostics, usePlayerSystemCue, projectGameAudioDiagnostics, type GameAudioRuntimePort } from "../src/index.js";

afterEach(() => { cleanup(); vi.useRealTimers(); });
it("denies optional product controls/diagnostics by default and rechecks revocation", async () => {
  vi.useFakeTimers();
  const snapshot = vi.fn(() => ({ muted: false, paused: true, activeVoices: 2, queuedVoices: 1, ducked: true, volumes: { music: 0.4 }, caption: "private", position: [1, 2, 3], assetUrl: "/private" }));
  const port: GameAudioRuntimePort = { activate: vi.fn(async () => ({ status: "ready" })), execute: vi.fn(async () => ({ status: "played" })), setFlags: vi.fn(), setMuted: vi.fn(), setVolume: vi.fn(), updateSpatial: vi.fn(), stopAll: vi.fn(() => 0), dispose: vi.fn(async () => {}), snapshot };
  let audio!: ReturnType<typeof useGameAudio>; let controls!: ReturnType<typeof useGameAudioControls>; let diagnostics!: ReturnType<typeof useGameAudioDiagnostics>;
  function Probe() { audio = useGameAudio(); controls = useGameAudioControls(); diagnostics = useGameAudioDiagnostics(250); return null; }
  const factory = vi.fn(() => port); const flags = { foundation: true, reactProvider: true };
  const element = (capabilities = {}) => createElement(GameAudioProvider, { createRuntime: factory, flags, capabilities }, createElement(Probe));
  const view = render(element());
  expect(controls.allowed).toBe(false); expect(await controls.activate(true)).toEqual({ status: "denied" }); expect(controls.setMuted(true)).toBe(false); expect(controls.setVolume("sfx", 0.5)).toBe(false); expect(controls.stopAll()).toBe(false); expect(controls.applyReducedIntensity()).toBe(false); expect(diagnostics).toBeNull(); expect(factory).not.toHaveBeenCalled();
  await act(async () => { await audio.activate(true); }); expect(snapshot).not.toHaveBeenCalled();
  view.rerender(element({ "game.audio.controls": true, "game.audio.diagnostics": true }));
  expect(controls.allowed).toBe(true); expect(diagnostics).toMatchObject({ activeVoices: 2, paused: true, volumes: { music: 0.4 } }); expect(JSON.stringify(diagnostics)).not.toMatch(/private|position|caption/u);
  await act(async () => { await controls.activate(true); await vi.advanceTimersByTimeAsync(250); });
  act(() => { controls.setMuted(true); controls.setVolume("music", 0.2); controls.applyReducedIntensity(); controls.stopAll(); });
  expect(port.setVolume).toHaveBeenCalledWith("sfx", 0.35); const stale = controls;
  view.rerender(element({ "game.audio.controls": false, "game.audio.diagnostics": false })); const count = snapshot.mock.calls.length;
  expect(stale.setMuted(false)).toBe(false); expect(diagnostics).toBeNull(); await act(async () => { await vi.advanceTimersByTimeAsync(1000); }); expect(snapshot).toHaveBeenCalledTimes(count);
  view.unmount(); expect(port.dispose).toHaveBeenCalledOnce();
});

it("projects only bounded content-free diagnostic fields", () => {
  expect(projectGameAudioDiagnostics(null)).toBeNull();
  expect(projectGameAudioDiagnostics({ muted: "true", activeVoices: 999, queuedVoices: NaN, volumes: { music: 2, sfx: 0.4, private: 1 }, assetUrl: "private" })).toEqual({ muted: false, paused: false, activeVoices: 0, queuedVoices: 0, ducked: false, volumes: { sfx: 0.4 } });
  expect(projectGameAudioDiagnostics({})).toMatchObject({ volumes: {}, activeVoices: 0 });
});

it("projects provider rollback and uses shared System cue fallback/cooldown policy", async () => {
  const policy = createGameAudioPolicy({ flags: { foundation: true, systemSounds: true } });
  const execute = vi.fn(async command => ({ status: policy.plan(command, 100).status }));
  const port: GameAudioRuntimePort = { activate: async () => ({ status: "ready" }), execute, setFlags: vi.fn(), setMuted: vi.fn(), setVolume: vi.fn(), updateSpatial: vi.fn(), stopAll: () => 0, dispose: async () => {} };
  let audio!: ReturnType<typeof useGameAudio>; let cue!: ReturnType<typeof usePlayerSystemCue>;
  function Probe() { audio = useGameAudio(); cue = usePlayerSystemCue(); return null; }
  const element = (enabled: boolean) => createElement(GameAudioProvider, { createRuntime: () => port, flags: { foundation: true, reactProvider: enabled, systemSounds: true } }, createElement(Probe));
  const view = render(element(true));
  const input = { cueClass: "warning" as const, commandId: "warning", issuedAtEpochMs: 100, asset: { assetId: "warning", kind: "system" as const, uri: "/warning.wav" }, fallback: { caption: "Warning" } };
  await act(async () => { await audio.activate(true); expect((await cue(input)).status).toBe("ready"); expect((await cue(input)).status).toBe("duplicate"); policy.release("warning"); expect((await cue({ ...input, commandId: "warning-next" })).status).toBe("cooldown"); });
  expect(execute).toHaveBeenCalledWith(expect.objectContaining({ category: "system", priority: "critical", cooldownMs: 1000, gain: 0.5, fallback: { caption: "Warning" } }));
  view.rerender(element(false)); expect(port.setFlags).toHaveBeenLastCalledWith(expect.objectContaining({ foundation: false, reactProvider: false }));
  await act(async () => { expect((await cue({ ...input, commandId: "disabled" })).status).toBe("disabled"); }); expect(audio.caption).toBe("Warning");
  await expect(cue({ ...input, fallback: {} })).rejects.toThrow(); view.unmount();
});
