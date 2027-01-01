import templateAsset from "@/assets/ain-templates.pdf.asset.json";
import regularAsset from "@/assets/LiberationSans-Regular.ttf.asset.json";
import boldAsset from "@/assets/LiberationSans-Bold.ttf.asset.json";
import { PDFDocument } from "pdf-lib";
import { loadPdfJs } from "./pdfjs";
import type { PdfAssets } from "./generate";

let cache: Promise<PdfAssets> | null = null;
const recoloredTemplates = new Map<string, Promise<Uint8Array>>();
const MAX_CACHED_RECOLORS = 3;

async function bytes(url: string): Promise<Uint8Array> {
  const res = await fetch(url);
  if (!res.ok)
    throw new Error(
      "The original letterhead or fonts are unavailable in this project. Re-upload the source PDF and fonts to restore previews and downloads.",
    );
  return new Uint8Array(await res.arrayBuffer());
}

function hslFromHex(hex: string) {
  const red = Number.parseInt(hex.slice(1, 3), 16) / 255;
  const green = Number.parseInt(hex.slice(3, 5), 16) / 255;
  const blue = Number.parseInt(hex.slice(5, 7), 16) / 255;
  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  const delta = max - min;
  const lightness = (max + min) / 2;
  let hue = 0;
  let saturation = 0;

  if (delta > 0) {
    saturation = delta / (1 - Math.abs(2 * lightness - 1));
    if (max === red) hue = ((green - blue) / delta) % 6;
    else if (max === green) hue = (blue - red) / delta + 2;
    else hue = (red - green) / delta + 4;
    hue *= 60;
    if (hue < 0) hue += 360;
  }

  return { hue, saturation, lightness };
}

function rgbFromHsl(hue: number, saturation: number, lightness: number) {
  const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation;
  const segment = hue / 60;
  const secondary = chroma * (1 - Math.abs((segment % 2) - 1));
  const [red, green, blue] =
    segment < 1
      ? [chroma, secondary, 0]
      : segment < 2
        ? [secondary, chroma, 0]
        : segment < 3
          ? [0, chroma, secondary]
          : segment < 4
            ? [0, secondary, chroma]
            : segment < 5
              ? [secondary, 0, chroma]
              : [chroma, 0, secondary];
  const offset = lightness - chroma / 2;
  return [
    Math.round((red + offset) * 255),
    Math.round((green + offset) * 255),
    Math.round((blue + offset) * 255),
  ] as const;
}

function isCornerTrianglePixel(x: number, y: number, width: number, height: number) {
  const normalizedX = x / width;
  const normalizedY = y / height;
  const band = 0.055;

  if (normalizedY > band) return false;

  const leftStart = 0.022;
  const leftWidth = 0.07;
  const inLeftTriangle =
    normalizedX >= leftStart && normalizedX <= leftStart + leftWidth * (1 - normalizedY / band);
  const rightWidth = 0.06;
  const inRightTriangle = normalizedX >= 1 - rightWidth * (1 - normalizedY / band);
  return inLeftTriangle || inRightTriangle;
}

function recolorAccentPixels(canvas: HTMLCanvasElement, hex: string) {
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Could not prepare the document color preview.");
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  const target = hslFromHex(hex);
  const data = pixels.data;

  for (let y = 0; y < canvas.height; y += 1) {
    for (let x = 0; x < canvas.width; x += 1) {
      const index = (y * canvas.width + x) * 4;
      const red = data[index]!;
      const green = data[index + 1]!;
      const blue = data[index + 2]!;
      const max = Math.max(red, green, blue);
      const min = Math.min(red, green, blue);
      const delta = max - min;
      if (delta < 12) continue;

      const hue =
        max === red
          ? (60 * ((green - blue) / delta) + 360) % 360
          : max === green
            ? 60 * ((blue - red) / delta + 2)
            : 60 * ((red - green) / delta + 4);
      const goldAccent = hue >= 32 && hue <= 68;
      const triangleAccent =
        hue >= 70 && hue <= 180 && isCornerTrianglePixel(x, y, canvas.width, canvas.height);
      if (!goldAccent && !triangleAccent) continue;

      const lightness = (max + min) / 510;
      if (lightness < 0.14 || lightness > 0.97) continue;
      const sourceSaturation = delta / (255 - Math.abs(2 * lightness * 255 - 255));
      const saturation = target.saturation * Math.min(1, sourceSaturation / 0.7);
      const targetLightness = Math.max(
        0.08,
        Math.min(0.96, target.lightness + (lightness - 0.68) * 0.8),
      );
      const [newRed, newGreen, newBlue] = rgbFromHsl(target.hue, saturation, targetLightness);
      data[index] = newRed;
      data[index + 1] = newGreen;
      data[index + 2] = newBlue;
    }
  }

  context.putImageData(pixels, 0, 0);
}

async function recolorTemplate(template: Uint8Array, hex: string): Promise<Uint8Array> {
  const pdfjs = await loadPdfJs();
  const source = await pdfjs.getDocument({ data: template.slice() }).promise;
  const output = await PDFDocument.create();
  const scale = 3;

  for (let pageNumber = 1; pageNumber <= source.numPages; pageNumber += 1) {
    const sourcePage = await source.getPage(pageNumber);
    const baseViewport = sourcePage.getViewport({ scale: 1 });
    const viewport = sourcePage.getViewport({ scale });
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Could not render the document letterhead.");
    await sourcePage.render({ canvas, canvasContext: context, viewport }).promise;
    recolorAccentPixels(canvas, hex);

    const png = await new Promise<Uint8Array>((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (!blob) {
          reject(new Error("Could not prepare the recolored document letterhead."));
          return;
        }
        void blob.arrayBuffer().then((buffer) => resolve(new Uint8Array(buffer)), reject);
      }, "image/png");
    });
    const image = await output.embedPng(png);
    const page = output.addPage([baseViewport.width, baseViewport.height]);
    page.drawImage(image, {
      x: 0,
      y: 0,
      width: baseViewport.width,
      height: baseViewport.height,
    });
    canvas.width = 0;
    canvas.height = 0;
    sourcePage.cleanup();
  }

  return output.save();
}

/** Loads original letterhead assets or a cached recolor of their yellow accents. */
export async function loadPdfAssets(documentColor = "original"): Promise<PdfAssets> {
  if (!cache) {
    cache = Promise.all([bytes(templateAsset.url), bytes(regularAsset.url), bytes(boldAsset.url)])
      .then(([template, regular, bold]) => ({ template, regular, bold }))
      .catch((e) => {
        cache = null;
        throw e;
      });
  }
  const assets = await cache;
  if (documentColor === "original" || !/^#[\da-f]{6}$/i.test(documentColor)) return assets;

  let recolored = recoloredTemplates.get(documentColor);
  if (!recolored) {
    if (recoloredTemplates.size >= MAX_CACHED_RECOLORS) {
      const oldest = recoloredTemplates.keys().next().value;
      if (oldest) recoloredTemplates.delete(oldest);
    }
    recolored = recolorTemplate(assets.template, documentColor).catch((error: unknown) => {
      recoloredTemplates.delete(documentColor);
      throw error;
    });
    recoloredTemplates.set(documentColor, recolored);
  }
  return { ...assets, template: await recolored };
}
