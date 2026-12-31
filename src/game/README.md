# `src/game/`

Reserved for pure, framework-independent game simulation modules:

- Match state machines & rules
- Fighter frame data & action definitions
- Combat **hitbox and hurtbox** calculations (intentionally kept separate from Rapier rigid-body physics)
- Input buffering & deterministic command parsing

No gameplay, fighters, or combat mechanics are implemented during the foundation phase.
