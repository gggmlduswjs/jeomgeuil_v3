# Django 서버 재시작 가이드

## ⚠️ ngrok 주소가 바뀌었을 때

Django의 `ALLOWED_HOSTS = ['*']` 설정이 이미 되어 있지만,
**Django 서버를 재시작해야** 새로운 ngrok 주소가 허용됩니다.

## 🔄 재시작 방법

### 방법 1: 수동 재시작
```powershell
# 1. 현재 Django 서버 종료 (Ctrl+C)

# 2. 다시 실행
cd backend
python manage.py runserver
```

### 방법 2: 자동 재시작 스크립트
```powershell
cd backend
.\restart.ps1
```

## ✅ 확인

재시작 후 ngrok URL로 접속하면 정상 작동합니다!

## 📝 참고

- `ALLOWED_HOSTS = ['*']`는 개발 환경에서만 사용
- 프로덕션에서는 특정 도메인만 허용해야 함
- 현재 설정은 개발 환경용이므로 안전함

