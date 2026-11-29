import yauzl from "yauzl";

/** ZIP compression method per entry: 0 is stored, 8 is deflate. */
export function readZipMethods(buf: Buffer): Promise<Record<string, number>> {
  return new Promise((resolve, reject) => {
    const methods: Record<string, number> = {};
    yauzl.fromBuffer(buf, { lazyEntries: true }, (err, zip) => {
      if (err || !zip) return reject(err);
      zip.readEntry();
      zip.on("entry", (entry) => {
        methods[entry.fileName] = entry.compressionMethod;
        zip.readEntry();
      });
      zip.on("end", () => resolve(methods));
      zip.on("error", reject);
    });
  });
}
