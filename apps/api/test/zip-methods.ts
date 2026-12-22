import yauzl, { type Entry, type ZipFile } from "yauzl";

/** A real parser: entries may use data descriptors. `read` settles once per entry. */
function collectEntries<T>(
  buf: Buffer,
  read: (zip: ZipFile, entry: Entry) => Promise<T>,
): Promise<Record<string, T>> {
  return new Promise((resolve, reject) => {
    const entries: Record<string, T> = {};
    yauzl.fromBuffer(buf, { lazyEntries: true }, (err, zip) => {
      if (err || !zip) return reject(err);
      zip.readEntry();
      zip.on("entry", (entry: Entry) => {
        read(zip, entry).then((value) => {
          entries[entry.fileName] = value;
          zip.readEntry();
        }, reject);
      });
      zip.on("end", () => resolve(entries));
      zip.on("error", reject);
    });
  });
}

/** 0 is stored, 8 is deflate. */
export function readZipMethods(buf: Buffer): Promise<Record<string, number>> {
  return collectEntries(buf, async (_zip, entry) => entry.compressionMethod);
}

export function readZipEntries(buf: Buffer): Promise<Record<string, Buffer>> {
  return collectEntries(
    buf,
    (zip, entry) =>
      new Promise((resolve, reject) => {
        zip.openReadStream(entry, (err, stream) => {
          if (err || !stream) return reject(err);
          const chunks: Buffer[] = [];
          stream.on("data", (chunk: Buffer) => chunks.push(chunk));
          stream.on("end", () => resolve(Buffer.concat(chunks)));
          stream.on("error", reject);
        });
      }),
  );
}
