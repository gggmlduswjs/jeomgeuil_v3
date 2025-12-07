#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
lesson_chars.json과 ko_braille.json을 비교하는 스크립트
"""

import json
import os
import sys

# 스크립트가 backend 디렉토리에서 실행되도록 경로 조정
script_dir = os.path.dirname(os.path.abspath(__file__))
os.chdir(script_dir)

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
    - 점 번호 리스트: [4] → [0,0,0,1,0,0]
    - 2차원 배열: [[6], [4]] → 첫 번째 항목만 사용
    """
    if not isinstance(entry, list):
        return [0] * 6
    
    if len(entry) == 0:
        return [0] * 6
    
    # 2차원 배열 형식: [[6], [4]] (쌍자음, 이중모음, 겹받침)
    if len(entry) > 0 and isinstance(entry[0], list):
        return dots_to_bit_array(entry[0])
    
    # 점 번호 리스트 형식: [4] 또는 [1, 2, 6]
    if all(isinstance(x, int) and 1 <= x <= 6 for x in entry):
        return dots_to_bit_array(entry)
    
    # 비트 배열 형식: [0,0,0,1,0,0] (이미 변환된 경우)
    if len(entry) == 6 and all(x in [0, 1] for x in entry):
        return entry
    
    return [0] * 6

# JSON 파일 로드
with open('data/ko_braille.json', 'r', encoding='utf-8') as f:
    ko_braille = json.load(f)

with open('data/lesson_chars.json', 'r', encoding='utf-8') as f:
    lesson_chars = json.load(f)

print('=== lesson_chars.json vs ko_braille.json 비교 ===\n')

mismatches = []
missing_in_ko = []
missing_cell = []

for item in lesson_chars.get('items', []):
    char = item.get('char')
    lesson_cell = item.get('cell')
    
    if not char:
        continue
    
    if not lesson_cell:
        missing_cell.append(char)
        continue
    
    # ko_braille.json에서 찾기 (initial, vowel 섹션 확인)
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
    ko_cell = normalize_ko_braille_entry(ko_entry)
    
    # lesson_chars.json의 cell은 이미 비트 배열 형식
    if ko_cell != lesson_cell:
        mismatches.append({
            'char': char,
            'lesson': lesson_cell,
            'ko_braille': ko_cell,
            'ko_braille_raw': ko_entry
        })

if missing_in_ko:
    print('⚠️  ko_braille.json에 없는 문자:\n')
    for char in missing_in_ko:
        print(f'  {char}')
    print()

if missing_cell:
    print('⚠️  lesson_chars.json에 cell이 없는 항목:\n')
    for char in missing_cell:
        print(f'  {char}')
    print()

if mismatches:
    print('❌ 불일치 항목:\n')
    for m in mismatches:
        print(f'  {m["char"]}:')
        print(f'    lesson_chars.json: {m["lesson"]}')
        print(f'    ko_braille.json:   {m["ko_braille"]} (원본: {m["ko_braille_raw"]})')
        print()
else:
    print('✅ 모든 패턴이 일치합니다!\n')

print(f'총 항목: {len(lesson_chars.get("items", []))}개')
print(f'불일치: {len(mismatches)}개')
print(f'ko_braille.json에 없음: {len(missing_in_ko)}개')
print(f'cell 없음: {len(missing_cell)}개')

