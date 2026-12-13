// Date grid on the calendar images: centre of the first cell and spacing, in image pixels.
// All 12 months share one template, so there is one set per image size.
export const LAYOUT = {
  desktop: { w: 2560, h: 1440, x0: 1808, y0: 609, dx: 107, dy: 92.6 },
  mobile: { w: 640, h: 1138, x0: 330, y0: 863, dx: 44, dy: 38 },
};

export const daysInMonth = month => new Date(2027, month + 1, 0).getDate();

// Percent box (centre point + size) for a day's cell on the image.
export function cellRect(month, day, kind) {
  const L = LAYOUT[kind];
  const i = new Date(2027, month, 1).getDay() + day - 1;
  return {
    left: (L.x0 + (i % 7) * L.dx) / L.w * 100,
    top: (L.y0 + Math.floor(i / 7) * L.dy) / L.h * 100,
    width: L.dx / L.w * 100,
    height: L.dy / L.h * 100,
  };
}
