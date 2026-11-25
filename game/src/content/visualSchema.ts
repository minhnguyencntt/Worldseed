import { z } from 'zod';
import { effectSchema } from './effectSchema';

export const RAMP_COUNT = 8;
export const RAMP_SIZE = 6;
export const MAX_TOTAL_COLOURS = 48;
export const ALLOWED_FONTS = ['press-start-2p', 'vt323'] as const;
export const FRAME_VARIANTS = ['bar', 'panel', 'plaque', 'parchment', 'slot', 'button'] as const;
export const RENDERING_MODES = ['pixel'] as const;
export const ROLE_NAMES = ['surface', 'surfaceRaised', 'text', 'textMuted', 'accent', 'accentText', 'danger', 'focus'] as const;
export const HEX_COLOUR = /^#[0-9a-fA-F]{6}$/;

const roleSchema = z.object({ ramp: z.string(), step: z.number() });

const paletteSchema = z
  .object({
    ramps: z.record(z.string(), z.array(z.string().regex(HEX_COLOUR, 'colour must be #RRGGBB'))),
    roles: z.object({
      surface: roleSchema,
      surfaceRaised: roleSchema,
      text: roleSchema,
      textMuted: roleSchema,
      accent: roleSchema,
      accentText: roleSchema,
      danger: roleSchema,
      focus: roleSchema,
    }),
  })
  .superRefine((palette, ctx) => {
    const rampEntries = Object.entries(palette.ramps);
    const total = rampEntries.reduce((sum, [, colours]) => sum + colours.length, 0);
    if (total > MAX_TOTAL_COLOURS) {
      ctx.addIssue({ code: 'custom', path: ['ramps'], message: 'palette has more than 48 colours in total' });
    }
    if (rampEntries.length !== RAMP_COUNT) {
      ctx.addIssue({ code: 'custom', path: ['ramps'], message: 'palette must define exactly 8 ramps' });
    }
    for (const [name, colours] of rampEntries) {
      if (colours.length !== RAMP_SIZE) {
        ctx.addIssue({ code: 'custom', path: ['ramps', name], message: 'ramp must hold exactly 6 colours' });
      }
    }
    for (const roleName of ROLE_NAMES) {
      const role = palette.roles[roleName];
      const ramp: string[] | undefined = palette.ramps[role.ramp];
      if (ramp === undefined) {
        ctx.addIssue({
          code: 'custom',
          path: ['roles', roleName],
          message: `role points at unknown ramp ${role.ramp}`,
        });
      }
      if (!Number.isInteger(role.step) || role.step < 1 || role.step > 6) {
        ctx.addIssue({ code: 'custom', path: ['roles', roleName], message: 'role step must be 1-6' });
      }
    }
  });

export const worldVisualSchema = z.object({
  tags: z.object({ genre: z.string(), setting: z.string(), period: z.string(), mood: z.string() }),
  palette: paletteSchema,
  typography: z.object({ display: z.enum(ALLOWED_FONTS), body: z.enum(ALLOWED_FONTS) }),
  frames: z.object({ variant: z.enum(FRAME_VARIANTS) }),
  rendering: z.enum(RENDERING_MODES),
  ambience: z.array(effectSchema),
});

export type WorldVisual = z.infer<typeof worldVisualSchema>;
