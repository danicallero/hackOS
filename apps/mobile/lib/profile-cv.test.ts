import * as DocumentPicker from "expo-document-picker";
import { ApiError, apiFetch } from "@/lib/api";
import {
  CV_FIELD_NAME,
  CV_MAX_BYTES,
  CvRejectedError,
  cvErrorKey,
  deleteCv,
  pickCv,
  uploadCv,
} from "./profile-cv";

jest.mock("expo-document-picker", () => ({ getDocumentAsync: jest.fn() }));
jest.mock("expo-file-system", () => ({
  File: class extends Blob {
    uri: string;
    constructor(uri: string) {
      super(["pdf"], { type: "application/pdf" });
      this.uri = uri;
    }
  },
}));
jest.mock("@/lib/api", () => ({
  ApiError: class ApiError extends Error {
    status: number;
    constructor(message: string, status: number) {
      super(message);
      this.status = status;
    }
  },
  apiFetch: jest.fn(),
}));

const mockPicker = DocumentPicker.getDocumentAsync as jest.Mock;
const mockApi = apiFetch as jest.Mock;
const picked = (asset: Record<string, unknown>) =>
  mockPicker.mockResolvedValue({ canceled: false, assets: [{ uri: "file:///cv", ...asset }] });

beforeEach(() => {
  mockPicker.mockReset();
  mockApi.mockReset();
});

describe("profile CV picking (#935)", () => {
  it("returns null when the person cancels", async () => {
    mockPicker.mockResolvedValue({ canceled: true, assets: null });
    await expect(pickCv()).resolves.toBeNull();
  });

  it("returns the uri and name of a PDF", async () => {
    picked({ name: "Ana.pdf", mimeType: "application/pdf", size: 1000 });
    await expect(pickCv()).resolves.toEqual({ uri: "file:///cv", name: "Ana.pdf" });
  });

  it("accepts a PDF reported without a mime type by its extension, case-insensitively", async () => {
    picked({ name: "Ana.PDF", mimeType: undefined });
    await expect(pickCv()).resolves.toEqual({ uri: "file:///cv", name: "Ana.PDF" });
  });

  it("rejects a file that is not a PDF before uploading", async () => {
    picked({ name: "ana.docx", mimeType: "application/msword", size: 10 });
    await expect(pickCv()).rejects.toMatchObject({ reason: "notPdf" });
  });

  it("accepts exactly 5 MB and rejects one byte more", async () => {
    picked({ name: "a.pdf", mimeType: "application/pdf", size: CV_MAX_BYTES });
    await expect(pickCv()).resolves.toMatchObject({ name: "a.pdf" });
    picked({ name: "a.pdf", mimeType: "application/pdf", size: CV_MAX_BYTES + 1 });
    const failure = await pickCv().catch((error) => error);
    expect(failure).toBeInstanceOf(CvRejectedError);
    expect(failure.reason).toBe("tooLarge");
  });
});

describe("profile CV requests (#935)", () => {
  it("uploads one multipart file part with the caller's idempotency key", async () => {
    mockApi.mockResolvedValue({ id: 1 });
    await uploadCv({ uri: "file:///cv", name: "Ana.pdf" }, "key-1");
    const [path, init] = mockApi.mock.calls[0]!;
    expect(path).toBe("/api/me/public-profile/cv");
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({ "Idempotency-Key": "key-1" });
    expect(init.body).toBeInstanceOf(FormData);
    expect([...init.body.keys()]).toEqual([CV_FIELD_NAME]);
    expect((init.body.get(CV_FIELD_NAME) as File).name).toBe("Ana.pdf");
  });

  it("deletes with an idempotency key, generating one when omitted", async () => {
    mockApi.mockResolvedValue({ id: 1 });
    await deleteCv("key-2");
    await deleteCv();
    expect(mockApi.mock.calls[0]).toEqual([
      "/api/me/public-profile/cv",
      { method: "DELETE", headers: { "Idempotency-Key": "key-2" } },
    ]);
    expect(mockApi.mock.calls[1]![1].headers["Idempotency-Key"]).toEqual(expect.any(String));
    expect(mockApi.mock.calls[1]![1].headers["Idempotency-Key"]).not.toBe("key-2");
  });
});

describe("profile CV failure reasons", () => {
  it.each([
    ["a too large pick", new CvRejectedError("tooLarge"), "upload", "networkingCvTooLarge"],
    ["a non-PDF pick", new CvRejectedError("notPdf"), "upload", "networkingCvNotPdf"],
    ["a 413", new ApiError("big", 413), "upload", "networkingCvTooLarge"],
    ["a 400", new ApiError("bad", 400), "upload", "networkingCvNotPdf"],
    [
      "a CV from the application",
      new ApiError("locked", 409),
      "remove",
      "networkingCvFromApplication",
    ],
    [
      "another server failure on upload",
      new ApiError("boom", 500),
      "upload",
      "networkingCvUploadError",
    ],
    [
      "another server failure on remove",
      new ApiError("boom", 500),
      "remove",
      "networkingCvRemoveError",
    ],
    ["a non-API failure on upload", new Error("x"), "upload", "networkingCvUploadError"],
  ] as const)("maps %s", (_name, cause, action, key) => {
    expect(cvErrorKey(cause, action)).toBe(key);
  });
});
