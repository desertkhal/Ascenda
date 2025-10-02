import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { Platform, Alert } from 'react-native';
import { getFitnessCoachResponse } from './secureOpenAIService';

import { collection, addDoc, serverTimestamp, query, where, getDocs, Timestamp, setDoc, doc } from 'firebase/firestore';
import { db } from '../config/firebaseConfig';

const isDev = typeof __DEV__ !== 'undefined' ? __DEV__ : false;
const debugLog = (...args) => {
  if (isDev) {
    console.log(...args);
  }
};

// Notification handler will be set up in setupNotificationListeners()

const formatCheckinMessage = (rawText, userName) => {
  const name = userName || 'there';
  const fallback = `Hey ${name}! How's training going today?`;
  if (!rawText) {
    return fallback;
  }

  const cleaned = String(rawText).replace(/\s+/g, ' ').trim();
  if (!cleaned) {
    return fallback;
  }

  const sentenceMatch = cleaned.match(/[^.!?]+[.!?]?/);
  let firstSentence = sentenceMatch ? sentenceMatch[0].trim() : cleaned;

  const words = firstSentence.split(' ').filter(Boolean);
  if (words.length > 20) {
    firstSentence = words.slice(0, 20).join(' ');
  }

  firstSentence = firstSentence.replace(/[,:;]+$/, '').trim();
  if (!/[.!?]$/.test(firstSentence)) {
    firstSentence += '.';
  }

  return firstSentence;
};

// For development builds, always enable notifications
// Only disable in actual Expo Go client (which has Constants.appOwnership === 'expo')
const IS_EXPO_GO = Constants.appOwnership === 'expo';
const NOTIFICATIONS_DISABLED = IS_EXPO_GO;

const showNotificationUnavailableAlert = () => {
  Alert.alert(
    'Notifications Unavailable',
    'Push notifications require a development build and are not available in Expo Go. The app will work without notifications for now.',
    [{ text: 'OK', style: 'default' }],
    { userInterfaceStyle: 'dark' }
  );
};

export const requestNotificationPermissions = async () => {
  debugLog('ðŸ”” [DEBUG] Requesting notification permissions...');
  debugLog('ðŸ”” [DEBUG] Constants.appOwnership:', Constants.appOwnership);
  debugLog('ðŸ”” [DEBUG] IS_EXPO_GO:', IS_EXPO_GO);
  debugLog('ðŸ”” [DEBUG] NOTIFICATIONS_DISABLED:', NOTIFICATIONS_DISABLED);
  
  if (NOTIFICATIONS_DISABLED) {
    debugLog('âŒ Notifications disabled - running in Expo Go. Use development build for full functionality.');
    showNotificationUnavailableAlert();
    return false;
  }
  
  try {
    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    debugLog('ðŸ”” [DEBUG] Existing permission status:', existingStatus);
    let finalStatus = existingStatus;
    
    if (existingStatus !== 'granted') {
      debugLog('ðŸ”” [DEBUG] Requesting permissions...');
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
      debugLog('ðŸ”” [DEBUG] New permission status:', finalStatus);
    }
    
    if (finalStatus !== 'granted') {
      debugLog('âŒ [DEBUG] Notification permission not granted. Final status:', finalStatus);
      return false;
    }
    
    debugLog('âœ… [DEBUG] Notification permissions granted successfully!');

    // Android-specific debugging and setup
    if (Platform.OS === 'android') {
      debugLog('ðŸ¤– [DEBUG] Android detected - setting up notification channels...');
      debugLog('ðŸ¤– [DEBUG] Android API Level:', Platform.Version);
    }

    // Set up notification channels for Android (required for API 26+)
    if (Platform.OS === 'android') {
      // Silent channel for background triggers (completely invisible)
      await Notifications.setNotificationChannelAsync('silent-triggers', {
        name: 'Background Triggers',
        description: 'Silent background triggers for processing',
        importance: Notifications.AndroidImportance.MIN,
        vibrationPattern: [],
        sound: null,
        showBadge: false,
        enableLights: false,
        enableVibrate: false,
      });

      // Visible channel for AI messages that users see
      await Notifications.setNotificationChannelAsync('ai-messages', {
        name: 'Coach Messages',
        description: 'Personalized messages from your AI fitness coach',
        importance: Notifications.AndroidImportance.MAX, // Maximum priority for reliability
        vibrationPattern: [0, 250, 250, 250],
        lightColor: '#4F46E5',
        sound: 'default',
        showBadge: true,
        enableLights: true,
        enableVibrate: true,
        bypassDnd: true, // Bypass Do Not Disturb
      });

      // High-priority channel specifically for scheduled check-ins
      await Notifications.setNotificationChannelAsync('scheduled-checkins', {
        name: 'Scheduled Check-ins',
        description: 'Your scheduled personal trainer check-ins',
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 500, 200, 500],
        lightColor: '#4CAF50',
        sound: 'default',
        showBadge: true,
        enableLights: true,
        enableVibrate: true,
        bypassDnd: true,
      });
    }

    return true;
  } catch (error) {
    console.error('Error requesting notification permissions:', error);
    return false;
  }
};

