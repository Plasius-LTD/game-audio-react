// @vitest-environment happy-dom
import { createElement, StrictMode } from "react";
import { render, act, cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GameAudioProvider, useGameAudio, useGameAudioEmitter, useGameAudioListener, usePlayerSystemAudioCue, type GameAudioRuntimePort } from "../src/index.js";

afterEach(cleanup);
describe("React audio lifecycle", () => {
  function fixture(enabled = true) {
    const port: GameAudioRuntimePort = { activate: vi.fn(async () => ({ status: "ready" })), execute: vi.fn(async () => ({ status: "played" })), dispose: vi.fn(async () => {}), setMuted: vi.fn(), setVolume: vi.fn(), setFlags: vi.fn(), updateSpatial: vi.fn(), stopAll: vi.fn(() => 0) };
    let api!: ReturnType<typeof useGameAudio>;
    function Probe() { api = useGameAudio(); useGameAudioListener([0, 0, 0]); useGameAudioEmitter("source", [4, 0, 0]); return null; }
    const factory = vi.fn(() => port);
    const view = render(createElement(StrictMode, {}, createElement(GameAudioProvider, { createRuntime: factory, flags: { foundation: enabled, reactProvider: enabled } }, createElement(Probe))));
    return { port, api: () => api, factory, ...view };
  }
  const play = (commandId: string) => ({
    type: "play", commandId, category: "sfx", priority: "normal", issuedAtEpochMs: 1,
    asset: { assetId: "cue", kind: "buffer" },
  } as const);

  async function pendingPlay() {
    const f = fixture();
    await f.api().activate(true);
    const remove = f.api().registerEmitter("delayed", [1, 0, 0]);
    const deferred = Promise.withResolvers<{ status: string }>();
    vi.mocked(f.port.execute).mockReturnValueOnce(deferred.promise);
    const pending = f.api().execute(play("old"), "delayed");
    const stops = () => vi.mocked(f.port.execute).mock.calls.flatMap(([command]) =>
      command.type === "stop" ? [command.targetCommandId] : []);
    return { ...f, remove, pending, resolve: deferred.resolve, stops };
  }

  it.each(["before", "after"])("stops delayed playback %s same-ID replacement", async (timing) => {
    const f = await pendingPlay();
    f.remove();
    const replace = async () => {
      const cleanup = f.api().registerEmitter("delayed", [2, 0, 0]);
      await f.api().execute(play("new"), "delayed");
      return cleanup;
    };
    const replacement = timing === "after" ? await replace() : undefined;
    f.resolve({ status: "played" });
    await f.pending;
    const cleanup = replacement ?? await replace();
    f.remove();
    f.api().updateEmitter("delayed", [3, 0, 0]);
    expect(f.stops()).toEqual(["old"]);
    expect(vi.mocked(f.port.updateSpatial).mock.calls.map(([id]) => id)).toEqual(["new"]);
    cleanup();
    expect(f.stops()).toEqual(["old", "new"]);
  });

  it("keeps an already playing replacement with the same command ID", async () => {
    const f = await pendingPlay();
    const cleanup = f.api().registerEmitter("delayed", [2, 0, 0]);
    await f.api().execute(play("old"), "delayed");
    f.remove();
    f.resolve({ status: "played" });
    await f.pending;
    expect(f.stops()).toEqual([]);
    cleanup();
    expect(f.stops()).toEqual(["old"]);
  });

  it("targets the original runtime after provider teardown", async () => {
    const f = await pendingPlay();
    f.unmount();
    f.resolve({ status: "played" });
    await f.pending;
    expect(f.stops()).toEqual(["old"]);
    expect(f.port.dispose).toHaveBeenCalledOnce();
    expect(f.port.updateSpatial).not.toHaveBeenCalled();
  });

  it("does not stop or track a delayed non-played result", async () => {
    const f = await pendingPlay();
    f.remove();
    f.resolve({ status: "unavailable" });
    expect(await f.pending).toEqual({ status: "unavailable" });
    f.api().registerEmitter("delayed", [2, 0, 0]);
    expect(f.stops()).toEqual([]);
    expect(f.port.updateSpatial).not.toHaveBeenCalled();
  });

  it("creates resources on activation only and disposes on unmount", async () => {
    const f = fixture(); expect(f.factory).not.toHaveBeenCalled();
    await act(async () => { await f.api().activate(true); });
    expect(f.factory).toHaveBeenCalledOnce();
    act(() => f.api().setMuted(true));
    expect(f.port.setMuted).toHaveBeenCalledWith(true);
    act(() => f.api().setVolume("music", 0.3));
    expect(f.port.setVolume).toHaveBeenCalledWith("music", 0.3);
    f.unmount(); expect(f.port.dispose).toHaveBeenCalledOnce();
  });
  it("fails closed when disabled and emits captions without creating a runtime", async () => {
    const f = fixture(false);
    await act(async () => {
      expect((await f.api().activate(true)).status).toBe("disabled");
      expect((await f.api().execute({ type: "play", commandId: "cue", category: "system", priority: "normal", issuedAtEpochMs: 1, asset: { assetId: "cue", kind: "system" }, fallback: { caption: "Ready" } })).status).toBe("disabled");
    });
    expect(f.factory).not.toHaveBeenCalled();
    expect(f.api().caption).toBe("Ready");
  });
  it("attaches emitter/listener estimates and stops emitters on cleanup", async () => {
    const f = fixture();
    await act(async () => {
      await f.api().activate(true);
      await f.api().execute({ type: "play", commandId: "loop", category: "sfx", priority: "normal", issuedAtEpochMs: 1, asset: { assetId: "cue", kind: "buffer", uri: "/cue.wav" } }, "source");
    });
    expect(f.port.execute).toHaveBeenCalledWith(expect.objectContaining({ spatial: expect.objectContaining({ pan: 1 }) }));
    f.unmount(); expect(f.port.stopAll).toHaveBeenCalled();
  });
  it("keeps volume preferences before activation, validates values and handles missing emitters", async () => {
    const f = fixture();
    await act(async () => {
      expect((await f.api().activate(false)).status).toBe("waiting-for-user-activation");
      expect((await f.api().execute({ type: "stop", commandId: "stop", category: "sfx", priority: "normal", issuedAtEpochMs: 1 })).status).toBe("waiting-for-user-activation");
    });
    act(() => { f.api().setMuted(true); f.api().setVolume("music", 0.2); });
    await act(async () => { expect((await f.api().activate(true)).status).toBe("muted"); });
    expect(() => f.api().setVolume("music", NaN)).toThrow();
    act(() => f.api().setMuted(false));
    await act(async () => {
      await f.api().activate(true);
      expect((await f.api().execute({ type: "play", commandId: "missing", category: "sfx", priority: "normal", issuedAtEpochMs: 1, asset: { assetId: "a", kind: "buffer" } }, "missing")).status).toBe("unavailable");
    });
    expect(f.port.setVolume).toHaveBeenCalledWith("music", 0.2);
    act(() => { f.api().updateEmitter("source", [2, 0, 0]); f.api().updateEmitter("absent", [0, 0, 0]); f.api().stopAll(); });
  });
  it("bridges Player System presentation commands and publishes runtime captions", async () => {
    let api!: ReturnType<typeof useGameAudio>;
    let cue!: ReturnType<typeof usePlayerSystemAudioCue>;
    let report!: (event: { caption: string }) => void;
    const port: GameAudioRuntimePort = { activate: async () => ({ status: "ready" }), execute: vi.fn(async () => ({ status: "played" })), dispose: async () => {}, setMuted: vi.fn(), setVolume: vi.fn(), setFlags: vi.fn(), updateSpatial: vi.fn(), stopAll: () => 0 };
    function Probe() { api = useGameAudio(); cue = usePlayerSystemAudioCue(); return null; }
    const onCaption = vi.fn();
    render(createElement(GameAudioProvider, { flags: { foundation: true, reactProvider: true }, onCaption, createRuntime: notify => { report = notify; return port; } }, createElement(Probe)));
    await act(async () => { await api.activate(true); await cue({ type: "play", commandId: "system", category: "sfx", priority: "critical", issuedAtEpochMs: 1, asset: { assetId: "a", kind: "system" } }); });
    expect(port.execute).toHaveBeenCalledWith(expect.objectContaining({ category: "system", bus: "system" }));
    act(() => report({ caption: "Warning" }));
    expect(onCaption).toHaveBeenCalledWith("Warning");
    expect(api.caption).toBe("Warning");
  });
});
