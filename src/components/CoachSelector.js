import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';

const COACH_TYPES = [
  { 
    id: 'fitness', 
    name: 'Fitness Coach',
    description: 'Workout plans, nutrition advice, health tracking',
    emoji: '💪'
  },
  { 
    id: 'life', 
    name: 'Life Coach',
    description: 'Personal development, goal setting, mindset',
    emoji: '🌟'
  },
  { 
    id: 'career', 
    name: 'Career Coach',
    description: 'Professional growth, skills, networking',
    emoji: '🚀'
  },
];

const CoachSelector = ({ selectedCoaches, onSelectionChange }) => {
  const toggleCoach = (coachId) => {
    const isSelected = selectedCoaches.some(coach => coach.id === coachId);
    
    if (isSelected) {
      // Remove coach
      const updated = selectedCoaches.filter(coach => coach.id !== coachId);
      onSelectionChange(updated);
    } else {
      // Add coach
      const coachToAdd = COACH_TYPES.find(coach => coach.id === coachId);
      onSelectionChange([...selectedCoaches, coachToAdd]);
    }
  };

  return (
    <View style={styles.container}>
      {COACH_TYPES.map((coach) => {
        const isSelected = selectedCoaches.some(selected => selected.id === coach.id);
        
        return (
          <TouchableOpacity
            key={coach.id}
            style={[
              styles.coachCard,
              isSelected && styles.selectedCard
            ]}
            onPress={() => toggleCoach(coach.id)}
          >
            <View style={styles.cardHeader}>
              <Text style={styles.emoji}>{coach.emoji}</Text>
              <Text style={[
                styles.coachName,
                isSelected && styles.selectedText
              ]}>
                {coach.name}
              </Text>
            </View>
            <Text style={[
              styles.description,
              isSelected && styles.selectedDescription
            ]}>
              {coach.description}
            </Text>
            {isSelected && (
              <Text style={styles.selectedIndicator}>✓ Selected</Text>
            )}
          </TouchableOpacity>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    gap: 12,
  },
  coachCard: {
    backgroundColor: 'white',
    padding: 16,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: '#e0e0e0',
  },
  selectedCard: {
    borderColor: '#007AFF',
    backgroundColor: '#f0f8ff',
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  emoji: {
    fontSize: 24,
    marginRight: 12,
  },
  coachName: {
    fontSize: 18,
    fontWeight: '600',
    color: '#333',
  },
  selectedText: {
    color: '#007AFF',
  },
  description: {
    fontSize: 14,
    color: '#666',
    lineHeight: 20,
  },
  selectedDescription: {
    color: '#333',
  },
  selectedIndicator: {
    fontSize: 14,
    color: '#007AFF',
    fontWeight: '600',
    marginTop: 8,
  },
});

export default CoachSelector;