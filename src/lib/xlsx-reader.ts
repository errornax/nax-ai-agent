import { inflateRawSync } from "node:zlib";

/**
 * A minimal XLSX reader.
 *
 * An XLSX file is a ZIP archive containing XML. This reader unzips it and
 * extracts the first worksheet, which is enough to read a bank statement
 * export. It deliberately handles only what a statement needs: shared
 * strings, inline strings and numeric cells.
 *
 * If the file cannot be read, it returns null so the caller can ask the
 * operator to export a CSV instead of failing obscurely.
 */

interface ZipEntry {
  fileName: string;
  data: Buffer;
}

/** Read the entries of a ZIP archive. */
function readZipEntries(buffer: Buffer): ZipEntry[] | null {
  try {
    // Node's zlib can inflate raw deflate streams. The ZIP central directory
    // is walked by hand because there is no built-in ZIP reader.
    const entries: ZipEntry[] = [];
    const view = buffer;

    // Locate the End of Central Directory record.
    let eocd = -1;
    for (let i = view.length - 22; i >= 0 && i >= view.length - 22 - 65535; i -= 1) {
      if (view.readUInt32LE(i) === 0x06054b50) {
        eocd = i;
        break;
      }
    }

    if (eocd === -1) return null;

    const entryCount = view.readUInt16LE(eocd + 10);
    let offset = view.readUInt32LE(eocd + 16);

    for (let index = 0; index < entryCount; index += 1) {
      if (offset + 46 > view.length) return null;
      if (view.readUInt32LE(offset) !== 0x02014b50) return null;

      const method = view.readUInt16LE(offset + 10);
      const compressedSize = view.readUInt32LE(offset + 20);
      const nameLength = view.readUInt16LE(offset + 28);
      const extraLength = view.readUInt16LE(offset + 30);
      const commentLength = view.readUInt16LE(offset + 32);
      const localHeaderOffset = view.readUInt32LE(offset + 42);

      const name = view.toString("utf8", offset + 46, offset + 46 + nameLength);

      // Read the local header to find the data start.
      if (localHeaderOffset + 30 > view.length) return null;
      const localNameLength = view.readUInt16LE(localHeaderOffset + 26);
      const localExtraLength = view.readUInt16LE(localHeaderOffset + 28);
      const dataStart = localHeaderOffset + 30 + localNameLength + localExtraLength;

      const compressed = view.subarray(dataStart, dataStart + compressedSize);

      let data: Buffer;
      if (method === 0) {
        data = Buffer.from(compressed);
      } else if (method === 8) {
        data = inflateRawSync(compressed);
      } else {
        // An unsupported compression method — skip this entry.
        offset += 46 + nameLength + extraLength + commentLength;
        continue;
      }

      entries.push({ fileName: name, data });

      offset += 46 + nameLength + extraLength + commentLength;
    }

    return entries;
  } catch {
    return null;
  }
}

/** Extract the cell values from a worksheet XML fragment. */
function parseSheet(xml: string, sharedStrings: string[]): string[][] {
  const rows: string[][] = [];

  const rowRegex = /<row[^>]*>([\s\S]*?)<\/row>/g;
  let rowMatch: RegExpExecArray | null;

  while ((rowMatch = rowRegex.exec(xml)) !== null) {
    const rowBody = rowMatch[1];
    const cells: string[] = [];

    const cellRegex = /<c\s([^>]*)(?:\/>|>([\s\S]*?)<\/c>)/g;
    let cellMatch: RegExpExecArray | null;

    while ((cellMatch = cellRegex.exec(rowBody)) !== null) {
      const attributes = cellMatch[1] ?? "";
      const body = cellMatch[2] ?? "";

      const reference = attributes.match(/\br="([A-Z]+)\d+"/)?.[1];
      const type = attributes.match(/\bt="([^"]+)"/)?.[1];

      let value = "";

      if (type === "inlineStr") {
        value = decodeXml(
          [...body.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((m) => m[1]).join(""),
        );
      } else {
        const raw = body.match(/<v[^>]*>([\s\S]*?)<\/v>/)?.[1] ?? "";
        if (type === "s") {
          const index = Number(raw);
          value = sharedStrings[index] ?? "";
        } else {
          value = decodeXml(raw);
        }
      }

      if (reference) {
        const column = columnIndex(reference);
        while (cells.length < column) cells.push("");
        cells[column] = value;
      } else {
        cells.push(value);
      }
    }

    rows.push(cells);
  }

  return rows;
}

/** Convert a column reference like "AB" to a zero-based index. */
function columnIndex(reference: string): number {
  let index = 0;
  for (const character of reference) {
    index = index * 26 + (character.charCodeAt(0) - 64);
  }
  return index - 1;
}

/** Decode XML entities. */
function decodeXml(value: string): string {
  return value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_match, code) => String.fromCharCode(Number(code)))
    .replace(/&amp;/g, "&");
}

/**
 * Read the rows of the first worksheet in an XLSX buffer.
 * Returns null when the file cannot be read.
 */
export function readXlsxRows(buffer: Buffer): string[][] | null {
  const entries = readZipEntries(buffer);
  if (!entries) return null;

  const workbook = entries.find((entry) => entry.fileName === "xl/workbook.xml");
  if (!workbook) return null;

  // The shared strings table, when present.
  const sharedStringsEntry = entries.find((entry) => entry.fileName === "xl/sharedStrings.xml");
  const sharedStrings: string[] = [];

  if (sharedStringsEntry) {
    const xml = sharedStringsEntry.data.toString("utf8");
    for (const match of xml.matchAll(/<si>([\s\S]*?)<\/si>/g)) {
      const text = [...match[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)]
        .map((part) => part[1])
        .join("");
      sharedStrings.push(decodeXml(text));
    }
  }

  // Prefer the sheet the workbook points at; otherwise take the first.
  const workbookXml = workbook.data.toString("utf8");
  const sheetName = workbookXml.match(/<sheet[^>]*name="([^"]+)"/)?.[1];
  const sheetIndex = workbookXml.match(/<sheet[^>]*sheetId="(\d+)"/)?.[1] ?? "1";

  let sheetEntry = entries.find((entry) => entry.fileName === `xl/worksheets/sheet${sheetIndex}.xml`);
  if (!sheetEntry) {
    sheetEntry = entries.find((entry) => /^xl\/worksheets\/.*\.xml$/.test(entry.fileName));
  }
  if (!sheetEntry) return null;

  const sheetXml = sheetEntry.data.toString("utf8");
  void sheetName;

  return parseSheet(sheetXml, sharedStrings);
}
