import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import { useAuthStore } from '../src/store/authStore';
import { API_URL } from '../src/utils/api';

export default function UploadScreen() {
  const router = useRouter();
  const { sessionToken } = useAuthStore();
  const [name, setName] = useState('');
  const [specialty, setSpecialty] = useState('');
  const [description, setDescription] = useState('');
  const [selectedFile, setSelectedFile] = useState<any>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState('');

  const pickDocument = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        copyToCacheDirectory: true,
      });

      if (result.assets && result.assets[0]) {
        const file = result.assets[0];
        setSelectedFile(file);
        
        // Auto-fill name from filename if empty
        if (!name) {
          const fileName = file.name.replace('.docx', '');
          setName(fileName);
        }
      }
    } catch (error) {
      console.error('Error picking document:', error);
      Alert.alert('Error', 'Failed to select document');
    }
  };

  const handleUpload = async () => {
    if (!selectedFile) {
      Alert.alert('Error', 'Please select a .docx file');
      return;
    }

    if (!name.trim()) {
      Alert.alert('Error', 'Please enter a name for the question bank');
      return;
    }

    if (!specialty.trim()) {
      Alert.alert('Error', 'Please enter a specialty');
      return;
    }

    setIsUploading(true);
    setUploadProgress('Uploading file...');

    try {
      const formData = new FormData();
      formData.append('file', {
        uri: selectedFile.uri,
        name: selectedFile.name,
        type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      } as any);

      const url = `${API_URL}/api/question-banks/upload?name=${encodeURIComponent(name)}&specialty=${encodeURIComponent(specialty)}&description=${encodeURIComponent(description)}`;
      
      setUploadProgress('Processing questions...');

      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${sessionToken}`,
        },
        body: formData,
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.detail || 'Upload failed');
      }

      const result = await response.json();
      
      Alert.alert(
        'Success',
        `Question bank created with ${result.question_count} questions!${result.parsing_errors ? `\n\nWarnings: ${result.parsing_errors}` : ''}`,
        [
          {
            text: 'View Banks',
            onPress: () => router.push('/(tabs)/banks'),
          },
        ]
      );

      // Reset form
      setName('');
      setSpecialty('');
      setDescription('');
      setSelectedFile(null);
    } catch (error: any) {
      Alert.alert('Upload Failed', error.message || 'Please try again');
    } finally {
      setIsUploading(false);
      setUploadProgress('');
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.keyboardView}
      >
        <ScrollView contentContainerStyle={styles.scrollContent}>
          <View style={styles.header}>
            <TouchableOpacity
              style={styles.backButton}
              onPress={() => router.back()}
            >
              <Ionicons name="arrow-back" size={24} color="#1E293B" />
            </TouchableOpacity>
            <Text style={styles.title}>Upload Questions</Text>
            <View style={{ width: 40 }} />
          </View>

          {/* File Selection */}
          <TouchableOpacity
            style={[styles.fileSelector, selectedFile && styles.fileSelectorActive]}
            onPress={pickDocument}
          >
            <Ionicons
              name={selectedFile ? 'document-text' : 'cloud-upload-outline'}
              size={48}
              color={selectedFile ? '#3B82F6' : '#94A3B8'}
            />
            <Text style={styles.fileSelectorText}>
              {selectedFile ? selectedFile.name : 'Tap to select .docx file'}
            </Text>
            {selectedFile && (
              <Text style={styles.fileSizeText}>
                {(selectedFile.size / 1024).toFixed(1)} KB
              </Text>
            )}
          </TouchableOpacity>

          {/* Form Fields */}
          <View style={styles.form}>
            <Text style={styles.label}>Question Bank Name *</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g., Gastroenterology MCQs"
              placeholderTextColor="#94A3B8"
              value={name}
              onChangeText={setName}
            />

            <Text style={styles.label}>Specialty *</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g., Gastroenterology"
              placeholderTextColor="#94A3B8"
              value={specialty}
              onChangeText={setSpecialty}
            />

            <Text style={styles.label}>Description (optional)</Text>
            <TextInput
              style={[styles.input, styles.textArea]}
              placeholder="Add a description for this question bank"
              placeholderTextColor="#94A3B8"
              value={description}
              onChangeText={setDescription}
              multiline
              numberOfLines={3}
              textAlignVertical="top"
            />
          </View>

          {/* Instructions */}
          <View style={styles.instructions}>
            <Text style={styles.instructionsTitle}>Document Format:</Text>
            <Text style={styles.instructionsText}>
              • Questions numbered as "Question 1 (SBA)"
            </Text>
            <Text style={styles.instructionsText}>
              • Options labeled A-E
            </Text>
            <Text style={styles.instructionsText}>
              • Answers in separate section as "Answer 1: B"
            </Text>
          </View>

          {/* Upload Button */}
          <TouchableOpacity
            style={[
              styles.uploadButton,
              (!selectedFile || isUploading) && styles.uploadButtonDisabled,
            ]}
            onPress={handleUpload}
            disabled={!selectedFile || isUploading}
          >
            {isUploading ? (
              <View style={styles.uploadingContainer}>
                <ActivityIndicator color="#FFFFFF" />
                <Text style={styles.uploadButtonText}>{uploadProgress}</Text>
              </View>
            ) : (
              <>
                <Ionicons name="cloud-upload" size={20} color="#FFFFFF" />
                <Text style={styles.uploadButtonText}>Upload Question Bank</Text>
              </>
            )}
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  keyboardView: {
    flex: 1,
  },
  scrollContent: {
    padding: 20,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 24,
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  title: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#1E293B',
  },
  fileSelector: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 32,
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#E2E8F0',
    borderStyle: 'dashed',
    marginBottom: 24,
  },
  fileSelectorActive: {
    borderColor: '#3B82F6',
    borderStyle: 'solid',
    backgroundColor: '#EFF6FF',
  },
  fileSelectorText: {
    fontSize: 16,
    color: '#64748B',
    marginTop: 12,
    textAlign: 'center',
  },
  fileSizeText: {
    fontSize: 14,
    color: '#94A3B8',
    marginTop: 4,
  },
  form: {
    marginBottom: 24,
  },
  label: {
    fontSize: 14,
    fontWeight: '500',
    color: '#64748B',
    marginBottom: 8,
  },
  input: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 16,
    color: '#1E293B',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 16,
  },
  textArea: {
    minHeight: 80,
    paddingTop: 14,
  },
  instructions: {
    backgroundColor: '#FEF3C7',
    borderRadius: 12,
    padding: 16,
    marginBottom: 24,
  },
  instructionsTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#92400E',
    marginBottom: 8,
  },
  instructionsText: {
    fontSize: 13,
    color: '#B45309',
    lineHeight: 20,
  },
  uploadButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#3B82F6',
    paddingVertical: 16,
    borderRadius: 12,
  },
  uploadButtonDisabled: {
    backgroundColor: '#93C5FD',
  },
  uploadButtonText: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '600',
    marginLeft: 8,
  },
  uploadingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
});
