import React from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Alert,
  StatusBar,
  ScrollView
} from 'react-native';
import { signOut } from 'firebase/auth';
import { deleteDoc, doc } from 'firebase/firestore';
import { auth, db } from '../config/firebaseConfig';

const SettingsScreen = ({ navigation }) => {
  const currentUser = auth.currentUser;

  const handleLogout = () => {
    Alert.alert(
      'Logout',
      'Are you sure you want to logout?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Logout',
          style: 'destructive',
          onPress: async () => {
            try {
              await signOut(auth);
              // Navigation will happen automatically via AppNavigator
            } catch (error) {
              Alert.alert(
                'Error', 
                'Failed to logout. Please try again.',
                [{ text: 'OK', style: 'default' }],
                { userInterfaceStyle: 'dark' }
              );
            }
          }
        }
      ],
      { userInterfaceStyle: 'dark' }
    );
  };

  const handleDeleteAccount = () => {
    Alert.alert(
      'Delete Account',
      'This will permanently delete your account and all data. This action cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete Forever',
          style: 'destructive',
          onPress: async () => {
            try {
              if (currentUser) {
                // Delete user data from Firestore first
                await deleteDoc(doc(db, 'users', currentUser.uid));
                
                // Delete the user account
                await currentUser.delete();
                
                Alert.alert(
                  'Account Deleted', 
                  'Your account has been successfully deleted.',
                  [{ text: 'OK', style: 'default' }],
                  { userInterfaceStyle: 'dark' }
                );
              }
            } catch (error) {
              console.error('Delete account error:', error);
              Alert.alert(
                'Error', 
                'Failed to delete account. Please try again.',
                [{ text: 'OK', style: 'default' }],
                { userInterfaceStyle: 'dark' }
              );
            }
          }
        }
      ],
      { userInterfaceStyle: 'dark' }
    );
  };

  const handleEditProfile = () => {
    Alert.alert(
      'Coming Soon', 
      'Profile editing will be available in a future update.',
      [{ text: 'OK', style: 'default' }],
      { userInterfaceStyle: 'dark' }
    );
  };

  const handleNotificationSettings = () => {
    Alert.alert(
      'Coming Soon', 
      'Notification settings will be available in a future update.',
      [{ text: 'OK', style: 'default' }],
      { userInterfaceStyle: 'dark' }
    );
  };

  return (
    <>
      <StatusBar barStyle="light-content" backgroundColor="#0f0f23" />
      <View style={styles.container}>
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
            <Text style={styles.backButtonText}>←</Text>
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Settings</Text>
          <View style={styles.placeholder} />
        </View>

        {/* Content */}
        <ScrollView style={styles.content}>
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Account</Text>
            
            <TouchableOpacity style={styles.menuItem} onPress={handleEditProfile}>
              <Text style={styles.menuItemText}>Edit Profile</Text>
              <Text style={styles.menuItemArrow}>→</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.menuItem} onPress={handleNotificationSettings}>
              <Text style={styles.menuItemText}>Notification Settings</Text>
              <Text style={styles.menuItemArrow}>→</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Actions</Text>
            
            <TouchableOpacity style={styles.menuItem} onPress={handleLogout}>
              <Text style={styles.menuItemText}>Logout</Text>
              <Text style={styles.menuItemArrow}>→</Text>
            </TouchableOpacity>

            <TouchableOpacity style={[styles.menuItem, styles.dangerItem]} onPress={handleDeleteAccount}>
              <Text style={[styles.menuItemText, styles.dangerText]}>Delete Account</Text>
              <Text style={[styles.menuItemArrow, styles.dangerText]}>→</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.footer}>
            <Text style={styles.footerText}>Ascenda v1.0.0</Text>
            <Text style={styles.footerSubtext}>Your AI Fitness Coach</Text>
          </View>
        </ScrollView>
      </View>
    </>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0f0f23',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 50,
    paddingBottom: 20,
    paddingHorizontal: 20,
    backgroundColor: '#1a1a2e',
    borderBottomLeftRadius: 25,
    borderBottomRightRadius: 25,
  },
  backButton: {
    padding: 8,
  },
  backButtonText: {
    fontSize: 24,
    color: '#4c9eff',
    fontWeight: 'bold',
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#ffffff',
  },
  placeholder: {
    width: 40,
  },
  content: {
    flex: 1,
    paddingHorizontal: 20,
  },
  section: {
    marginTop: 32,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#ffffff',
    marginBottom: 16,
  },
  menuItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#1e1e2e',
    borderRadius: 16,
    paddingHorizontal: 20,
    paddingVertical: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#2a2a3e',
  },
  menuItemText: {
    fontSize: 16,
    color: '#ffffff',
  },
  menuItemArrow: {
    fontSize: 16,
    color: '#8e8e93',
  },
  dangerItem: {
    borderColor: '#ff4757',
  },
  dangerText: {
    color: '#ff4757',
  },
  footer: {
    alignItems: 'center',
    paddingVertical: 40,
  },
  footerText: {
    fontSize: 16,
    color: '#8e8e93',
    marginBottom: 4,
  },
  footerSubtext: {
    fontSize: 14,
    color: '#6c6c70',
  },
});

export default SettingsScreen;
