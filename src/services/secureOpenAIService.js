import { Alert } from 'react-native';
import { doc, getDoc, addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { auth, db } from '../config/firebaseConfig';

// Configure your Firebase Cloud Function URL (you'll get this after deployment)
const CLOUD_FUNCTION_URL = 'https://us-central1-ascenda-ebbe0.cloudfunctions.net/callOpenAI';

const isDev = typeof __DEV__ !== 'undefined' ? __DEV__ : false;
const debugLog = (...args) => {
  if (isDev) {
    console.log(...args);
  }
};

const FITNESS_COACH = {
  name: 'Alex - Your AI Fitness Coach',
  description: 'Your dedicated personal trainer and nutrition expert'
};

/**
 * Secure OpenAI API call for fitness coaching with conversation threading
 * @param {string} userMessage - The user's message
 * @param {object} userContext - User context (name, goals, memory)
 * @param {string} imageUrl - Optional image URL
 * @param {string} userId - User ID for threading
 * @returns {object} Response object with success/error and data
 */
export const getFitnessCoachResponse = async (userMessage, userContext, imageUrl = null, userId) => {
  try {
    if (!userId) {
      return {
        success: false,
        error: 'User ID is required for secure API access'
      };
    }

    const coach = FITNESS_COACH;

    // Get previous conversation thread ID for context
    let previousResponseId = null;
    try {
      const threadDoc = await getDoc(doc(db, 'conversationThreads', `${userId}_fitness`));
      if (threadDoc.exists()) {
        previousResponseId = threadDoc.data().lastResponseId;
        debugLog(`Found previous thread ID: ${previousResponseId}`);
      } else {
        debugLog('No previous thread found, starting new conversation');
      }
    } catch (error) {
      console.warn('Could not retrieve thread ID:', error);
      // Continue without thread context
    }

    // Prepare request payload for secure Cloud Function
    const requestPayload = {
      userMessage,
      coachType: 'fitness', // Always fitness now
      userContext,
      imageUrl,
      userId,
      previousResponseId
    };

    debugLog('Calling secure Cloud Function for OpenAI API');
    
    
    // Get Firebase ID token for authentication
    const idToken = await auth.currentUser.getIdToken();
    
    // Call Firebase Cloud Function securely
    const response = await fetch(CLOUD_FUNCTION_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${idToken}`
      },
      body: JSON.stringify(requestPayload),
    });

    if (!response.ok) {
      const errorData = await response.json();
      console.error('Cloud Function Error:', errorData);
      return {
        success: false,
        error: `Secure API Error: ${errorData.error || 'Failed to get coaching response'}`
      };
    }

    const data = await response.json();
    debugLog('Cloud Function responded successfully');

    // Validate response structure
    if (!data.success) {
      return {
        success: false,
        error: data.error || 'Unknown error from Cloud Function'
      };
    }

    // Extract the coaching response
    const responseText = data.data;
    if (!responseText || !responseText.trim()) {
      console.error('Empty response from Cloud Function');
      return {
        success: false,
        error: 'Empty response from AI coach'
      };
    }

    
    
    return {
      success: true,
      data: responseText,
      responseId: data.responseId,
      coachName: data.coachName
    };

  } catch (error) {
    console.error('Secure OpenAI Service Error:', error);
    return {
      success: false,
      error: `Network error: ${error.message}`
    };
  }
};

/**
 * Function to update user memory based on conversation
 * @param {string} userId - User ID
 * @param {string} coachType - Coach type
 * @param {string} conversationSummary - Summary to store
 */
export const updateUserMemory = async (userId, coachType, conversationSummary) => {
  try {
    debugLog(`Updating user memory for ${coachType}`);
    
    // This could be enhanced to actually update Firestore
    // For now, it's a placeholder for future memory management
    
  } catch (error) {
    console.error("Error updating user memory:", error);
  }
};

/**
 * Send initial welcome message from the coach
 * @param {object} userContext - User context from onboarding
 * @param {string} userId - User ID
 * @returns {object} Response object
 */
export const sendInitialWelcomeMessage = async (userContext, userId) => {
  try {
    const trainerName = userContext?.trainerName || 'Alex';
    const userName = userContext?.name || 'there';
    
    // Create a professional onboarding message following fitness industry best practices
    const onboardingPrompt = `You are ${trainerName}, a dedicated fitness coach texting your new client ${userName}. Send an onboarding message under 90 words that:
- Sounds like a natural text from a real coach
- Acknowledges any info you already know about them
- Asks 3 quick questions to learn how they train now, what support they need, and what success looks like
- Encourages them to share details before you start prescribing plans.`;

    const aiResponse = await getFitnessCoachResponse(onboardingPrompt, userContext, null, userId);
    
    let welcomeMessage;
    if (aiResponse.success && aiResponse.data) {
      welcomeMessage = aiResponse.data;
    } else {
      // Fallback professional message
      welcomeMessage = `Hey ${userName}! I'm ${trainerName} and I'm pumped to coach you. Before I map out anything, tell me: how are you training right now, where do you need the most support, and what would a huge win look like in a few months? Share whatever feels important so I can dial this in for you.`;
    }

    // Save the welcome message
    await addDoc(collection(db, 'messages'), {
      userId: userId,
      coachType: 'fitness',
      content: welcomeMessage,
      senderId: 'coach',
      timestamp: serverTimestamp(),
    });
    
    return {
      success: true,
      message: 'Welcome message sent',
      data: welcomeMessage
    };
  } catch (error) {
    console.error('Error sending initial welcome message:', error);
    return {
      success: false,
      error: error.message
    };
  }
};

/**
 * Get conversation thread information
 * @param {string} userId - User ID
 * @param {string} coachType - Coach type
 * @returns {object} Thread information
 */
export const getConversationThread = async (userId, coachType) => {
  try {
    const threadDoc = await getDoc(doc(db, 'conversationThreads', `${userId}_${coachType}`));
    
    if (threadDoc.exists()) {
      const threadData = threadDoc.data();
      return {
        success: true,
        lastResponseId: threadData.lastResponseId,
        updatedAt: threadData.updatedAt
      };
    } else {
      return {
        success: true,
        lastResponseId: null
      };
    }
  } catch (error) {
    console.error('Error getting conversation thread:', error);
    return {
      success: false,
      error: error.message
    };
  }
};
