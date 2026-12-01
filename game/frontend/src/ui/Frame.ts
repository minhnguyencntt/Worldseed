// Reusable wooden frame with metal corners. Art is drawn in CSS (frame.css):
// the border must stretch to any size, which generated images cannot do.
export type CornerName = 'tl' | 'tr' | 'bl' | 'br';
const CORNERS: CornerName[] = ['tl', 'tr', 'bl', 'br'];

export function createFrame(content: HTMLElement): HTMLElement {
  const frame = document.createElement('div');
  frame.className = 'frame';

  const body = document.createElement('div');
  body.className = 'frame__content';
  body.setAttribute('data-frame-content', '');
  body.appendChild(content);
  frame.appendChild(body);

  for (const name of CORNERS) {
    const corner = document.createElement('span');
    corner.className = `frame__corner frame__corner--${name}`;
    corner.setAttribute('data-frame-corner', name);
    corner.setAttribute('aria-hidden', 'true');
    frame.appendChild(corner);
  }
  return frame;
}
