# apps/chat/views.py
import os, json, time, requests, tempfile
from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt
from django.core.files.uploadedfile import InMemoryUploadedFile

# --- 레이트리밋(그대로) ---
_LAST = {}
def _ok_rate(ip: str, interval=1.0):
    now = time.time()
    last = _LAST.get(ip, 0)
    if now - last < interval:
        return False
    _LAST[ip] = now
    return True

def _get_openai_client():
    # 안전장치: .env 파일 자동 탐색 및 로드
    from dotenv import load_dotenv, find_dotenv
    load_dotenv(find_dotenv(), override=True, encoding="utf-8")
    
    try:
        from openai import OpenAI
    except Exception as e:
        raise RuntimeError(f"OpenAI SDK(v1+) 필요: {e}")
    
    key = os.getenv("OPENAI_API_KEY")
    
    # 확인 코드 추가 (로깅)
    import logging
    logging.warning("OPENAI_API_KEY prefix: %s", (key[:10] if key else "NONE"))
    
    if not key:
        raise RuntimeError("OPENAI_API_KEY 미설정")
    return OpenAI(api_key=key)

# --- 헬스 체크들 ---
def health(_request):
    return JsonResponse({"ok": True})

def llm_health(_request):
    # LLM 연결상태 간단 점검(키 유무만 확인)
    has_key = bool(os.getenv("OPENAI_API_KEY"))
    return JsonResponse({"ok": has_key, "provider": "openai", "model": "gpt-4o-mini"})

@csrf_exempt
def news_summary(request):
    try:
        if request.method == "POST":
            try:
                body = json.loads(request.body.decode("utf-8"))
                q = (body.get("q") or body.get("query") or "").strip()
            except Exception:
                q = ""
        else:
            # GET 요청에서 쿼리 파라미터 받기
            q = request.GET.get("q", "").strip()
            if not q:
                q = request.GET.get("query", "").strip()
        
        if not q:
            return JsonResponse({"ok": True, "items": [], "q": ""})
        
        # OpenAI를 사용한 뉴스 요약
        try:
            client = _get_openai_client()
            prompt = f"'{q}'에 대한 최신 뉴스를 5개 항목으로 요약해주세요. 각 항목은 제목과 간단한 설명을 포함해주세요."
            
            resp = client.chat.completions.create(
                model="gpt-4o-mini",
                messages=[{"role": "user", "content": prompt}]
            )
            
            answer = resp.choices[0].message.content
            # 간단한 파싱 (실제로는 더 정교한 파싱이 필요할 수 있음)
            items = [{"title": line.strip(), "summary": ""} for line in answer.split('\n') if line.strip()]
            
            return JsonResponse({"ok": True, "items": items, "q": q, "answer": answer})
        except Exception as e:
            return JsonResponse({"ok": False, "error": str(e), "items": [], "q": q})
            
    except Exception as e:
        return JsonResponse({"ok": False, "error": str(e), "items": []})

