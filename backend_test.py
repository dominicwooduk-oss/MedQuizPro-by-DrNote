#!/usr/bin/env python3

import requests
import json
import sys
import os

# Test configuration
BACKEND_URL = "https://exam-prep-mobile-1.preview.emergentagent.com/api"
BANK_ID = "45e4646a-3668-46de-849e-54b6b997c964"  # Pre-uploaded question bank

def print_separator(title):
    print(f"\n{'='*60}")
    print(f" {title}")
    print(f"{'='*60}")

def print_test(test_name):
    print(f"\n🧪 Testing: {test_name}")

def print_success(message):
    print(f"✅ {message}")

def print_error(message):
    print(f"❌ {message}")

def print_info(message):
    print(f"ℹ️  {message}")

class MCQTestClient:
    def __init__(self):
        self.base_url = BACKEND_URL
        self.session_token = None
        self.user_id = None
        self.headers = {"Content-Type": "application/json"}
        
    def set_auth_token(self, token):
        self.session_token = token
        self.headers["Authorization"] = f"Bearer {token}"

    def test_health_check(self):
        """Test health endpoint"""
        print_test("Health Check")
        
        try:
            response = requests.get(f"{self.base_url}/health")
            if response.status_code == 200:
                data = response.json()
                if data.get("status") == "healthy":
                    print_success("Health check passed")
                    return True
                else:
                    print_error(f"Health check failed: {data}")
                    return False
            else:
                print_error(f"Health check failed: {response.status_code}")
                return False
        except Exception as e:
            print_error(f"Health check error: {str(e)}")
            return False

    def test_user_registration(self):
        """Test user registration"""
        print_test("User Registration")
        
        user_data = {
            "email": "mcqtester@example.com",
            "password": "TestPass123!",
            "name": "MCQ Tester"
        }
        
        try:
            response = requests.post(f"{self.base_url}/auth/register", json=user_data)
            if response.status_code == 200:
                data = response.json()
                if data.get("session_token") and data.get("user_id"):
                    self.session_token = data["session_token"]
                    self.user_id = data["user_id"]
                    self.set_auth_token(self.session_token)
                    print_success(f"User registered successfully: {data['email']}")
                    print_info(f"User ID: {self.user_id}")
                    return True
                else:
                    print_error(f"Registration missing token or user_id: {data}")
                    return False
            else:
                print_error(f"Registration failed: {response.status_code} - {response.text}")
                return False
        except Exception as e:
            print_error(f"Registration error: {str(e)}")
            return False

    def test_user_login(self):
        """Test user login"""
        print_test("User Login")
        
        login_data = {
            "email": "mcqtester@example.com", 
            "password": "TestPass123!"
        }
        
        try:
            response = requests.post(f"{self.base_url}/auth/login", json=login_data)
            if response.status_code == 200:
                data = response.json()
                if data.get("session_token"):
                    self.session_token = data["session_token"]
                    self.user_id = data["user_id"]
                    self.set_auth_token(self.session_token)
                    print_success(f"Login successful: {data['email']}")
                    return True
                else:
                    print_error(f"Login missing session token: {data}")
                    return False
            else:
                print_error(f"Login failed: {response.status_code} - {response.text}")
                return False
        except Exception as e:
            print_error(f"Login error: {str(e)}")
            return False

    def test_get_current_user(self):
        """Test getting current user info"""
        print_test("Get Current User")
        
        if not self.session_token:
            print_error("No session token available")
            return False
            
        try:
            response = requests.get(f"{self.base_url}/auth/me", headers=self.headers)
            if response.status_code == 200:
                data = response.json()
                if data.get("user_id") == self.user_id:
                    print_success(f"User info retrieved: {data['name']}")
                    return True
                else:
                    print_error(f"User ID mismatch: {data}")
                    return False
            else:
                print_error(f"Get current user failed: {response.status_code} - {response.text}")
                return False
        except Exception as e:
            print_error(f"Get current user error: {str(e)}")
            return False

    def test_question_banks_list(self):
        """Test getting question banks list"""
        print_test("Get Question Banks (User)")
        
        if not self.session_token:
            print_error("No session token available")
            return False
            
        try:
            response = requests.get(f"{self.base_url}/question-banks", headers=self.headers)
            if response.status_code == 200:
                data = response.json()
                print_success(f"Retrieved {len(data)} user question banks")
                return True
            else:
                print_error(f"Get question banks failed: {response.status_code} - {response.text}")
                return False
        except Exception as e:
            print_error(f"Get question banks error: {str(e)}")
            return False

    def test_all_question_banks_list(self):
        """Test getting all question banks"""
        print_test("Get All Question Banks (Community)")
        
        if not self.session_token:
            print_error("No session token available")
            return False
            
        try:
            response = requests.get(f"{self.base_url}/question-banks/all", headers=self.headers)
            if response.status_code == 200:
                data = response.json()
                print_success(f"Retrieved {len(data)} community question banks")
                # Check if the expected bank exists
                expected_bank = next((bank for bank in data if bank.get("bank_id") == BANK_ID), None)
                if expected_bank:
                    print_info(f"Found expected bank: {expected_bank['name']}")
                else:
                    print_error(f"Expected bank {BANK_ID} not found")
                    return False
                return True
            else:
                print_error(f"Get all question banks failed: {response.status_code} - {response.text}")
                return False
        except Exception as e:
            print_error(f"Get all question banks error: {str(e)}")
            return False

    def test_quiz_start(self):
        """Test starting a quiz"""
        print_test("Start Quiz")
        
        if not self.session_token:
            print_error("No session token available")
            return False
            
        quiz_settings = {
            "timer_mode": "overall",
            "overall_time_minutes": 30,
            "question_count": 5
        }
        
        try:
            response = requests.post(
                f"{self.base_url}/quiz/start?bank_id={BANK_ID}", 
                json=quiz_settings,
                headers=self.headers
            )
            if response.status_code == 200:
                data = response.json()
                session_id = data.get("session_id")
                if session_id and data.get("questions"):
                    print_success(f"Quiz started successfully: {session_id}")
                    print_info(f"Questions: {len(data['questions'])}")
                    self.quiz_session_id = session_id
                    self.quiz_questions = data["questions"]
                    return True
                else:
                    print_error(f"Quiz start missing session_id or questions: {data}")
                    return False
            else:
                print_error(f"Start quiz failed: {response.status_code} - {response.text}")
                return False
        except Exception as e:
            print_error(f"Start quiz error: {str(e)}")
            return False

    def test_quiz_answer(self):
        """Test submitting quiz answers"""
        print_test("Submit Quiz Answers")
        
        if not hasattr(self, 'quiz_session_id') or not hasattr(self, 'quiz_questions'):
            print_error("No active quiz session")
            return False
            
        try:
            success_count = 0
            for i, question in enumerate(self.quiz_questions[:3]):  # Answer first 3 questions
                answer_data = {
                    "question_id": question["question_id"],
                    "selected_answer": "A"  # Always select A for testing
                }
                
                response = requests.post(
                    f"{self.base_url}/quiz/{self.quiz_session_id}/answer",
                    json=answer_data,
                    headers=self.headers
                )
                
                if response.status_code == 200:
                    success_count += 1
                else:
                    print_error(f"Answer {i+1} failed: {response.status_code}")
            
            if success_count == 3:
                print_success(f"Successfully submitted {success_count} answers")
                return True
            else:
                print_error(f"Only {success_count}/3 answers submitted successfully")
                return False
                
        except Exception as e:
            print_error(f"Submit answers error: {str(e)}")
            return False

    def test_quiz_submit(self):
        """Test submitting quiz and getting results"""
        print_test("Submit Quiz & Get Results")
        
        if not hasattr(self, 'quiz_session_id'):
            print_error("No active quiz session")
            return False
            
        try:
            response = requests.post(
                f"{self.base_url}/quiz/{self.quiz_session_id}/submit",
                headers=self.headers
            )
            
            if response.status_code == 200:
                data = response.json()
                if "score" in data and "results" in data:
                    print_success(f"Quiz submitted successfully")
                    print_info(f"Score: {data['score']}/{data['total_questions']} ({data.get('percentage', 0)}%)")
                    return True
                else:
                    print_error(f"Quiz submit missing score or results: {data}")
                    return False
            else:
                print_error(f"Submit quiz failed: {response.status_code} - {response.text}")
                return False
        except Exception as e:
            print_error(f"Submit quiz error: {str(e)}")
            return False

    def test_quiz_history(self):
        """Test getting quiz history"""
        print_test("Get Quiz History")
        
        if not self.session_token:
            print_error("No session token available")
            return False
            
        try:
            response = requests.get(f"{self.base_url}/quiz/history", headers=self.headers)
            if response.status_code == 200:
                data = response.json()
                print_success(f"Retrieved {len(data)} quiz history entries")
                return True
            else:
                print_error(f"Get quiz history failed: {response.status_code} - {response.text}")
                return False
        except Exception as e:
            print_error(f"Get quiz history error: {str(e)}")
            return False

    def test_leaderboard(self):
        """Test getting leaderboard"""
        print_test("Get Leaderboard")
        
        if not self.session_token:
            print_error("No session token available")
            return False
            
        try:
            response = requests.get(f"{self.base_url}/leaderboard", headers=self.headers)
            if response.status_code == 200:
                data = response.json()
                print_success(f"Retrieved {len(data)} leaderboard entries")
                return True
            else:
                print_error(f"Get leaderboard failed: {response.status_code} - {response.text}")
                return False
        except Exception as e:
            print_error(f"Get leaderboard error: {str(e)}")
            return False

    def test_leaderboard_specialties(self):
        """Test getting leaderboard specialties"""
        print_test("Get Leaderboard Specialties")
        
        if not self.session_token:
            print_error("No session token available")
            return False
            
        try:
            response = requests.get(f"{self.base_url}/leaderboard/specialties", headers=self.headers)
            if response.status_code == 200:
                data = response.json()
                print_success(f"Retrieved {len(data)} specialties")
                return True
            else:
                print_error(f"Get specialties failed: {response.status_code} - {response.text}")
                return False
        except Exception as e:
            print_error(f"Get specialties error: {str(e)}")
            return False

    def test_forum_create_post(self):
        """Test creating a forum post"""
        print_test("Create Forum Post")
        
        if not self.session_token:
            print_error("No session token available")
            return False
            
        post_data = {
            "title": "Test Discussion Post",
            "content": "This is a test post for forum functionality testing.",
            "specialty": "General"
        }
        
        try:
            response = requests.post(
                f"{self.base_url}/forum/posts",
                json=post_data,
                headers=self.headers
            )
            if response.status_code == 200:
                data = response.json()
                if data.get("post_id"):
                    print_success(f"Forum post created: {data['title']}")
                    self.test_post_id = data["post_id"]
                    return True
                else:
                    print_error(f"Forum post missing post_id: {data}")
                    return False
            else:
                print_error(f"Create forum post failed: {response.status_code} - {response.text}")
                return False
        except Exception as e:
            print_error(f"Create forum post error: {str(e)}")
            return False

    def test_forum_get_posts(self):
        """Test getting forum posts"""
        print_test("Get Forum Posts")
        
        if not self.session_token:
            print_error("No session token available")
            return False
            
        try:
            response = requests.get(f"{self.base_url}/forum/posts", headers=self.headers)
            if response.status_code == 200:
                data = response.json()
                print_success(f"Retrieved {len(data)} forum posts")
                return True
            else:
                print_error(f"Get forum posts failed: {response.status_code} - {response.text}")
                return False
        except Exception as e:
            print_error(f"Get forum posts error: {str(e)}")
            return False

    def test_forum_create_comment(self):
        """Test creating a forum comment"""
        print_test("Create Forum Comment")
        
        if not self.session_token or not hasattr(self, 'test_post_id'):
            print_error("No session token or test post available")
            return False
            
        comment_data = {
            "content": "This is a test comment on the forum post."
        }
        
        try:
            response = requests.post(
                f"{self.base_url}/forum/posts/{self.test_post_id}/comments",
                json=comment_data,
                headers=self.headers
            )
            if response.status_code == 200:
                data = response.json()
                if data.get("comment_id"):
                    print_success(f"Comment created: {data['content'][:50]}...")
                    return True
                else:
                    print_error(f"Comment missing comment_id: {data}")
                    return False
            else:
                print_error(f"Create comment failed: {response.status_code} - {response.text}")
                return False
        except Exception as e:
            print_error(f"Create comment error: {str(e)}")
            return False

    def test_user_stats(self):
        """Test getting user statistics"""
        print_test("Get User Statistics")
        
        if not self.session_token:
            print_error("No session token available")
            return False
            
        try:
            response = requests.get(f"{self.base_url}/stats", headers=self.headers)
            if response.status_code == 200:
                data = response.json()
                print_success("User stats retrieved successfully")
                print_info(f"Total quizzes: {data.get('total_quizzes', 0)}")
                print_info(f"Total questions: {data.get('total_questions', 0)}")
                return True
            else:
                print_error(f"Get user stats failed: {response.status_code} - {response.text}")
                return False
        except Exception as e:
            print_error(f"Get user stats error: {str(e)}")
            return False

