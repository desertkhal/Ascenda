import { initializeApp, setLogLevel } from 'firebase/app';
import { initializeAuth, getReactNativePersistence } from 'firebase/auth';
import { initializeFirestore } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import { getFunctions } from 'firebase/functions';
import AsyncStorage from '@react-native-async-storage/async-storage';

const firebaseConfig = {
  apiKey: "AIzaSyDJf0EtZESoJkX4IulsHdpDX687EGqSJUc",
  authDomain: "ascenda-ebbe0.firebaseapp.com",
  projectId: "ascenda-ebbe0",
  storageBucket: "ascenda-ebbe0.appspot.com",
  messagingSenderId: "123456789",
  appId: "1:90796767369:android:e72daa6de25c7f8f4c2e58"
};

const app = initializeApp(firebaseConfig);
setLogLevel('debug');

const auth = initializeAuth(app, {
  persistence: getReactNativePersistence(AsyncStorage)
});

const db = initializeFirestore(app, {
  experimentalForceLongPolling: true,
  useFetchStreams: false,
});

const storage = getStorage(app);
const functions = getFunctions(app, 'us-central1');

export { auth, db, storage, functions };
export default firebaseConfig;
