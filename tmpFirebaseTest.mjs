import { initializeApp } from 'firebase/app';
import { initializeFirestore, doc, getDoc } from 'firebase/firestore';

const firebaseConfig = {
  apiKey: 'AIzaSyDJf0EtZESoJkX4IulsHdpDX687EGqSJUc',
  authDomain: 'ascenda-ebbe0.firebaseapp.com',
  projectId: 'ascenda-ebbe0',
  storageBucket: 'ascenda-ebbe0.appspot.com',
  messagingSenderId: '123456789',
  appId: '1:90796767369:android:e72daa6de25c7f8f4c2e58'
};

const app = initializeApp(firebaseConfig);
const db = initializeFirestore(app, { experimentalForceLongPolling: true, useFetchStreams: false });

try {
  const ref = doc(db, 'test', 'healthcheck');
  const snap = await getDoc(ref);
  console.log('Doc exists:', snap.exists());
} catch (err) {
  console.error('Error:', err.code, err.message);
}

