import Phaser from 'phaser';
import './ui/screen.css';
import { createStartLayout } from './ui/StartLayout';
import { BOY_LINES } from './ui/Dialogue';

class BootScene extends Phaser.Scene {
  constructor() {
    super('boot');
  }
}

const layout = createStartLayout({
  title: 'WORLDSEED',
  tagline: 'Plant a seed. Grow a world.',
  dialogue: BOY_LINES,
  button: 'Start adventure',
});
document.getElementById('game')!.replaceChildren(layout.root);

new Phaser.Game({
  type: Phaser.AUTO,
  parent: layout.sceneHost,
  pixelArt: true,
  transparent: true,
  scale: { mode: Phaser.Scale.RESIZE, width: '100%', height: '100%' },
  scene: [BootScene],
});
