import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useAuthStore } from '../../src/store/authStore';
import { fetchWithAuth } from '../../src/utils/api';

interface LeaderboardEntry {
  rank: number;
  user_id: string;
  user_name: string;
  specialty: string;
  total_score: number;
  total_questions: number;
  quizzes_completed: number;
  average_percentage: number;
}

export default function LeaderboardScreen() {
  const { sessionToken, user } = useAuthStore();
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [specialties, setSpecialties] = useState<string[]>([]);
  const [selectedSpecialty, setSelectedSpecialty] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const loadData = async () => {
    if (!sessionToken) return;

    try {
      // Load specialties
      const specs = await fetchWithAuth('/api/leaderboard/specialties', sessionToken);
      setSpecialties(specs);

      // Load leaderboard
      const url = selectedSpecialty
        ? `/api/leaderboard?specialty=${encodeURIComponent(selectedSpecialty)}`
        : '/api/leaderboard';
      const data = await fetchWithAuth(url, sessionToken);
      setLeaderboard(data);
    } catch (error) {
      console.error('Error loading leaderboard:', error);
    }
  };

  useEffect(() => {
    loadData();
  }, [sessionToken, selectedSpecialty]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  };

  const getRankStyle = (rank: number) => {
    switch (rank) {
      case 1:
        return { backgroundColor: '#FEF3C7', borderColor: '#F59E0B' };
      case 2:
        return { backgroundColor: '#F1F5F9', borderColor: '#94A3B8' };
      case 3:
        return { backgroundColor: '#FED7AA', borderColor: '#EA580C' };
      default:
        return { backgroundColor: '#FFFFFF', borderColor: '#E2E8F0' };
    }
  };

  const getRankIcon = (rank: number) => {
    switch (rank) {
      case 1:
        return <Ionicons name="trophy" size={24} color="#F59E0B" />;
      case 2:
        return <Ionicons name="medal" size={24} color="#94A3B8" />;
      case 3:
        return <Ionicons name="medal" size={24} color="#EA580C" />;
      default:
        return <Text style={styles.rankNumber}>{rank}</Text>;
    }
  };

  const renderEntry = ({ item }: { item: LeaderboardEntry }) => (
    <View
      style={[
        styles.entryCard,
        getRankStyle(item.rank),
        item.user_id === user?.user_id && styles.currentUserCard,
      ]}
    >
      <View style={styles.rankContainer}>{getRankIcon(item.rank)}</View>
      <View style={styles.userInfo}>
        <Text style={styles.userName}>{item.user_name}</Text>
        <Text style={styles.userStats}>
          {item.quizzes_completed} quizzes • {item.total_score}/{item.total_questions} correct
        </Text>
      </View>
      <View style={styles.scoreContainer}>
        <Text style={styles.scorePercent}>{item.average_percentage}%</Text>
      </View>
    </View>
  );

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Leaderboard</Text>
      </View>

      {/* Specialty Filter */}
      <View style={styles.filterContainer}>
        <FlatList
          horizontal
          showsHorizontalScrollIndicator={false}
          data={['All', ...specialties]}
          keyExtractor={(item) => item}
          renderItem={({ item }) => (
            <TouchableOpacity
              style={[
                styles.filterChip,
                (item === 'All' ? selectedSpecialty === null : selectedSpecialty === item) &&
                  styles.filterChipActive,
              ]}
              onPress={() => setSelectedSpecialty(item === 'All' ? null : item)}
            >
              <Text
                style={[
                  styles.filterChipText,
                  (item === 'All' ? selectedSpecialty === null : selectedSpecialty === item) &&
                    styles.filterChipTextActive,
                ]}
              >
                {item}
              </Text>
            </TouchableOpacity>
          )}
          contentContainerStyle={styles.filterList}
        />
      </View>

      <FlatList
        data={leaderboard}
        renderItem={renderEntry}
        keyExtractor={(item) => `${item.user_id}-${item.specialty}`}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <Ionicons name="trophy-outline" size={64} color="#CBD5E1" />
            <Text style={styles.emptyTitle}>No Rankings Yet</Text>
            <Text style={styles.emptyText}>
              Complete quizzes to appear on the leaderboard
            </Text>
          </View>
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  header: {
    paddingHorizontal: 20,
    paddingVertical: 16,
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#1E293B',
  },
  filterContainer: {
    marginBottom: 16,
  },
  filterList: {
    paddingHorizontal: 20,
  },
  filterChip: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    marginRight: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  filterChipActive: {
    backgroundColor: '#3B82F6',
    borderColor: '#3B82F6',
  },
  filterChipText: {
    fontSize: 14,
    color: '#64748B',
    fontWeight: '500',
  },
  filterChipTextActive: {
    color: '#FFFFFF',
  },
  listContent: {
    padding: 20,
    paddingTop: 0,
  },
  entryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    borderRadius: 12,
    marginBottom: 8,
    borderWidth: 2,
  },
  currentUserCard: {
    borderWidth: 2,
    borderColor: '#3B82F6',
  },
  rankContainer: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  rankNumber: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#64748B',
  },
  userInfo: {
    flex: 1,
    marginLeft: 12,
  },
  userName: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1E293B',
  },
  userStats: {
    fontSize: 13,
    color: '#64748B',
    marginTop: 2,
  },
  scoreContainer: {
    alignItems: 'flex-end',
  },
  scorePercent: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#1E293B',
  },
  emptyState: {
    alignItems: 'center',
    paddingVertical: 60,
  },
  emptyTitle: {
    fontSize: 20,
    fontWeight: '600',
    color: '#1E293B',
    marginTop: 16,
  },
  emptyText: {
    fontSize: 15,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 8,
  },
});
