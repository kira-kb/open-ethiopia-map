import { afterEach, describe, expect, it } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import { ChunkedFileSource } from "../../src/infrastructure/tiles/pmtiles.reader";

const tempDirectories: string[] = [];

afterEach(() => {
  for (const directory of tempDirectories.splice(0)) {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

describe("ChunkedFileSource", () => {
  it("reassembles byte ranges across chunk boundaries", async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), "pmtiles-chunks-"));
    tempDirectories.push(directory);

    const payload = Buffer.from(Array.from({ length: 300 }, (_, index) => index % 251));
    const first = path.join(directory, "archive.part-01");
    const second = path.join(directory, "archive.part-02");
    fs.writeFileSync(first, payload.subarray(0, 128));
    fs.writeFileSync(second, payload.subarray(128));

    const source = new ChunkedFileSource([first, second], [128, 172]);

    const full = await source.getBytes(0, payload.length);
    expect(Buffer.from(full.data)).toEqual(payload);

    const straddling = await source.getBytes(120, 20);
    expect(Buffer.from(straddling.data)).toEqual(payload.subarray(120, 140));
  });

  it("rejects reads beyond the assembled archive", async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), "pmtiles-chunks-"));
    tempDirectories.push(directory);
    const chunk = path.join(directory, "archive.part-01");
    fs.writeFileSync(chunk, Buffer.from([1, 2, 3]));
    const source = new ChunkedFileSource([chunk], [3]);

    await expect(source.getBytes(3, 1)).rejects.toThrow(RangeError);
  });
});
