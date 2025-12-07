"""
lesson_chars.json의 cell 데이터를 ko_braille.json과 비교하여 수정
"""
import json
from pathlib import Path

DATA_DIR = Path(__file__).parent / "data"

# ko_braille.json 로드
with open(DATA_DIR / "ko_braille.json", "r", encoding="utf-8") as f:
    ko_braille = json.load(f)

# lesson_chars.json 로드
with open(DATA_DIR / "lesson_chars.json", "r", encoding="utf-8") as f:
    lesson_chars = json.load(f)

# 점 번호 배열을 비트 배열로 변환
def dots_to_bits(dots):
    """점 번호 배열 [1,2,4] -> 비트 배열 [1,1,0,1,0,0]"""
    bits = [0, 0, 0, 0, 0, 0]
    for dot in dots:
        if 1 <= dot <= 6:
            bits[dot - 1] = 1
    return bits

print("=== 자음/모음 매핑 비교 ===\n")

# lesson_chars.json의 각 항목 확인 및 업데이트
updated_count = 0
for item in lesson_chars["items"]:
    char = item.get("char", "")
    if not char:
        continue
    
    expected_bits = None
    dots = None
    
    # 초성에서 찾기
    if char in ko_braille.get("initial", {}):
        dots = ko_braille["initial"][char]
        if isinstance(dots, list) and len(dots) > 0:
            if isinstance(dots[0], list):
                # 쌍자음: 첫 번째 패턴만 사용 (자음 모드에서는 단일 셀만 표시)
                expected_bits = dots_to_bits(dots[0])
            else:
                expected_bits = dots_to_bits(dots)
    
    # 모음에서 찾기
    elif char in ko_braille.get("vowel", {}):
        dots = ko_braille["vowel"][char]
        if isinstance(dots, list) and len(dots) > 0:
            if isinstance(dots[0], list):
                # 복합 모음: 첫 번째 패턴만 사용 (자음 모드에서는 단일 셀만 표시)
                expected_bits = dots_to_bits(dots[0])
            else:
                expected_bits = dots_to_bits(dots)
    
    if expected_bits is not None:
        current_cell = item.get("cell", [])
        if current_cell != expected_bits:
            item["cell"] = expected_bits
            updated_count += 1
            print(f"✗ {char} ({item.get('name', '')}):")
            print(f"    현재: {current_cell}")
            print(f"    예상: {expected_bits} (점 번호: {dots})")
            print()
        else:
            print(f"✓ {char} ({item.get('name', '')}): {current_cell} (점 번호: {dots})")

# 업데이트된 lesson_chars.json 저장
if updated_count > 0:
    with open(DATA_DIR / "lesson_chars.json", "w", encoding="utf-8") as f:
        json.dump(lesson_chars, f, ensure_ascii=False, indent=4)
    print(f"\n총 {updated_count}개 항목이 업데이트되었습니다.")
else:
    print(f"\n모든 항목이 이미 올바른 매핑을 가지고 있습니다.")