# --- 실제 챗 엔드포인트 ---
@csrf_exempt
def chat_ask(request):
    if request.method != "POST":
        return JsonResponse({"error": "method_not_allowed"}, status=405)

    ip = request.META.get("REMOTE_ADDR", "unknown")
    if not _ok_rate(ip):
        return JsonResponse({"error":"too_many_requests","detail":"잠시 후 다시 시도해주세요."}, status=429)

    try:
        body = json.loads(request.body.decode("utf-8"))
        user_query = (body.get("query") or body.get("q") or "").strip()
        if not user_query:
            return JsonResponse({"error":"bad_request","detail":"query or q is required"}, status=400)

        try:
            client = _get_openai_client()
        except Exception as cfg_err:
            # 개발 환경에서는 API 키 없이도 목업 응답 제공
            return JsonResponse({
                "answer": f"'{user_query}'에 대한 답변입니다. (개발 모드 - OpenAI API 키가 설정되지 않음)\n\n• 첫 번째 핵심 내용\n• 두 번째 핵심 내용\n• 세 번째 핵심 내용",
                "keywords": ["개발", "모드", "테스트"]
            })

        # 불릿 요약 + 키워드 추출을 위한 프롬프트 수정
        enhanced_prompt = f"""다음 질문에 대해 불릿 포인트 형태로 답변해주세요: {user_query}

답변 형식:
• 첫 번째 핵심 내용
• 두 번째 핵심 내용  
• 세 번째 핵심 내용

답변 후에 핵심 키워드 3개를 추출해서 "키워드: 키워드1, 키워드2, 키워드3" 형태로 끝에 추가해주세요."""

        resp = client.chat.completions.create(
            model="gpt-4o-mini",   # 필요시 gpt-4o 등으로 변경
            messages=[{"role": "user", "content": enhanced_prompt}]
        )
        answer = resp.choices[0].message.content
        
        # 키워드 추출
        keywords = []
        if "키워드:" in answer:
            try:
                keyword_part = answer.split("키워드:")[-1].strip()
                keywords = [kw.strip() for kw in keyword_part.split(",") if kw.strip()]
                # 답변에서 키워드 부분 제거
                answer = answer.split("키워드:")[0].strip()
            except:
                pass
        
        return JsonResponse({
            "answer": answer,
            "keywords": keywords[:3]  # 최대 3개 키워드
        })

    except Exception as e:
        return JsonResponse({"error":"chat_ask_failed","detail":str(e)}, status=500)


@csrf_exempt
def chat_detail(request):
    """자세한 설명 모드"""
    if request.method != "POST":
        return JsonResponse({"error": "method_not_allowed"}, status=405)

    ip = request.META.get("REMOTE_ADDR", "unknown")
    if not _ok_rate(ip):
        return JsonResponse({"error":"too_many_requests","detail":"잠시 후 다시 시도해주세요."}, status=429)

    try:
        body = json.loads(request.body.decode("utf-8"))
        topic = (body.get("topic") or "").strip()
        if not topic:
            return JsonResponse({"error":"bad_request","detail":"topic is required"}, status=400)

        try:
            client = _get_openai_client()
        except Exception as cfg_err:
            return JsonResponse({"error":"config_error","detail":str(cfg_err)}, status=503)

        # 자세한 설명을 위한 프롬프트
        detail_prompt = f""""{topic}"에 대해 자세하고 구체적으로 설명해주세요. 

다음 내용을 포함해주세요:
- 기본 개념과 정의
- 주요 특징과 원리
- 실제 활용 사례나 예시
- 관련된 중요 정보

답변 후에 핵심 키워드 3개를 추출해서 "키워드: 키워드1, 키워드2, 키워드3" 형태로 끝에 추가해주세요."""

        resp = client.chat.completions.create(
            model="gpt-4o-mini",
            messages=[{"role": "user", "content": detail_prompt}]
        )
        answer = resp.choices[0].message.content
        
        # 키워드 추출
        keywords = []
        if "키워드:" in answer:
            try:
                keyword_part = answer.split("키워드:")[-1].strip()
                keywords = [kw.strip() for kw in keyword_part.split(",") if kw.strip()]
                answer = answer.split("키워드:")[0].strip()
            except:
                pass
        
        return JsonResponse({
            "answer": answer,
            "keywords": keywords[:3],
            "mode": "detail"
        })

    except Exception as e:
        return JsonResponse({"error":"chat_detail_failed","detail":str(e)}, status=500)


