import React, { useState, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Alert,
  ScrollView,
  Animated,
  StatusBar,
  Platform,
  Image,
  Dimensions,
  SafeAreaView
} from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { doc, setDoc } from 'firebase/firestore';
import { auth, db } from '../config/firebaseConfig';
import Constants from 'expo-constants';
import { registerAndStorePushToken, normalizeTimeTo24h } from '../services/pushService';
import { scheduleCheckinNotifications } from '../services/notificationService';

const { height: screenHeight } = Dimensions.get('window');

const FitnessOnboardingScreen = () => {
  const [currentStep, setCurrentStep] = useState(0);
  const [name, setName] = useState('');
  const [fitnessGoals, setFitnessGoals] = useState('');
  const [fitnessLevel, setFitnessLevel] = useState('');
  const [equipment, setEquipment] = useState('');
  const [workoutFrequency, setWorkoutFrequency] = useState('');
  const [trainerName, setTrainerName] = useState('');
  const [checkinTime, setCheckinTime] = useState('');
  const [showTimePicker, setShowTimePicker] = useState(false);
  const [tempTime, setTempTime] = useState(new Date());
  const [isLoading, setIsLoading] = useState(false);
  
  const fadeAnim = useRef(new Animated.Value(1)).current;
  const slideAnim = useRef(new Animated.Value(0)).current;

  const animateTransition = () => {
    Animated.sequence([
      Animated.timing(fadeAnim, {
        toValue: 0,
        duration: 150,
        useNativeDriver: true,
      }),
      Animated.timing(slideAnim, {
        toValue: 1,
        duration: 200,
        useNativeDriver: true,
      }),
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 150,
        useNativeDriver: true,
      }),
    ]).start(() => {
      slideAnim.setValue(0);
    });
  };

  const showCustomAlert = (title, message, buttons = []) => {
    // Create a custom styled alert that matches the app theme
    Alert.alert(
      title,
      message,
      buttons.length > 0 ? buttons : [{ text: 'OK', style: 'default' }],
      {
        userInterfaceStyle: 'dark'
      }
    );
  };

  const addCheckinTime = () => {
    setShowTimePicker(true);
  };

  const onTimeChange = (event, selectedTime) => {
    setShowTimePicker(false);
    if (selectedTime) {
      const timeString = selectedTime.toLocaleTimeString([], { 
        hour: '2-digit', 
        minute: '2-digit' 
      });
      setCheckinTime(timeString);
    }
  };

  const clearCheckinTime = () => {
    setCheckinTime('');
  };

  const steps = [
    {
      title: "Welcome to Ascenda",
      subtitle: "Let's get you set up with your personal AI fitness coach",
      component: () => (
        <View style={styles.stepContainer}>
          <Text style={styles.stepLabel}>What's your first name?</Text>
          <TextInput
            style={styles.input}
            placeholder="Your first name"
            placeholderTextColor="#666"
            value={name}
            onChangeText={setName}
            autoFocus={true}
            returnKeyType="next"
          />
          <Text style={styles.helperText}>
            This helps personalize your experience
          </Text>
        </View>
      )
    },
    {
      title: "Your Fitness Goals",
      subtitle: "What do you want to achieve?",
      component: () => (
        <View style={styles.stepContainer}>
          <Text style={styles.stepLabel}>Describe your fitness goals</Text>
          <TextInput
            style={[styles.input, styles.textArea]}
            placeholder="e.g., lose weight, build muscle, get stronger..."
            placeholderTextColor="#666"
            value={fitnessGoals}
            onChangeText={setFitnessGoals}
            multiline={true}
            numberOfLines={3}
            textAlignVertical="top"
          />
          <Text style={styles.helperText}>
            Be specific - this helps create your personalized plan
          </Text>
        </View>
      )
    },
    {
      title: "Fitness Level",
      subtitle: "Where are you starting from?",
      component: () => (
        <View style={styles.stepContainer}>
          <Text style={styles.stepLabel}>Current fitness level</Text>
          <View style={styles.optionsContainer}>
            {['Beginner', 'Intermediate', 'Advanced'].map((level) => (
              <TouchableOpacity
                key={level}
                style={[
                  styles.optionButton,
                  fitnessLevel === level && styles.optionButtonSelected
                ]}
                onPress={() => setFitnessLevel(level)}
              >
                <Text style={[
                  styles.optionText,
                  fitnessLevel === level && styles.optionTextSelected
                ]}>
                  {level}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          <Text style={styles.helperText}>
            Don't worry - we'll adjust as you progress
          </Text>
        </View>
      )
    },
    {
      title: "Available Equipment",
      subtitle: "What do you have access to?",
      component: () => (
        <View style={styles.stepContainer}>
          <Text style={styles.stepLabel}>Equipment available</Text>
          <TextInput
            style={[styles.input, styles.textArea]}
            placeholder="e.g., dumbbells, resistance bands, pull-up bar, gym membership..."
            placeholderTextColor="#666"
            value={equipment}
            onChangeText={setEquipment}
            multiline={true}
            numberOfLines={3}
            textAlignVertical="top"
          />
          <Text style={styles.helperText}>
            Be specific about your equipment - workouts will be tailored accordingly
          </Text>
        </View>
      )
    },
    {
      title: "Workout Frequency",
      subtitle: "How often do you want to train?",
      component: () => (
        <View style={styles.stepContainer}>
          <Text style={styles.stepLabel}>Preferred frequency</Text>
          <View style={styles.optionsContainer}>
            {['2-3 times per week', '4-5 times per week', '6+ times per week'].map((freq) => (
              <TouchableOpacity
                key={freq}
                style={[
                  styles.optionButton,
                  workoutFrequency === freq && styles.optionButtonSelected
                ]}
                onPress={() => setWorkoutFrequency(freq)}
              >
                <Text style={[
                  styles.optionText,
                  workoutFrequency === freq && styles.optionTextSelected
                ]}>
                  {freq}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          <Text style={styles.helperText}>
            We'll create a sustainable schedule for you
          </Text>
        </View>
      )
    },
    {
      title: "Your Trainer",
      subtitle: "What would you like to call your AI trainer?",
      component: () => (
        <View style={styles.stepContainer}>
          <Text style={styles.stepLabel}>Trainer name</Text>
          <TextInput
            style={styles.input}
            placeholder="e.g., Alex, Sam, Jordan..."
            placeholderTextColor="#666"
            value={trainerName}
            onChangeText={setTrainerName}
            returnKeyType="next"
          />
          <Text style={styles.helperText}>
            Choose a name that motivates you
          </Text>
        </View>
      )
    },
    {
      title: "Check-in Schedule",
      subtitle: "When should your trainer check in with you?",
      component: () => (
        <View style={styles.stepContainer}>
          <Text style={styles.stepLabel}>Daily check-in time</Text>
          
          {!checkinTime ? (
            <TouchableOpacity
              style={styles.addTimeButton}
              onPress={addCheckinTime}
            >
              <Text style={styles.addTimeText}>
                + Select check-in time
              </Text>
            </TouchableOpacity>
          ) : (
            <View style={styles.selectedTimeContainer}>
              <View style={styles.selectedTimeItem}>
                <Text style={styles.timeText}>{checkinTime}</Text>
              </View>
              <TouchableOpacity
                style={styles.changeTimeButton}
                onPress={addCheckinTime}
              >
                <Text style={styles.changeTimeText}>Change time</Text>
              </TouchableOpacity>
            </View>
          )}

          {showTimePicker && (
            <DateTimePicker
              value={tempTime}
              mode="time"
              is24Hour={false}
              display="default"
              onChange={onTimeChange}
              themeVariant="dark"
            />
          )}

          <Text style={styles.helperText}>
            Your trainer will send motivational messages at these times
          </Text>
        </View>
      )
    }
  ];

  const canProceed = () => {
    switch (currentStep) {
      case 0:
        return name.trim().length > 0;
      case 1:
        return fitnessGoals.trim().length > 0;
      case 2:
        return fitnessLevel.length > 0;
      case 3:
        return equipment.trim().length > 0;
      case 4:
        return workoutFrequency.length > 0;
      case 5:
        return trainerName.trim().length > 0;
      case 6:
        return checkinTime.length > 0;
      default:
        return false;
    }
  };

  const handleNext = () => {
    if (currentStep < steps.length - 1) {
      animateTransition();
      setCurrentStep(currentStep + 1);
    } else {
      handleComplete();
    }
  };

  const handleBack = () => {
    if (currentStep > 0) {
      animateTransition();
      setCurrentStep(currentStep - 1);
    }
  };

  const handleComplete = async () => {
    if (!canProceed()) return;

    setIsLoading(true);
    try {
      const currentUser = auth.currentUser;
      if (!currentUser) {
        showCustomAlert('Error', 'No user found. Please try logging in again.');
        return;
      }

      const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const normalizedTime = normalizeTimeTo24h(checkinTime);

      const userData = {
        name: name.trim(),
        email: currentUser.email,
        uid: currentUser.uid,
        fitnessGoals: fitnessGoals.trim(),
        fitnessLevel,
        equipment: equipment.trim(),
        workoutFrequency,
        trainerName: trainerName.trim(),
        timezone,
        checkinTimes: [checkinTime],
        checkinTimes24h: normalizedTime ? [normalizedTime] : [],
        onboardingCompleted: true,
        createdAt: new Date().toISOString(),
      };

      await setDoc(doc(db, 'users', currentUser.uid), userData);
      // Register push token after user doc exists
      await registerAndStorePushToken(currentUser);
      
      // Local device schedule as a fallback when app is foreground/background
      if (checkinTime) {
        await scheduleCheckinNotifications([checkinTime], userData);
      }
      
      showCustomAlert(
        'Welcome to Ascenda! 🎉',
        `Great! ${trainerName} is ready to be your personal fitness coach. ${checkinTime ? 'Daily check-in is scheduled.' : ''} Let's start your fitness journey!`,
        [{ text: 'Let\'s Go!', style: 'default' }]
      );

    } catch (error) {
      console.error('Error saving user data:', error);
      showCustomAlert('Error', 'Failed to complete setup. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const currentStepData = steps[currentStep];

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor="#0f0f23" />
      
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.logoContainer}>
          <Image 
            source={require('../../assets/images/ascenda-logo-horizontal.png')}
            style={styles.logoImage}
            resizeMode="contain"
          />
        </View>
        <View style={styles.progressContainer}>
          <View style={styles.progressBar}>
            <Animated.View 
              style={[
                styles.progressFill, 
                { 
                  width: `${((currentStep + 1) / steps.length) * 100}%`,
                }
              ]} 
            />
          </View>
          <Text style={styles.progressText}>
            {currentStep + 1} of {steps.length}
          </Text>
        </View>
      </View>

      {/* Content */}
      <ScrollView 
        style={styles.scrollContainer}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <Animated.View 
          style={[
            styles.contentContainer,
            {
              opacity: fadeAnim,
              transform: [{
                translateY: slideAnim.interpolate({
                  inputRange: [0, 1],
                  outputRange: [0, -20]
                })
              }]
            }
          ]}
        >
          <View style={styles.titleContainer}>
            <Text style={styles.title}>{currentStepData.title}</Text>
            <Text style={styles.subtitle}>{currentStepData.subtitle}</Text>
          </View>

          {currentStepData.component()}
        </Animated.View>
      </ScrollView>

      {/* Navigation */}
      <View style={styles.navigationContainer}>
        <View style={styles.buttonRow}>
          <TouchableOpacity
            style={[styles.navButton, styles.backButton, currentStep === 0 && styles.navButtonDisabled]}
            onPress={handleBack}
            disabled={currentStep === 0}
          >
            <Text style={[styles.navButtonText, styles.backButtonText]}>
              Back
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.navButton, 
              styles.nextButton,
              !canProceed() && styles.navButtonDisabled
            ]}
            onPress={handleNext}
            disabled={!canProceed() || isLoading}
          >
            <Text style={[styles.navButtonText, styles.nextButtonText]}>
              {currentStep === steps.length - 1 ? 'Complete' : 'Next'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0f0f23',
  },
  header: {
    paddingTop: 20,
    paddingBottom: 24,
    paddingHorizontal: 24,
    backgroundColor: '#1a1a2e',
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
  },
  logoContainer: {
    alignItems: 'center',
    marginBottom: 20,
  },
  logoImage: {
    height: 20,
    width: 80,
  },
  progressContainer: {
    alignItems: 'center',
  },
  progressBar: {
    width: '100%',
    height: 3,
    backgroundColor: '#2a2a3e',
    borderRadius: 2,
    marginBottom: 8,
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#4c9eff',
    borderRadius: 2,
  },
  progressText: {
    fontSize: 12,
    color: '#8e8e93',
    fontWeight: '500',
  },
  scrollContainer: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 24,
    paddingTop: 32,
    paddingBottom: 20,
  },
  contentContainer: {
    flex: 1,
  },
  titleContainer: {
    alignItems: 'center',
    marginBottom: 32,
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
    color: '#ffffff',
    textAlign: 'center',
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 16,
    color: '#8e8e93',
    textAlign: 'center',
    lineHeight: 22,
  },
  stepContainer: {
    flex: 1,
  },
  stepLabel: {
    fontSize: 16,
    fontWeight: '600',
    color: '#ffffff',
    marginBottom: 12,
  },
  input: {
    backgroundColor: '#1e1e2e',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 16,
    color: '#ffffff',
    borderWidth: 1,
    borderColor: '#2a2a3e',
    marginBottom: 12,
  },
  textArea: {
    height: 80,
    paddingTop: 14,
  },
  helperText: {
    fontSize: 14,
    color: '#666',
    marginTop: 8,
    lineHeight: 18,
  },
  optionsContainer: {
    marginBottom: 12,
  },
  optionButton: {
    backgroundColor: '#1e1e2e',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#2a2a3e',
  },
  optionButtonSelected: {
    backgroundColor: '#4c9eff15',
    borderColor: '#4c9eff',
  },
  optionText: {
    fontSize: 15,
    color: '#ffffff',
    textAlign: 'center',
    fontWeight: '500',
  },
  optionTextSelected: {
    color: '#4c9eff',
  },
  addTimeButton: {
    backgroundColor: '#1e1e2e',
    borderRadius: 12,
    paddingVertical: 14,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#2a2a3e',
    borderStyle: 'dashed',
  },
  addTimeText: {
    fontSize: 15,
    color: '#4c9eff',
    textAlign: 'center',
    fontWeight: '500',
  },
  addTimeTextDisabled: {
    color: '#666',
  },
  timesList: {
    marginBottom: 12,
  },
  timeItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#1e1e2e',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#2a2a3e',
  },
  timeText: {
    fontSize: 15,
    color: '#ffffff',
    fontWeight: '500',
  },
  removeTimeButton: {
    backgroundColor: '#ff4757',
    borderRadius: 12,
    width: 24,
    height: 24,
    justifyContent: 'center',
    alignItems: 'center',
  },
  removeTimeText: {
    fontSize: 16,
    color: '#ffffff',
    fontWeight: 'bold',
  },
  navigationContainer: {
    backgroundColor: '#0f0f23',
    borderTopWidth: 1,
    borderTopColor: '#1a1a2e',
    paddingBottom: Platform.OS === 'ios' ? 34 : 20, // Account for home indicator
  },
  buttonRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    paddingTop: 20,
  },
  navButton: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 12,
    marginHorizontal: 6,
  },
  backButton: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: '#2a2a3e',
  },
  nextButton: {
    backgroundColor: '#4c9eff',
  },
  navButtonDisabled: {
    opacity: 0.5,
  },
  navButtonText: {
    fontSize: 16,
    fontWeight: '600',
    textAlign: 'center',
  },
  backButtonText: {
    color: '#8e8e93',
  },
  nextButtonText: {
    color: '#ffffff',
  },
  selectedTimeContainer: {
    alignItems: 'center',
    marginTop: 16,
  },
  selectedTimeItem: {
    backgroundColor: '#1a1a2e',
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#4c9eff',
  },
  changeTimeButton: {
    marginTop: 12,
    paddingVertical: 8,
    paddingHorizontal: 16,
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: '#4c9eff',
    borderRadius: 8,
  },
  changeTimeText: {
    color: '#4c9eff',
    fontSize: 14,
    fontWeight: '500',
  },
});

export default FitnessOnboardingScreen;