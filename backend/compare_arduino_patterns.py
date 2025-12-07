#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
아두이노 패턴과 ko_braille.json 패턴을 비교하는 스크립트
"""

import json
import os

# 스크립트가 backend 디렉토리에서 실행되도록 경로 조정
script_dir = os.path.dirname(os.path.abspath(__file__))
os.chdir(script_dir)

# 아두이노 singleCharPatterns (braille_3cell.ino에서 추출)
ARDUINO_PATTERNS = {
    # 기본 자음
    "ㄱ": 0x01,  # [1,0,0,0,0,0]
    "ㄴ": 0x05,  # [1,0,1,0,0,0]
    "ㄷ": 0x13,  # [1,1,0,0,1,0]
    "ㄹ": 0x09,  # [1,0,0,1,0,0]
    "ㅁ": 0x0D,  # [1,0,1,1,0,0]
    "ㅂ": 0x0B,  # [1,1,0,1,0,0]
    "ㅅ": 0x0A,  # [0,1,0,1,0,0]
    "ㅇ": 0x0C,  # [0,0,1,1,0,0]
    "ㅈ": 0x11,  # [1,0,0,0,1,0]
    "ㅊ": 0x19,  # [1,0,0,1,1,0]
    "ㅋ": 0x15,  # [1,0,1,0,1,0]
    "ㅌ": 0x13,  # [1,1,0,0,1,0] (ㄷ과 동일)
    "ㅍ": 0x1D,  # [1,0,1,1,1,0]
    "ㅎ": 0x12,  # [0,1,0,0,1,0]
    
    # 된소리
    "ㄲ": 0x03,  # [1,1,0,0,0,0]
    "ㄸ": 0x33,  # [1,1,0,0,1,1]
    "ㅃ": 0x2B,  # [1,1,0,1,0,1]
    "ㅆ": 0x1E,  # [0,1,1,1,1,0]
    "ㅉ": 0x31,  # [1,0,0,0,1,1]
    
    # 기본 모음
    "ㅏ": 0x04,  # [0,0,1,0,0,0]
    "ㅑ": 0x14,  # [0,0,1,0,1,0]
    "ㅓ": 0x02,  # [0,1,0,0,0,0]
    "ㅕ": 0x12,  # [0,1,0,0,1,0]
    "ㅗ": 0x0C,  # [0,0,1,1,0,0]
    "ㅛ": 0x1C,  # [0,0,1,1,1,0]
    "ㅜ": 0x06,  # [0,1,1,0,0,0]
    "ㅠ": 0x16,  # [0,1,1,0,1,0]
    "ㅡ": 0x0A,  # [0,1,0,1,0,0]
    "ㅣ": 0x08,  # [0,0,0,1,0,0]
    
    # 복합 모음
    "ㅐ": 0x24,  # [0,0,1,0,0,1]
    "ㅔ": 0x22,  # [0,1,0,0,0,1]
    "ㅒ": 0x34,  # [0,0,1,0,1,1]
    "ㅖ": 0x32,  # [0,1,0,0,1,1]
    "ㅘ": 0x2C,  # [0,0,1,1,0,1]
    "ㅙ": 0x2C,  # [0,0,1,1,0,1]
    "ㅚ": 0x2C,  # [0,0,1,1,0,1]
    "ㅝ": 0x26,  # [0,1,1,0,0,1]
    "ㅞ": 0x26,  # [0,1,1,0,0,1]
    "ㅟ": 0x26,  # [0,1,1,0,0,1]
    "ㅢ": 0x2A,  # [0,1,0,1,0,1]
}

def arduino_pattern_to_bit_array(pattern_hex):
    """
    아두이노 패턴(hex)을 비트 배열로 변환 (LSB first)
    예: 0x01 → [1,0,0,0,0,0]
    """
    bit_array = [0] * 6
    for i in range(6):
        if pattern_hex & (1 << i):
            bit_array[i] = 1
    return bit_array

def dots_to_bit_array(dots):
    """
    점 번호 리스트를 비트 배열로 변환
    예: [4] → [0,0,0,1,0,0] (dot 4 = position 3)
    """
    if not isinstance(dots, list):
        return [0] * 6
    
    bit_array = [0] * 6
    for dot in dots:
        if 1 <= dot <= 6:
            bit_array[dot - 1] = 1
    return bit_array

def normalize_ko_braille_entry(entry):
    """
    ko_braille.json 엔트리를 비트 배열로 변환
    """
    if not isinstance(entry, list):
        return [0] * 6
    
    if len(entry) == 0:
        return [0] * 6
    
    # 2차원 배열 형식: [[6], [4]]
    if len(entry) > 0 and isinstance(entry[0], list):
        return dots_to_bit_array(entry[0])
    
    # 점 번호 리스트 형식: [4] 또는 [1, 2, 6]
    if all(isinstance(x, int) and 1 <= x <= 6 for x in entry):
        return dots_to_bit_array(entry)
    
    # 비트 배열 형식: [0,0,0,1,0,0]
    if len(entry) == 6 and all(x in [0, 1] for x in entry):
        return entry
    
    return [0] * 6

# JSON 파일 로드
with open('data/ko_braille.json', 'r', encoding='utf-8') as f:
    ko_braille = json.load(f)

print('=== 아두이노 패턴 vs ko_braille.json 비교 ===\n')

mismatches = []
missing_in_ko = []
missing_in_arduino = []

for char, arduino_pattern in ARDUINO_PATTERNS.items():
    # 아두이노 패턴을 비트 배열로 변환
    arduino_bits = arduino_pattern_to_bit_array(arduino_pattern)
    
    # ko_braille.json에서 찾기
    ko_entry = None
    if "initial" in ko_braille and char in ko_braille["initial"]:
        ko_entry = ko_braille["initial"][char]
    elif "vowel" in ko_braille and char in ko_braille["vowel"]:
        ko_entry = ko_braille["vowel"][char]
    elif char in ko_braille:
        ko_entry = ko_braille[char]
    
    if ko_entry is None:
        missing_in_ko.append(char)
        continue
    
    # ko_braille.json 엔트리를 비트 배열로 변환
    ko_bits = normalize_ko_braille_entry(ko_entry)
    
    # 비교 (아두이노는 LSB first, ko_braille은 dot 1-6)
    if arduino_bits != ko_bits:
        mismatches.append({
            'char': char,
            'arduino_hex': f'0x{arduino_pattern:02X}',
            'arduino_bits': arduino_bits,
            'ko_bits': ko_bits,
            'ko_raw': ko_entry
        })

# ko_braille.json에 있지만 아두이노에 없는 문자 확인
all_ko_chars = set()
if "initial" in ko_braille:
    all_ko_chars.update(ko_braille["initial"].keys())
if "vowel" in ko_braille:
    all_ko_chars.update(ko_braille["vowel"].keys())

for char in all_ko_chars:
    if char not in ARDUINO_PATTERNS:
        missing_in_arduino.append(char)

if missing_in_ko:
    print('⚠️  ko_braille.json에 없는 문자 (아두이노에만 있음):\n')
    for char in missing_in_ko:
        print(f'  {char} (아두이노: 0x{ARDUINO_PATTERNS[char]:02X})')
    print()

if missing_in_arduino:
    print('⚠️  아두이노에 없는 문자 (ko_braille.json에만 있음):\n')
    for char in missing_in_arduino:
        print(f'  {char}')
    print()

if mismatches:
    print('❌ 불일치 항목:\n')
    for m in mismatches:
        print(f'  {m["char"]}:')
        print(f'    아두이노: 0x{int(m["arduino_hex"], 16):02X} = {m["arduino_bits"]}')
        print(f'    ko_braille: {m["ko_bits"]} (원본: {m["ko_raw"]})')
        print()
else:
    print('✅ 모든 패턴이 일치합니다!\n')

print(f'총 비교 항목: {len(ARDUINO_PATTERNS)}개')
print(f'불일치: {len(mismatches)}개')
print(f'ko_braille.json에 없음: {len(missing_in_ko)}개')
print(f'아두이노에 없음: {len(missing_in_arduino)}개')

