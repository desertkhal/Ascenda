import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  FlatList,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  Alert,
  Image,
  ActivityIndicator,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  collection,
  query,
  where,
  orderBy,
  onSnapshot,
  addDoc,
  serverTimestamp,
  doc,
} from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { auth, db, functions } from '../config/firebaseConfig';
import { getFitnessCoachResponse, sendInitialWelcomeMessage } from '../services/secureOpenAIService';
import ImageUploader from '../components/ImageUploader';
import { logBlobSupportStatus } from '../utils/fileUtils';
import { SafeAreaView } from 'react-native-safe-area-context';

const COACH_TYPE = 'fitness';

const isDev = typeof __DEV__ !== 'undefined' ? __DEV__ : false;
const debugLog = (...args) => {
  if (isDev) {
    console.log('[FitnessCoachScreen]', ...args);
  }
};

logBlobSupportStatus('FitnessCoachScreen.moduleLoad');

const normalizeMessageContent = (rawContent) => {
  if (rawContent == null) {
    return 'Message content unavailable';
  }
  if (typeof rawContent === 'string') {
    const trimmed = rawContent.trim();
    return trimmed.length ? trimmed : 'Message content unavailable';
  }
  if (typeof rawContent === 'object') {
    if (typeof rawContent.text === 'string') {
      return rawContent.text.trim() || 'Message content unavailable';
    }
    if (typeof rawContent.content === 'string') {
      return rawContent.content.trim() || 'Message content unavailable';
    }
    if (typeof rawContent.message === 'string') {
      return rawContent.message.trim() || 'Message content unavailable';
    }
    if (Object.keys(rawContent).length === 0) {
      return 'Message content unavailable';
    }
    try {
      return JSON.stringify(rawContent);
    } catch (_error) {
      return 'Message content unavailable';
    }
  }
  return String(rawContent);
};

const extractStorageErrorDetails = (error) => {
  if (!error) return null;
  const candidates = [
    error.serverResponse,
    error.customData ? error.customData.serverResponse : null,
    error.cause ? error.cause.serverResponse : null,
    error.cause ? error.cause.message : null,
  ].filter(Boolean);
  for (let index = 0; index < candidates.length; index += 1) {
    const candidate = candidates[index];
    if (typeof candidate === 'string') {
      try {
        return JSON.parse(candidate);
      } catch (_parseError) {
        return candidate;
      }
    }
    if (typeof candidate === 'object') {
      return candidate;
    }
  }
  return error.message || null;
};

const logStorageErrorMetadata = (error) => {
  if (!error) return;
  try {
    const summary = {
      code: error.code,
      name: error.name,
      message: error.message,
      stack: error.stack,
      status: typeof error.status_ !== 'undefined' ? error.status_ : undefined,
      baseMessage: error._baseMessage || undefined,
      serverResponse: error.serverResponse || undefined,
      customData: error.customData || undefined,
      errorKeys: typeof Object.getOwnPropertyNames === 'function'
        ? Object.getOwnPropertyNames(error)
        : undefined,
      causeSummary: error.cause
        ? {
            code: error.cause.code,
            name: error.cause.name,
            message: error.cause.message,
            stack: error.cause.stack,
            status: typeof error.cause.status_ !== 'undefined' ? error.cause.status_ : undefined,
          }
        : undefined,
    };
    console.error('Firebase storage error metadata:', summary);
  } catch (loggingError) {
    console.error('Failed to log storage error metadata', loggingError);
  }
};

const formatTimestamp = (date) => {
  try {
    return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  } catch (_error) {
    return '';
  }
};

