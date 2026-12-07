import { describe, expect, it } from "vitest";
import { IMAGE_MAX_BYTES, readBodyWithin, sniffImageType } from "./images";

const bytes = (...values: number[]) => new Uint8Array(values);
const text = (value: string) => new TextEncoder().encode(value);

describe("sniffImageType", () => {
  it("recognises the four allowed formats by their leading bytes", () => {
    expect(sniffImageType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBe("image/png");
    expect(sniffImageType(bytes(0xff, 0xd8, 0xff, 0xe1))).toBe("image/jpeg");
    expect(sniffImageType(text("GIF87a"))).toBe("image/gif");
    expect(sniffImageType(text("GIF89a"))).toBe("image/gif");
    expect(sniffImageType(new Uint8Array([...text("RIFF"), 1, 0, 0, 0, ...text("WEBP")]))).toBe(
      "image/webp",
    );
  });

  it("rejects SVG, HTML, WAV (RIFF but not WEBP), truncated and empty input", () => {
    expect(sniffImageType(text("<svg></svg>"))).toBeNull();
    expect(sniffImageType(text("<html>"))).toBeNull();
    expect(
      sniffImageType(new Uint8Array([...text("RIFF"), 1, 0, 0, 0, ...text("WAVE")])),
    ).toBeNull();
    expect(sniffImageType(bytes(0x89, 0x50, 0x4e, 0x47))).toBeNull();
    expect(sniffImageType(text("GIF90a"))).toBeNull();
    expect(sniffImageType(new Uint8Array(0))).toBeNull();
  });
});

describe("readBodyWithin", () => {
  const stream = (...chunks: Uint8Array[]) =>
    new ReadableStream<Uint8Array>({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(chunk);
        controller.close();
      },
    });

  it("joins chunks and treats a missing body as empty", async () => {
    expect(await readBodyWithin(stream(bytes(1, 2), bytes(3)), 10)).toEqual(bytes(1, 2, 3));
    expect(await readBodyWithin(null, 10)).toEqual(new Uint8Array(0));
  });

  it("allows exactly the limit and refuses one byte more", async () => {
    expect(await readBodyWithin(stream(bytes(1, 2, 3)), 3)).toEqual(bytes(1, 2, 3));
    expect(await readBodyWithin(stream(bytes(1, 2), bytes(3, 4)), 3)).toBeNull();
  });

  it("states the 10 MB limit in bytes", () => {
    expect(IMAGE_MAX_BYTES).toBe(10_485_760);
  });
});
