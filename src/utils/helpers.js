// Helper utilities for the Ascenda AI Coaching App

// Format timestamp for display
export const formatMessageTime = (timestamp) => {
  if (!timestamp) return '';
  
  const date = timestamp.toDate ? timestamp.toDate() : new Date(timestamp);
  const now = new Date();
  const diffInMs = now - date;
  const diffInMinutes = Math.floor(diffInMs / (1000 * 60));
  const diffInHours = Math.floor(diffInMs / (1000 * 60 * 60));
  const diffInDays = Math.floor(diffInMs / (1000 * 60 * 60 * 24));

  if (diffInMinutes < 1) return 'Just now';
  if (diffInMinutes < 60) return `${diffInMinutes}m ago`;
  if (diffInHours < 24) return `${diffInHours}h ago`;
  if (diffInDays < 7) return `${diffInDays}d ago`;
  
  return date.toLocaleDateString();
};

// Validate email format
export const isValidEmail = (email) => {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
};

// Validate password strength
export const isValidPassword = (password) => {
  return password.length >= 6;
};

// Generate a unique message ID
export const generateMessageId = () => {
  return `msg_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
};

// Get coach emoji by type
export const getCoachEmoji = (coachType) => {
  const emojiMap = {
    fitness: '💪',
    life: '🌟',
    career: '🚀'
  };
  return emojiMap[coachType] || '🤖';
};

// Format user goals for display
export const formatGoalsForDisplay = (goals) => {
  if (!goals || goals.trim() === '') return 'No specific goals set yet';
  
  // Truncate if too long
  if (goals.length > 100) {
    return goals.substring(0, 97) + '...';
  }
  
  return goals;
};

// Get greeting based on time of day
export const getTimeBasedGreeting = () => {
  const hour = new Date().getHours();
  
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
};

// Debounce function for search/input
export const debounce = (func, wait) => {
  let timeout;
  return function executedFunction(...args) {
    const later = () => {
      clearTimeout(timeout);
      func(...args);
    };
    clearTimeout(timeout);
    timeout = setTimeout(later, wait);
  };
};

export default {
  formatMessageTime,
  isValidEmail,
  isValidPassword,
  generateMessageId,
  getCoachEmoji,
  formatGoalsForDisplay,
  getTimeBasedGreeting,
  debounce
};
