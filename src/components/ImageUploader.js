import React, { useCallback, useMemo, useState } from 'react';
import { View, TouchableOpacity, Image, StyleSheet, ActivityIndicator, Alert } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system';
import { readFileAsBase64WithSize } from '../utils/fileUtils';

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const PREVIEW_CHAR_LENGTH = 80;

const getDefaultName = () => 'image-' + Date.now();

const ImageUploader = ({
  value,
  onChange,
  onProcessingChange,
  disabled = false,
  allowCamera = true,
  logPrefix = 'ImageUploader',
  size = 90,
  style,
}) => {
  const [isProcessing, setIsProcessing] = useState(false);

  const updateProcessing = useCallback((nextState) => {
    setIsProcessing(nextState);
    if (typeof onProcessingChange === 'function') {
      onProcessingChange(nextState);
    }
  }, [onProcessingChange]);

  const imageStyles = useMemo(
    () => [styles.thumbnail, { width: size, height: size }],
    [size],
  );

  const requestPermission = useCallback(async (source) => {
    try {
      if (source === 'camera') {
        const { status } = await ImagePicker.requestCameraPermissionsAsync();
        if (status !== 'granted') {
          Alert.alert('Permission needed', 'Camera access is required to take a photo.');
          return false;
        }
        return true;
      }

      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission needed', 'Photo library access is required to choose an image.');
        return false;
      }
      return true;
    } catch (error) {
      console.error('[' + logPrefix + '] Permission request failed', error);
      return false;
    }
  }, [logPrefix]);

  const pickImage = useCallback(async (source) => {
    const options = { allowsEditing: false, quality: 0.7 };
    return source === 'camera'
      ? ImagePicker.launchCameraAsync(options)
      : ImagePicker.launchImageLibraryAsync(options);
  }, []);

  const prepareImage = useCallback(async (asset) => {
    const mimeType = asset.mimeType || 'image/jpeg';

    if (!mimeType.startsWith('image/')) {
      Alert.alert('Unsupported file', 'Please choose a valid image.');
      return null;
    }

    const fileInfo = await FileSystem.getInfoAsync(asset.uri);
    const reportedSize = typeof asset.fileSize === 'number' ? asset.fileSize : 0;
    const effectiveSize = reportedSize || (fileInfo && typeof fileInfo.size === 'number' ? fileInfo.size : 0);

    if (effectiveSize && effectiveSize > MAX_UPLOAD_BYTES) {
      Alert.alert('File too large', 'Please choose an image under 5MB.');
      return null;
    }

    const { base64, byteLength, byteArray } = await readFileAsBase64WithSize(asset.uri);
    const finalSize = effectiveSize || byteLength;

    if (finalSize > MAX_UPLOAD_BYTES || byteLength > MAX_UPLOAD_BYTES) {
      Alert.alert('File too large', 'Please choose an image under 5MB.');
      return null;
    }

    const base64Preview = base64.slice(0, PREVIEW_CHAR_LENGTH);

    console.log('[' + logPrefix + '] Prepared image', {
      uri: asset.uri,
      mimeType,
      fileSize: effectiveSize,
      byteLength,
      base64Preview,
      base64Length: base64.length,
    });

    return {
      uri: asset.uri,
      mimeType,
      name: asset.fileName || getDefaultName(),
      byteArray,
      byteLength,
      base64,
      base64Preview,
      base64Length: base64.length,
    };
  }, [logPrefix]);

  const handleResult = useCallback(async (pickerResult) => {
    if (pickerResult.canceled || !pickerResult.assets?.length) {
      return;
    }

    const asset = pickerResult.assets[0];
    const prepared = await prepareImage(asset);

    if (prepared && typeof onChange === 'function') {
      onChange(prepared);
    }
  }, [onChange, prepareImage]);

  const handleSource = useCallback(async (source) => {
    const hasPermission = await requestPermission(source);
    if (!hasPermission) {
      return;
    }

    updateProcessing(true);
    try {
      const pickerResult = await pickImage(source);
      await handleResult(pickerResult);
    } catch (error) {
      console.error('[' + logPrefix + '] Image selection failed', error);
      Alert.alert('Error', 'Unable to select image.');
    } finally {
      updateProcessing(false);
    }
  }, [handleResult, logPrefix, pickImage, requestPermission, updateProcessing]);

  const openPicker = useCallback(() => {
    if (disabled || isProcessing) {
      return;
    }

    const options = [];
    if (allowCamera) {
      options.push({ text: 'Camera', onPress: () => handleSource('camera') });
    }
    options.push({ text: 'Gallery', onPress: () => handleSource('gallery') });
    options.push({ text: 'Cancel', style: 'cancel' });

    Alert.alert('Add image', 'Choose an option', options);
  }, [allowCamera, disabled, handleSource, isProcessing]);

  const clearImage = useCallback(() => {
    if (typeof onChange === 'function') {
      onChange(null);
    }
  }, [onChange]);

  return (
    <View style={[styles.container, style]}>
      {value ? (
        <View style={[styles.previewWrapper, { width: size, height: size }] }>
          <Image source={{ uri: value.uri }} style={imageStyles} resizeMode='cover' />
          <TouchableOpacity style={styles.removeButton} onPress={clearImage} accessibilityLabel='Remove image'>
            <Ionicons name='close' size={16} color='#ffffff' />
          </TouchableOpacity>
        </View>
      ) : (
        <TouchableOpacity
          style={[styles.addButton, { width: size, height: size }, disabled && styles.disabled]}
          onPress={openPicker}
          disabled={disabled || isProcessing}
        >
          {isProcessing ? (
            <ActivityIndicator color='#6b7280' size='small' />
          ) : (
            <Ionicons name='image-outline' size={28} color='#6b7280' />
          )}
        </TouchableOpacity>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  addButton: {
    borderWidth: 1,
    borderColor: '#d1d5db',
    borderStyle: 'dashed',
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#f9fafb',
  },
  disabled: {
    opacity: 0.6,
  },
  previewWrapper: {
    position: 'relative',
    borderRadius: 16,
    overflow: 'hidden',
  },
  thumbnail: {
    width: 90,
    height: 90,
  },
  removeButton: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(17, 24, 39, 0.85)',
    justifyContent: 'center',
    alignItems: 'center',
  },
});

export default ImageUploader;
