# ADR 0003: Capability-Led Audio Presentation

Status: Accepted

Context: Story 899 requires optional product controls and Player System diagnostics
without confusing the public demo entitlement with product grants.

Decision: Require explicit host-evaluated `game.audio.controls` and
`game.audio.diagnostics` decisions for new optional hooks. Recheck current grants
on every action/read, sanitize snapshots and stop polling on revocation/unmount.
Reuse core System-cue defaults and cooldown admission instead of duplicating
policy. Retain the existing host-owned low-level provider API.

Consequences: The package provisions no capability and owns no player/world state.
Both foundation and `game.audio.react-provider.enabled` must be true. Provider
rollback is projected as foundation=false at the runtime port. Captions and
mandatory non-audio fallbacks remain available when audio is disabled.
