import React, { useState, useEffect } from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { onAuthStateChanged } from 'firebase/auth';
import { doc, getDoc, onSnapshot } from 'firebase/firestore';
import { auth, db } from '../config/firebaseConfig';

import AuthScreen from '../screens/AuthScreen';
import FitnessOnboardingScreen from '../screens/FitnessOnboardingScreen';
import FitnessCoachScreen from '../screens/FitnessCoachScreen';
import SettingsScreen from '../screens/SettingsScreen';

const Stack = createNativeStackNavigator();

const AppNavigator = () => {
  const [currentUser, setCurrentUser] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isOnboardingCompleted, setIsOnboardingCompleted] = useState(false);

  // auth and db imported from config

  useEffect(() => {
    let userDocUnsubscribe = null;

    const authUnsubscribe = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
      
      // Clean up previous user document listener
      if (userDocUnsubscribe) {
        userDocUnsubscribe();
        userDocUnsubscribe = null;
      }
      
      if (user) {
        // Listen to real-time updates of user document
        const userDocRef = doc(db, 'users', user.uid);
        userDocUnsubscribe = onSnapshot(userDocRef, (userDoc) => {
          if (userDoc.exists() && userDoc.data().onboardingCompleted) {
            setIsOnboardingCompleted(true);
          } else {
            setIsOnboardingCompleted(false);
          }
          setIsLoading(false);
        }, (error) => {
          console.error("Error listening to user document:", error);
          setIsLoading(false);
        });
      } else {
        setIsOnboardingCompleted(false);
        setIsLoading(false);
      }
    });
    
    return () => {
      authUnsubscribe();
      if (userDocUnsubscribe) {
        userDocUnsubscribe();
      }
    };
  }, []);

  if (isLoading) {
    // Ideally, return a loading spinner component here
    return null; 
  }

  return (
    <NavigationContainer>
      <Stack.Navigator>
        {currentUser ? (
          isOnboardingCompleted ? (
            // User is signed in and onboarding is complete - go straight to fitness coach
            <>
              <Stack.Screen 
                name="FitnessCoach" 
                component={FitnessCoachScreen} 
                options={{ headerShown: false }}
              />
              <Stack.Screen 
                name="Settings" 
                component={SettingsScreen} 
                options={{ headerShown: false }}
              />
            </>
          ) : (
            // User is signed in but onboarding is not complete
            <Stack.Screen 
              name="FitnessOnboarding" 
              component={FitnessOnboardingScreen} 
              options={{ headerShown: false }}
            />
          )
        ) : (
          // No user is signed in
          <Stack.Screen 
            name="Auth" 
            component={AuthScreen} 
            options={{ headerShown: false }}
          />
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
};

export default AppNavigator;