import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { Platform } from 'react-native';

// Get API URL - handle web platform specially
const getApiUrl = () => {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    return window.location.origin;
  }
  return Constants.expoConfig?.extra?.backendUrl || process.env.EXPO_PUBLIC_BACKEND_URL || '';
};

const API_URL = getApiUrl();

interface Question {
  question_id: string;
  question_number: number;
  question_text: string;
  options: { [key: string]: string };
}

interface QuestionBank {
  bank_id: string;
  name: string;
  specialty: string;
  description?: string;
  question_count: number;
  created_by: string;
  created_at: string;
}

interface QuizSession {
  session_id: string;
  questions: Question[];
  timer_mode: string;
  time_limit: number;
  per_question_seconds?: number;
  total_questions: number;
}

interface QuizResult {
  question_id: string;
  question_text: string;
  options: { [key: string]: string };
  user_answer: string | null;
  correct_answer: string;
  is_correct: boolean;
  explanation: string;
}

interface QuizState {
  questionBanks: QuestionBank[];
  currentSession: QuizSession | null;
  currentQuestionIndex: number;
  answers: { [key: string]: string };
  timeRemaining: number;
  isQuizActive: boolean;
  results: QuizResult[] | null;
  score: number | null;
  isOffline: boolean;
  offlineBanks: QuestionBank[];
  fetchQuestionBanks: (token: string) => Promise<void>;
  fetchAllBanks: (token: string) => Promise<void>;
  startQuiz: (bankId: string, settings: any, token: string) => Promise<void>;
  submitAnswer: (questionId: string, answer: string, token: string) => Promise<void>;
  submitQuiz: (token: string) => Promise<any>;
  setCurrentQuestion: (index: number) => void;
  setTimeRemaining: (time: number) => void;
  resetQuiz: () => void;
  saveOfflineBank: (bank: QuestionBank) => Promise<void>;
  loadOfflineBanks: () => Promise<void>;
  setOfflineMode: (offline: boolean) => void;
}

export const useQuizStore = create<QuizState>((set, get) => ({
  questionBanks: [],
  currentSession: null,
  currentQuestionIndex: 0,
  answers: {},
  timeRemaining: 0,
  isQuizActive: false,
  results: null,
  score: null,
  isOffline: false,
  offlineBanks: [],

  fetchQuestionBanks: async (token: string) => {
    try {
      const response = await fetch(`${API_URL}/api/question-banks`, {
        headers: { 'Authorization': `Bearer ${token}` },
      });
      if (response.ok) {
        const banks = await response.json();
        set({ questionBanks: banks });
      }
    } catch (error) {
      console.error('Error fetching banks:', error);
    }
  },

  fetchAllBanks: async (token: string) => {
    try {
      const response = await fetch(`${API_URL}/api/question-banks/all`, {
        headers: { 'Authorization': `Bearer ${token}` },
      });
      if (response.ok) {
        const banks = await response.json();
        set({ questionBanks: banks });
      }
    } catch (error) {
      console.error('Error fetching all banks:', error);
    }
  },

  startQuiz: async (bankId: string, settings: any, token: string) => {
    try {
      const response = await fetch(`${API_URL}/api/quiz/start?bank_id=${bankId}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify(settings),
      });

      if (!response.ok) {
        throw new Error('Failed to start quiz');
      }

      const session = await response.json();
      set({
        currentSession: session,
        currentQuestionIndex: 0,
        answers: {},
        timeRemaining: session.time_limit,
        isQuizActive: true,
        results: null,
        score: null,
      });
    } catch (error) {
      console.error('Error starting quiz:', error);
      throw error;
    }
  },

  submitAnswer: async (questionId: string, answer: string, token: string) => {
    const { currentSession, answers, isOffline } = get();
    
    // Update local state immediately
    set({ answers: { ...answers, [questionId]: answer } });

    // If online, sync to server
    if (!isOffline && currentSession) {
      try {
        await fetch(`${API_URL}/api/quiz/${currentSession.session_id}/answer`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`,
          },
          body: JSON.stringify({ question_id: questionId, selected_answer: answer }),
        });
      } catch (error) {
        console.error('Error syncing answer:', error);
      }
    }
  },

  submitQuiz: async (token: string) => {
    const { currentSession } = get();
    if (!currentSession) return null;

    try {
      const response = await fetch(`${API_URL}/api/quiz/${currentSession.session_id}/submit`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` },
      });

      if (!response.ok) {
        throw new Error('Failed to submit quiz');
      }

      const result = await response.json();
      set({
        isQuizActive: false,
        results: result.results,
        score: result.score,
      });
      return result;
    } catch (error) {
      console.error('Error submitting quiz:', error);
      throw error;
    }
  },

  setCurrentQuestion: (index: number) => {
    set({ currentQuestionIndex: index });
  },

  setTimeRemaining: (time: number) => {
    set({ timeRemaining: time });
  },

  resetQuiz: () => {
    set({
      currentSession: null,
      currentQuestionIndex: 0,
      answers: {},
      timeRemaining: 0,
      isQuizActive: false,
      results: null,
      score: null,
    });
  },

  saveOfflineBank: async (bank: QuestionBank) => {
    try {
      const existing = await AsyncStorage.getItem('offline_banks');
      const banks = existing ? JSON.parse(existing) : [];
      const updated = banks.filter((b: QuestionBank) => b.bank_id !== bank.bank_id);
      updated.push(bank);
      await AsyncStorage.setItem('offline_banks', JSON.stringify(updated));
      set({ offlineBanks: updated });
    } catch (error) {
      console.error('Error saving offline bank:', error);
    }
  },

  loadOfflineBanks: async () => {
    try {
      const data = await AsyncStorage.getItem('offline_banks');
      if (data) {
        set({ offlineBanks: JSON.parse(data) });
      }
    } catch (error) {
      console.error('Error loading offline banks:', error);
    }
  },

  setOfflineMode: (offline: boolean) => {
    set({ isOffline: offline });
  },
}));
