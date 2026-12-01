# Capability-Led Audio Controls And Diagnostics

Story Plasius-LTD/plasius-ltd-site#899, Tasks #2/#39, Feature #889,
`game.audio.react-provider.enabled` plus foundation.

The host supplies evaluated remote decisions for `game.audio.controls` and
`game.audio.diagnostics`. Neither SDK metadata nor the public studio/demo
capability constitutes permission. Both optional product hooks deny by default
and recheck current decisions on every action/read. No capability is provisioned
by this package. Existing low-level hooks remain host-owned integration ports.

Controls expose mute, category volume, activation, stop and the shared reduced
intensity preset. Diagnostics polls only while explicitly permitted and projects
bounded counts, mute/pause/duck state and whitelisted bus volumes. It never exposes
captions, asset locations, world poses or raw adapter metadata. Polling stops on
revocation, flag rollback and unmount. React-provider rollback is projected to
foundation=false at the browser adapter boundary, preserving selective browser
category rollback without leaving React-owned voices running.

Player System presentation remains outside domain authority. A new typed cue hook
uses the published core System-cue builder, mandatory non-audio fallback and
conservative class cooldowns. The runtime's core policy owns duplicate/cooldown
admission. The existing play-command bridge remains compatible.
