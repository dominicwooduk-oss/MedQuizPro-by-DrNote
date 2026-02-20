import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  RefreshControl,
  Alert,
  Modal,
} from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useAuthStore } from '../../src/store/authStore';
import { useQuizStore } from '../../src/store/quizStore';
import { fetchWithAuth } from '../../src/utils/api';

interface QuestionBank {
  bank_id: string;
  name: string;
  specialty: string;
  description?: string;
  question_count: number;
  created_by: string;
  created_at: string;
}

export default function BanksScreen() {
  const router = useRouter();
  const { sessionToken, user } = useAuthStore();
  const { questionBanks, fetchAllBanks } = useQuizStore();
  const [refreshing, setRefreshing] = useState(false);
  const [selectedBank, setSelectedBank] = useState<QuestionBank | null>(null);
  const [showQuizModal, setShowQuizModal] = useState(false);
  const [timerMode, setTimerMode] = useState<'overall' | 'per_question'>('overall');
  const [overallMinutes, setOverallMinutes] = useState(30);
  const [perQuestionSeconds, setPerQuestionSeconds] = useState(60);
  const [questionCount, setQuestionCount] = useState<number | null>(null);

  useEffect(() => {
    if (sessionToken) {
      fetchAllBanks(sessionToken);
    }
  }, [sessionToken]);

  const onRefresh = async () => {
    if (!sessionToken) return;
    setRefreshing(true);
    await fetchAllBanks(sessionToken);
    setRefreshing(false);
  };

  const handleDeleteBank = async (bank: QuestionBank) => {
    if (bank.created_by !== user?.user_id) {
      Alert.alert('Error', 'You can only delete your own question banks');
      return;
    }

    Alert.alert(
      'Delete Question Bank',
      `Are you sure you want to delete "${bank.name}"?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await fetchWithAuth(`/api/question-banks/${bank.bank_id}`, sessionToken!, {
                method: 'DELETE',
              });
              fetchAllBanks(sessionToken!);
            } catch (error: any) {
              Alert.alert('Error', error.message || 'Failed to delete');
            }
          },
        },
      ]
    );
  };

  const handleStartQuiz = () => {
    if (!selectedBank) return;

    const settings = {
      timer_mode: timerMode,
      overall_time_minutes: timerMode === 'overall' ? overallMinutes : null,
      per_question_seconds: timerMode === 'per_question' ? perQuestionSeconds : null,
      question_count: questionCount || null,
    };

    setShowQuizModal(false);
    router.push({
      pathname: '/quiz',
      params: {
        bankId: selectedBank.bank_id,
        settings: JSON.stringify(settings),
      },
    });
  };

  const openQuizSettings = (bank: QuestionBank) => {
    setSelectedBank(bank);
    setQuestionCount(null);
    setShowQuizModal(true);
  };

  const renderBank = ({ item }: { item: QuestionBank }) => (
    <View style={styles.bankCard}>
      <View style={styles.bankHeader}>
        <View style={styles.bankIcon}>
          <Ionicons name="document-text" size={24} color="#3B82F6" />
        </View>
        <View style={styles.bankInfo}>
          <Text style={styles.bankName}>{item.name}</Text>
          <Text style={styles.bankSpecialty}>{item.specialty}</Text>
        </View>
        {item.created_by === user?.user_id && (
          <TouchableOpacity
            style={styles.deleteButton}
            onPress={() => handleDeleteBank(item)}
          >
            <Ionicons name="trash-outline" size={20} color="#EF4444" />
          </TouchableOpacity>
        )}
      </View>

      {item.description && (
        <Text style={styles.bankDescription}>{item.description}</Text>
      )}

      <View style={styles.bankFooter}>
        <View style={styles.bankStats}>
          <Ionicons name="help-circle-outline" size={16} color="#64748B" />
          <Text style={styles.bankStatText}>{item.question_count} questions</Text>
        </View>
        <TouchableOpacity
          style={styles.startButton}
          onPress={() => openQuizSettings(item)}
        >
          <Ionicons name="play" size={18} color="#FFFFFF" />
          <Text style={styles.startButtonText}>Start Quiz</Text>
        </TouchableOpacity>
      </View>
    </View>
  );

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Question Banks</Text>
        <TouchableOpacity
          style={styles.uploadButton}
          onPress={() => router.push('/upload')}
        >
          <Ionicons name="add" size={24} color="#FFFFFF" />
        </TouchableOpacity>
      </View>

      <FlatList
        data={questionBanks}
        renderItem={renderBank}
        keyExtractor={(item) => item.bank_id}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <Ionicons name="folder-open-outline" size={64} color="#CBD5E1" />
            <Text style={styles.emptyTitle}>No Question Banks</Text>
            <Text style={styles.emptyText}>
              Upload a .docx file to create your first question bank
            </Text>
            <TouchableOpacity
              style={styles.emptyButton}
              onPress={() => router.push('/upload')}
            >
              <Text style={styles.emptyButtonText}>Upload Questions</Text>
            </TouchableOpacity>
          </View>
        }
      />

      {/* Quiz Settings Modal */}
      <Modal
        visible={showQuizModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowQuizModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Quiz Settings</Text>
              <TouchableOpacity onPress={() => setShowQuizModal(false)}>
                <Ionicons name="close" size={24} color="#64748B" />
              </TouchableOpacity>
            </View>

            <Text style={styles.settingLabel}>Timer Mode</Text>
            <View style={styles.timerOptions}>
              <TouchableOpacity
                style={[
                  styles.timerOption,
                  timerMode === 'overall' && styles.timerOptionActive,
                ]}
                onPress={() => setTimerMode('overall')}
              >
                <Ionicons
                  name="time"
                  size={24}
                  color={timerMode === 'overall' ? '#3B82F6' : '#64748B'}
                />
                <Text
                  style={[
                    styles.timerOptionText,
                    timerMode === 'overall' && styles.timerOptionTextActive,
                  ]}
                >
                  Overall Timer
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.timerOption,
                  timerMode === 'per_question' && styles.timerOptionActive,
                ]}
                onPress={() => setTimerMode('per_question')}
              >
                <Ionicons
                  name="hourglass"
                  size={24}
                  color={timerMode === 'per_question' ? '#3B82F6' : '#64748B'}
                />
                <Text
                  style={[
                    styles.timerOptionText,
                    timerMode === 'per_question' && styles.timerOptionTextActive,
                  ]}
                >
                  Per Question
                </Text>
              </TouchableOpacity>
            </View>

            {timerMode === 'overall' ? (
              <View style={styles.settingSection}>
                <Text style={styles.settingLabel}>Total Time (minutes)</Text>
                <View style={styles.numberSelector}>
                  <TouchableOpacity
                    style={styles.numberButton}
                    onPress={() => setOverallMinutes(Math.max(5, overallMinutes - 5))}
                  >
                    <Ionicons name="remove" size={24} color="#3B82F6" />
                  </TouchableOpacity>
                  <Text style={styles.numberValue}>{overallMinutes}</Text>
                  <TouchableOpacity
                    style={styles.numberButton}
                    onPress={() => setOverallMinutes(overallMinutes + 5)}
                  >
                    <Ionicons name="add" size={24} color="#3B82F6" />
                  </TouchableOpacity>
                </View>
              </View>
            ) : (
              <View style={styles.settingSection}>
                <Text style={styles.settingLabel}>Time per question (seconds)</Text>
                <View style={styles.numberSelector}>
                  <TouchableOpacity
                    style={styles.numberButton}
                    onPress={() => setPerQuestionSeconds(Math.max(10, perQuestionSeconds - 10))}
                  >
                    <Ionicons name="remove" size={24} color="#3B82F6" />
                  </TouchableOpacity>
                  <Text style={styles.numberValue}>{perQuestionSeconds}</Text>
                  <TouchableOpacity
                    style={styles.numberButton}
                    onPress={() => setPerQuestionSeconds(perQuestionSeconds + 10)}
                  >
                    <Ionicons name="add" size={24} color="#3B82F6" />
                  </TouchableOpacity>
                </View>
              </View>
            )}

            <View style={styles.settingSection}>
              <Text style={styles.settingLabel}>
                Number of Questions (optional)
              </Text>
              <View style={styles.numberSelector}>
                <TouchableOpacity
                  style={styles.numberButton}
                  onPress={() =>
                    setQuestionCount((prev) => (prev ? Math.max(1, prev - 5) : null))
                  }
                >
                  <Ionicons name="remove" size={24} color="#3B82F6" />
                </TouchableOpacity>
                <Text style={styles.numberValue}>
                  {questionCount || 'All'}
                </Text>
                <TouchableOpacity
                  style={styles.numberButton}
                  onPress={() =>
                    setQuestionCount((prev) =>
                      prev
                        ? Math.min(selectedBank?.question_count || 100, prev + 5)
                        : 10
                    )
                  }
                >
                  <Ionicons name="add" size={24} color="#3B82F6" />
                </TouchableOpacity>
              </View>
            </View>

            <TouchableOpacity
              style={styles.startQuizButton}
              onPress={handleStartQuiz}
            >
              <Text style={styles.startQuizButtonText}>Start Quiz</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 16,
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#1E293B',
  },
  uploadButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#3B82F6',
    justifyContent: 'center',
    alignItems: 'center',
  },
  listContent: {
    padding: 20,
    paddingTop: 0,
  },
  bankCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  bankHeader: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  bankIcon: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: '#EFF6FF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  bankInfo: {
    flex: 1,
    marginLeft: 12,
  },
  bankName: {
    fontSize: 17,
    fontWeight: '600',
    color: '#1E293B',
  },
  bankSpecialty: {
    fontSize: 14,
    color: '#64748B',
    marginTop: 2,
  },
  deleteButton: {
    padding: 8,
  },
  bankDescription: {
    fontSize: 14,
    color: '#64748B',
    marginTop: 12,
    lineHeight: 20,
  },
  bankFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 16,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
  bankStats: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  bankStatText: {
    marginLeft: 6,
    fontSize: 14,
    color: '#64748B',
  },
  startButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#3B82F6',
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 8,
  },
  startButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
    marginLeft: 6,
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
    paddingHorizontal: 40,
  },
  emptyButton: {
    marginTop: 24,
    backgroundColor: '#3B82F6',
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 8,
  },
  emptyButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 24,
    paddingBottom: 40,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 24,
  },
  modalTitle: {
    fontSize: 22,
    fontWeight: 'bold',
    color: '#1E293B',
  },
  settingLabel: {
    fontSize: 15,
    fontWeight: '500',
    color: '#64748B',
    marginBottom: 12,
  },
  timerOptions: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 24,
  },
  timerOption: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: '#E2E8F0',
  },
  timerOptionActive: {
    borderColor: '#3B82F6',
    backgroundColor: '#EFF6FF',
  },
  timerOptionText: {
    marginLeft: 8,
    fontSize: 14,
    fontWeight: '500',
    color: '#64748B',
  },
  timerOptionTextActive: {
    color: '#3B82F6',
  },
  settingSection: {
    marginBottom: 24,
  },
  numberSelector: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  numberButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#EFF6FF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  numberValue: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#1E293B',
    marginHorizontal: 32,
    minWidth: 60,
    textAlign: 'center',
  },
  startQuizButton: {
    backgroundColor: '#3B82F6',
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: 'center',
  },
  startQuizButtonText: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '600',
  },
});
