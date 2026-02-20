import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useAuthStore } from '../src/store/authStore';
import { fetchWithAuth } from '../src/utils/api';

export default function SubscriptionSuccessScreen() {
  const router = useRouter();
  const { session_id } = useLocalSearchParams();
  const { sessionToken } = useAuthStore();
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading');
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (session_id && sessionToken) {
      checkPaymentStatus();
    }
  }, [session_id, sessionToken]);

  const checkPaymentStatus = async () => {
    try {
      const response = await fetchWithAuth(
        `/api/subscriptions/checkout/status/${session_id}`,
        sessionToken!
      );

      if (response.payment_status === 'paid') {
        setStatus('success');
        setMessage('Your subscription is now active!');
      } else if (response.status === 'complete') {
        setStatus('success');
        setMessage('Payment received. Your subscription is being activated.');
      } else {
        setStatus('error');
        setMessage('Payment was not completed. Please try again.');
      }
    } catch (error: any) {
      setStatus('error');
      setMessage(error.message || 'Failed to verify payment status.');
    }
  };

  const handleContinue = () => {
    router.replace('/(tabs)');
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.content}>
        {status === 'loading' && (
          <>
            <ActivityIndicator size="large" color="#3B82F6" />
            <Text style={styles.loadingText}>Verifying your payment...</Text>
          </>
        )}

        {status === 'success' && (
          <>
            <View style={styles.successIcon}>
              <Ionicons name="checkmark-circle" size={80} color="#10B981" />
            </View>
            <Text style={styles.successTitle}>Payment Successful!</Text>
            <Text style={styles.successMessage}>{message}</Text>
            <Text style={styles.successDetails}>
              Thank you for subscribing to MedQuiz pro by DrNote. You now have full access to all premium features.
            </Text>
            <TouchableOpacity style={styles.continueButton} onPress={handleContinue}>
              <Text style={styles.continueButtonText}>Start Learning</Text>
            </TouchableOpacity>
          </>
        )}

        {status === 'error' && (
          <>
            <View style={styles.errorIcon}>
              <Ionicons name="close-circle" size={80} color="#EF4444" />
            </View>
            <Text style={styles.errorTitle}>Payment Issue</Text>
            <Text style={styles.errorMessage}>{message}</Text>
            <TouchableOpacity
              style={styles.retryButton}
              onPress={() => router.replace('/subscription')}
            >
              <Text style={styles.retryButtonText}>Try Again</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.homeButton} onPress={handleContinue}>
              <Text style={styles.homeButtonText}>Go to Home</Text>
            </TouchableOpacity>
          </>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  content: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  loadingText: {
    fontSize: 16,
    color: '#64748B',
    marginTop: 16,
  },
  successIcon: {
    marginBottom: 24,
  },
  successTitle: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#1E293B',
    marginBottom: 8,
  },
  successMessage: {
    fontSize: 16,
    color: '#10B981',
    marginBottom: 16,
  },
  successDetails: {
    fontSize: 15,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 24,
    marginBottom: 32,
  },
  continueButton: {
    backgroundColor: '#3B82F6',
    paddingVertical: 16,
    paddingHorizontal: 48,
    borderRadius: 12,
  },
  continueButtonText: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '600',
  },
  errorIcon: {
    marginBottom: 24,
  },
  errorTitle: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#1E293B',
    marginBottom: 8,
  },
  errorMessage: {
    fontSize: 15,
    color: '#EF4444',
    textAlign: 'center',
    marginBottom: 32,
  },
  retryButton: {
    backgroundColor: '#3B82F6',
    paddingVertical: 16,
    paddingHorizontal: 48,
    borderRadius: 12,
    marginBottom: 12,
  },
  retryButtonText: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '600',
  },
  homeButton: {
    paddingVertical: 16,
    paddingHorizontal: 48,
  },
  homeButtonText: {
    color: '#64748B',
    fontSize: 15,
    fontWeight: '500',
  },
});
