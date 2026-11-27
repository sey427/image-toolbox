/** JPEG EXIF Orientation(1~8) 읽기. 없거나 실패하면 1 */
export async function readJpegOrientation(file: Blob): Promise<number> {
  try {
    const v = new DataView(await file.slice(0, 128 * 1024).arrayBuffer());
    if (v.byteLength < 4 || v.getUint16(0) !== 0xffd8) return 1;
    let off = 2;
    while (off + 4 <= v.byteLength) {
      const marker = v.getUint16(off);
      off += 2;
      if ((marker & 0xff00) !== 0xff00 || marker === 0xffda) return 1;
      if (marker === 0xffe1) {
        if (off + 8 > v.byteLength || v.getUint32(off + 2) !== 0x45786966) return 1; // "Exif"
        const tiff = off + 8;
        const little = v.getUint16(tiff) === 0x4949;
        const ifd = tiff + v.getUint32(tiff + 4, little);
        if (ifd + 2 > v.byteLength) return 1;
        const count = v.getUint16(ifd, little);
        for (let i = 0; i < count; i++) {
          const e = ifd + 2 + i * 12;
          if (e + 12 > v.byteLength) break;
          if (v.getUint16(e, little) === 0x0112) return v.getUint16(e + 8, little);
        }
        return 1;
      }
      off += v.getUint16(off);
    }
  } catch {
    /* ignore */
  }
  return 1;
}