export const scheduleCheckinNotifications = async (checkinTimes, userData) => {
  debugLog('â° [DEBUG] scheduleCheckinNotifications called with:', { checkinTimes, userData: userData?.name });
  
  if (NOTIFICATIONS_DISABLED) {
    debugLog('âŒ [DEBUG] Notifications disabled - check-in times saved but notifications not scheduled');
    return;
  }
  
  try {
    // Cancel existing notifications
    await Notifications.cancelAllScheduledNotificationsAsync();
    debugLog('ðŸ—‘ï¸ [DEBUG] Cancelled all existing notifications');

    if (!checkinTimes || checkinTimes.length === 0) {
      return;
    }

    const permissionGranted = await requestNotificationPermissions();
    if (!permissionGranted) {
      debugLog('âŒ [DEBUG] Notification permissions not granted, skipping scheduling');
      return;
    }
    
    debugLog('âœ… [DEBUG] Permissions granted, proceeding to schedule notifications');
    
    // Pre-generate AI message for better reliability
    debugLog('ðŸ¤– [DEBUG] Pre-generating AI message for reliable delivery...');
    const preGeneratedMessage = await generateCheckinMessageInAdvance(userData);
    debugLog('ðŸ¤– [DEBUG] Pre-generated message ready:', (typeof preGeneratedMessage === 'string' ? preGeneratedMessage.substring(0, 50) + '...' : 'no preview'));

    // Schedule notifications that will generate AI content when they fire
    for (const timeString of checkinTimes) {
      try {
        debugLog('ðŸ•˜ [DEBUG] Parsing time:', timeString);
        
        // Handle both "9:20 p.m." and "9:20 pm" formats
        const timeRegex = /(\d{1,2}):(\d{2})\s*(a\.?m\.?|p\.?m\.?)/i;
        const match = timeString.match(timeRegex);
        
        if (!match) {
          console.error('âŒ [DEBUG] Could not parse time:', timeString);
          continue;
        }
        
        const [, hours, minutes, period] = match;
        let hour24 = parseInt(hours);
        
        debugLog('ðŸ•˜ [DEBUG] Parsed - hour:', hour24, 'minutes:', minutes, 'period:', period);
        
        if (period.toLowerCase().startsWith('p') && hour24 !== 12) {
          hour24 += 12;
        } else if (period.toLowerCase().startsWith('a') && hour24 === 12) {
          hour24 = 0;
        }
        
        debugLog('ðŸ•˜ [DEBUG] Converted to 24-hour:', hour24, ':', minutes);
        
        // Get current time for comparison
        const now = new Date();
        const currentHour = now.getHours();
        const currentMinute = now.getMinutes();
        debugLog('ðŸ•˜ [DEBUG] Current time:', currentHour, ':', currentMinute);
        
        // Calculate scheduled time - for testing within a few minutes, or actual time
        let scheduledTime = new Date();
        scheduledTime.setHours(hour24, parseInt(minutes), 0, 0);
        
        // If the scheduled time is less than 2 minutes away or has passed, schedule for that exact time today
        // If it's more than 2 minutes away and hasn't passed, use the actual time
        // If it has passed today, schedule for tomorrow
        const minutesUntilScheduled = (scheduledTime - now) / (1000 * 60);
        
        if (scheduledTime <= now) {
          scheduledTime.setDate(scheduledTime.getDate() + 1);
          debugLog('ðŸ•˜ [DEBUG] Scheduled time has passed today, setting for tomorrow');
        } else if (minutesUntilScheduled <= 5) {
          debugLog(`ðŸŽ¯ [DEBUG] Scheduling for ${minutesUntilScheduled.toFixed(1)} minutes from now (testing mode)`);
        } else {
          debugLog('ðŸ•˜ [DEBUG] Scheduling for actual time (production mode)');
        }
        
        debugLog('ðŸ•˜ [DEBUG] Final scheduled time:', scheduledTime.toLocaleString());

        // Schedule notification with pre-generated AI message using high-priority settings
        const notification = await Notifications.scheduleNotificationAsync({
          content: {
            title: `${userData?.trainerName || 'Your trainer'}`,
            body: (preGeneratedMessage && preGeneratedMessage.length > 120) ? preGeneratedMessage.substring(0, 117) + '...' : (preGeneratedMessage || 'Check-in message'),
            data: { 
              type: 'checkin',
              trainerName: userData?.trainerName || 'Your trainer',
              userId: userData?.uid,
              userData: userData,
              timeString: timeString,
              messageContent: preGeneratedMessage,
              hasMessage: true,
              silent: false // This will be visible to user
            },
            sound: 'default',
            ...(Platform.OS === 'android' && { 
              channelId: 'scheduled-checkins', // Use high-priority scheduled channel
              priority: 'max', // Maximum Android priority
              style: 'bigtext',
              bigText: preGeneratedMessage,
              autoCancel: false, // Don't auto-dismiss
              ongoing: false, // Not persistent notification
              category: 'reminder', // Android category for alarms/reminders
            }),
          },
          trigger: {
            type: 'date',
            date: scheduledTime,
            channelId: Platform.OS === 'android' ? 'scheduled-checkins' : undefined,
          },
        });
        
        debugLog('ðŸ•˜ [DEBUG] Notification scheduled with ID:', notification);
        debugLog(`âœ… [DEBUG] Scheduled notification for ${timeString} â†’ 24-hour time: ${hour24}:${minutes}`);
        
        // Persist scheduled content to Firestore so we can reconcile later with the same exact text
        try {
          const localDate = new Date();
          const yyyy = localDate.getFullYear();
          const mm = String(localDate.getMonth() + 1).padStart(2, '0');
          const dd = String(localDate.getDate()).padStart(2, '0');
          const localDateStr = `${yyyy}-${mm}-${dd}`; // YYYY-MM-DD
          const normalizedTime = `${String(hour24).padStart(2, '0')}:${minutes}`;
          const schedId = `${userData?.uid}_${localDateStr}_${normalizedTime}`;
          await setDoc(doc(db, 'users', userData?.uid, 'scheduledCheckins', schedId), {
            id: schedId,
            userId: userData?.uid,
            localDate: localDateStr,
            time: normalizedTime,
            messageContent: preGeneratedMessage,
            trainerName: userData?.trainerName || 'Your trainer',
            createdAt: serverTimestamp(),
          }, { merge: true });
          debugLog('ðŸ’¾ [DEBUG] Stored scheduled check-in content for reconciliation');
        } catch (storeErr) {
          debugLog('âš ï¸ [DEBUG] Could not store scheduled check-in content:', storeErr);
        }

        // Log all scheduled notifications for debugging
        const allNotifications = await Notifications.getAllScheduledNotificationsAsync();
        debugLog(`ðŸ“‹ [DEBUG] Total scheduled notifications: ${allNotifications.length}`);
        allNotifications.forEach((notif, index) => {
          debugLog(`ðŸ“‹ [DEBUG] Notification ${index + 1}:`, {
            id: notif.identifier,
            title: notif.content.title,
            triggerDate: notif.trigger?.date,
            channelId: notif.content.android?.channelId,
          });
        });
      } catch (timeError) {
        console.error(`âŒ [DEBUG] Error scheduling notification for time ${timeString}:`, timeError);
      }
    }

    debugLog(`ðŸŽ‰ [DEBUG] Successfully scheduled ${checkinTimes.length} check-in notifications`);
    
    // Log all currently scheduled notifications for debugging
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    debugLog(`ðŸ“‹ [DEBUG] Total scheduled notifications: ${scheduled.length}`);
    scheduled.forEach((notif, index) => {
      debugLog(`ðŸ“‹ [DEBUG] Notification ${index + 1}:`, {
        identifier: notif.identifier,
        trigger: notif.trigger,
        content: { title: notif.content.title, body: notif.content.body }
      });
    });
    
    // Test notification removed since basic system is working
  } catch (error) {
    console.error('Error scheduling check-in notifications:', error);
  }
};

