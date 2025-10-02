import { decode as decodeBase64, encode as encodeBase64 } from 'base-64';
import { Buffer } from 'buffer';

const toBuffer = (part) => {
  if (part == null) {
    return Buffer.alloc(0);
  }
  if (typeof part === 'string') {
    return Buffer.from(part);
  }
  if (typeof part === 'number') {
    return Buffer.from(String(part));
  }
  if (part instanceof ArrayBuffer) {
    return Buffer.from(part);
  }
  if (ArrayBuffer.isView(part)) {
    return Buffer.from(part.buffer, part.byteOffset, part.byteLength);
  }
  if (part?._buffer && Buffer.isBuffer(part._buffer)) {
    return Buffer.from(part._buffer);
  }
  if (Buffer.isBuffer(part)) {
    return Buffer.from(part);
  }
  if (typeof part === 'object' && typeof part.toString === 'function') {
    return Buffer.from(String(part));
  }
  throw new TypeError('Unsupported Blob part type');
};

class PolyfilledBlob {
  constructor(parts = [], options = {}) {
    const buffers = Array.isArray(parts) ? parts.map(toBuffer) : [toBuffer(parts)];
    this._buffer = buffers.length > 0 ? Buffer.concat(buffers) : Buffer.alloc(0);
    this.size = this._buffer.length;
    this.type = options && options.type ? String(options.type).toLowerCase() : '';
  }

  slice(start = 0, end = this.size, contentType = '') {
    const relativeStart = start < 0 ? Math.max(this.size + start, 0) : Math.min(start, this.size);
    const relativeEnd = end < 0 ? Math.max(this.size + end, 0) : Math.min(end, this.size);
    const span = Math.max(relativeEnd - relativeStart, 0);
    const sliceBuffer = this._buffer.slice(relativeStart, relativeStart + span);
    return new PolyfilledBlob([sliceBuffer], { type: contentType });
  }

  async arrayBuffer() {
    const view = Buffer.from(this._buffer);
    return view.buffer.slice(view.byteOffset, view.byteOffset + view.byteLength);
  }

  stream() {
    let sent = false;
    return {
      getReader: () => ({
        read: () => {
          if (sent) {
            return Promise.resolve({ done: true, value: undefined });
          }
          sent = true;
          return Promise.resolve({ done: false, value: Buffer.from(this._buffer) });
        },
        releaseLock: () => undefined,
        cancel: () => {
          sent = true;
          return Promise.resolve();
        },
      }),
    };
  }

  async text() {
    return this._buffer.toString();
  }

  close() {
    // no-op to mirror browser Blob
  }
}

Object.defineProperty(PolyfilledBlob.prototype, Symbol.toStringTag, {
  value: 'Blob',
});

class PolyfilledFile extends PolyfilledBlob {
  constructor(parts, name, options = {}) {
    super(parts, options);
    this.name = typeof name === 'string' ? name : 'file';
    this.lastModified = typeof options.lastModified === 'number'
      ? options.lastModified
      : Date.now();
  }
}

Object.defineProperty(PolyfilledFile.prototype, Symbol.toStringTag, {
  value: 'File',
});

if (typeof globalThis.atob === 'undefined') {
  globalThis.atob = decodeBase64;
}

if (typeof globalThis.btoa === 'undefined') {
  globalThis.btoa = encodeBase64;
}

globalThis.Blob = PolyfilledBlob;

globalThis.File = PolyfilledFile;

if (typeof globalThis.Buffer === 'undefined') {
  globalThis.Buffer = Buffer;
}
