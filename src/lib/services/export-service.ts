/**
 * Report exports.
 *
 * Every export is generated from the same functions the on-screen reports
 * use, so a downloaded file can never disagree with what the screen shows.
 */

export interface ExportColumn<T> {
  header: string;
  /** The value shown in the cell. */
  value: (row: T) => string | number | null;
}

export interface ExportOptions<T> {
  filename: string;
  columns: ExportColumn<T>[];
  rows: T[];
}

/**
 * Escape a value for CSV.
 *
 * A leading `=`, `+`, `-` or `@` is prefixed with a quote so a spreadsheet
 * does not interpret the cell as a formula.
 */
function escapeCell(value: string | number | null): string {
  if (value === null) return "";

  let text = String(value);

  if (/^[=+\-@]/.test(text)) {
    text = `'${text}`;
  }

  if (/[",\n\r]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }

  return text;
}

/**
 * Build a CSV document.
 */
export function toCsv<T>(options: ExportOptions<T>): string {
  const header = options.columns.map((column) => escapeCell(column.header)).join(",");

  const body = options.rows.map((row) =>
    options.columns.map((column) => escapeCell(column.value(row))).join(","),
  );

  return [header, ...body].join("\r\n");
}

/**
 * Build a spreadsheet document.
 *
 * This produces a real XLSX file: a ZIP archive of the OOXML parts. The
 * archive is assembled by hand so no additional dependency is needed.
 */
export function toXlsx<T>(options: ExportOptions<T>): Buffer {
  // The ZIP parts.
  const parts: Array<{ name: string; content: string | Buffer }> = [];

  const sheetRows = options.rows.map((row, rowIndex) => {
    const cells = options.columns
      .map((column, columnIndex) => {
        const value = column.value(row);
        const reference = `${columnLetter(columnIndex)}${rowIndex + 2}`;
        return `<c r="${reference}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(
          value === null ? "" : String(value),
        )}</t></is></c>`;
      })
      .join("");
    return `<row r="${rowIndex + 2}">${cells}</row>`;
  });

  const headerCells = options.columns
    .map((column, columnIndex) => {
      const reference = `${columnLetter(columnIndex)}1`;
      return `<c r="${reference}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(
        column.header,
      )}</t></is></c>`;
    })
    .join("");

  const sheetXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<sheetData><row r="1">${headerCells}</row>${sheetRows.join("")}</sheetData>` +
    `</worksheet>`;

  parts.push({
    name: "[Content_Types].xml",
    content:
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
      `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
      `<Default Extension="xml" ContentType="application/xml"/>` +
      `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
      `<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>` +
      `</Types>`,
  });

  parts.push({
    name: "_rels/.rels",
    content:
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
      `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>` +
      `</Relationships>`,
  });

  parts.push({
    name: "xl/workbook.xml",
    content:
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ` +
      `xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
      `<sheets><sheet name="Report" sheetId="1" r:id="rId1"/></sheets>` +
      `</workbook>`,
  });

  parts.push({
    name: "xl/_rels/workbook.xml.rels",
    content:
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
      `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>` +
      `</Relationships>`,
  });

  parts.push({ name: "xl/worksheets/sheet1.xml", content: sheetXml });

  return buildZip(parts);
}

/**
 * Assemble a ZIP archive from the given parts.
 *
 * The archive uses stored (uncompressed) entries, which every spreadsheet
 * application accepts.
 */
function buildZip(parts: Array<{ name: string; content: string | Buffer }>): Buffer {
  const localChunks: Buffer[] = [];
  const centralChunks: Buffer[] = [];
  let offset = 0;

  for (const part of parts) {
    const nameBuffer = Buffer.from(part.name, "utf8");
    const data = Buffer.isBuffer(part.content) ? part.content : Buffer.from(part.content, "utf8");

    // CRC-32 of the data.
    const crc = crc32(data);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4); // version needed
    localHeader.writeUInt16LE(0, 6); // flags
    localHeader.writeUInt16LE(0, 8); // stored
    localHeader.writeUInt16LE(0, 10); // time
    localHeader.writeUInt16LE(0, 12); // date
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(data.length, 18);
    localHeader.writeUInt32LE(data.length, 22);
    localHeader.writeUInt16LE(nameBuffer.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localChunks.push(localHeader, nameBuffer, data);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4); // version made by
    centralHeader.writeUInt16LE(20, 6); // version needed
    centralHeader.writeUInt16LE(0, 8);
    centralHeader.writeUInt16LE(0, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(data.length, 20);
    centralHeader.writeUInt32LE(data.length, 24);
    centralHeader.writeUInt16LE(nameBuffer.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralChunks.push(centralHeader, nameBuffer);

    offset += localHeader.length + nameBuffer.length + data.length;
  }

  const centralDirectory = Buffer.concat(centralChunks);

  const endRecord = Buffer.alloc(22);
  endRecord.writeUInt32LE(0x06054b50, 0);
  endRecord.writeUInt16LE(0, 4);
  endRecord.writeUInt16LE(0, 6);
  endRecord.writeUInt16LE(parts.length, 8);
  endRecord.writeUInt16LE(parts.length, 10);
  endRecord.writeUInt32LE(centralDirectory.length, 12);
  endRecord.writeUInt32LE(offset, 16);
  endRecord.writeUInt16LE(0, 20);

  return Buffer.concat([...localChunks, centralDirectory, endRecord]);
}

/** Compute the CRC-32 of a buffer. */
function crc32(buffer: Buffer): number {
  let crc = 0xffffffff;

  for (let i = 0; i < buffer.length; i += 1) {
    crc ^= buffer[i];
    for (let bit = 0; bit < 8; bit += 1) {
      crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
    }
  }

  return (crc ^ 0xffffffff) >>> 0;
}

/** Convert a zero-based column index to its spreadsheet reference. */
function columnLetter(index: number): string {
  let letter = "";
  let remaining = index;

  do {
    letter = String.fromCharCode(65 + (remaining % 26)) + letter;
    remaining = Math.floor(remaining / 26) - 1;
  } while (remaining >= 0);

  return letter;
}

/** Escape text for inclusion in XML. */
function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;")
    // Control characters are not legal in XML.
    .replace(/[ --]/g, "");
}