// Pre-generate AI message during scheduling for reliable background delivery
export const generateCheckinMessageInAdvance = async (userData) => {
  debugLog('dY\u000f- [DEBUG] Pre-generating AI message for later delivery...');
  try {
    const trainerName = userData?.trainerName || 'Your trainer';
    const userName = userData?.name || 'there';
    const generalPrompt = `You are ${trainerName}, a supportive fitness coach texting your client ${userName}. Ask about their training today using a single casual sentence under 20 words. Skip tips until you understand how they're doing. Reference their goals (${userData?.fitnessGoals || 'general fitness'}) only if it sounds natural.`;

    if (!userData?.uid) {
      return formatCheckinMessage(null, userName);
    }

    const aiResponse = await getFitnessCoachResponse(generalPrompt, userData, null, userData.uid);

    if (aiResponse.success && aiResponse.data) {
      return formatCheckinMessage(aiResponse.data, userName);
    }

    return formatCheckinMessage(null, userName);
  } catch (error) {
    console.error('Error pre-generating AI message:', error);
    return formatCheckinMessage(null, userData?.name || 'there');
  }
};

export const generateAndSaveCheckinMessage = async (userIdParam, userData) => {
  try {
    const targetUserId = userIdParam || userData?.uid;
    if (!targetUserId) {
      console.error('generateAndSaveCheckinMessage: missing user id');
      return null;
    }

    const trainerName = userData?.trainerName || 'Your trainer';
    const userName = userData?.name || 'there';
    const currentHour = new Date().getHours();
    const dayOfWeek = new Date().toLocaleDateString('en-US', { weekday: 'long' });

    let timeOfDay = 'morning';
    if (currentHour >= 12 && currentHour < 17) timeOfDay = 'afternoon';
    if (currentHour >= 17) timeOfDay = 'evening';

    const checkinPrompt = `You are ${trainerName}, an AI fitness coach texting ${userName} on a ${dayOfWeek} ${timeOfDay}. Ask one short question (under 20 words) to understand how their training is going before giving advice. Keep it casual and goal-focused for ${userData?.fitnessGoals || 'general fitness'}.`;

    const aiResponse = await getFitnessCoachResponse(checkinPrompt, userData, null, targetUserId);

    let checkinMessage;
    if (aiResponse.success && aiResponse.data) {
      checkinMessage = formatCheckinMessage(aiResponse.data, userName);
    } else {
      const fallbackMessages = {
        morning: formatCheckinMessage(`Morning ${userName}, how's today's training shaping up?`, userName),
        afternoon: formatCheckinMessage(`Hey ${userName}, get your ${dayOfWeek} session in yet?`, userName),
        evening: formatCheckinMessage(`Evening ${userName}, how did training feel today?`, userName),
      };
      checkinMessage = fallbackMessages[timeOfDay] || formatCheckinMessage(null, userName);
    }

    await addDoc(collection(db, 'messages'), {
      userId: targetUserId,
      coachType: 'fitness',
      content: checkinMessage,
      senderId: 'coach',
      timestamp: serverTimestamp(),
      isCheckinMessage: true
    });

    return checkinMessage;
  } catch (error) {
    console.error('Error generating and saving check-in message:', error);
    const fallbackMessage = formatCheckinMessage(null, userData?.name || 'there');

    try {
      const targetUserId = userIdParam || userData?.uid;
      if (targetUserId) {
        await addDoc(collection(db, 'messages'), {
          userId: targetUserId,
          coachType: 'fitness',
          content: fallbackMessage,
          senderId: 'coach',
          timestamp: serverTimestamp(),
          isCheckinMessage: true
        });
      }
    } catch (saveError) {
      console.error('Error saving fallback message:', saveError);
    }

    return fallbackMessage;
  }
};

