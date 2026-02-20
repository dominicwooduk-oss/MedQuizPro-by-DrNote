import React, { useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
} from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useQuizStore } from '../src/store/quizStore';

export default function ResultsScreen() {
  const router = useRouter();
  const { results, score, currentSession, resetQuiz } = useQuizStore();

  const handleDone = () => {
    resetQuiz();
    router.replace('/(tabs)');
  };

  const handleRetry = () => {
    resetQuiz();
    router.replace('/(tabs)/banks');
  };

  if (!results || !currentSession) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.loadingContainer}>
          <Text>Loading results...</Text>
        </View>
      </SafeAreaView>
    );
  }

  const percentage = Math.round((score || 0) / currentSession.total_questions * 100);
  const isPassing = percentage >= 60;

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView style={styles.scrollView} showsVerticalScrollIndicator={false}>
        {/* Score Card */}
        <View style={[styles.scoreCard, isPassing ? styles.scoreCardPass : styles.scoreCardFail]}>
          <View style={styles.scoreIcon}>
            <Ionicons
              name={isPassing ? 'checkmark-circle' : 'alert-circle'}
              size={64}
              color={isPassing ? '#10B981' : '#EF4444'}
            />
          </View>
          <Text style={styles.scoreTitle}>
            {isPassing ? 'Well Done!' : 'Keep Practicing!'}
          </Text>
          <Text style={styles.scoreValue}>
            {score}/{currentSession.total_questions}
          </Text>
          <Text style={styles.scorePercentage}>{percentage}%</Text>
          <Text style={styles.quizName}>{currentSession.bank_name}</Text>
        </View>

        {/* Stats */}
        <View style={styles.statsRow}>
          <View style={styles.statItem}>
            <Ionicons name="checkmark-circle" size={24} color="#10B981" />
            <Text style={styles.statValue}>{score}</Text>
            <Text style={styles.statLabel}>Correct</Text>
          </View>
          <View style={styles.statItem}>
            <Ionicons name="close-circle" size={24} color="#EF4444" />
            <Text style={styles.statValue}>{currentSession.total_questions - (score || 0)}</Text>
            <Text style={styles.statLabel}>Incorrect</Text>
          </View>
          <View style={styles.statItem}>
            <Ionicons name="help-circle" size={24} color="#64748B" />
            <Text style={styles.statValue}>{currentSession.total_questions}</Text>
            <Text style={styles.statLabel}>Total</Text>
          </View>
        </View>

        {/* Answer Review */}
        <View style={styles.reviewSection}>
          <Text style={styles.reviewTitle}>Answer Review</Text>
          {results.map((result, index) => (
            <View
              key={result.question_id}
              style={[
                styles.reviewCard,
                result.is_correct ? styles.reviewCardCorrect : styles.reviewCardIncorrect,
              ]}
            >
              <View style={styles.reviewHeader}>
                <View style={styles.reviewStatus}>
                  <Ionicons
                    name={result.is_correct ? 'checkmark-circle' : 'close-circle'}
                    size={20}
                    color={result.is_correct ? '#10B981' : '#EF4444'}
                  />
                  <Text style={styles.reviewNumber}>Q{index + 1}</Text>
                </View>
              </View>

              <Text style={styles.reviewQuestion} numberOfLines={3}>
                {result.question_text}
              </Text>

              <View style={styles.answersContainer}>
                {result.user_answer && (
                  <View style={styles.answerRow}>
                    <Text style={styles.answerLabel}>Your answer:</Text>
                    <Text style={[
                      styles.answerValue,
                      result.is_correct ? styles.answerCorrect : styles.answerWrong
                    ]}>
                      {result.user_answer}. {result.options[result.user_answer]}
                    </Text>
                  </View>
                )}
                {!result.is_correct && (
                  <View style={styles.answerRow}>
                    <Text style={styles.answerLabel}>Correct answer:</Text>
                    <Text style={[styles.answerValue, styles.answerCorrect]}>
                      {result.correct_answer}. {result.options[result.correct_answer]}
                    </Text>
                  </View>
                )}
              </View>

              {result.explanation && (
                <View style={styles.explanationContainer}>
                  <Text style={styles.explanationTitle}>Explanation:</Text>
                  <Text style={styles.explanationText} numberOfLines={5}>
                    {result.explanation}
                  </Text>
                </View>
              )}
            </View>
          ))}
        </View>
      </ScrollView>

      {/* Action Buttons */}
      <View style={styles.actionButtons}>
        <TouchableOpacity style={styles.retryButton} onPress={handleRetry}>
          <Ionicons name="refresh" size={20} color="#3B82F6" />
          <Text style={styles.retryButtonText}>Try Again</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.doneButton} onPress={handleDone}>
          <Text style={styles.doneButtonText}>Done</Text>
        </TouchableOpacity>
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
  scrollView: {
    flex: 1,
  },
  scoreCard: {
    margin: 20,
    padding: 32,
    borderRadius: 24,
    alignItems: 'center',
  },
  scoreCardPass: {
    backgroundColor: '#ECFDF5',
  },
  scoreCardFail: {
    backgroundColor: '#FEF2F2',
  },
  scoreIcon: {
    marginBottom: 16,
  },
  scoreTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#1E293B',
    marginBottom: 8,
  },
  scoreValue: {
    fontSize: 48,
    fontWeight: 'bold',
    color: '#1E293B',
  },
  scorePercentage: {
    fontSize: 20,
    color: '#64748B',
    marginTop: 4,
  },
  quizName: {
    fontSize: 14,
    color: '#94A3B8',
    marginTop: 12,
  },
  statsRow: {
    flexDirection: 'row',
    paddingHorizontal: 20,
    marginBottom: 24,
  },
  statItem: {
    flex: 1,
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    paddingVertical: 16,
    marginHorizontal: 4,
    borderRadius: 12,
  },
  statValue: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#1E293B',
    marginTop: 8,
  },
  statLabel: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 4,
  },
  reviewSection: {
    paddingHorizontal: 20,
    paddingBottom: 100,
  },
  reviewTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#1E293B',
    marginBottom: 16,
  },
  reviewCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    borderLeftWidth: 4,
  },
  reviewCardCorrect: {
    borderLeftColor: '#10B981',
  },
  reviewCardIncorrect: {
    borderLeftColor: '#EF4444',
  },
  reviewHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  reviewStatus: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  reviewNumber: {
    fontSize: 14,
    fontWeight: '600',
    color: '#64748B',
    marginLeft: 6,
  },
  reviewQuestion: {
    fontSize: 15,
    color: '#1E293B',
    lineHeight: 22,
    marginBottom: 12,
  },
  answersContainer: {
    backgroundColor: '#F8FAFC',
    borderRadius: 8,
    padding: 12,
  },
  answerRow: {
    marginBottom: 8,
  },
  answerLabel: {
    fontSize: 12,
    color: '#64748B',
    marginBottom: 4,
  },
  answerValue: {
    fontSize: 14,
    fontWeight: '500',
  },
  answerCorrect: {
    color: '#10B981',
  },
  answerWrong: {
    color: '#EF4444',
  },
  explanationContainer: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
  explanationTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: '#64748B',
    marginBottom: 4,
  },
  explanationText: {
    fontSize: 14,
    color: '#475569',
    lineHeight: 20,
  },
  actionButtons: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    padding: 20,
    paddingBottom: 32,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    gap: 12,
  },
  retryButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: '#3B82F6',
  },
  retryButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#3B82F6',
    marginLeft: 8,
  },
  doneButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
    borderRadius: 12,
    backgroundColor: '#3B82F6',
  },
  doneButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFFFFF',
  },
});
