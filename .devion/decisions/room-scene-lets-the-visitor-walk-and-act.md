# Decision: visitor mode in the room scene

## Context
The room scene is driven by player taps and keys. A visit game needs object actions to be requested from outside the player's input, with a reported result and the ability to cancel.

## Decision
RoomScene gets a visitor mode with an entry point to request an action on an object and to cancel that request. Requests reuse the existing walk controller and object interaction path. While the mode is on, player taps and keys are ignored. Each request ends in at most one action and one report. A cancelled request produces neither after cancellation.

## Consequences
- Visitor and normal play share one movement and interaction path, so their behaviour stays consistent.
- The scene now has an externally callable contract that callers and tests depend on.
- Pending work must be tracked per request and invalidated on cancel and on scene shutdown.
- Input handlers must respect the mode, including any added later.
- Normal play is unchanged when the mode is off.