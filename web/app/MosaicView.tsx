"use client";

import { useEffect, useRef, useState } from "react";
import type { Mosaic } from "@/lib/types";

// The hidden photo as big pixels. Each canvas is cols × rows real pixels,
// scaled up with CSS (image-rendering: pixelated). A sharper mosaic fades in
// over the previous one.
function Layer({ mosaic, fresh }: { mosaic: Mosaic; fresh: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    mosaic.colors.forEach((color, i) => {
      ctx.fillStyle = color;
      ctx.fillRect(i % mosaic.cols, Math.floor(i / mosaic.cols), 1, 1);
    });
  }, [mosaic]);
  return <canvas ref={ref} width={mosaic.cols} height={mosaic.rows} className={fresh ? "layer fresh" : "layer"} />;
}

export default function MosaicView({ mosaic, photo, label }: { mosaic: Mosaic; photo?: string; label: string }) {
  const [layers, setLayers] = useState<{ key: number; mosaic: Mosaic }[]>([{ key: 0, mosaic }]);

  useEffect(() => {
    setLayers((prev) => {
      const top = prev[prev.length - 1];
      if (top.mosaic.cols === mosaic.cols && top.mosaic.colors[0] === mosaic.colors[0]) return prev;
      return [top, { key: top.key + 1, mosaic }];
    });
  }, [mosaic]);

  return (
    <figure className="mosaic" style={{ aspectRatio: `${mosaic.cols} / ${mosaic.rows}` }} role="img" aria-label={label}>
      {layers.map((l, i) => (
        <Layer key={l.key} mosaic={l.mosaic} fresh={i > 0} />
      ))}
      {photo && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={photo} alt="" className="layer fresh photo" />
      )}
    </figure>
  );
}
