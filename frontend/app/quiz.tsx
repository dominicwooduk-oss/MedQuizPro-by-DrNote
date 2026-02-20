import React, { useEffect, useState, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Alert,
  ScrollView,
  Dimensions,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useAuthStore } from '../src/store/authStore';
import { useQuizStore } from '../src/store/quizStore';

const { width: screenWidth } = Dimensions.get('window');

export default function QuizScreen() {
  const router = useRouter();
  const { bankId, settings } = useLocalSearchParams();
  const { sessionToken } = useAuthStore();
  const {
    currentSession,
    currentQuestionIndex,
    answers,
    timeRemaining,
    startQuiz,
    submitAnswer,
    submitQuiz,
    setCurrentQuestion,
    setTimeRemaining,
    resetQuiz,
  } = useQuizStore();

  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const perQuestionTimerRef = useRef<NodeJS.Timeout | null>(null);
  const [perQuestionTime, setPerQuestionTime] = useState<number>(0);

  useEffect(() => {
    initQuiz();
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (perQuestionTimerRef.current) clearInterval(perQuestionTimerRef.current);
    };
  }, []);

  const initQuiz = async () => {
    if (!sessionToken || !bankId) {
      router.back();
      return;
    }

    try {
      const parsedSettings = JSON.parse(settings as string);
      await startQuiz(bankId as string, parsedSettings, sessionToken);
      setIsLoading(false);

      // Start timer based on mode
      if (parsedSettings.timer_mode === 'per_question' && parsedSettings.per_question_seconds) {
        setPerQuestionTime(parsedSettings.per_question_seconds);
        startPerQuestionTimer(parsedSettings.per_question_seconds);
      }
    } catch (error: any) {
      Alert.alert('Error', error.message || 'Failed to start quiz');
      router.back();
    }
  };

  // Overall timer
  useEffect(() => {
    if (!currentSession || currentSession.timer_mode !== 'overall') return;

    timerRef.current = setInterval(() => {
      setTimeRemaining(Math.max(0, timeRemaining - 1));
    }, 1000);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [currentSession, timeRemaining]);

  // Check if time is up
  useEffect(() => {
    if (currentSession?.timer_mode === 'overall' && timeRemaining === 0) {
      handleTimeUp();
    }
  }, [timeRemaining]);

  const startPerQuestionTimer = (seconds: number) => {
    setPerQuestionTime(seconds);
    if (perQuestionTimerRef.current) clearInterval(perQuestionTimerRef.current);
    
    perQuestionTimerRef.current = setInterval(() => {
      setPerQuestionTime((prev) => {
        if (prev <= 1) {
          // Auto-move to next question
          handleNextQuestion(true);
          return currentSession?.per_question_seconds || 60;
        }
        return prev - 1;
      });
    }, 1000);
  };

  const handleTimeUp = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    if (perQuestionTimerRef.current) clearInterval(perQuestionTimerRef.current);
    
    Alert.alert('Time Up!', 'Your quiz will be submitted now.', [
      { text: 'OK', onPress: handleSubmitQuiz },
    ]);
  };

  const handleAnswerSelect = async (answer: string) => {
    if (!currentSession || !sessionToken) return;
    const question = currentSession.questions[currentQuestionIndex];
    await submitAnswer(question.question_id, answer, sessionToken);
  };

  const handleNextQuestion = (autoAdvance = false) => {
    if (!currentSession) return;
    
    if (currentQuestionIndex < currentSession.questions.length - 1) {
      setCurrentQuestion(currentQuestionIndex + 1);
      if (currentSession.timer_mode === 'per_question' && currentSession.per_question_seconds) {
        startPerQuestionTimer(currentSession.per_question_seconds);
      }
    } else if (!autoAdvance) {
      // Last question - prompt to submit
      Alert.alert(
        'Submit Quiz?',
        'You have answered all questions. Ready to submit?',
        [
          { text: 'Review Answers', style: 'cancel' },
          { text: 'Submit', onPress: handleSubmitQuiz },
        ]
      );
    }
  };

  const handlePrevQuestion = () => {
    if (currentQuestionIndex > 0) {
      setCurrentQuestion(currentQuestionIndex - 1);
      if (currentSession?.timer_mode === 'per_question' && currentSession.per_question_seconds) {
        startPerQuestionTimer(currentSession.per_question_seconds);
      }
    }
  };

  const handleSubmitQuiz = async () => {
    if (!sessionToken || isSubmitting) return;
    
    setIsSubmitting(true);
    if (timerRef.current) clearInterval(timerRef.current);
    if (perQuestionTimerRef.current) clearInterval(perQuestionTimerRef.current);

    try {
      const result = await submitQuiz(sessionToken);
      if (result) {
        router.replace({
          pathname: '/results',
          params: { sessionId: currentSession?.session_id },
        });
      }
    } catch (error: any) {
      Alert.alert('Error', error.message || 'Failed to submit quiz');
      setIsSubmitting(false);
    }
  };

  const handleQuit = () => {
    Alert.alert(
      'Quit Quiz?',
      'Your progress will be lost. Are you sure?',
      [
        { text: 'Continue Quiz', style: 'cancel' },
        {
          text: 'Quit',
          style: 'destructive',
          onPress: () => {
            resetQuiz();
            router.back();
          },
        },
      ]
    );
  };

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  if (isLoading || !currentSession) {
    return (
      <SafeAreaView style={styles.loadingContainer}>
        <Text style={styles.loadingText}>Loading quiz...</Text>
      </SafeAreaView>
    );
  }

  const question = currentSession.questions[currentQuestionIndex];
  const selectedAnswer = answers[question.question_id];
  const answeredCount = Object.keys(answers).length;

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.quitButton} onPress={handleQuit}>
          <Ionicons name="close" size={24} color="#64748B" />
        </TouchableOpacity>
        
        <View style={styles.timerContainer}>
          <Ionicons name="time-outline" size={20} color="#F59E0B" />
          <Text style={styles.timerText}>
            {currentSession.timer_mode === 'per_question'
              ? formatTime(perQuestionTime)
              : formatTime(timeRemaining)}
          </Text>
        </View>

        <View style={styles.progressContainer}>
          <Text style={styles.progressText}>
            {currentQuestionIndex + 1}/{currentSession.total_questions}
          </Text>
        </View>
      </View>

      {/* Progress Bar */}
      <View style={styles.progressBar}>
        <View
          style={[
            styles.progressFill,
            { width: `${((currentQuestionIndex + 1) / currentSession.total_questions) * 100}%` },
          ]}
        />
      </View>

      {/* Question */}
      <ScrollView style={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.questionNumber}>Question {question.question_number}</Text>
        <Text style={styles.questionText}>{question.question_text}</Text>

        {/* Options */}
        <View style={styles.optionsContainer}>
          {Object.entries(question.options).sort().map(([key, value]) => (
            <TouchableOpacity
              key={key}
              style={[
                styles.optionButton,
                selectedAnswer === key && styles.optionButtonSelected,
              ]}
              onPress={() => handleAnswerSelect(key)}
            >
              <View style={[
                styles.optionLetter,
                selectedAnswer === key && styles.optionLetterSelected,
              ]}>
                <Text style={[
                  styles.optionLetterText,
                  selectedAnswer === key && styles.optionLetterTextSelected,
                ]}>
                  {key}
                </Text>
              </View>
              <Text style={[
                styles.optionText,
                selectedAnswer === key && styles.optionTextSelected,
              ]}>
                {value}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </ScrollView>

      {/* Navigation */}
      <View style={styles.navigation}>
        <TouchableOpacity
          style={[styles.navButton, currentQuestionIndex === 0 && styles.navButtonDisabled]}
          onPress={handlePrevQuestion}
          disabled={currentQuestionIndex === 0}
        >
          <Ionicons name="chevron-back" size={24} color={currentQuestionIndex === 0 ? '#CBD5E1' : '#3B82F6'} />
          <Text style={[styles.navButtonText, currentQuestionIndex === 0 && styles.navButtonTextDisabled]}>
            Previous
          </Text>
        </TouchableOpacity>

        <View style={styles.answeredCounter}>
          <Text style={styles.answeredText}>{answeredCount} answered</Text>
        </View>

        {currentQuestionIndex === currentSession.questions.length - 1 ? (
          <TouchableOpacity
            style={[styles.submitButton, isSubmitting && styles.submitButtonDisabled]}
            onPress={handleSubmitQuiz}
            disabled={isSubmitting}
          >
            <Text style={styles.submitButtonText}>
              {isSubmitting ? 'Submitting...' : 'Submit'}
            </Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity style={styles.navButton} onPress={() => handleNextQuestion()}>
            <Text style={styles.navButtonText}>Next</Text>
            <Ionicons name="chevron-forward" size={24} color="#3B82F6" />
          </TouchableOpacity>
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
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
  },
  loadingText: {
    fontSize: 16,
    color: '#64748B',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  quitButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  timerContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF3C7',
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 20,
  },
  timerText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#92400E',
    marginLeft: 6,
  },
  progressContainer: {
    backgroundColor: '#FFFFFF',
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 20,
  },
  progressText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1E293B',
  },
  progressBar: {
    height: 4,
    backgroundColor: '#E2E8F0',
    marginHorizontal: 16,
    borderRadius: 2,
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#3B82F6',
    borderRadius: 2,
  },
  content: {
    flex: 1,
    padding: 20,
  },
  questionNumber: {
    fontSize: 14,
    fontWeight: '600',
    color: '#3B82F6',
    marginBottom: 8,
  },
  questionText: {
    fontSize: 18,
    fontWeight: '500',
    color: '#1E293B',
    lineHeight: 26,
    marginBottom: 24,
  },
  optionsContainer: {
    gap: 12,
  },
  optionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 16,
    borderWidth: 2,
    borderColor: '#E2E8F0',
  },
  optionButtonSelected: {
    borderColor: '#3B82F6',
    backgroundColor: '#EFF6FF',
  },
  optionLetter: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F1F5F9',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  optionLetterSelected: {
    backgroundColor: '#3B82F6',
  },
  optionLetterText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#64748B',
  },
  optionLetterTextSelected: {
    color: '#FFFFFF',
  },
  optionText: {
    flex: 1,
    fontSize: 15,
    color: '#1E293B',
    lineHeight: 22,
  },
  optionTextSelected: {
    color: '#1E293B',
    fontWeight: '500',
  },
  navigation: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 16,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
  navButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  navButtonDisabled: {
    opacity: 0.5,
  },
  navButtonText: {
    fontSize: 16,
    fontWeight: '500',
    color: '#3B82F6',
  },
  navButtonTextDisabled: {
    color: '#CBD5E1',
  },
  answeredCounter: {
    backgroundColor: '#F1F5F9',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 12,
  },
  answeredText: {
    fontSize: 13,
    color: '#64748B',
  },
  submitButton: {
    backgroundColor: '#10B981',
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 8,
  },
  submitButtonDisabled: {
    backgroundColor: '#A7F3D0',
  },
  submitButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
  },
});
