import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  FlatList,
  StyleSheet,
  Alert,
  Image,
  ActivityIndicator,
} from 'react-native';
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
import { ref, uploadString, getDownloadURL } from 'firebase/storage';
import { auth, db, storage } from '../config/firebaseConfig';
import { getFitnessCoachResponse } from '../services/secureOpenAIService';
import ImageUploader from '../components/ImageUploader';
import { logBlobSupportStatus } from '../utils/fileUtils';
import { SafeAreaView } from 'react-native-safe-area-context';

const isDev = typeof __DEV__ !== 'undefined' ? __DEV__ : false;
const debugLog = (...args) => {
  if (isDev) {
    console.log('[ChatScreen]', ...args);
  }
};

logBlobSupportStatus('ChatScreen.moduleLoad');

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

const getExtensionFromMimeType = (mimeType) => {
  if (!mimeType || typeof mimeType !== 'string') {
    return '.jpg';
  }
  const parts = mimeType.split('/');
  const subtype = parts.length > 1 && parts[1] ? parts[1] : 'jpeg';
  return '.' + (subtype === 'jpeg' ? 'jpg' : subtype);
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

const ChatScreen = ({ route, navigation }) => {
  const { coachType, coachName } = route.params;
  const currentUser = auth.currentUser;

  const [messages, setMessages] = useState([]);
  const [userData, setUserData] = useState(null);
  const [userMemory, setUserMemory] = useState(null);
  const [isAISending, setIsAISending] = useState(false);
  const [inputText, setInputText] = useState('');
  const [pendingImage, setPendingImage] = useState(null);
  const [isPreparingImage, setIsPreparingImage] = useState(false);
  const [isSendingMessage, setIsSendingMessage] = useState(false);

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

    const memoryDocRef = doc(db, 'userMemory', currentUser.uid + '_' + coachType);
    const unsubscribeMemory = onSnapshot(memoryDocRef, (snapshot) => {
      if (snapshot.exists()) {
        setUserMemory(snapshot.data());
      }
    });

    const messagesQuery = query(
      collection(db, 'messages'),
      where('userId', '==', currentUser.uid),
      where('coachType', '==', coachType),
      orderBy('timestamp', 'desc'),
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
            isUser: data.senderId === currentUser.uid,
            sender: data.senderId === currentUser.uid ? (userData?.name || 'You') : coachName,
          };
        });
        setMessages(mapped);
      },
      (error) => {
        console.error('Error listening to messages:', error);
      },
    );

    return () => {
      unsubscribeUser();
      unsubscribeMemory();
      unsubscribeMessages();
    };
  }, [coachName, coachType, currentUser, userData?.name]);

  const handleSendAIResponse = useCallback(async (userMessageContent, imageUrl) => {
    if (!currentUser) return;
    if (!userData) {
      Alert.alert('Error', 'User data not available yet. Please try again.');
      return;
    }

    setIsAISending(true);

    const userContext = {
      userName: userData?.name,
      goals: userData?.goals,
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
          coachType,
          senderId: coachType,
          content: responseContent,
          type: 'ai_response',
          timestamp: serverTimestamp(),
          isRead: false,
        });
      } else if (aiResponse.error) {
        console.error('AI response error:', aiResponse.error);
        Alert.alert('AI Error', 'Sorry, I could not process the coach response. Please try again.');
      }
    } catch (error) {
      console.error('Failed to save AI response:', error);
      Alert.alert('AI Error', 'Sorry, something went wrong while saving the coach response.');
    } finally {
      setIsAISending(false);
    }
  }, [coachType, currentUser, userData, userMemory]);

  const uploadPendingImage = useCallback(async (imagePayload) => {
    if (!currentUser) {
      throw new Error('No active session. Please sign in again.');
    }
    if (!imagePayload) {
      return null;
    }

    const { mimeType, byteLength, base64, base64Preview, base64Length, name } = imagePayload;
    if (!base64) {
      throw new Error('Image data is unavailable or unsupported.');
    }
    const timestamp = Date.now();
    const extension = getExtensionFromMimeType(mimeType);
    const storagePath = 'chat-images/' + currentUser.uid + '/' + coachType + '/' + timestamp + extension;
    const imageRef = ref(storage, storagePath);

    debugLog('Uploading image bytes', {
      path: imageRef.fullPath,
      mimeType,
      byteLength,
      base64Preview,
      base64Length,
      name,
      hasBase64: typeof base64 === 'string',
    });

    const metadata = {
      contentType: mimeType,
      customMetadata: {
        originalName: name || 'unknown',
        byteLength: String(byteLength || 0),
      },
    };

    await uploadString(imageRef, base64, 'base64', metadata);
    return getDownloadURL(imageRef);
  }, [coachType, currentUser]);

  const handleSendMessage = useCallback(async () => {
    if (!currentUser || isSendingMessage) return;

    const trimmedMessage = inputText.trim();
    if (!trimmedMessage && !pendingImage) return;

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
        coachType,
        senderId: currentUser.uid,
        content: contentToSave,
        imageUrl: imageDownloadUrl,
        type: 'user_message',
        timestamp: serverTimestamp(),
        isRead: false,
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
          debugLog('Send attachment error detail', storageDetail);
        }
      }
      const errorMessage = error && error.message ? String(error.message) : 'Could not send message.';
      Alert.alert('Error', errorMessage);
    } finally {
      setIsSendingMessage(false);
    }
  }, [coachType, currentUser, handleSendAIResponse, inputText, isPreparingImage, isSendingMessage, pendingImage, uploadPendingImage]);

  const messagesList = useMemo(() => {
    return messages.slice().sort((a, b) => b.timestamp - a.timestamp);
  }, [messages]);

  const sendDisabled = (!inputText.trim() && !pendingImage) || isSendingMessage || isAISending;
  const showSendSpinner = isSendingMessage || isAISending;

  const renderMessageItem = useCallback(({ item }) => {
    const containerStyles = [
      styles.messageContainer,
      item.isUser ? styles.userMessage : styles.aiMessage,
    ];
    const senderStyles = [
      styles.senderText,
      item.isUser ? styles.userSenderText : styles.aiSenderText,
    ];
    const messageTextStyles = [
      styles.messageText,
      item.isUser ? styles.userMessageText : styles.aiMessageText,
    ];
    const timeStyles = [
      styles.timeText,
      item.isUser ? styles.userTimeText : styles.aiTimeText,
    ];

    return (
      <View style={containerStyles}>
        <Text style={senderStyles}>{item.sender}</Text>
        <Text style={messageTextStyles}>{item.text}</Text>
        {item.imageUrl ? (
          <Image source={{ uri: item.imageUrl }} style={styles.messageImage} resizeMode='cover' />
        ) : null}
        <Text style={timeStyles}>{formatTimestamp(item.timestamp)}</Text>
      </View>
    );
  }, []);

  const keyExtractor = useCallback((item) => item.id, []);

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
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
          data={messagesList}
          keyExtractor={keyExtractor}
          renderItem={renderMessageItem}
          contentContainerStyle={styles.messagesList}
          inverted
          keyboardShouldPersistTaps='handled'
        />

        <View style={styles.inputContainer}>
          <ImageUploader
            value={pendingImage}
            onChange={setPendingImage}
            onProcessingChange={setIsPreparingImage}
            allowCamera
            disabled={isSendingMessage || isAISending}
            size={pendingImage ? 58 : 48}
            style={styles.uploader}
            logPrefix='ChatScreen'
          />

          <TextInput
            style={styles.textInput}
            value={inputText}
            onChangeText={setInputText}
            placeholder={'Message ' + coachName + '...'}
            placeholderTextColor='rgba(148, 163, 184, 0.9)'
            multiline
            maxLength={500}
          />

          <TouchableOpacity
            style={[styles.sendButton, sendDisabled && styles.sendButtonDisabled]}
            onPress={handleSendMessage}
            disabled={sendDisabled}
          >
            {showSendSpinner ? (
              <ActivityIndicator color='#ffffff' size='small' />
            ) : (
              <Ionicons name='send' size={20} color='#0f172a' />
            )}
          </TouchableOpacity>
        </View>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#0f1229',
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
    flexGrow: 1,
    paddingHorizontal: 20,
    paddingVertical: 24,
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
  aiMessage: {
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
  aiMessageText: {
    color: '#e2e8f0',
  },
  userSenderText: {
    color: 'rgba(15, 23, 42, 0.8)',
  },
  aiSenderText: {
    color: 'rgba(148, 163, 184, 0.9)',
  },
  userTimeText: {
    color: 'rgba(15, 23, 42, 0.75)',
  },
  aiTimeText: {
    color: 'rgba(148, 163, 184, 0.65)',
  },
});

export default ChatScreen;
