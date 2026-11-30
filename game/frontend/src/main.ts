import Phaser from 'phaser';
import './ui/screen.css';
import { createStartLayout } from './ui/StartLayout';

class BootScene extends Phaser.Scene {
  constructor() {
    super('boot');
  }
}

const layout = createStartLayout({
  title: 'WORLDSEED',
  tagline: 'Plant a seed. Grow a world.',
  dialogue: 'A small seed, a big world. Are you ready to begin your journey?',
  button: 'Start',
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
