import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { collection, doc, setDoc, updateDoc } from 'firebase/firestore';
import { db } from '../config/firebaseConfig';

// Register device for push notifications and store token in the user's Firestore doc
export const registerAndStorePushToken = async (user) => {
  try {
    if (!user?.uid) return { success: false, error: 'No authenticated user' };

    // Request notification permissions if not granted
    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;
    if (existingStatus !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }
    if (finalStatus !== 'granted') {
      return { success: false, error: 'Notification permission not granted' };
    }

    // Get Expo push token
    const projectId = Constants?.expoConfig?.extra?.eas?.projectId || Constants?.easConfig?.projectId;
    const tokenResponse = await Notifications.getExpoPushTokenAsync({ projectId });
    const expoPushToken = tokenResponse?.data;
    if (!expoPushToken) {
      return { success: false, error: 'Failed to obtain Expo push token' };
    }

    // Store token on the user document and in a subcollection for history
    const userRef = doc(collection(db, 'users'), user.uid);
    await updateDoc(userRef, { expoPushToken });
    await setDoc(doc(collection(userRef, 'pushTokens'), expoPushToken), {
      token: expoPushToken,
      platform: 'expo',
      updatedAt: new Date().toISOString(),
    });

    return { success: true, token: expoPushToken };
  } catch (error) {
    return { success: false, error: error?.message || String(error) };
  }
};

// Utility to normalize a time string like "3:05 PM" to 24h "15:05"
export const normalizeTimeTo24h = (timeString) => {
  try {
    if (!timeString) return null;
    const match = String(timeString).trim().match(/(\d{1,2}):(\d{2})\s*(a\.?m\.?|p\.?m\.?)?/i);
    if (!match) return null;
    let hour = parseInt(match[1], 10);
    const minute = parseInt(match[2], 10);
    const period = match[3]?.toLowerCase();
    if (period) {
      if (period.startsWith('p') && hour !== 12) hour += 12;
      if (period.startsWith('a') && hour === 12) hour = 0;
    }
    const hh = String(hour).padStart(2, '0');
    const mm = String(minute).padStart(2, '0');
    return `${hh}:${mm}`;
  } catch {
    return null;
  }
};


