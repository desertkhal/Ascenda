import { Blob as PolyfillBlob, File as PolyfillFile, FileReader as PolyfillFileReader } from 'blob-polyfill';

const normalizeBlobParts = (parts) => {
  if (!Array.isArray(parts)) {
    return parts;
  }
  return parts.map((part) => {
    if (part instanceof ArrayBuffer) {
      return new Uint8Array(part);
    }
    if (ArrayBuffer.isView(part)) {
      const view = part;
      return new Uint8Array(view.buffer.slice(view.byteOffset, view.byteOffset + view.byteLength));
    }
    return part;
  });
};

(() => {
  if (typeof globalThis === 'undefined') {
    return;
  }

  if (typeof PolyfillBlob === 'function') {
    globalThis.Blob = PolyfillBlob;
  }
  if (typeof PolyfillFile === 'function') {
    globalThis.File = PolyfillFile;
  }
  if (typeof PolyfillFileReader === 'function') {
    globalThis.FileReader = PolyfillFileReader;
  }

  try {
    const managerModule = require('react-native/Libraries/Blob/BlobManager');
    const BlobManager = managerModule?.default ?? managerModule;
    if (BlobManager && typeof BlobManager.createFromParts === 'function' && !BlobManager.__typedArrayPatched) {
      const originalCreateFromParts = BlobManager.createFromParts.bind(BlobManager);
      BlobManager.createFromParts = (parts, options) => {
        return originalCreateFromParts(normalizeBlobParts(Array.isArray(parts) ? parts : [parts]), options);
      };
      BlobManager.__typedArrayPatched = true;
      if (typeof globalThis.console !== 'undefined' && typeof globalThis.console.log === 'function') {
        console.log('[BlobPolyfill] Patched BlobManager to accept typed arrays');
      }
    }
  } catch (error) {
    if (typeof globalThis.console !== 'undefined' && typeof globalThis.console.log === 'function') {
      console.log('[BlobPolyfill] Failed to patch BlobManager', error && error.message ? error.message : error);
    }
  }
})();

export {};
