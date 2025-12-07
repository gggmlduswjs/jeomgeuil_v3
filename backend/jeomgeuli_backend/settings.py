import os
from pathlib import Path
from dotenv import load_dotenv

# Base directory
BASE_DIR = Path(__file__).resolve().parent.parent

# React 빌드 디렉토리
FRONTEND_DIR = BASE_DIR.parent / "frontend"

# Load environment variables - 두 경로 모두 시도
# jeomgeuli_backend/.env 에 있는 경우
load_dotenv(BASE_DIR / ".env", encoding="utf-8")
# backend/.env 에 있는 경우
load_dotenv(BASE_DIR.parent / ".env", encoding="utf-8")

# 환경변수 로딩 완료

SECRET_KEY = os.getenv("DJANGO_SECRET_KEY", "django-insecure-your-secret-key-here")
DEBUG = True

# Allowed hosts (환경변수에서 로드)
# 개발 환경에서는 모든 호스트 허용 (ngrok 포함)
if DEBUG:
    # 개발 환경: 모든 호스트 허용 (ngrok 자동 허용)
    ALLOWED_HOSTS = ['*']
    # ngrok 도메인 명시적 허용 (추가 보안)
    import re
    def is_ngrok_host(host):
        """ngrok 도메인 패턴 확인"""
        ngrok_patterns = [
            r'.*\.ngrok-free\.app$',
            r'.*\.ngrok\.io$',
            r'.*\.ngrok\.app$',
        ]
        return any(re.match(pattern, host) for pattern in ngrok_patterns)
else:
    # 프로덕션 환경: 환경변수에서 로드
    ALLOWED_HOSTS = os.getenv("DJANGO_ALLOWED_HOSTS", "localhost,127.0.0.1").split(",")

APPEND_SLASH = True
DEFAULT_CHARSET = "utf-8"

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "rest_framework",
    "corsheaders",
    "apps.app",
    "apps.api",
    "apps.braille",
    "apps.chat",
    "apps.learn",
    "apps.learning",
    "apps.newsfeed",
    "apps.search",
]

MIDDLEWARE = [
    # [CRITICAL] CorsMiddleware MUST be at the top to handle CORS headers
    "corsheaders.middleware.CorsMiddleware",
    "django.middleware.security.SecurityMiddleware",
    "jeomgeuli_backend.middleware.NgrokSkipWarningMiddleware",  # ngrok 경고 페이지 우회
    "jeomgeuli_backend.middleware.ApiNotFoundJson",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "jeomgeuli_backend.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [FRONTEND_DIR / "dist"],  # React build 파일 경로
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.debug",
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

WSGI_APPLICATION = "jeomgeuli_backend.wsgi.application"

DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.sqlite3",
        "NAME": BASE_DIR / "db.sqlite3",
    }
}

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

LANGUAGE_CODE = "ko-kr"
TIME_ZONE = "Asia/Seoul"
USE_I18N = True
USE_TZ = True

# Static files
STATIC_URL = "/assets/"
STATIC_ROOT = BASE_DIR / "staticfiles"
STATICFILES_DIRS = [
    FRONTEND_DIR / "dist",      # React dist 폴더 (index.html 포함)
    FRONTEND_DIR / "dist/assets",  # React assets 폴더 (CSS/JS)
]

# 기본 정적 파일 스토리지 (개발용)
STORAGES = {
    "default": {
        "BACKEND": "django.core.files.storage.FileSystemStorage",
    },
    "staticfiles": {
        "BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage",
    },
}

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# CORS - 개발 환경 설정 (모든 Origin 허용)
CORS_ALLOW_ALL_ORIGINS = True
CORS_ALLOW_CREDENTIALS = True

# CSRF - ngrok 도메인 신뢰 설정 (POST 요청 시 필요)
# 개발 환경: 모든 ngrok 도메인 허용을 위해 동적으로 처리
# Django는 와일드카드를 지원하지 않으므로, 개발 환경에서는 모든 HTTPS 허용
if DEBUG:
    # 기본 로컬 도메인
    CSRF_TRUSTED_ORIGINS = [
        'http://localhost:8000',
        'http://127.0.0.1:8000',
        'http://localhost:5173',
        'http://localhost:4173',
        'http://127.0.0.1:5173',
        'http://127.0.0.1:4173',
    ]
    # ngrok 도메인은 동적으로 추가 (환경 변수나 런타임에 추가 가능)
    # 실제로는 CORS_ALLOW_ALL_ORIGINS = True로 CORS 문제는 해결됨
    # CSRF는 API 요청 시 필요하지만, REST API는 보통 CSRF 제외
else:
    CSRF_TRUSTED_ORIGINS = os.getenv("CSRF_TRUSTED_ORIGINS", "").split(",") if os.getenv("CSRF_TRUSTED_ORIGINS") else []
# CORS 헤더 명시적 설정 (ngrok 호환성)
CORS_ALLOW_HEADERS = [
    'accept',
    'accept-encoding',
    'authorization',
    'content-type',
    'dnt',
    'origin',
    'user-agent',
    'x-csrftoken',
    'x-requested-with',
]
CORS_ALLOWED_ORIGINS = [
    "http://localhost:8000",
    "http://127.0.0.1:8000",
    "http://localhost:3000",
    "http://localhost:5173",
    "http://localhost:4173",
    "http://localhost:4174",
    "http://127.0.0.1:5173",
    "http://127.0.0.1:4173",
    "http://127.0.0.1:4174",
] + ([os.getenv("API_BASE_URL", "").replace("/api", "")] if os.getenv("API_BASE_URL") else [])
CORS_ALLOWED_ORIGIN_REGEXES = [
    r"^https://.*\.ngrok-free\.app$",
    r"^https://.*\.ngrok\.io$",
    r"^http://localhost:\d+$",  # localhost 모든 포트 허용
    r"^http://127\.0\.0\.1:\d+$",  # 127.0.0.1 모든 포트 허용
    r"^http://192\.168\.\d+\.\d+:\d+$",  # 로컬 네트워크 IP 허용
]

REST_FRAMEWORK = {
    "DEFAULT_PARSER_CLASSES": [
        "rest_framework.parsers.JSONParser",
        "rest_framework.parsers.FormParser",
        "rest_framework.parsers.MultiPartParser",
    ],
    "DEFAULT_RENDERER_CLASSES": [
        "rest_framework.renderers.JSONRenderer",
    ],
}

if "CACHES" not in globals():
    CACHES = {
        "default": {
            "BACKEND": "django.core.cache.backends.locmem.LocMemCache",
            "LOCATION": "jeomgeuli-cache",
        }
    }