# --- 네이버 뉴스 API 프록시 ---
@csrf_exempt
def naver_news(request):
    """
    네이버 뉴스 API 프록시
    GET /api/news?q=검색어&display=10&start=1&sort=sim
    """
    if request.method != "GET":
        return JsonResponse({"error": "method_not_allowed"}, status=405)
    
    try:
        # .env 강제 로드
        from dotenv import load_dotenv, find_dotenv
        load_dotenv(find_dotenv(), override=True, encoding="utf-8")
        
        # 네이버 API 키 확인
        client_id = os.getenv("NAVER_CLIENT_ID")
        client_secret = os.getenv("NAVER_CLIENT_SECRET")
        
        if not client_id or not client_secret:
            return JsonResponse({
                "error": "naver_api_keys_not_set",
                "detail": "NAVER_CLIENT_ID 또는 NAVER_CLIENT_SECRET이 설정되지 않았습니다."
            }, status=503)
        
        # 쿼리 파라미터 추출
        query = request.GET.get('q', '').strip()
        if not query:
            return JsonResponse({"error": "query_required", "detail": "검색어(q)가 필요합니다."}, status=400)
        
        display = request.GET.get('display', '10')
        start = request.GET.get('start', '1')
        sort = request.GET.get('sort', 'sim')  # sim: 정확도순, date: 날짜순
        
        # 네이버 뉴스 API 호출
        naver_url = "https://openapi.naver.com/v1/search/news.json"
        headers = {
            'X-Naver-Client-Id': client_id,
            'X-Naver-Client-Secret': client_secret
        }
        params = {
            'query': query,
            'display': display,
            'start': start,
            'sort': sort
        }
        
        # 네이버 API 호출
        response = requests.get(naver_url, headers=headers, params=params, timeout=10)
        
        if response.status_code == 200:
            # 네이버 API 응답을 그대로 반환
            return JsonResponse(response.json(), safe=False)
        else:
            return JsonResponse({
                "error": "naver_api_error",
                "detail": f"네이버 API 오류: {response.status_code}",
                "naver_response": response.text
            }, status=response.status_code)
            
    except requests.exceptions.Timeout:
        return JsonResponse({
            "error": "timeout",
            "detail": "네이버 API 호출 시간 초과"
        }, status=504)
    except requests.exceptions.RequestException as e:
        return JsonResponse({
            "error": "network_error",
            "detail": f"네트워크 오류: {str(e)}"
        }, status=502)
    except Exception as e:
        return JsonResponse({
            "error": "internal_error",
            "detail": f"내부 오류: {str(e)}"
        }, status=500)


# --- 정보탐색 모드: GPT + 네이버 뉴스 통합 ---
@csrf_exempt
def explore(request):
    """
    정보탐색 모드: GPT 답변 + 네이버 뉴스 검색 결과 통합
    GET /api/explore?q=검색어
    """
    if request.method != "GET":
        return JsonResponse({"error": "method_not_allowed"}, status=405)
    
    try:
        # .env 강제 로드
        from dotenv import load_dotenv, find_dotenv
        load_dotenv(find_dotenv(), override=True, encoding="utf-8")
        
        # API 키 확인
        openai_key = os.getenv("OPENAI_API_KEY")
        naver_client_id = os.getenv("NAVER_CLIENT_ID")
        naver_client_secret = os.getenv("NAVER_CLIENT_SECRET")
        
        if not openai_key:
            return JsonResponse({
                "error": "openai_key_not_set",
                "detail": "OPENAI_API_KEY가 설정되지 않았습니다."
            }, status=503)
        
        if not naver_client_id or not naver_client_secret:
            return JsonResponse({
                "error": "naver_keys_not_set",
                "detail": "NAVER_CLIENT_ID 또는 NAVER_CLIENT_SECRET이 설정되지 않았습니다."
            }, status=503)
        
        # 쿼리 파라미터 추출
        query = request.GET.get('q', '오늘 뉴스').strip()
        if not query:
            return JsonResponse({"error": "query_required", "detail": "검색어(q)가 필요합니다."}, status=400)
        
        # 1) OpenAI GPT 호출
        try:
            from openai import OpenAI
            client = OpenAI(api_key=openai_key)
            
            gpt_response = client.chat.completions.create(
                model="gpt-4o-mini",
                messages=[{"role": "user", "content": f"'{query}'에 대해 간결하고 정확하게 설명해주세요."}]
            )
            gpt_answer = gpt_response.choices[0].message.content
        except Exception as e:
            gpt_answer = f"GPT 답변 생성 중 오류가 발생했습니다: {str(e)}"
        
        # 2) 네이버 뉴스 API 호출
        try:
            naver_url = "https://openapi.naver.com/v1/search/news.json"
            headers = {
                'X-Naver-Client-Id': naver_client_id,
                'X-Naver-Client-Secret': naver_client_secret
            }
            params = {
                'query': query,
                'display': 5,
                'sort': 'sim'
            }
            
            news_response = requests.get(naver_url, headers=headers, params=params, timeout=10)
            
            if news_response.status_code == 200:
                news_data = news_response.json()
                news_items = news_data.get("items", [])
            else:
                news_items = []
                
        except Exception as e:
            news_items = []
            print(f"네이버 뉴스 API 오류: {e}")
        
        # 3) 결과 통합 반환
        return JsonResponse({
            "answer": gpt_answer,
            "news": news_items,
            "query": query,
            "timestamp": time.time()
        })
        
    except Exception as e:
        return JsonResponse({
            "error": "explore_failed",
            "detail": f"정보탐색 중 오류가 발생했습니다: {str(e)}"
        }, status=500)

