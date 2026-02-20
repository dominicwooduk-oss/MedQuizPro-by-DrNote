import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Alert,
  ActivityIndicator,
  Platform,
  Linking,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useAuthStore } from '../src/store/authStore';
import { fetchWithAuth, API_URL } from '../src/utils/api';

interface Plan {
  plan_id: string;
  name: string;
  price: number;
  currency: string;
  interval: string;
  description: string;
}

interface SubscriptionStatus {
  is_subscribed: boolean;
  plan_id?: string;
  plan_name?: string;
  expires_at?: string;
  payment_method?: string;
}

export default function SubscriptionScreen() {
  const router = useRouter();
  const { session_id } = useLocalSearchParams();
  const { sessionToken, user } = useAuthStore();
  const [plans, setPlans] = useState<Plan[]>([]);
  const [subscriptionStatus, setSubscriptionStatus] = useState<SubscriptionStatus | null>(null);
  const [selectedPlan, setSelectedPlan] = useState<string>('yearly');
  const [isLoading, setIsLoading] = useState(true);
  const [isProcessing, setIsProcessing] = useState(false);

  useEffect(() => {
    loadData();
  }, [sessionToken]);

  // Check for returning from Stripe checkout
  useEffect(() => {
    if (session_id) {
      pollPaymentStatus(session_id as string);
    }
  }, [session_id]);

  const loadData = async () => {
    if (!sessionToken) return;

    try {
      // Get plans
      const plansResponse = await fetch(`${API_URL}/api/subscriptions/plans`);
      if (plansResponse.ok) {
        const plansData = await plansResponse.json();
        setPlans(plansData.plans);
      }

      // Get subscription status
      const statusData = await fetchWithAuth('/api/subscriptions/status', sessionToken);
      setSubscriptionStatus(statusData);
    } catch (error) {
      console.error('Error loading subscription data:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const pollPaymentStatus = async (checkoutSessionId: string, attempts = 0) => {
    const maxAttempts = 5;
    const pollInterval = 2000;

    if (attempts >= maxAttempts) {
      Alert.alert('Status Check', 'Payment status check timed out. Please check your subscription status.');
      return;
    }

    try {
      const response = await fetchWithAuth(
        `/api/subscriptions/checkout/status/${checkoutSessionId}`,
        sessionToken!
      );

      if (response.payment_status === 'paid') {
        Alert.alert('Success', 'Your subscription is now active! Thank you.');
        loadData(); // Refresh status
        // Clear the session_id from URL
        router.replace('/subscription');
        return;
      } else if (response.status === 'expired') {
        Alert.alert('Payment Expired', 'The payment session has expired. Please try again.');
        return;
      }

      // Continue polling
      setTimeout(() => pollPaymentStatus(checkoutSessionId, attempts + 1), pollInterval);
    } catch (error) {
      console.error('Error checking payment status:', error);
    }
  };

  const handleSubscribe = async () => {
    if (!sessionToken || !selectedPlan) return;

    setIsProcessing(true);

    try {
      // Get the current origin URL
      const originUrl = Platform.OS === 'web' && typeof window !== 'undefined'
        ? window.location.origin
        : API_URL;

      const response = await fetchWithAuth('/api/subscriptions/checkout', sessionToken, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          plan_id: selectedPlan,
          origin_url: originUrl,
        }),
      });

      if (response.checkout_url) {
        // Redirect to Stripe Checkout
        if (Platform.OS === 'web' && typeof window !== 'undefined') {
          window.location.href = response.checkout_url;
        } else {
          await Linking.openURL(response.checkout_url);
        }
      }
    } catch (error: any) {
      Alert.alert('Error', error.message || 'Failed to start checkout');
    } finally {
      setIsProcessing(false);
    }
  };

  const formatCurrency = (price: number, currency: string) => {
    const symbols: { [key: string]: string } = {
      gbp: '£',
      usd: '$',
      eur: '€',
    };
    return `${symbols[currency] || currency}${price.toFixed(2)}`;
  };

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    return date.toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  };

  if (isLoading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#3B82F6" />
        </View>
      </SafeAreaView>
    );
  }

  // If already subscribed, show status
  if (subscriptionStatus?.is_subscribed) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
            <Ionicons name="arrow-back" size={24} color="#1E293B" />
          </TouchableOpacity>
          <Text style={styles.title}>Subscription</Text>
          <View style={{ width: 40 }} />
        </View>

        <ScrollView style={styles.content}>
          <View style={styles.activeSubscription}>
            <View style={styles.activeHeader}>
              <Ionicons name="checkmark-circle" size={48} color="#10B981" />
              <Text style={styles.activeTitle}>Active Subscription</Text>
            </View>
            <View style={styles.activeDetails}>
              <Text style={styles.activePlan}>{subscriptionStatus.plan_name}</Text>
              {subscriptionStatus.expires_at && (
                <Text style={styles.activeExpiry}>
                  Renews on {formatDate(subscriptionStatus.expires_at)}
                </Text>
              )}
              <Text style={styles.activeMethod}>
                Paid via {subscriptionStatus.payment_method === 'stripe' ? 'Card' : 'In-App Purchase'}
              </Text>
            </View>
          </View>

          <View style={styles.featuresSection}>
            <Text style={styles.featuresTitle}>Your Benefits</Text>
            <View style={styles.featuresList}>
              {[
                'Unlimited question banks',
                'Full access to leaderboard',
                'Discussion forum access',
                'Offline mode',
                'Priority support',
              ].map((feature, index) => (
                <View key={index} style={styles.featureRow}>
                  <Ionicons name="checkmark-circle" size={20} color="#10B981" />
                  <Text style={styles.featureText}>{feature}</Text>
                </View>
              ))}
            </View>
          </View>
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={24} color="#1E293B" />
        </TouchableOpacity>
        <Text style={styles.title}>Go Premium</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView style={styles.content}>
        {/* Hero Section */}
        <View style={styles.heroSection}>
          <Ionicons name="star" size={48} color="#F59E0B" />
          <Text style={styles.heroTitle}>Unlock Full Access</Text>
          <Text style={styles.heroSubtitle}>
            Get unlimited access to all features and accelerate your medical studies
          </Text>
        </View>

        {/* Plan Selection */}
        <View style={styles.plansSection}>
          {plans.map((plan) => (
            <TouchableOpacity
              key={plan.plan_id}
              style={[
                styles.planCard,
                selectedPlan === plan.plan_id && styles.planCardSelected,
              ]}
              onPress={() => setSelectedPlan(plan.plan_id)}
            >
              {plan.plan_id === 'yearly' && (
                <View style={styles.saveBadge}>
                  <Text style={styles.saveBadgeText}>BEST VALUE</Text>
                </View>
              )}
              <View style={styles.planHeader}>
                <View
                  style={[
                    styles.planRadio,
                    selectedPlan === plan.plan_id && styles.planRadioSelected,
                  ]}
                >
                  {selectedPlan === plan.plan_id && (
                    <View style={styles.planRadioInner} />
                  )}
                </View>
                <View style={styles.planInfo}>
                  <Text style={styles.planName}>{plan.name}</Text>
                  <Text style={styles.planDescription}>{plan.description}</Text>
                </View>
              </View>
              <Text style={styles.planPrice}>
                {formatCurrency(plan.price, plan.currency)}
                <Text style={styles.planInterval}>/{plan.interval}</Text>
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Features */}
        <View style={styles.featuresSection}>
          <Text style={styles.featuresTitle}>What You Get</Text>
          <View style={styles.featuresList}>
            {[
              'Unlimited question banks',
              'Upload your own .docx questions',
              'Full leaderboard access',
              'Discussion forum participation',
              'Detailed performance analytics',
              'Offline mode support',
              'Ad-free experience',
              'Priority support',
            ].map((feature, index) => (
              <View key={index} style={styles.featureRow}>
                <Ionicons name="checkmark-circle" size={20} color="#10B981" />
                <Text style={styles.featureText}>{feature}</Text>
              </View>
            ))}
          </View>
        </View>
      </ScrollView>

      {/* Subscribe Button */}
      <View style={styles.footer}>
        <TouchableOpacity
          style={[styles.subscribeButton, isProcessing && styles.subscribeButtonDisabled]}
          onPress={handleSubscribe}
          disabled={isProcessing}
        >
          {isProcessing ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.subscribeButtonText}>
              Subscribe Now - {plans.find(p => p.plan_id === selectedPlan)
                ? formatCurrency(
                    plans.find(p => p.plan_id === selectedPlan)!.price,
                    plans.find(p => p.plan_id === selectedPlan)!.currency
                  )
                : ''}
            </Text>
          )}
        </TouchableOpacity>
        <Text style={styles.footerNote}>
          Cancel anytime. Secure payment via Stripe.
        </Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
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
  content: {
    flex: 1,
    padding: 20,
  },
  heroSection: {
    alignItems: 'center',
    marginBottom: 32,
  },
  heroTitle: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#1E293B',
    marginTop: 16,
  },
  heroSubtitle: {
    fontSize: 16,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 8,
    lineHeight: 24,
  },
  plansSection: {
    marginBottom: 24,
  },
  planCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 20,
    marginBottom: 12,
    borderWidth: 2,
    borderColor: '#E2E8F0',
  },
  planCardSelected: {
    borderColor: '#3B82F6',
    backgroundColor: '#EFF6FF',
  },
  saveBadge: {
    position: 'absolute',
    top: -10,
    right: 16,
    backgroundColor: '#10B981',
    paddingVertical: 4,
    paddingHorizontal: 12,
    borderRadius: 12,
  },
  saveBadgeText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: 'bold',
  },
  planHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  planRadio: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: '#CBD5E1',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
    marginTop: 2,
  },
  planRadioSelected: {
    borderColor: '#3B82F6',
  },
  planRadioInner: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#3B82F6',
  },
  planInfo: {
    flex: 1,
  },
  planName: {
    fontSize: 18,
    fontWeight: '600',
    color: '#1E293B',
  },
  planDescription: {
    fontSize: 14,
    color: '#64748B',
    marginTop: 4,
  },
  planPrice: {
    fontSize: 32,
    fontWeight: 'bold',
    color: '#1E293B',
  },
  planInterval: {
    fontSize: 16,
    fontWeight: 'normal',
    color: '#64748B',
  },
  featuresSection: {
    marginBottom: 24,
  },
  featuresTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#1E293B',
    marginBottom: 16,
  },
  featuresList: {},
  featureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  featureText: {
    fontSize: 15,
    color: '#475569',
    marginLeft: 12,
  },
  footer: {
    padding: 20,
    paddingBottom: 32,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
  subscribeButton: {
    backgroundColor: '#3B82F6',
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: 'center',
  },
  subscribeButtonDisabled: {
    backgroundColor: '#93C5FD',
  },
  subscribeButtonText: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '600',
  },
  footerNote: {
    textAlign: 'center',
    fontSize: 13,
    color: '#94A3B8',
    marginTop: 12,
  },
  // Active subscription styles
  activeSubscription: {
    backgroundColor: '#ECFDF5',
    borderRadius: 16,
    padding: 24,
    marginBottom: 24,
  },
  activeHeader: {
    alignItems: 'center',
    marginBottom: 16,
  },
  activeTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#065F46',
    marginTop: 12,
  },
  activeDetails: {
    alignItems: 'center',
  },
  activePlan: {
    fontSize: 18,
    fontWeight: '600',
    color: '#1E293B',
  },
  activeExpiry: {
    fontSize: 14,
    color: '#64748B',
    marginTop: 8,
  },
  activeMethod: {
    fontSize: 12,
    color: '#94A3B8',
    marginTop: 4,
  },
});