export const handleNotificationResponse = (response) => {
  const data = response.notification.request.content.data;
  
  if (data?.type === 'checkin') {
    // Navigate to chat screen when notification is tapped
    // This would be handled by the navigation system
    debugLog('Check-in notification tapped:', data);
  }
};

// Call this when the app starts to set up notification listeners
export const setupNotificationListeners = () => {
  if (NOTIFICATIONS_DISABLED) {
    debugLog('Notification listeners disabled');
    return;
  }
  
  debugLog('ðŸ”§ [DEBUG] Setting up notification handler...');
  
  // Simple notification handler - show all notifications
  Notifications.setNotificationHandler({
    handleNotification: async (notification) => {
      debugLog('ðŸ”” [DEBUG] Notification handler - showing notification:', notification.request.content.title);
      
      // Show all notifications normally  
      return {
        shouldShowAlert: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      };
    },
  });
  
  debugLog('âœ… [DEBUG] Notification handler setup complete');
  
  // Handle notification received (works in both foreground and background)
  Notifications.addNotificationReceivedListener(async (notification) => {
    debugLog('ðŸ”” [DEBUG] Notification received:', notification.request.content.title);
    debugLog('ðŸ”” [DEBUG] Notification data:', notification.request.content.data);
    
    const data = notification.request.content.data;
    
    // If it's a check-in notification with pre-generated message, save it to chat
    if (data?.type === 'checkin' && data?.hasMessage && data?.messageContent) {
      debugLog('âœ… [DEBUG] Check-in notification with pre-generated message received');
      
      try {
        debugLog('ðŸ’¾ [DEBUG] Checking for duplicates before saving message (from notification received)...');
        
        // Check if this exact message already exists to prevent duplicates
        const existingMessages = await getDocs(query(
          collection(db, 'messages'),
          where('userId', '==', data.userId),
          where('content', '==', data.messageContent),
          where('senderId', '==', 'coach'),
          where('isCheckinMessage', '==', true)
        ));
        
        debugLog(`ðŸ” [DEBUG] Found ${existingMessages.size} existing messages with this content (notification received)`);
        
        if (existingMessages.empty) {
          debugLog('ðŸ’¾ [DEBUG] No duplicate found, saving pre-generated message to chat (from notification received)...');
          
          // Save the message to the chat thread
          const docRef = await addDoc(collection(db, 'messages'), {
            userId: data.userId,
            coachType: 'fitness',
            content: data.messageContent,
            senderId: 'coach',
            timestamp: serverTimestamp(),
            isCheckinMessage: true,
            addedFromNotificationReceived: true // Track source
          });
          
          debugLog('âœ… [DEBUG] Pre-generated message saved to chat thread from notification received with ID:', docRef.id);
        } else {
          debugLog('âš ï¸ [DEBUG] Duplicate message found, skipping save (notification received)');
        }
      } catch (error) {
        console.error('âŒ [DEBUG] Error saving pre-generated message (notification received):', error);
      }
    }
  });

  // Handle user tapping on notification
  Notifications.addNotificationResponseReceivedListener(async (response) => {
    debugLog('ðŸ‘† [DEBUG] User tapped notification:', response.notification.request.content.title);
    debugLog('ðŸ‘† [DEBUG] Full notification response:', JSON.stringify(response, null, 2));
    const data = response.notification.request.content.data;
    debugLog('ðŸ‘† [DEBUG] Notification data:', JSON.stringify(data, null, 2));
    
    if (data?.type === 'checkin' && data?.userId) {
      debugLog('ðŸ‘† [DEBUG] Check-in notification tapped, ensuring message is in chat...');
      debugLog('ðŸ‘† [DEBUG] Has message flag:', data?.hasMessage);
      debugLog('ðŸ‘† [DEBUG] Message content exists:', !!data?.messageContent);
      debugLog('ðŸ‘† [DEBUG] Message content length:', data?.messageContent?.length || 0);
      
      try {
        // If the notification has pre-generated message content, save it
        if (data?.hasMessage && data?.messageContent) {
          debugLog('ðŸ’¾ [DEBUG] Checking if message already exists before saving...');
          
          // Check if this exact message already exists to prevent duplicates
          const existingMessages = await getDocs(query(
            collection(db, 'messages'),
            where('userId', '==', data.userId),
            where('content', '==', data.messageContent),
            where('senderId', '==', 'coach'),
            where('isCheckinMessage', '==', true)
          ));
          
          debugLog(`ðŸ” [DEBUG] Found ${existingMessages.size} existing messages with this content`);
          
          if (existingMessages.empty) {
            debugLog('ðŸ’¾ [DEBUG] Message not found, saving pre-generated message to chat...');
            debugLog('ðŸ’¾ [DEBUG] Message content:', data.messageContent ? data.messageContent.substring(0, 50) + '...' : 'undefined');
            debugLog('ðŸ’¾ [DEBUG] User ID:', data.userId);
            
            // Save the pre-generated message to the chat thread
            const docRef = await addDoc(collection(db, 'messages'), {
              userId: data.userId,
              coachType: 'fitness',
              content: data.messageContent,
              senderId: 'coach',
              timestamp: serverTimestamp(),
              isCheckinMessage: true,
              addedFromNotificationTap: true // Track that this was added from tap
            });
            
            debugLog('âœ… [DEBUG] Pre-generated message saved to chat from notification tap with ID:', docRef.id);
          } else {
            debugLog('âš ï¸ [DEBUG] Message already exists in chat, skipping duplicate');
            existingMessages.forEach((doc) => {
              const content = doc.data().content;
              debugLog('âš ï¸ [DEBUG] Existing message ID:', doc.id, 'Content preview:', content ? content.substring(0, 30) + '...' : 'undefined');
            });
          }
        } 
        // Fallback: generate new message if no pre-generated content
        else if (data?.userData) {
          debugLog('ðŸ¤– [DEBUG] No pre-generated content, generating new message...');
          await generateAndSaveCheckinMessage(data.userId, data.userData);
        }
      } catch (error) {
        console.error('âŒ [DEBUG] Error saving check-in message on notification tap:', error);
      }
    }
    
    handleNotificationResponse(response);
  });
};

