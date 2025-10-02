import './src/polyfills/installBlobPolyfill';
import React, { useEffect, useRef } from 'react';
import AppNavigator from './src/navigation/AppNavigator';
import { setupNotificationListeners, reconcileCheckinsOnForeground } from './src/services/notificationService';
import { auth, db } from './src/config/firebaseConfig';
import { registerAndStorePushToken } from './src/services/pushService';
import { AppState } from 'react-native';
import { doc, getDoc } from 'firebase/firestore';


const patchStorageFetchLogging = () => {
  try {
    if (globalThis.__STORAGE_FETCH_PATCHED__ || typeof globalThis.fetch !== 'function') {
      return;
    }

    const originalFetch = globalThis.fetch.bind(globalThis);

    const serializeHeaders = (headers) => {
      if (!headers) return undefined;
      if (typeof headers.forEach === 'function') {
        const out = {};
        try {
          headers.forEach((value, key) => {
            out[key] = value;
          });
          return out;
        } catch (_) {
          return undefined;
        }
      }
      if (typeof headers === 'object') {
        return headers;
      }
      return undefined;
    };

    const patchedFetch = async (input, init = {}) => {
      const url = typeof input === 'string' ? input : (input && typeof input.url === 'string' ? input.url : undefined);
      const method = (init && init.method) || (typeof input === 'object' && input && input.method) || 'GET';
      const isStorageRequest = typeof url === 'string' && url.includes('firebasestorage.googleapis.com');

      if (isStorageRequest) {
        console.log('[StorageFetch][request]', {
          url,
          method,
          headers: serializeHeaders((init && init.headers) || (typeof input === 'object' ? input && input.headers : undefined)),
        });
      }

      try {
        const response = await originalFetch(input, init);
        if (isStorageRequest) {
          let bodyPreview;
          try {
            const clone = response.clone();
            const textBody = await clone.text();
            bodyPreview = textBody.length > 500 ? textBody.slice(0, 500) + '...' : textBody;
          } catch (bodyError) {
            bodyPreview = '<body unavailable: ' + (bodyError && bodyError.message ? bodyError.message : 'unknown') + '>';
          }
          console.log('[StorageFetch][response]', { url, method, status: response.status, ok: response.ok, body: bodyPreview });
        }
        return response;
      } catch (fetchError) {
        if (isStorageRequest) {
          console.log('[StorageFetch][network-error]', {
            url,
            method,
            message: fetchError && fetchError.message ? fetchError.message : fetchError,
            stack: fetchError && fetchError.stack ? fetchError.stack : undefined,
          });
        }
        throw fetchError;
      }
    };
    Object.defineProperty(patchedFetch, 'polyfill', {
      value: typeof originalFetch.polyfill !== 'undefined' ? originalFetch.polyfill : undefined,
      writable: true,
      configurable: true,
    });

    globalThis.fetch = patchedFetch;
    globalThis.__STORAGE_FETCH_PATCHED__ = true;
  } catch (patchError) {
    console.log('[StorageFetch][patch-error]', patchError && patchError.message ? patchError.message : patchError);
  }
};

patchStorageFetchLogging();


const patchStorageXHRLogging = () => {
  try {
    if (globalThis.__STORAGE_XHR_PATCHED__ || typeof globalThis.XMLHttpRequest !== 'function') {
      return;
    }

    const NativeXHR = globalThis.XMLHttpRequest;
    const nativeOpen = NativeXHR.prototype.open;
    const nativeSend = NativeXHR.prototype.send;
    const nativeSetRequestHeader = NativeXHR.prototype.setRequestHeader;

    NativeXHR.prototype.open = function(method, url, async, user, password) {
      this.__storageInfo = this.__storageInfo || {};
      this.__storageInfo.method = method;
      this.__storageInfo.url = url;
      this.__storageInfo.isStorage = typeof url === 'string' && url.includes('firebasestorage.googleapis.com');
      if (this.__storageInfo.isStorage) {
        console.log('[StorageXHR][open]', { method, url });
      }
      return nativeOpen.apply(this, arguments);
    };

    NativeXHR.prototype.setRequestHeader = function(header, value) {
      if (this.__storageInfo && this.__storageInfo.isStorage) {
        const headers = this.__storageInfo.headers || {};
        headers[header] = value;
        this.__storageInfo.headers = headers;
      }
      return nativeSetRequestHeader.apply(this, arguments);
    };

    NativeXHR.prototype.send = function(body) {
      const info = this.__storageInfo;
      if (info && info.isStorage) {
        let bodySummary = body;
        if (typeof body === 'string') {
          bodySummary = body.length > 200 ? body.slice(0, 200) + '...' : body;
        } else if (body && typeof body.size === 'number') {
          bodySummary = { blob: true, size: body.size, type: body.type };
        }
        console.log('[StorageXHR][send]', {
          method: info.method,
          url: info.url,
          headers: info.headers,
          body: bodySummary,
        });

        const handleLoad = () => {
          let responsePreview = this.responseText;
          if (typeof responsePreview === 'string' && responsePreview.length > 500) {
            responsePreview = responsePreview.slice(0, 500) + '...';
          }
          console.log('[StorageXHR][load]', {
            method: info.method,
            url: info.url,
            status: this.status,
            response: responsePreview,
          });
          cleanup();
        };

        const handleError = (err) => {
          console.log('[StorageXHR][error]', {
            method: info.method,
            url: info.url,
            status: this.status,
            error: err && err.message ? err.message : err,
          });
          cleanup();
        };

        const cleanup = () => {
          this.removeEventListener('load', handleLoad);
          this.removeEventListener('error', handleError);
        };

        this.addEventListener('load', handleLoad);
        this.addEventListener('error', handleError);
      }
      return nativeSend.apply(this, arguments);
    };

    globalThis.__STORAGE_XHR_PATCHED__ = true;
  } catch (err) {
    console.log('[StorageXHR][patch-error]', err && err.message ? err.message : err);
  }
};



export default function App() {
  const appStateRef = useRef(AppState.currentState);
  const userDataRef = useRef(null);
  useEffect(() => {
    setupNotificationListeners();
    const unsub = auth.onAuthStateChanged(async (user) => {
      if (user) {
        await registerAndStorePushToken(user);
        try {
          const userSnap = await getDoc(doc(db, 'users', user.uid));
          userDataRef.current = userSnap.exists() ? userSnap.data() : null;
          await reconcileCheckinsOnForeground(user.uid, userDataRef.current);
        } catch (e) {
          console.log('Failed to fetch user data for reconciliation:', e);
        }
      }
    });

    const onAppStateChange = async (nextState) => {
      try {
        if (appStateRef.current.match(/inactive|background/) && nextState === 'active') {
          const currentUser = auth.currentUser;
          if (currentUser) {
            const userSnap = await getDoc(doc(db, 'users', currentUser.uid));
            userDataRef.current = userSnap.exists() ? userSnap.data() : userDataRef.current;
            await reconcileCheckinsOnForeground(currentUser.uid, userDataRef.current);
          }
        }
      } catch (e) {
        console.log('Foreground reconciliation error:', e);
      } finally {
        appStateRef.current = nextState;
      }
    };
    const appStateSub = AppState.addEventListener('change', onAppStateChange);

    return () => {
      unsub();
      appStateSub && appStateSub.remove && appStateSub.remove();
    };
  }, []);

  return (
    <AppNavigator />
  );
}

