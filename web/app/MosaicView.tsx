"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Mosaic } from "@/lib/types";
import styles from "./MosaicView.module.css";

const FRAME_COLS = 4;
const FRAME_ROWS = 3;
const FRAME_RATIO = FRAME_COLS / FRAME_ROWS;
const REVEAL_FRAMES = 4;
const FRAME_INTERVAL_MS = 40;

function Layer({ mosaic, active }: { mosaic: Mosaic; active: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  // Crop around the center before resampling onto a grid that fits the frame.
  // This keeps the same framing as the reveal and prevents CSS from cutting cells.
  const cropWidth = Math.min(mosaic.cols, mosaic.rows * FRAME_RATIO);
  const cropHeight = cropWidth / FRAME_RATIO;
  const gridScale = Math.max(1, Math.round(cropWidth / FRAME_COLS));
  const width = gridScale * FRAME_COLS;
  const height = gridScale * FRAME_ROWS;

  useLayoutEffect(() => {
    const target = ref.current?.getContext("2d");
    if (!target) return;
    const source = document.createElement("canvas");
    source.width = mosaic.cols;
    source.height = mosaic.rows;
    const pixels = source.getContext("2d");
    if (!pixels) return;

    mosaic.colors.forEach((color, i) => {
      pixels.fillStyle = color;
      pixels.fillRect(i % mosaic.cols, Math.floor(i / mosaic.cols), 1, 1);
    });

    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const frame = active && !motion.matches ? document.createElement("canvas") : undefined;
    if (frame) {
      frame.width = width;
      frame.height = height;
    }
    target.clearRect(0, 0, width, height);
    const destination = frame?.getContext("2d") ?? target;
    destination.imageSmoothingQuality = "high";
    destination.drawImage(
      source,
      (mosaic.cols - cropWidth) / 2,
      (mosaic.rows - cropHeight) / 2,
      cropWidth,
      cropHeight,
      0,
      0,
      width,
      height,
    );
    if (!frame || destination === target) return;

    const cellsByFrame: number[][] = Array.from({ length: REVEAL_FRAMES }, () => []);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        // Reveal one cell per 2×2 block per frame and vary the order across blocks.
        const offset = Math.floor(x / 2) ^ (Math.floor(y / 2) * 3);
        const cell = (x % 2) + (y % 2) * 2;
        cellsByFrame[(cell + offset) % REVEAL_FRAMES].push(y * width + x);
      }
    }

    const paintCells = (cells: number[]) => {
      for (const index of cells) {
        const x = index % width;
        const y = Math.floor(index / width);
        target.drawImage(frame, x, y, 1, 1, x, y, 1, 1);
      }
    };

    paintCells(cellsByFrame[0]);
    const start = performance.now();
    let nextFrame = 1;
    function reveal(now: number) {
      const frameToReveal = motion.matches
        ? REVEAL_FRAMES - 1
        : Math.min(REVEAL_FRAMES - 1, Math.floor((now - start) / FRAME_INTERVAL_MS));
      while (nextFrame <= frameToReveal) {
        paintCells(cellsByFrame[nextFrame]);
        nextFrame++;
      }
      if (nextFrame < REVEAL_FRAMES) request = requestAnimationFrame(reveal);
    }
    let request = requestAnimationFrame(reveal);
    return () => cancelAnimationFrame(request);
  }, [active, mosaic, cropWidth, cropHeight, width, height]);

  return (
    <canvas
      className={`layer ${styles.tiles}`}
      ref={ref}
      width={width}
      height={height}
    />
  );
}

export default function MosaicView({ mosaic, photo, label }: { mosaic: Mosaic | null; photo?: string; label: string }) {
  const [layers, setLayers] = useState<{ key: number; mosaic: Mosaic }[]>(mosaic ? [{ key: 0, mosaic }] : []);
  const [loadedPhoto, setLoadedPhoto] = useState<string>();
  const photoLoaded = Boolean(photo && loadedPhoto === photo);

  useEffect(() => {
    setLayers((prev) => {
      if (!mosaic) return prev.length ? [] : prev;
      const top = prev[prev.length - 1];
      if (!top) return [{ key: 0, mosaic }];
      if (
        top.mosaic.cols === mosaic.cols &&
        top.mosaic.rows === mosaic.rows &&
        top.mosaic.colors.every((color, index) => color === mosaic.colors[index])
      ) {
        return prev;
      }
      return [top, { key: top.key + 1, mosaic }];
    });
  }, [mosaic]);

  return (
    <figure className="mosaic" style={{ aspectRatio: `${FRAME_COLS} / ${FRAME_ROWS}` }} role="img" aria-label={label}>
      {layers.map((l, i) => (
        <Layer key={l.key} mosaic={l.mosaic} active={!photoLoaded && i === layers.length - 1} />
      ))}
      {photo && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={photo}
          src={photo}
          alt=""
          className={`layer photo ${photoLoaded ? "loaded" : ""}`}
          onLoad={() => setLoadedPhoto(photo)}
        />
      )}
    </figure>
  );
}
