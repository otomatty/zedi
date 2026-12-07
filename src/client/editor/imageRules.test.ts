import { describe, expect, it } from "vitest";
import {
  IMAGE_MAX_BYTES,
  formatSize,
  imageFileError,
  imageUrlError,
  isAllowedImageSrc,
} from "./imageRules";

describe("isAllowedImageSrc", () => {
  it.each([
    "https://images.example.com/a.jpg",
    "HTTPS://images.example.com/a.jpg",
    "/api/images/0b7f6c2e-1111-4222-8333-444455556666",
  ])("accepts %s", (src) => expect(isAllowedImageSrc(src)).toBe(true));

  it.each([
    "javascript:alert(1)",
    "data:image/png;base64,AAAA",
    "http://images.example.com/a.jpg",
    "blob:https://zedi.test/1234",
    "//evil.example.com/a.png",
    "/api/images/",
    "/api/images/../notes",
    "/api/images/abc/def",
    "/other/path.png",
    "https://",
    "",
    "  https://images.example.com/a.jpg",
  ])("rejects %s", (src) => expect(isAllowedImageSrc(src)).toBe(false));

  it("rejects values that are not strings", () => {
    expect(isAllowedImageSrc(null)).toBe(false);
    expect(isAllowedImageSrc(undefined)).toBe(false);
    expect(isAllowedImageSrc(42)).toBe(false);
  });
});

describe("imageFileError", () => {
  const file = (type: string, size: number, name = "a.png") => ({ name, type, size });

  it("accepts the four formats up to exactly 10 MB", () => {
    for (const type of ["image/png", "image/jpeg", "image/gif", "image/webp"]) {
      expect(imageFileError(file(type, 1))).toBeNull();
    }
    expect(imageFileError(file("image/png", IMAGE_MAX_BYTES))).toBeNull();
  });

  it("names the file and the reason for an unsupported format", () => {
    expect(imageFileError(file("image/heic", 10, "IMG_2041.HEIC"))).toBe(
      "IMG_2041.HEIC は使えない形式です。PNG・JPEG・GIF・WebP の画像を選んでください",
    );
    expect(imageFileError(file("image/svg+xml", 10, "a.svg"))).toContain("使えない形式");
    expect(imageFileError(file("", 10, "a.bin"))).toContain("使えない形式");
  });

  it("refuses one byte over 10 MB and says the size", () => {
    expect(imageFileError(file("image/png", IMAGE_MAX_BYTES + 1, "panorama.png"))).toBe(
      "panorama.png は 10.0 MB あります。10 MB までの画像を選んでください",
    );
    expect(imageFileError(file("image/png", Math.round(14.2 * 1024 * 1024), "p.png"))).toContain(
      "14.2 MB",
    );
  });

  it("refuses an empty file", () => {
    expect(imageFileError(file("image/png", 0, "e.png"))).toContain("空のファイル");
  });
});

describe("imageUrlError", () => {
  it("accepts https URLs, ignoring surrounding spaces", () => {
    expect(imageUrlError(" https://images.example.com/a.jpg ")).toBeNull();
  });

  it.each(["http://a.example/a.png", "javascript:alert(1)", "data:image/png;base64,AA", "", "abc"])(
    "refuses %j",
    (value) => expect(imageUrlError(value)).toBe("https で始まる URL を入力してください"),
  );

  it("does not take this app's own image path as a typed URL", () => {
    expect(imageUrlError("/api/images/abc")).not.toBeNull();
  });
});

describe("formatSize", () => {
  it("shows MB with one decimal from 1 MB and KB below", () => {
    expect(formatSize(1024 * 1024)).toBe("1.0 MB");
    expect(formatSize(1024 * 1024 - 1)).toBe("1024 KB");
    expect(formatSize(2048)).toBe("2 KB");
    expect(formatSize(1)).toBe("1 KB");
  });
});