const FitnessCoachScreen = ({ navigation }) => {
  const currentUser = auth.currentUser;

  const [messages, setMessages] = useState([]);
  const [inputText, setInputText] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [userData, setUserData] = useState(null);
  const [userMemory, setUserMemory] = useState(null);
  const [pendingImage, setPendingImage] = useState(null);
  const [isPreparingImage, setIsPreparingImage] = useState(false);
  const [isSendingMessage, setIsSendingMessage] = useState(false);

  const flatListRef = useRef(null);

  useEffect(() => {
    if (!currentUser) {
      setMessages([]);
      setUserData(null);
      setUserMemory(null);
      return;
    }

    const userDocRef = doc(db, 'users', currentUser.uid);
    const unsubscribeUser = onSnapshot(userDocRef, (snapshot) => {
      if (snapshot.exists()) {
        setUserData(snapshot.data());
      }
    });

    const memoryDocRef = doc(db, 'userMemory', currentUser.uid + '_' + COACH_TYPE);
    const unsubscribeMemory = onSnapshot(memoryDocRef, (snapshot) => {
      if (snapshot.exists()) {
        setUserMemory(snapshot.data());
      }
    });

    const messagesQuery = query(
      collection(db, 'messages'),
      where('userId', '==', currentUser.uid),
      where('coachType', '==', COACH_TYPE),
      orderBy('timestamp', 'asc'),
    );

    const unsubscribeMessages = onSnapshot(
      messagesQuery,
      (snapshot) => {
        const mapped = snapshot.docs.map((docSnapshot) => {
          const data = docSnapshot.data();
          return {
            id: docSnapshot.id,
            text: normalizeMessageContent(data.content),
            imageUrl: data.imageUrl || null,
            timestamp: data.timestamp ? data.timestamp.toDate() : new Date(),
            senderId: data.senderId,
            isUser: data.senderId === currentUser.uid,
          };
        });
        setMessages(mapped);
      },
      (error) => {
        console.error('Error listening to fitness messages:', error);
      },
    );

    return () => {
      unsubscribeUser();
      unsubscribeMemory();
      unsubscribeMessages();
    };
  }, [currentUser]);

  useFocusEffect(
    useCallback(() => {
      debugLog('FitnessCoachScreen focused');
      return () => debugLog('FitnessCoachScreen unfocused');
    }, []),
  );

  const ensureWelcomeMessage = useCallback(async () => {
    if (!currentUser || !userData) return;

    try {
      await sendInitialWelcomeMessage(userData, currentUser.uid);
    } catch (error) {
      debugLog('Welcome message check failed', error);
    }
  }, [currentUser, userData]);

  useEffect(() => {
    ensureWelcomeMessage();
  }, [ensureWelcomeMessage]);

  useEffect(() => {
    if (!flatListRef.current) {
      return;
    }
    requestAnimationFrame(() => {
      try {
        flatListRef.current.scrollToEnd({ animated: true });
      } catch (_error) {
        // no-op if list not ready yet
      }
    });
  }, [messages]);

  const handleSendAIResponse = useCallback(async (userMessageContent, imageUrl) => {
    if (!currentUser || !userData) {
      return;
    }

    setIsLoading(true);

    const userContext = {
      name: userData?.name,
      userName: userData?.name,
      trainerName: userData?.trainerName || 'Coach',
      fitnessGoals: userData?.fitnessGoals || userData?.goals,
      fitnessLevel: userData?.fitnessLevel,
      equipment: userData?.equipment,
      workoutFrequency: userData?.workoutFrequency,
      checkinTimes: userData?.checkinTimes || [],
      memory: userMemory,
    };

    try {
      const aiResponse = await getFitnessCoachResponse(
        userMessageContent,
        userContext,
        imageUrl || null,
        currentUser.uid,
      );

      if (aiResponse.success && aiResponse.data) {
        const responseContent = normalizeMessageContent(aiResponse.data);
        await addDoc(collection(db, 'messages'), {
          userId: currentUser.uid,
          coachType: COACH_TYPE,
          content: responseContent,
          senderId: 'coach',
          timestamp: serverTimestamp(),
        });
      } else if (aiResponse.error) {
        Alert.alert('Coach Error', aiResponse.error);
      }
    } catch (error) {
      console.error('Error fetching coach response:', error);
      Alert.alert('Coach Error', 'Failed to fetch a response from your coach.');
    } finally {
      setIsLoading(false);
    }
  }, [currentUser, userData, userMemory]);

  const uploadImageCallable = useMemo(() => httpsCallable(functions, 'uploadFitnessImage'), [functions]);

  const uploadPendingImage = useCallback(async (imagePayload) => {
    if (!currentUser) {
      throw new Error('No active session. Please sign in again.');
    }
    if (!imagePayload) {
      return null;
    }

    const { mimeType, name, byteLength, base64, base64Preview, base64Length } = imagePayload;
    if (!base64) {
      throw new Error('Image data is unavailable.');
    }

    debugLog('Uploading image bytes', {
      mimeType,
      byteLength,
      base64Preview,
      base64Length,
      name,
      hasBase64: true,
    });

    try {
     const response = await uploadImageCallable({
        base64,
        mimeType,
        originalName: name,
        byteLength,
        coachType: COACH_TYPE,
      });

      const downloadUrl = response?.data?.downloadUrl;
      if (!downloadUrl || typeof downloadUrl !== 'string') {
        throw new Error('Upload failed: download URL not returned.');
      }
      return downloadUrl;
    } catch (callableError) {
      if (callableError && typeof callableError === 'object') {
        const detailsMessage = callableError?.details?.message;
        const baseMessage = callableError?.message;
        if (typeof detailsMessage === 'string' && detailsMessage.length > 0) {
          throw new Error(detailsMessage);
        }
        if (typeof baseMessage === 'string' && baseMessage.length > 0) {
          throw new Error(baseMessage);
        }
      }
      throw new Error('Failed to upload image.');
    }
  }, [currentUser, uploadImageCallable]);

  const handleSendMessage = useCallback(async () => {
    if (!currentUser || isSendingMessage) {
      return;
    }

    const trimmedMessage = inputText.trim();
    if (!trimmedMessage && !pendingImage) {
      return;
    }

    if (isPreparingImage) {
      Alert.alert('Image processing', 'Please wait for the image to finish preparing before sending.');
      return;
    }

    setIsSendingMessage(true);

    try {
      let imageDownloadUrl = null;

      if (pendingImage) {
        imageDownloadUrl = await uploadPendingImage(pendingImage);
      }

      const contentToSave = trimmedMessage || '[Image]';
      await addDoc(collection(db, 'messages'), {
        userId: currentUser.uid,
        coachType: COACH_TYPE,
        senderId: currentUser.uid,
        content: contentToSave,
        imageUrl: imageDownloadUrl,
        timestamp: serverTimestamp(),
      });

      handleSendAIResponse(contentToSave, imageDownloadUrl);
      setInputText('');
      setPendingImage(null);
    } catch (error) {
      console.error('Error sending message:', error);
      if (pendingImage) {
        logStorageErrorMetadata(error);
        const storageDetail = extractStorageErrorDetails(error);
        if (storageDetail) {
          debugLog('Fitness send attachment detail', storageDetail);
        }
      }
      const errorMessage = error && error.message ? String(error.message) : 'Could not send message.';
      Alert.alert('Error', errorMessage);
    } finally {
      setIsSendingMessage(false);
    }
  }, [currentUser, handleSendAIResponse, inputText, isPreparingImage, isSendingMessage, pendingImage, uploadPendingImage]);

  const sendDisabled = (!inputText.trim() && !pendingImage) || isSendingMessage || isLoading;
  const showSpinner = isSendingMessage || isLoading;

  const renderMessageItem = useCallback(({ item }) => {
    const containerStyles = [
      styles.messageContainer,
      item.isUser ? styles.userMessage : styles.coachMessage,
    ];
    const senderStyles = [
      styles.senderText,
      item.isUser ? styles.userSenderText : styles.coachSenderText,
    ];
    const messageTextStyles = [
      styles.messageText,
      item.isUser ? styles.userMessageText : styles.coachMessageText,
    ];
    const timeStyles = [
      styles.timeText,
      item.isUser ? styles.userTimeText : styles.coachTimeText,
    ];

    return (
      <View style={containerStyles}>
        <Text style={senderStyles}>{item.isUser ? 'You' : 'Coach'}</Text>
        <Text style={messageTextStyles}>{item.text}</Text>
        {item.imageUrl ? (
          <Image source={{ uri: item.imageUrl }} style={styles.messageImage} resizeMode='cover' />
        ) : null}
        <Text style={timeStyles}>{formatTimestamp(item.timestamp)}</Text>
      </View>
    );
  }, []);

  const keyExtractor = useCallback((item) => item.id, []);
  const messagesList = useMemo(() => messages.slice(), [messages]);

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 64 : 0}
      >
        <View style={styles.container}>
          <View style={styles.header}>
            <Text style={styles.headerTitle}>Ascenda</Text>
            <TouchableOpacity
              style={styles.headerButton}
              onPress={() => navigation.navigate('Settings')}
              accessibilityRole='button'
              accessibilityLabel='Open settings'
            >
              <Ionicons name='settings-outline' size={22} color='#f8fafc' />
            </TouchableOpacity>
          </View>

          <FlatList
            ref={flatListRef}
            data={messagesList}
            keyExtractor={keyExtractor}
            renderItem={renderMessageItem}
            contentContainerStyle={styles.messagesList}
            keyboardShouldPersistTaps='handled'
          />

          <View style={styles.inputContainer}>
            <ImageUploader
              value={pendingImage}
              onChange={setPendingImage}
              onProcessingChange={setIsPreparingImage}
              allowCamera
              disabled={isSendingMessage || isLoading}
              size={pendingImage ? 58 : 48}
              style={styles.uploader}
              logPrefix='FitnessCoachScreen'
            />

            <TextInput
              style={styles.textInput}
              value={inputText}
              onChangeText={setInputText}
              placeholder='Share an update with your coach...'
              placeholderTextColor='rgba(148, 163, 184, 0.9)'
              multiline
              maxLength={500}
            />

            <TouchableOpacity
              style={[styles.sendButton, sendDisabled && styles.sendButtonDisabled]}
              onPress={handleSendMessage}
              disabled={sendDisabled}
            >
              {showSpinner ? (
                <ActivityIndicator color='#ffffff' size='small' />
              ) : (
                <Ionicons name='send' size={20} color='#0f172a' />
              )}
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#0f1229',
  },
  flex: {
    flex: 1,
  },
  container: {
    flex: 1,
    backgroundColor: '#0f1229',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(148, 163, 184, 0.18)',
    backgroundColor: 'rgba(15, 18, 41, 0.95)',
  },
  headerTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: '#f8fafc',
  },
  headerButton: {
    padding: 8,
  },
  messagesList: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 120,
  },
  messageContainer: {
    marginBottom: 16,
    padding: 12,
    borderRadius: 12,
    maxWidth: '80%',
    borderWidth: 1,
  },
  userMessage: {
    alignSelf: 'flex-end',
    backgroundColor: '#4c9eff',
    borderColor: 'rgba(76, 158, 255, 0.5)',
  },
  coachMessage: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(148, 163, 184, 0.12)',
    borderColor: 'rgba(148, 163, 184, 0.24)',
  },
  senderText: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 4,
    color: 'rgba(148, 163, 184, 0.9)',
  },
  messageText: {
    fontSize: 16,
    lineHeight: 22,
  },
  timeText: {
    fontSize: 10,
    marginTop: 8,
    color: 'rgba(148, 163, 184, 0.7)',
  },
  messageImage: {
    width: 220,
    height: 160,
    borderRadius: 8,
    marginTop: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  inputContainer: {
    flexDirection: 'row',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderTopWidth: 1,
    borderTopColor: 'rgba(148, 163, 184, 0.2)',
    alignItems: 'flex-end',
    backgroundColor: 'rgba(13, 17, 35, 0.92)',
  },
  uploader: {
    marginRight: 12,
  },
  textInput: {
    flex: 1,
    maxHeight: 120,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.22)',
    borderRadius: 14,
    fontSize: 16,
    marginRight: 12,
    backgroundColor: 'rgba(30, 34, 63, 0.9)',
    color: '#f8fafc',
  },
  sendButton: {
    backgroundColor: '#4c9eff',
    paddingHorizontal: 22,
    paddingVertical: 14,
    borderRadius: 24,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sendButtonDisabled: {
    backgroundColor: 'rgba(71, 85, 105, 0.45)',
  },
  userMessageText: {
    color: '#0f172a',
  },
  coachMessageText: {
    color: '#e2e8f0',
  },
  userSenderText: {
    color: 'rgba(15, 23, 42, 0.8)',
  },
  coachSenderText: {
    color: 'rgba(148, 163, 184, 0.9)',
  },
  userTimeText: {
    color: 'rgba(15, 23, 42, 0.75)',
  },
  coachTimeText: {
    color: 'rgba(148, 163, 184, 0.65)',
  },
});

export default FitnessCoachScreen;