export const cancelAllNotifications = async () => {
  if (NOTIFICATIONS_DISABLED) {
    debugLog('Notifications disabled - nothing to cancel');
    return;
  }
  
  try {
    await Notifications.cancelAllScheduledNotificationsAsync();
    debugLog('All notifications cancelled');
  } catch (error) {
    console.error('Error cancelling notifications:', error);
  }
};

// Reconcile missed check-ins when app is opened/foregrounded (in case user didn't tap notification)
export const reconcileCheckinsOnForeground = async (userId, userData) => {
  try {
    if (!userId) return;
    // Basic guard for Expo Go where notifications are disabled; still allow message generation if desired
    debugLog('ðŸ” [DEBUG] Reconciling missed check-ins on foreground for user:', userId);

    // Determine how many check-ins should have fired up to now today
    const checkinTimes = Array.isArray(userData?.checkinTimes) ? userData.checkinTimes : (Array.isArray(userData?.preferences?.checkInTimes) ? userData.preferences.checkInTimes : []);
    if (!checkinTimes || checkinTimes.length === 0) {
      debugLog('ðŸ” [DEBUG] No check-in times configured; skipping reconciliation');
      return;
    }

    const now = new Date();
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    // Count existing check-in messages for today to avoid duplicates
    let existingCount = 0;
    let existingMessagesData = [];
    try {
      const existingTodaySnap = await getDocs(query(
        collection(db, 'messages'),
        where('userId', '==', userId),
        where('isCheckinMessage', '==', true),
        where('timestamp', '>=', Timestamp.fromDate(startOfDay))
      ));
      existingCount = existingTodaySnap.size;
      existingMessagesData = existingTodaySnap.docs.map(doc => doc.data());
    } catch (indexErr) {
      debugLog('âš ï¸ [DEBUG] Composite index missing; falling back to client-side filter');
      const fallbackSnap = await getDocs(query(
        collection(db, 'messages'),
        where('userId', '==', userId),
        where('isCheckinMessage', '==', true)
      ));
      const todaysDocs = fallbackSnap.docs.filter(d => {
        const ts = d.data().timestamp;
        const date = ts && typeof ts.toDate === 'function' ? ts.toDate() : null;
        return date && date >= startOfDay;
      });
      existingCount = todaysDocs.length;
      existingMessagesData = todaysDocs.map(doc => doc.data());
    }
    debugLog('ðŸ” [DEBUG] Existing today check-in messages:', existingCount);

    // Compute how many check-ins are due by now based on local device time
    const dueCount = checkinTimes.reduce((acc, t) => {
      try {
        const m = String(t).match(/(\d{1,2}):(\d{2})\s*(a\.?m\.?|p\.?m\.?)?/i);
        if (!m) return acc;
        let hour = parseInt(m[1], 10);
        const minute = parseInt(m[2], 10);
        const period = m[3] ? m[3].toLowerCase() : null;
        if (period) {
          if (period.startsWith('p') && hour !== 12) hour += 12;
          if (period.startsWith('a') && hour === 12) hour = 0;
        }
        const scheduled = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, minute, 0, 0);
        return acc + (scheduled <= now ? 1 : 0);
      } catch (_) {
        return acc;
      }
    }, 0);

    debugLog('ðŸ” [DEBUG] Due check-ins so far today:', dueCount);

    // If there are fewer messages than due check-ins, insert the exact pre-generated content if available
    if (dueCount > existingCount) {
      debugLog('ðŸ§© [DEBUG] Missing check-in detected; attempting to reconcile with scheduled content');
      try {
        // Fetch today's scheduled check-ins stored during scheduling
        const today = new Date();
        const yyyy = today.getFullYear();
        const mm = String(today.getMonth() + 1).padStart(2, '0');
        const dd = String(today.getDate()).padStart(2, '0');
        const localDateStr = `${yyyy}-${mm}-${dd}`;

        const scheduledSnap = await getDocs(query(
          collection(db, 'users', userId, 'scheduledCheckins'),
          where('localDate', '==', localDateStr)
        ));

        // Choose the most recent due time's messageContent
        const nowMinutes = today.getHours() * 60 + today.getMinutes();
        let candidate = null;
        scheduledSnap.docs.forEach(d => {
          const data = d.data();
          const [h, m] = (data.time || '00:00').split(':').map(x => parseInt(x, 10));
          const tMin = (h * 60) + (m || 0);
          if (tMin <= nowMinutes && data.messageContent) {
            if (!candidate || tMin > candidate.tMin) {
              candidate = { tMin, data };
            }
          }
        });

        if (candidate?.data?.messageContent) {
          await addDoc(collection(db, 'messages'), {
            userId: userId,
            coachType: 'fitness',
            content: candidate.data.messageContent,
            senderId: 'coach',
            timestamp: serverTimestamp(),
            isCheckinMessage: true,
            reconciledFromSchedule: true,
          });
          existingMessagesData.push({ content: candidate.data.messageContent });
          debugLog('�o. [DEBUG] Reconciled check-in using scheduled content');
        } else {
          const fallback = formatCheckinMessage(null, userData?.name || 'there');
          const alreadyLogged = existingMessagesData.some(doc => {
            const contentValue = typeof doc?.content === 'string' ? doc.content.trim() : '';
            return contentValue === fallback;
          });

          if (alreadyLogged) {
            debugLog('�o. [DEBUG] Skipped fallback reconciliation because matching message already exists');
          } else {
            await addDoc(collection(db, 'messages'), {
              userId: userId,
              coachType: 'fitness',
              content: fallback,
              senderId: 'coach',
              timestamp: serverTimestamp(),
              isCheckinMessage: true,
              reconciledFallback: true,
            });
            existingMessagesData.push({ content: fallback });
            debugLog('�o. [DEBUG] Reconciled check-in using generic fallback');
          }
        }
      } catch (recErr) {
        debugLog('âš ï¸ [DEBUG] Scheduled content not accessible; skipping reconciliation with stored content');
      }
    } else {
      debugLog('âœ… [DEBUG] No reconciliation needed');
    }
  } catch (error) {
    console.error('âŒ [DEBUG] Error reconciling check-ins on foreground:', error);
  }
};
