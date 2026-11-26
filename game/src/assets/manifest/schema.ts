import { z } from 'zod';

const dimensionsSchema = z.object({
  width: z.number().int().positive(),
  height: z.number().int().positive(),
});

const originSchema = z.object({
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
});

export const boundsSchema = z.object({
  x: z.number(),
  y: z.number(),
  width: z.number().positive(),
  height: z.number().positive(),
});

const frameSpecSchema = z.object({
  frameWidth: z.number().int().positive(),
  frameHeight: z.number().int().positive(),
  frameCount: z.number().int().positive(),
  margin: z.number().int().nonnegative().optional(),
  spacing: z.number().int().nonnegative().optional(),
});

const animationSchema = z
  .object({
    frames: z.array(z.number().int().nonnegative()).nonempty(),
    frameRate: z.number().positive(),
    repeat: z.number().int().min(-1).default(-1),
  })
  .superRefine((anim, ctx) => {
    const seen = new Set<number>();
    const animId = ctx.path[ctx.path.length - 1];
    anim.frames.forEach((frame, i) => {
      if (seen.has(frame)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [animId, 'frames', i],
          message: `animation '${animId}' repeats frame ${frame}`,
        });
      }
      seen.add(frame);
    });
  });

// A bare frame list and a { frames } object with no frameRate are the same clip.
// Timing stays on the parsed def so playback still has a frame rate.
const LIST_CLIP_TIMING: Record<string, { frameRate: number; repeat: number }> = {
  idle: { frameRate: 4, repeat: -1 },
  'walk-left': { frameRate: 10, repeat: -1 },
  'walk-right': { frameRate: 10, repeat: -1 },
  interact: { frameRate: 8, repeat: 0 },
};

function listClipTiming(name: string): { frameRate: number; repeat: number } {
  return LIST_CLIP_TIMING[name] ?? { frameRate: 8, repeat: -1 };
}

// A { frames } clip with no frameRate is the same shape as a bare list: playback timing
// is filled here, and the generator may still write the frames-only object.
function framesOnlyClip(clip: unknown): { frames: unknown; repeat?: unknown } | undefined {
  if (!clip || typeof clip !== 'object' || Array.isArray(clip)) return undefined;
  const record = clip as { frames?: unknown; frameRate?: unknown; repeat?: unknown };
  if (!Array.isArray(record.frames) || record.frameRate !== undefined) return undefined;
  return { frames: record.frames, repeat: record.repeat };
}

function normalizeAnimationLists(value: unknown): unknown {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
  const normalized: Record<string, unknown> = {};
  for (const [name, clip] of Object.entries(value)) {
    const timing = listClipTiming(name);
    const framesOnly = framesOnlyClip(clip);
    if (Array.isArray(clip)) {
      normalized[name] = { frames: clip, frameRate: timing.frameRate, repeat: timing.repeat };
    } else if (framesOnly) {
      normalized[name] = {
        frames: framesOnly.frames,
        frameRate: timing.frameRate,
        repeat: typeof framesOnly.repeat === 'number' ? framesOnly.repeat : timing.repeat,
      };
    } else {
      normalized[name] = clip;
    }
  }
  return normalized;
}

export const assetSchema = z
  .object({
    id: z.string().min(1),
    path: z.string().min(1),
    type: z.enum(['image', 'spritesheet', 'audio']),
    dimensions: dimensionsSchema.optional(),
    frames: frameSpecSchema.optional(),
    animations: z.preprocess(normalizeAnimationLists, z.record(z.string(), animationSchema).optional()),
    origin: originSchema.optional(),
    interactionBounds: boundsSchema.optional(),
  })
  .superRefine((asset, ctx) => {
    if (asset.type !== 'spritesheet') return;
    if (asset.frames === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['frames'],
        message: 'spritesheet assets require frames',
      });
    }
    if (asset.dimensions === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['dimensions'],
        message: 'spritesheet assets require dimensions',
      });
    }
    const frames = asset.frames;
    if (frames && asset.dimensions) {
      const { frameWidth, frameHeight, frameCount } = frames;
      if (frameWidth * frameCount > asset.dimensions.width) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['frames', 'frameCount'],
          message: 'frameCount exceeds sheet width',
        });
      }
      if (frameHeight > asset.dimensions.height) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['frames', 'frameHeight'],
          message: 'frameHeight exceeds sheet height',
        });
      }
    }
    if (frames) {
      for (const [name, anim] of Object.entries(asset.animations ?? {})) {
        if (anim.frames.some((index) => index >= frames.frameCount)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['animations', name, 'frames'],
            message: 'animation frame out of range',
          });
        }
      }
    }
  })
  .superRefine((entry, ctx) => {
    if (!entry.frames || !entry.animations) return;
    const count = entry.frames.frameCount;
    Object.entries(entry.animations).forEach(([id, anim], a) => {
      anim.frames.forEach((frame, i) => {
        if (frame < 0 || frame >= count) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['animations', a, id, 'frames', i],
            message: `animation '${id}' frame ${frame} is outside 0..${count - 1}`,
          });
        }
      });
    });
  });

export const manifestSchema = z.object({
  version: z.literal(1),
  assets: z.array(assetSchema),
});

type Dimensions = z.infer<typeof dimensionsSchema>;
export type Origin = z.infer<typeof originSchema>;
type InteractionBounds = z.infer<typeof boundsSchema>;
export type FrameSpec = z.infer<typeof frameSpecSchema>;
export type AnimationDef = z.infer<typeof animationSchema>;
export type AssetEntry = z.infer<typeof assetSchema>;
export type AssetManifest = z.infer<typeof manifestSchema>;
