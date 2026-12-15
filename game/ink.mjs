export const ink = '#152432';
export const steel = '#536778';
export const mint = '#3cd3c2';
export const gold = '#ffca2f';

export function at(c, x, y, draw, scale = 1) {
  c.save();
  c.translate(x, y);
  c.scale(scale, scale);
  draw();
  c.restore();
}

export function pen(c) {
  function paint(fill, stroke, weight) {
    if (fill) {
      c.fillStyle = fill;
      c.fill();
    }
    if (stroke) {
      c.lineWidth = weight;
      c.strokeStyle = stroke;
      c.stroke();
    }
  }

  function shape(points, fill, stroke = ink, weight = 1) {
    c.beginPath();
    for (let i = 0; i < points.length; i += 2) c.lineTo(points[i], points[i + 1]);
    if (fill) c.closePath();
    paint(fill, stroke, weight);
  }

  function rect(x, y, w, h, fill, stroke = null, weight = 1) {
    c.beginPath();
    c.rect(x, y, w, h);
    paint(fill, stroke, weight);
  }

  function oval(x, y, rx, ry, fill, stroke = ink, weight = 1) {
    c.beginPath();
    c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    paint(fill, stroke, weight);
  }

  function fade(x, y, colors) {
    const g = c.createLinearGradient(0, 0, x, y);
    colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color));
    return g;
  }

  return { shape, rect, oval, fade, line: (points, color, w) => shape(points, null, color, w) };
}
