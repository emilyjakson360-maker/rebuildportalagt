import { createWorker, OEM, type Worker } from "tesseract.js";
import workerPath from "tesseract.js/dist/worker.min.js?url";

export interface OcrProgress {
  status: string;
  progress: number;
}

export interface OcrResult {
  text: string;
  confidence: number;
}

let workerPromise: Promise<Worker> | null = null;
let progressHandler: ((progress: OcrProgress) => void) | null = null;

function getWorker(): Promise<Worker> {
  if (!workerPromise) {
    const basePath = `${import.meta.env.BASE_URL}tesseract`;
    workerPromise = createWorker("eng", OEM.LSTM_ONLY, {
      workerPath,
      corePath: `${basePath}/tesseract-core-lstm.wasm.js`,
      langPath: `${basePath}/lang`,
      gzip: true,
      logger: ({ status, progress }) => progressHandler?.({ status, progress }),
    }).catch((error: unknown) => {
      workerPromise = null;
      throw error;
    });
  }
  return workerPromise;
}

export async function recognizePdfCanvas(
  canvas: HTMLCanvasElement,
  onProgress?: (progress: OcrProgress) => void,
): Promise<OcrResult> {
  progressHandler = onProgress ?? null;
  try {
    const worker = await getWorker();
    const result = await worker.recognize(canvas);
    return {
      text: result.data.text.trim(),
      confidence: result.data.confidence,
    };
  } catch (error) {
    const failedWorker = workerPromise;
    workerPromise = null;
    if (failedWorker) {
      try {
        await (await failedWorker).terminate();
      } catch (cleanupError) {
        throw new Error(
          `${error instanceof Error ? error.message : String(error)}; OCR worker cleanup failed: ${
            cleanupError instanceof Error ? cleanupError.message : String(cleanupError)
          }`,
        );
      }
    }
    throw error;
  } finally {
    progressHandler = null;
  }
}

export async function terminatePdfOcrWorker(): Promise<void> {
  const activeWorker = workerPromise;
  workerPromise = null;
  if (activeWorker) await (await activeWorker).terminate();
}
