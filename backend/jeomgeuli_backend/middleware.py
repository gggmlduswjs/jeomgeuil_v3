from django.http import JsonResponse
from django.utils.deprecation import MiddlewareMixin

class ApiNotFoundJson(MiddlewareMixin):
    def process_response(self, request, response):
        if request.path.startswith("/api/") and response.status_code == 404:
            return JsonResponse({"error": "Not Found", "path": request.path}, status=404)
        return response

class NgrokSkipWarningMiddleware(MiddlewareMixin):
    """ngrok 경고 페이지 우회를 위한 헤더 추가"""
    def process_response(self, request, response):
        # 모든 응답에 ngrok 경고 페이지 우회 헤더 추가
        response['ngrok-skip-browser-warning'] = '69420'
        return response