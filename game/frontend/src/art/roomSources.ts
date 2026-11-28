import type { FrameArtSource } from './types';
import { BACKGROUND_SOURCES } from './roomBackground';
import { FURNITURE_SOURCES } from './roomFurniture';

// Every room art source: four background pieces followed by nine furniture pieces.
export const ROOM_SOURCES: FrameArtSource[] = [...BACKGROUND_SOURCES, ...FURNITURE_SOURCES];
