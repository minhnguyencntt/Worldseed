## Decision: the open-window view is its own UI module

**Context:** The window gets an OPEN action that shows a blocking view with art, animated birds, a line of text and BACK. The room must stay as it was underneath.

**Decision:** Put the view in `game/frontend/src/ui/windowView.ts`, in the interface layer, following the existing dialog and overlay patterns. The object action menu offers OPEN only for the window. `RoomScene.ts` and `main.ts` connect opening, closing and cleanup. Opening the view does not change the scene or move the boy.

**Consequences:** The view can be tested on its own, and BACK only has to remove it. It must block input to the room, reserve space for the top-right HUD buttons, and be removed on scene change and START OVER.