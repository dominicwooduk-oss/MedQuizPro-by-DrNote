import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
} from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useAuthStore } from '../../src/store/authStore';
import { useQuizStore } from '../../src/store/quizStore';
import { fetchWithAuth, API_URL } from '../../src/utils/api';

export default function HomeScreen() {
  const router = useRouter();
  const { user, sessionToken } = useAuthStore();
  const { questionBanks, fetchQuestionBanks } = useQuizStore();
  const [stats, setStats] = useState<any>(null);
  const [recentQuizzes, setRecentQuizzes] = useState<any[]>([]);
  const [ads, setAds] = useState<any[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const loadData = async () => {
    if (!sessionToken) return;

    try {
      await fetchQuestionBanks(sessionToken);
      
      // Fetch stats
      const statsData = await fetchWithAuth('/api/stats', sessionToken);
      setStats(statsData);

      // Fetch recent quizzes
      const history = await fetchWithAuth('/api/quiz/history', sessionToken);
      setRecentQuizzes(history.slice(0, 3));

      // Fetch ads
      const adsResponse = await fetch(`${API_URL}/api/ads`);
      if (adsResponse.ok) {
        const adsData = await adsResponse.json();
        setAds(adsData);
      }
    } catch (error) {
      console.error('Error loading data:', error);
    }
  };

  useEffect(() => {
    loadData();
  }, [sessionToken]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  };

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        style={styles.scrollView}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        {/* Header */}
        <View style={styles.header}>
          <View>
            <Text style={styles.greeting}>Welcome back,</Text>
            <Text style={styles.userName}>{user?.name || 'Student'}</Text>
          </View>
          <TouchableOpacity
            style={styles.uploadButton}
            onPress={() => router.push('/upload')}
          >
            <Ionicons name="add" size={24} color="#FFFFFF" />
          </TouchableOpacity>
        </View>

        {/* Stats Cards */}
        <View style={styles.statsContainer}>
          <View style={[styles.statCard, { backgroundColor: '#EFF6FF' }]}>
            <Ionicons name="checkmark-circle" size={28} color="#3B82F6" />
            <Text style={styles.statNumber}>{stats?.total_quizzes || 0}</Text>
            <Text style={styles.statLabel}>Quizzes</Text>
          </View>
          <View style={[styles.statCard, { backgroundColor: '#F0FDF4' }]}>
            <Ionicons name="help-circle" size={28} color="#10B981" />
            <Text style={styles.statNumber}>{stats?.total_questions || 0}</Text>
            <Text style={styles.statLabel}>Questions</Text>
          </View>
          <View style={[styles.statCard, { backgroundColor: '#FEF3C7' }]}>
            <Ionicons name="trending-up" size={28} color="#F59E0B" />
            <Text style={styles.statNumber}>{stats?.overall_percentage || 0}%</Text>
            <Text style={styles.statLabel}>Score</Text>
          </View>
        </View>

        {/* Quick Actions */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Quick Actions</Text>
          <View style={styles.actionsRow}>
            <TouchableOpacity
              style={styles.actionCard}
              onPress={() => router.push('/upload')}
            >
              <Ionicons name="cloud-upload" size={32} color="#3B82F6" />
              <Text style={styles.actionText}>Upload Questions</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.actionCard}
              onPress={() => router.push('/(tabs)/banks')}
            >
              <Ionicons name="play-circle" size={32} color="#10B981" />
              <Text style={styles.actionText}>Start Quiz</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Recent Quizzes */}
        {recentQuizzes.length > 0 && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Recent Quizzes</Text>
            {recentQuizzes.map((quiz, index) => (
              <View key={index} style={styles.recentQuizCard}>
                <View style={styles.recentQuizInfo}>
                  <Text style={styles.recentQuizName}>{quiz.bank_name}</Text>
                  <Text style={styles.recentQuizSpecialty}>{quiz.specialty}</Text>
                </View>
                <View style={styles.recentQuizScore}>
                  <Text style={styles.scoreText}>
                    {quiz.score}/{quiz.total_questions}
                  </Text>
                  <Text style={styles.scorePercentage}>
                    {Math.round((quiz.score / quiz.total_questions) * 100)}%
                  </Text>
                </View>
              </View>
            ))}
          </View>
        )}

        {/* Your Banks */}
        {questionBanks.length > 0 && (
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Your Question Banks</Text>
              <TouchableOpacity onPress={() => router.push('/(tabs)/banks')}>
                <Text style={styles.seeAll}>See All</Text>
              </TouchableOpacity>
            </View>
            {questionBanks.slice(0, 3).map((bank, index) => (
              <TouchableOpacity
                key={index}
                style={styles.bankCard}
                onPress={() => router.push({ pathname: '/(tabs)/banks', params: { bankId: bank.bank_id } })}
              >
                <Ionicons name="document-text" size={24} color="#3B82F6" />
                <View style={styles.bankInfo}>
                  <Text style={styles.bankName}>{bank.name}</Text>
                  <Text style={styles.bankMeta}>
                    {bank.specialty} • {bank.question_count} questions
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={20} color="#94A3B8" />
              </TouchableOpacity>
            ))}
          </View>
        )}

        {/* Ads Section */}
        {ads.length > 0 && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Sponsored</Text>
            {ads.map((ad, index) => (
              <TouchableOpacity key={index} style={styles.adCard}>
                <Text style={styles.adTitle}>{ad.title}</Text>
                <Text style={styles.adContent}>{ad.content}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}

        <View style={styles.bottomPadding} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  scrollView: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 24,
  },
  greeting: {
    fontSize: 14,
    color: '#64748B',
  },
  userName: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#1E293B',
  },
  uploadButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#3B82F6',
    justifyContent: 'center',
    alignItems: 'center',
  },
  statsContainer: {
    flexDirection: 'row',
    paddingHorizontal: 20,
    gap: 12,
  },
  statCard: {
    flex: 1,
    padding: 16,
    borderRadius: 16,
    alignItems: 'center',
  },
  statNumber: {
    fontSize: 22,
    fontWeight: 'bold',
    color: '#1E293B',
    marginTop: 8,
  },
  statLabel: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 4,
  },
  section: {
    marginTop: 24,
    paddingHorizontal: 20,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#1E293B',
    marginBottom: 12,
  },
  seeAll: {
    fontSize: 14,
    color: '#3B82F6',
    fontWeight: '500',
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 12,
  },
  actionCard: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    padding: 20,
    borderRadius: 16,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  actionText: {
    marginTop: 12,
    fontSize: 14,
    fontWeight: '500',
    color: '#1E293B',
  },
  recentQuizCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    padding: 16,
    borderRadius: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  recentQuizInfo: {
    flex: 1,
  },
  recentQuizName: {
    fontSize: 15,
    fontWeight: '500',
    color: '#1E293B',
  },
  recentQuizSpecialty: {
    fontSize: 13,
    color: '#64748B',
    marginTop: 4,
  },
  recentQuizScore: {
    alignItems: 'flex-end',
  },
  scoreText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1E293B',
  },
  scorePercentage: {
    fontSize: 12,
    color: '#10B981',
    marginTop: 2,
  },
  bankCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    padding: 16,
    borderRadius: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  bankInfo: {
    flex: 1,
    marginLeft: 12,
  },
  bankName: {
    fontSize: 15,
    fontWeight: '500',
    color: '#1E293B',
  },
  bankMeta: {
    fontSize: 13,
    color: '#64748B',
    marginTop: 4,
  },
  adCard: {
    backgroundColor: '#FEF3C7',
    padding: 16,
    borderRadius: 12,
    marginBottom: 8,
  },
  adTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: '#92400E',
  },
  adContent: {
    fontSize: 14,
    color: '#B45309',
    marginTop: 4,
  },
  bottomPadding: {
    height: 24,
  },
});