@csrf_exempt
def whisper_transcribe(request):
    """
    OpenAI Whisper API를 사용한 Speech-to-Text 변환
    multipart/form-data로 오디오 파일을 받아서 텍스트로 변환
    """
    if request.method != "POST":
        return JsonResponse({
            "error": "method_not_allowed",
            "detail": "POST 메서드만 지원합니다."
        }, status=405)
    
    try:
        # 오디오 파일 확인
        if "audio" not in request.FILES:
            return JsonResponse({
                "error": "missing_audio",
                "detail": "오디오 파일이 필요합니다. 'audio' 필드에 파일을 첨부해주세요."
            }, status=400)
        
        audio_file = request.FILES["audio"]
        
        # 파일 크기 제한 (25MB - Whisper API 제한)
        max_size = 25 * 1024 * 1024  # 25MB
        if audio_file.size > max_size:
            return JsonResponse({
                "error": "file_too_large",
                "detail": f"파일 크기가 너무 큽니다. 최대 {max_size / 1024 / 1024}MB까지 지원합니다."
            }, status=400)
        
        # OpenAI 클라이언트 가져오기
        try:
            client = _get_openai_client()
        except Exception as e:
            return JsonResponse({
                "error": "openai_client_error",
                "detail": f"OpenAI 클라이언트 초기화 실패: {str(e)}"
            }, status=500)
        
        # 언어 설정 (선택사항)
        language = request.POST.get("language", "ko")  # 기본값: 한국어
        
        # 임시 파일로 저장하여 Whisper API에 전송
        with tempfile.NamedTemporaryFile(delete=False, suffix=".webm") as temp_file:
            # 오디오 파일을 임시 파일에 저장
            for chunk in audio_file.chunks():
                temp_file.write(chunk)
            temp_file_path = temp_file.name
        
        try:
            # Whisper API 호출
            with open(temp_file_path, "rb") as audio:
                transcript = client.audio.transcriptions.create(
                    model="whisper-1",
                    file=audio,
                    language=language if language != "auto" else None,
                    response_format="verbose_json"  # 상세 정보 포함
                )
            
            # 결과 반환
            return JsonResponse({
                "ok": True,
                "text": transcript.text,
                "language": getattr(transcript, "language", language),
                "duration": getattr(transcript, "duration", None),
            })
        
        finally:
            # 임시 파일 삭제
            try:
                os.unlink(temp_file_path)
            except Exception:
                pass  # 삭제 실패해도 무시
    
    except Exception as e:
        import traceback
        error_detail = str(e)
        traceback_str = traceback.format_exc()
        
        # OpenAI API 에러 처리
        if "Invalid file format" in error_detail or "Unsupported audio format" in error_detail:
            return JsonResponse({
                "error": "invalid_audio_format",
                "detail": "지원하지 않는 오디오 형식입니다. webm, mp3, wav, m4a 형식을 사용해주세요."
            }, status=400)
        
        if "Rate limit" in error_detail or "rate_limit" in error_detail.lower():
            return JsonResponse({
                "error": "rate_limit",
                "detail": "API 요청 한도에 도달했습니다. 잠시 후 다시 시도해주세요."
            }, status=429)
        
        # 기타 에러
        return JsonResponse({
            "error": "transcription_failed",
            "detail": f"음성 변환 중 오류가 발생했습니다: {error_detail}"
        }, status=500)
