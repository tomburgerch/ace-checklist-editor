/** Trigger a browser download of raw bytes. */
export function downloadBytes(filename: string, bytes: Uint8Array) {
  const ab =
    bytes.buffer instanceof ArrayBuffer
      ? bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
      : new Uint8Array(bytes).buffer;

  const blob = new Blob([ab], { type: "application/octet-stream" });
  downloadBlob(filename, blob);
}

/** Trigger a browser download of a Blob. */
export function downloadBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  try {
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  } finally {
    URL.revokeObjectURL(url);
  }
}
