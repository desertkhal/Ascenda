// Advanced messaging service for proactive coaching
import { getFirestore, collection, addDoc, serverTimestamp, doc, getDoc } from 'firebase/firestore';
import { getFitnessCoachResponse } from './secureOpenAIService';

const db = getFirestore();

// Types of proactive messages
export const MESSAGE_TYPES = {
  CHECK_IN: 'proactive_checkin',
  MOTIVATIONAL: 'proactive_motivational',
  REMINDER: 'proactive_reminder',
  PROGRESS_UPDATE: 'proactive_progress',
  USER_MESSAGE: 'user_message',
  AI_RESPONSE: 'ai_response'
};

// Generate proactive message based on user context and coach type
export const generateProactiveMessage = async (userId, coachType) => {
  try {
    if (coachType !== 'fitness') {
      return {
        success: false,
        error: 'Proactive messaging is currently supported for the fitness coach only.'
      };
    }

    const userDoc = await getDoc(doc(db, 'users', userId));
    if (!userDoc.exists()) {
      console.error('User not found for proactive messaging');
      return null;
    }

    const userData = userDoc.data();

    const memoryDoc = await getDoc(doc(db, 'userMemory', ${userId}_));
    const userMemory = memoryDoc.exists() ? memoryDoc.data() : null;

    const userContext = {
      userName: userData.name,
      goals: userData.goals,
      memory: userMemory,
    };

    const proactivePrompt = getProactivePrompt(coachType, userData);

    const aiResponse = await getFitnessCoachResponse(proactivePrompt, userContext, null, userId);

    if (aiResponse.success && aiResponse.data) {
      await addDoc(collection(db, 'messages'), {
        userId,
        coachType,
        senderId: 'coach',
        content: aiResponse.data,
        type: MESSAGE_TYPES.CHECK_IN,
        timestamp: serverTimestamp(),
        isRead: false,
        isProactive: true,
      });

      return {
        success: true,
        message: aiResponse.data,
      };
    }

    return aiResponse;
  } catch (error) {
    console.error('Error generating proactive message:', error);
    return {
      success: false,
      error: error.message,
    };
  }
};

// Get appropriate proactive prompt based on coach type and time
const getProactivePrompt = (coachType, userData) => {
  const timeOfDay = getTimeOfDay();
  const dayOfWeek = new Date().toLocaleDateString('en-US', { weekday: 'long' });
  
  const prompts = {
    fitness: [
      `It's ${timeOfDay} on ${dayOfWeek}. Send a motivational check-in about their fitness journey.`,
      `Ask how their workout routine is going and offer encouragement.`,
      `Check in about their nutrition or hydration today.`,
      `Share a quick fitness tip that might help them with their goals.`
    ],
    life: [
      `It's ${timeOfDay} on ${dayOfWeek}. Send a thoughtful check-in about their personal growth.`,
      `Ask about their mindset and how they're feeling about their progress.`,
      `Share an inspiring thought about achieving their life goals.`,
      `Check in about their work-life balance or stress levels.`
    ],
    career: [
      `It's ${timeOfDay} on ${dayOfWeek}. Send a professional check-in about their career goals.`,
      `Ask about their current projects or professional development.`,
      `Share a career tip that could help with their advancement.`,
      `Check in about networking or skill-building opportunities.`
    ]
  };

  const coachPrompts = prompts[coachType] || prompts.life;
  const randomIndex = Math.floor(Math.random() * coachPrompts.length);
  
  return coachPrompts[randomIndex];
};

// Helper to get time of day
const getTimeOfDay = () => {
  const hour = new Date().getHours();
  if (hour < 12) return 'morning';
  if (hour < 17) return 'afternoon';
  return 'evening';
};

// Schedule proactive messages (basic implementation)
export const scheduleProactiveMessage = async (userId, coachType, delayInMinutes = 0) => {
  try {
    // For basic implementation, we'll use setTimeout
    // In production, you'd want to use a proper job scheduler or cloud function
    setTimeout(async () => {
      await generateProactiveMessage(userId, coachType);
    }, delayInMinutes * 60 * 1000);

    return { success: true };
  } catch (error) {
    console.error('Error scheduling proactive message:', error);
    return { success: false, error: error.message };
  }
};

// Check if it's appropriate time to send proactive message
export const shouldSendProactiveMessage = (userPreferences) => {
  const now = new Date();
  const currentHour = now.getHours();
  
  // Don't send messages too early or too late
  if (currentHour < 7 || currentHour > 22) {
    return false;
  }

  // Check user's preferred check-in times
  if (userPreferences?.checkInTimes) {
    const currentTimeString = now.toTimeString().slice(0, 5); // HH:MM format
    const isCheckInTime = userPreferences.checkInTimes.some(time => {
      const [prefHour, prefMin] = time.split(':').map(Number);
      const timeDiff = Math.abs((currentHour * 60 + now.getMinutes()) - (prefHour * 60 + prefMin));
      return timeDiff <= 30; // Within 30 minutes of preferred time
    });
    
    return isCheckInTime;
  }

  return true; // Default to allowing messages during reasonable hours
};

export default {
  generateProactiveMessage,
  scheduleProactiveMessage,
  shouldSendProactiveMessage,
  MESSAGE_TYPES
};
