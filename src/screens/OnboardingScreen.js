import React, { useState } from 'react';
import { View, Text, Button, StyleSheet, TextInput, Alert, ScrollView } from 'react-native';
import { doc, setDoc } from 'firebase/firestore';
import { auth, db } from '../config/firebaseConfig';
import CoachSelector from '../components/CoachSelector';

const OnboardingScreen = ({ navigation }) => {
  const user = auth.currentUser;

  const [name, setName] = useState('');
  const [goals, setGoals] = useState('');
  const [selectedCoaches, setSelectedCoaches] = useState([]);

  const handleCompleteOnboarding = async () => {
    if (!name.trim()) {
      Alert.alert('Error', 'Please enter your name');
      return;
    }
    
    if (selectedCoaches.length === 0) {
      Alert.alert('Error', 'Please select at least one coach');
      return;
    }

    try {
      await setDoc(doc(db, 'users', user.uid), {
        name: name.trim(),
        email: user.email,
        goals: goals.trim(),
        selectedCoaches: selectedCoaches,
        onboardingCompleted: true,
        createdAt: new Date(),
        lastActive: new Date(),
        preferences: {
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          checkInTimes: ['09:00', '18:00'],
        }
      });
      
      Alert.alert('Welcome!', 'Your profile has been set up successfully!');
    } catch (error) {
      Alert.alert('Error', 'Failed to save profile: ' + error.message);
    }
  };

  return (
    <ScrollView style={styles.container}>
      <View style={styles.content}>
        <Text style={styles.title}>Let's Get You Started!</Text>
        <Text style={styles.subtitle}>Tell us a bit about yourself</Text>
        
        <View style={styles.section}>
          <Text style={styles.label}>What's your first name?</Text>
          <TextInput
            style={styles.input}
            placeholder="Enter your name"
            value={name}
            onChangeText={setName}
          />
        </View>
        
        <View style={styles.section}>
          <Text style={styles.label}>What are your main goals? (Optional)</Text>
          <TextInput
            style={[styles.input, styles.textArea]}
            placeholder="e.g., Get fit, advance my career, improve my mindset..."
            value={goals}
            onChangeText={setGoals}
            multiline
            numberOfLines={3}
          />
        </View>
        
        <View style={styles.section}>
          <Text style={styles.label}>Which coaches would you like?</Text>
          <CoachSelector 
            selectedCoaches={selectedCoaches}
            onSelectionChange={setSelectedCoaches}
          />
        </View>
        
        <View style={styles.buttonContainer}>
          <Button 
            title="Complete Setup" 
            onPress={handleCompleteOnboarding}
            disabled={!name.trim() || selectedCoaches.length === 0}
          />
        </View>
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f5f5f5',
  },
  content: {
    padding: 20,
  },
  title: {
    fontSize: 28,
    fontWeight: 'bold',
    textAlign: 'center',
    marginBottom: 10,
    color: '#333',
  },
  subtitle: {
    fontSize: 16,
    textAlign: 'center',
    marginBottom: 30,
    color: '#666',
  },
  section: {
    marginBottom: 25,
  },
  label: {
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 8,
    color: '#333',
  },
  input: {
    height: 50,
    borderColor: '#ddd',
    borderWidth: 1,
    paddingHorizontal: 15,
    borderRadius: 8,
    backgroundColor: 'white',
  },
  textArea: {
    height: 80,
    paddingTop: 15,
    textAlignVertical: 'top',
  },
  buttonContainer: {
    marginTop: 20,
    marginBottom: 40,
  }
});

export default OnboardingScreen;