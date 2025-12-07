"""
메인 프로젝트 뷰 - 루트 레벨 엔드포인트만 포함
실제 기능은 각 앱에서 처리
"""
from django.http import JsonResponse, HttpResponse


def root_health(request):
    """루트 헬스 체크"""
    response = JsonResponse({"ok": True, "message": "Server is running"})
    # ngrok 경고 페이지 우회 헤더 추가
    response['ngrok-skip-browser-warning'] = '69420'
    return response
