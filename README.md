# @plasius/game-audio-react

## Optional Product Hooks

Pass host-evaluated remote `capabilities` decisions to the provider:
`{ "game.audio.controls": true, "game.audio.diagnostics": true }` only when those
specific capabilities were granted. Missing, false and truthy non-booleans deny.
Never substitute the public studio/demo capability or infer a grant locally.

`useGameAudioControls()` exposes `allowed`, activation, mute, category volume,
stop and `applyReducedIntensity()` using the shared conservative core preset.
Actions recheck current permission, including stale callbacks after revocation.
`useGameAudioDiagnostics(intervalMs)` returns a content-free snapshot or null;
polling defaults to 1000ms (250..10000), stops when permission/flags are revoked,
and cleans up on unmount. Only bounded counts, mute/pause/duck state and known bus
volumes are projected. Adapter ports may optionally expose `snapshot()`.

`usePlayerSystemCue()` accepts the core System-cue input: a named cue class,
stable identity, asset and mandatory caption/visual/haptic/persistent fallback.
The core builder supplies conservative gain, priority and cooldown; the runtime
owns repeated-cue suppression. Existing `usePlayerSystemAudioCue()` remains a
compatible lower-level bridge. World/player authority remains in the host.

See [capability design](docs/design/capability-audio-controls.md) and
[ADR 0003](docs/adrs/adr-0003-capability-led-audio-presentation.md).

## Runtime Provider

Wrap a host in `GameAudioProvider` with fresh remote `flags` and a stable
`createRuntime(onCaption)` factory returning `createWebAudioRuntime` from the
published web package. The factory runs only on user activation. Pass
`onCaption` to the runtime. Route-level dynamic imports keep the graph off the
initial site load. Provider cleanup stops and disposes the adapter, including
React StrictMode and route changes.

`useGameAudio()` exposes activation, command dispatch, mute, category volume,
stop, and the current accessible caption. `useGameAudioListener(position)` and
`useGameAudioEmitter(id, position)` bind world poses; pass an emitter ID to
`execute(command, emitterId)` to apply scene estimates. Provider `obstacles`
accepts scene bounds from `@plasius/game-audio-spatial`. Moving a registered
emitter updates existing voices; unmount stops its commands. Registrations are
bounded and token-owned so stale cleanup cannot remove a newer registration.
If playback succeeds after its emitter unmounts or is replaced, the provider
requests a targeted stop on the original runtime. The replacement never inherits
the pending command or its spatial updates. Use distinct command IDs for
concurrent playback so the runtime can stop each voice independently.
`usePlayerSystemAudioCue()` routes presentation commands to the System bus.

Hosts evaluate `game.audio.controls` and `game.audio.diagnostics` capabilities
before exposing controls or diagnostics. The provider requires foundation and
React rollout flags, and delegates category rollout to the runtime. Captions
remain available when playback is disabled. Do not send caption text to telemetry.

[![npm version](https://img.shields.io/npm/v/@plasius/game-audio-react.svg)](https://www.npmjs.com/package/@plasius/game-audio-react)
[![Build Status](https://img.shields.io/github/actions/workflow/status/Plasius-LTD/game-audio-react/ci.yml?branch=main&label=build&style=flat)](https://github.com/Plasius-LTD/game-audio-react/actions/workflows/ci.yml)
[![coverage](https://img.shields.io/codecov/c/github/Plasius-LTD/game-audio-react)](https://codecov.io/gh/Plasius-LTD/game-audio-react)
[![License](https://img.shields.io/github/license/Plasius-LTD/game-audio-react)](./LICENSE)
[![Code of Conduct](https://img.shields.io/badge/code%20of%20conduct-yes-blue.svg)](./CODE_OF_CONDUCT.md)
[![Security Policy](https://img.shields.io/badge/security%20policy-yes-orange.svg)](./SECURITY.md)
[![Changelog](https://img.shields.io/badge/changelog-md-blue.svg)](./CHANGELOG.md)

React integration scaffold for Plasius game audio runtime packages.

Apache-2.0. ESM + CJS builds. TypeScript types included.

## Installation

```bash
npm install @plasius/game-audio-react
```

## Scope

This repository is part of the Plasius in-game audio package suite.

It owns:

- React provider and hook contract descriptors
- listener pose and emitter registration integration points
- caption fallback and preference control metadata
- Player System cue and diagnostic integration boundary

It does not own game-world authority, speech provider credentials, raw TTS generation, or product-specific feature-flag evaluation.

## Feature Flag

- `game.audio.react-provider.enabled`

## Usage

```ts
import {
  packageDescriptor,
  GAME_AUDIO_REACT_PACKAGE,
  GAME_AUDIO_REACT_FEATURE_FLAG_ID,
} from "@plasius/game-audio-react";

console.log(packageDescriptor.packageName === GAME_AUDIO_REACT_PACKAGE);
console.log(packageDescriptor.featureFlagId === GAME_AUDIO_REACT_FEATURE_FLAG_ID);
```

## Development

```bash
npm install
npm run build
npm test
npm run test:coverage
npm run pack:check
```

## Governance

- Architecture decisions: [docs/adrs](./docs/adrs)
- Security policy: [SECURITY.md](./SECURITY.md)
- Code of conduct: [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md)
- CLA and legal docs: [legal](./legal)

## License

Apache-2.0
<!-- BEGIN PLASIUS RELEASE INTEGRITY -->
## Release integrity

Production package publication runs only from `.github/workflows/cd.yml` on
protected `main`. The job verifies that the prepared commit is still the
current main commit and has an exact successful `ci.yml` push result before it
mutates release state. Public package CI runs on GitHub-hosted capacity so it
cannot execute on company-managed runners. npm publication runs on
GitHub-hosted Node.js 24 with
npm 11.5.1 or newer, uses the protected `production` environment and
short-lived npm OIDC with provenance, and has no long-lived npm write-token
fallback. Rollback disables CD; it never rewrites published package history.
<!-- END PLASIUS RELEASE INTEGRITY -->
