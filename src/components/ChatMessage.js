import React from 'react';
import { View, Text, StyleSheet } from 'react-native';

const ChatMessage = ({ message, isUser, timestamp, senderName }) => {
  // Ensure message content is always a string
  let messageText = '';
  if (typeof message === 'string') {
    messageText = message;
  } else if (typeof message === 'object' && message !== null) {
    if (message.text && typeof message.text === 'string') {
      messageText = message.text;
    } else if (message.content && typeof message.content === 'string') {
      messageText = message.content;
    } else {
      messageText = 'Message content unavailable';
    }
  } else {
    messageText = String(message || 'Message content unavailable');
  }

  return (
    <View style={[
      styles.messageContainer,
      isUser ? styles.userMessage : styles.aiMessage
    ]}>
      <Text style={styles.senderText}>{senderName}</Text>
      <Text style={styles.messageText}>{messageText}</Text>
      {timestamp && (
        <Text style={styles.timeText}>
          {timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
        </Text>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  messageContainer: {
    marginBottom: 16,
    padding: 12,
    borderRadius: 12,
    maxWidth: '80%',
  },
  userMessage: {
    backgroundColor: '#007AFF',
    alignSelf: 'flex-end',
  },
  aiMessage: {
    backgroundColor: '#f0f0f0',
    alignSelf: 'flex-start',
  },
  senderText: {
    fontSize: 12,
    fontWeight: 'bold',
    marginBottom: 4,
    color: '#666',
  },
  messageText: {
    fontSize: 16,
    color: '#333',
  },
  timeText: {
    fontSize: 10,
    color: '#999',
    marginTop: 4,
  },
});

export default ChatMessage;
