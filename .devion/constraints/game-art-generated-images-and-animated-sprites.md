# Worldseed — Game Art: Generated Images and Animated Sprites

## 1. Rule

Worldseed's art is generated, not drawn in code.

- Scenes, backgrounds, characters, portraits, creatures, items, icons and decorations are made with the image generation tool (Cursor's `GenerateImage`). Tickets that make art are `graphic` tickets.
- Anything that moves in the game world (characters, creatures, effects such as sparkles, fire, water or leaves) is an animated sprite: a sprite sheet of frames played as a Phaser animation.
- Drawing art in code (Phaser Graphics shapes, canvas drawing, pixel arrays) is allowed only when generation cannot do the job, and the ticket says why. Typical cases: thin frames and borders that must stretch to any size, simple UI shapes, debug and placeholder art while the real art is generated.

## 2. One consistent style

- Every prompt names the same style: fantasy pixel art, warm natural light, a limited palette, clean dark outlines, no blur, no photographic detail.
- Each recurring character has one fixed description, written once in `game/frontend/src/art/characters.md` and copied word for word into every prompt that shows the character. For example, the boy: brown spiky hair, green tunic, brown backpack with a bedroll, brown boots, wooden walking staff.
- A new image is compared with the images already in the game before it is kept. An image that does not match the style or the character description is generated again.
- Images never contain text. Titles, labels, dialogue and numbers are live text in the game's pixel font, so they can be translated, scaled and read. Decoration around a title (vines, sprouts, stone) may be an image.

## 3. Preparing a generated image

The generator gives large square images in a pixel-art style, not true pixel art. Before an image goes into the game:

1. Crop to what is needed.
2. Downscale with nearest-neighbour to the game's true pixel size (for example a scene of 320x180, a portrait of 48x48, a character of 32x48), so every art pixel is one game pixel.
3. Reduce to the game's palette when colours drift.
4. Make the background transparent for anything that is not a full scene (characters, portraits, items, decorations). Ask the generator for a plain flat background colour and remove it, then check that no halo of that colour is left at the edges.
5. Compress: WebP or optimised PNG, at most 300 KB per image and usually far less.
6. Keep the prompt that made the image next to it (`<name>.prompt.txt`), so it can be generated again in the same style.

In the game, art is rendered crisp: pixel art mode on, no smoothing, integer scaling of the art.

## 4. Animated sprites

- A moving thing is a sprite sheet: all frames of one animation in one image, on a fixed grid of equal cells (for example 32x48 per frame), with the character in the same place and at the same size in every cell, feet on the same line.
- Generate the whole sheet in one image (ask for "a sprite sheet of N frames in one row, same character, same size, plain background") rather than one image per frame, so the frames match. Then slice it on the grid and check that the character does not jump between frames; fix or regenerate frames that do.
- Each sheet has its frame size, frame count and frame rate written next to it (`<name>.json`), and the game builds its Phaser animations from that file.
- Minimum animations for a character on screen: idle (2–4 frames, slow). Others as the game needs them: walk (4–8), talk (2–3), react (2–4).
- Effects (sparkles, leaves, water, fire, light) are short looping sprite animations or particles that use sprite frames, not shapes drawn in code.
- Tweens move, fade and scale whole objects (a panel sliding in, a camera pan, a button press). They do not replace frame animation for characters.
- All animation pauses or reduces to a still frame when the player prefers reduced motion.

## 5. Checks

- Every image in the game has its prompt file, and every sprite sheet its frame data.
- No image is over 300 KB, and none is blurry when scaled.
- A recurring character looks the same in every image it appears in.
- No text is baked into an image.
- Art drawn in code is listed, each with the reason generation could not do it.
