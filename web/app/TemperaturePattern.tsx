import type { CSSProperties } from "react";
import styles from "./Home.module.css";

const width = 1680;
const height = 1056;
// Half-extents of the actual artwork about the center of its 24px viewBox.
type Icon = { id: string; ink: [number, number]; family?: string; scale?: number; tilt: number };
const hot: Icon[] = [
  { id: "fire", ink: [9, 10], tilt: 14 },
  { id: "sun", ink: [10, 10], scale: 1.1, tilt: 30 },
  { id: "cloud-sun", ink: [12, 12], family: "cloud", tilt: 12 },
  { id: "coffee", ink: [10, 8], family: "cup", tilt: 15 },
  { id: "tea-sharp", ink: [10, 12], family: "cup", tilt: 12 },
  { id: "sunglasses", ink: [10, 8], tilt: 24 },
  { id: "thermometer", ink: [7, 10], scale: 1.12, tilt: 24 },
];
const cold: Icon[] = [
  { id: "snowflake", ink: [12, 12], scale: 0.92, tilt: 30 },
  { id: "tree-pine", ink: [9, 10], tilt: 12 },
  { id: "wind", ink: [10, 11], tilt: 21 },
  { id: "cloud-moon", ink: [10, 10], family: "cloud", tilt: 12 },
  { id: "moon", ink: [10, 10], tilt: 30 },
  { id: "cloud", ink: [12, 8], family: "cloud", tilt: 12 },
  { id: "waves", ink: [10, 8], tilt: 18 },
];

// Stable spacing, including across tile edges, so a loop has no visible seam.
function scatter() {
  let seed = 1471;
  function random() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const stamps: { x: number; y: number; size: number; angle: number; halfWidth: number; halfHeight: number; icon: Icon; warm: boolean }[] = [];
  const sizes = [36, 40, 44, 48, 54];
  for (let attempt = 0; attempt < 10000 && stamps.length < 510; attempt++) {
    // Rotate through the catalog; a crowded patch can't force a run of one shape.
    const warm = attempt % 2 === 0;
    const group = warm ? hot : cold;
    const icon = group[Math.floor(attempt / 2) % group.length];
    const size = Math.max(36, Math.round(sizes[Math.floor(random() * sizes.length)] * (icon.scale ?? 1)));
    const angle = Math.round((random() * 2 - 1) * icon.tilt);
    const radians = Math.abs(angle) * Math.PI / 180;
    const cosine = Math.cos(radians) * size / 24;
    const sine = Math.sin(radians) * size / 24;
    const [rx, ry] = icon.ink;
    const halfWidth = Math.ceil(rx * cosine + ry * sine);
    const halfHeight = Math.ceil(ry * cosine + rx * sine);
    const x = halfWidth + Math.floor(random() * (width - 2 * halfWidth));
    const y = halfHeight + Math.floor(random() * (height - 2 * halfHeight));
    if (stamps.some(other => {
      const dx = Math.min(Math.abs(x - other.x), width - Math.abs(x - other.x));
      const dy = Math.min(Math.abs(y - other.y), height - Math.abs(y - other.y));
      if (dx < halfWidth + other.halfWidth + 4 && dy < halfHeight + other.halfHeight + 4) return true;
      const distanceSquared = dx * dx + dy * dy;
      if (icon.id === other.icon.id) return distanceSquared < 158 ** 2;
      return icon.family !== undefined && icon.family === other.icon.family && distanceSquared < 118 ** 2;
    })) continue;
    stamps.push({ x, y, size, angle, halfWidth, halfHeight, icon, warm });
  }
  return stamps;
}

const stamps = scatter();

export default function TemperaturePattern() {
  return (
    <svg className={styles.pattern} style={{ "--pattern-period": `${height}px` } as CSSProperties} focusable="false">
      <defs>
        <pattern id="temperature-field" width={width} height={height} patternUnits="userSpaceOnUse">
          {stamps.map(({ x, y, size, angle, icon, warm }) => (
            <use
              key={`${x}-${y}`}
              href={`/temperature-icons.svg#${icon.id}`}
              x={x - size / 2}
              y={y - size / 2}
              width={size}
              height={size}
              transform={`rotate(${angle} ${x} ${y})`}
              fill="currentColor"
              className={warm ? styles.warmStamp : styles.coldStamp}
            />
          ))}
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#temperature-field)" />
    </svg>
  );
}
