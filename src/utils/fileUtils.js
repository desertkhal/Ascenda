import * as FileSystem from 'expo-file-system';
import { Buffer } from 'buffer';

const sanitizeBase64 = (base64) => base64.replace(/\s/g, '');
const loggedBlobDiagnostics = new Set();

export const readFileAsBase64WithSize = async (uri) => {
  if (!uri) {
    throw new Error('No file URI provided');
  }

  const rawBase64 = await FileSystem.readAsStringAsync(uri, {
    encoding: FileSystem.EncodingType.Base64,
  });

  if (!rawBase64) {
    throw new Error('Failed to read file as base64');
  }

  const base64 = sanitizeBase64(rawBase64);
  const buffer = Buffer.from(base64, 'base64');
  const byteArray = Uint8Array.from(buffer);

  return {
    base64,
    byteLength: byteArray.byteLength,
    byteArray,
  };
};

export const logBlobSupportStatus = (context = 'global', force = false) => {
  try {
    if (!force && loggedBlobDiagnostics.has(context)) {
      return;
    }
    loggedBlobDiagnostics.add(context);

    const blobCtor = globalThis?.Blob;
    const fileCtor = globalThis?.File;
    const diagnostics = {
      context,
      hasBlob: typeof blobCtor === 'function',
      blobName: blobCtor?.name,
      hasFile: typeof fileCtor === 'function',
      hasArrayBuffer: Boolean(blobCtor?.prototype && typeof blobCtor.prototype.arrayBuffer === 'function'),
      hasStream: Boolean(blobCtor?.prototype && typeof blobCtor.prototype.stream === 'function'),
      hasSlice: Boolean(blobCtor?.prototype && typeof blobCtor.prototype.slice === 'function'),
      prototypeKeys: blobCtor?.prototype ? Object.getOwnPropertyNames(blobCtor.prototype) : undefined,
    };

    if (diagnostics.hasBlob) {
      try {
        const sample = new blobCtor(['diagnostic'], { type: 'text/plain' });
        diagnostics.sampleSize = sample.size;
        diagnostics.sampleType = sample.type;
        diagnostics.sampleHasArrayBuffer = typeof sample.arrayBuffer === 'function';
        diagnostics.sampleHasStream = typeof sample.stream === 'function';
      } catch (sampleError) {
        diagnostics.sampleError = sampleError?.message || String(sampleError);
      }
    }

    console.log('[BlobDiagnostics]', diagnostics);
  } catch (err) {
    console.log('[BlobDiagnostics] failed', { context, message: err?.message || String(err) });
  }
};