def main():
    print_separator("MCQ Question Bank Backend API Testing")
    print_info(f"Testing backend at: {BACKEND_URL}")
    print_info(f"Using pre-uploaded bank ID: {BANK_ID}")
    
    client = MCQTestClient()
    
    # Track test results
    results = []
    
    # Run all tests
    tests = [
        ("Health Check", client.test_health_check),
        ("User Registration", client.test_user_registration),
        ("User Login", client.test_user_login),
        ("Get Current User", client.test_get_current_user),
        ("Get Question Banks", client.test_question_banks_list),
        ("Get All Question Banks", client.test_all_question_banks_list),
        ("Start Quiz", client.test_quiz_start),
        ("Submit Quiz Answers", client.test_quiz_answer),
        ("Submit Quiz & Get Results", client.test_quiz_submit),
        ("Get Quiz History", client.test_quiz_history),
        ("Get Leaderboard", client.test_leaderboard),
        ("Get Leaderboard Specialties", client.test_leaderboard_specialties),
        ("Create Forum Post", client.test_forum_create_post),
        ("Get Forum Posts", client.test_forum_get_posts),
        ("Create Forum Comment", client.test_forum_create_comment),
        ("Get User Statistics", client.test_user_stats),
    ]
    
    for test_name, test_func in tests:
        result = test_func()
        results.append((test_name, result))
    
    # Print summary
    print_separator("TEST SUMMARY")
    passed = sum(1 for _, result in results if result)
    total = len(results)
    
    print(f"Total Tests: {total}")
    print(f"Passed: {passed}")
    print(f"Failed: {total - passed}")
    
    print("\nDetailed Results:")
    for test_name, result in results:
        status = "✅ PASS" if result else "❌ FAIL"
        print(f"  {status}: {test_name}")
    
    if passed == total:
        print_success(f"All {total} tests passed!")
        return 0
    else:
        print_error(f"{total - passed} tests failed out of {total}")
        return 1

if __name__ == "__main__":
    sys.exit(main())