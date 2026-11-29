// Spec for the 12 UI kit pictures under public/assets/ui.
// Each entry fixes the exact pixel size of its fitted PNG and its nine-slice border widths.
// Non-nine-sliced entries carry zero borders.

export interface KitBorder {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface KitSpec {
  name: string;
  width: number;
  height: number;
  nineSlice: boolean;
  border: KitBorder;
}

const sliced = (name: string, width: number, height: number): KitSpec => ({
  name,
  width,
  height,
  nineSlice: true,
  border: { left: 12, right: 12, top: 12, bottom: 12 },
});

const flat = (name: string, width: number, height: number): KitSpec => ({
  name,
  width,
  height,
  nineSlice: false,
  border: { left: 0, right: 0, top: 0, bottom: 0 },
});

export const UI_KIT_SPEC: KitSpec[] = [
  sliced('panel-normal', 96, 96),
  sliced('panel-pressed', 96, 96),
  sliced('panel-disabled', 96, 96),
  sliced('button-normal', 96, 48),
  sliced('button-pressed', 96, 48),
  sliced('button-disabled', 96, 48),
  sliced('tab', 96, 40),
  flat('empty-state', 128, 96),
  flat('icon-dialogue', 32, 32),
  flat('icon-action', 32, 32),
  flat('icon-item', 32, 32),
  flat('icon-discovery', 32, 32),
];
