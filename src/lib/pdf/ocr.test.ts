import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createWorker,
  OEM,
  type ConfigResult,
  type DetectResult,
  type Page,
  type Worker,
} from "tesseract.js";
import { recognizePdfCanvas, terminatePdfOcrWorker } from "./ocr";

vi.mock("tesseract.js", () => ({
  createWorker: vi.fn(),
  OEM: { LSTM_ONLY: 1 },
}));

const createWorkerMock = vi.mocked(createWorker);

function makeWorker(text: string, confidence: number): Worker {
  const configResult: ConfigResult = { jobId: "worker", data: {} };
  const page: Page = {
    blocks: null,
    confidence,
    oem: "",
    osd: "",
    psm: "",
    text,
    version: "",
    hocr: null,
    tsv: null,
    box: null,
    unlv: null,
    sd: null,
    imageColor: null,
    imageGrey: null,
    imageBinary: null,
    rotateRadians: null,
    pdf: null,
    debug: null,
  };
  const detectResult: DetectResult = {
    jobId: "detect",
    data: {
      tesseract_script_id: null,
      script: null,
      script_confidence: null,
      orientation_degrees: null,
      orientation_confidence: null,
    },
  };
  return {
    load: async () => configResult,
    writeText: async () => configResult,
    readText: async () => configResult,
    removeText: async () => configResult,
    FS: async () => configResult,
    reinitialize: async () => configResult,
    setParameters: async () => configResult,
    getImage: () => "",
    recognize: vi.fn(async () => ({ jobId: "recognize", data: page })),
    detect: async () => detectResult,
    terminate: vi.fn(async () => configResult),
  };
}

describe("local Tesseract OCR worker", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(async () => {
    await terminatePdfOcrWorker();
  });

  it("uses local English assets, reports progress, and reuses the worker", async () => {
    const worker = makeWorker("  Local OCR text  ", 87);
    createWorkerMock.mockImplementation(async (_language, oem, options) => {
      expect(oem).toBe(OEM.LSTM_ONLY);
      options?.logger?.({
        jobId: "load",
        progress: 0.4,
        status: "loading language data",
        userJobId: "load",
        workerId: "worker",
      });
      return worker;
    });
    const progress = vi.fn();

    await expect(recognizePdfCanvas(document.createElement("canvas"), progress)).resolves.toEqual({
      text: "Local OCR text",
      confidence: 87,
    });
    await recognizePdfCanvas(document.createElement("canvas"));

    expect(createWorkerMock).toHaveBeenCalledOnce();
    expect(createWorkerMock.mock.calls[0]?.[0]).toBe("eng");
    const options = createWorkerMock.mock.calls[0]?.[2];
    expect(options?.workerPath).not.toContain("cdn.jsdelivr.net");
    expect(options?.corePath).toContain("/tesseract/tesseract-core-lstm.wasm.js");
    expect(options?.langPath).toContain("/tesseract/lang");
    expect(progress).toHaveBeenCalledWith({
      status: "loading language data",
      progress: 0.4,
    });
    expect(worker.recognize).toHaveBeenCalledTimes(2);
  });

  it("terminates a failed worker so a retry can create a healthy one", async () => {
    const failedWorker = makeWorker("", 0);
    const recoveredWorker = makeWorker("Recovered", 91);
    vi.mocked(failedWorker.recognize).mockRejectedValueOnce(new Error("worker crashed"));
    createWorkerMock.mockResolvedValueOnce(failedWorker).mockResolvedValueOnce(recoveredWorker);
    const canvas = document.createElement("canvas");

    await expect(recognizePdfCanvas(canvas)).rejects.toThrow("worker crashed");
    expect(failedWorker.terminate).toHaveBeenCalledOnce();
    await expect(recognizePdfCanvas(canvas)).resolves.toMatchObject({
      text: "Recovered",
      confidence: 91,
    });
    expect(createWorkerMock).toHaveBeenCalledTimes(2);
  });
});
