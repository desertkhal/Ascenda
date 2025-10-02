if (typeof globalThis === 'undefined') {
  // eslint-disable-next-line no-undef
  globalThis = global;
}

const blobSupportsTypedArrays = () => {
  try {
    if (typeof Blob === 'undefined') {
      return false;
    }
    const typedArray = new Uint8Array([1, 2, 3]);
    const blobFromTypedArray = new Blob([typedArray]);
    if (blobFromTypedArray.size !== typedArray.length) {
      return false;
    }
    const arrayBuffer = typedArray.buffer;
    const blobFromArrayBuffer = new Blob([arrayBuffer]);
    return blobFromArrayBuffer.size === arrayBuffer.byteLength;
  } catch (error) {
    return false;
  }
};

const shouldPolyfill = (typeof navigator !== 'undefined' && navigator.product === 'ReactNative') || !blobSupportsTypedArrays();

if (shouldPolyfill) {
  console.log('[polyfill] Installing Blob polyfill for typed array support');

  class Uint8Blob {
    constructor(parts = [], options = {}) {
      const buffers = [];
      let totalSize = 0;

      parts.forEach((part) => {
        let buffer;
        if (part instanceof ArrayBuffer) {
          buffer = new Uint8Array(part);
        } else if (ArrayBuffer.isView(part)) {
          buffer = new Uint8Array(part.buffer.slice(part.byteOffset, part.byteOffset + part.byteLength));
        } else if (typeof part === 'string') {
          buffer = Uint8Blob._fromString(part);
        } else if (part instanceof Uint8Blob) {
          buffer = part._buffer;
        } else if (part && typeof part === 'object' && typeof part.arrayBuffer === 'function') {
          throw new TypeError('Unsupported Blob part type in polyfill (async blob-like objects)');
        } else if (part == null) {
          buffer = new Uint8Array();
        } else {
          throw new TypeError('Unsupported Blob part type in polyfill');
        }

        buffers.push(buffer);
        totalSize += buffer.byteLength;
      });

      this._buffer = new Uint8Array(totalSize);
      let offset = 0;
      buffers.forEach((buffer) => {
        this._buffer.set(buffer, offset);
        offset += buffer.byteLength;
      });

      this._type = options && typeof options.type === 'string'
        ? options.type.toLowerCase()
        : '';
    }

    static _fromString(str) {
      const length = str.length;
      const buffer = new Uint8Array(length);
      for (let i = 0; i < length; i += 1) {
        buffer[i] = str.charCodeAt(i) & 0xff;
      }
      return buffer;
    }

    get size() {
      return this._buffer.byteLength;
    }

    get type() {
      return this._type;
    }

    slice(start = 0, end = this.size, type = this.type) {
      const relativeStart = start < 0
        ? Math.max(this.size + start, 0)
        : Math.min(start, this.size);
      const relativeEnd = end < 0
        ? Math.max(this.size + end, 0)
        : Math.min(end, this.size);
      const sliceBuffer = this._buffer.slice(relativeStart, relativeEnd);
      return new Uint8Blob([sliceBuffer], { type });
    }

    arrayBuffer() {
      const clone = this._buffer.slice();
      return Promise.resolve(clone.buffer);
    }

    text() {
      let result = '';
      for (let i = 0; i < this._buffer.length; i += 1) {
        result += String.fromCharCode(this._buffer[i]);
      }
      return Promise.resolve(result);
    }

    stream() {
      throw new Error('Blob.stream() is not supported by this polyfill');
    }
  }

  Object.defineProperty(Uint8Blob.prototype, Symbol.toStringTag || 'toStringTag', {
    value: 'Blob',
    writable: false,
    enumerable: false,
    configurable: true,
  });

  globalThis.Blob = Uint8Blob;
}
