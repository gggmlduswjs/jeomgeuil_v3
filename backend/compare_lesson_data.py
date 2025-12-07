#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
lesson_*.json 파일들의 cells 배열을 ko_braille.json과 비교하는 스크립트
"""

import json
import os
import sys

# 스크립트가 backend 디렉토리에서 실행되도록 경로 조정
script_dir = os.path.dirname(os.path.abspath(__file__))
os.chdir(script_dir)

def dots_to_bit_array(dots):
    """점 번호 리스트를 비트 배열로 변환"""
    if not isinstance(dots, list):
        return [0] * 6
    
    bit_array = [0] * 6
    for dot in dots:
        if 1 <= dot <= 6:
            bit_array[dot - 1] = 1
    return bit_array

def normalize_ko_braille_entry(entry):
    """ko_braille.json 엔트리를 비트 배열로 변환"""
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

def text_to_cells_using_ko_braille(text, ko_braille):
    """텍스트를 ko_braille.json을 사용하여 점자 셀로 변환"""
    cells = []
    for char in text:
        # initial 섹션 확인
        if "initial" in ko_braille and char in ko_braille["initial"]:
            entry = ko_braille["initial"][char]
            if isinstance(entry, list) and len(entry) > 0 and isinstance(entry[0], list):
                # 쌍자음: [[6], [4]]
                for sub_entry in entry:
                    cells.append(normalize_ko_braille_entry(sub_entry))
            else:
                cells.append(normalize_ko_braille_entry(entry))
            continue
        
        # vowel 섹션 확인
        if "vowel" in ko_braille and char in ko_braille["vowel"]:
            entry = ko_braille["vowel"][char]
            if isinstance(entry, list) and len(entry) > 0 and isinstance(entry[0], list):
                # 이중모음: [[1, 2, 3, 6], [1, 2, 3, 5]]
                for sub_entry in entry:
                    cells.append(normalize_ko_braille_entry(sub_entry))
            else:
                cells.append(normalize_ko_braille_entry(entry))
            continue
        
        # 한글 완성형 분해
        if '가' <= char <= '힣':
            base = ord(char) - ord('가')
            initial = base // (21 * 28)
            medial = (base % (21 * 28)) // 28
            final = base % 28
            
            consonants = ['ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ']
            vowels = ['ㅏ', 'ㅐ', 'ㅑ', 'ㅒ', 'ㅓ', 'ㅔ', 'ㅕ', 'ㅖ', 'ㅗ', 'ㅘ', 'ㅙ', 'ㅚ', 'ㅛ', 'ㅜ', 'ㅝ', 'ㅞ', 'ㅟ', 'ㅠ', 'ㅡ', 'ㅢ', 'ㅣ']
            
            # 초성
            if initial < len(consonants):
                initial_char = consonants[initial]
                if "initial" in ko_braille and initial_char in ko_braille["initial"]:
                    entry = ko_braille["initial"][initial_char]
                    if isinstance(entry, list) and len(entry) > 0 and isinstance(entry[0], list):
                        for sub_entry in entry:
                            cells.append(normalize_ko_braille_entry(sub_entry))
                    else:
                        cells.append(normalize_ko_braille_entry(entry))
            
            # 중성
            if medial < len(vowels):
                medial_char = vowels[medial]
                if "vowel" in ko_braille and medial_char in ko_braille["vowel"]:
                    entry = ko_braille["vowel"][medial_char]
                    if isinstance(entry, list) and len(entry) > 0 and isinstance(entry[0], list):
                        for sub_entry in entry:
                            cells.append(normalize_ko_braille_entry(sub_entry))
                    else:
                        cells.append(normalize_ko_braille_entry(entry))
            
            # 종성
            if final > 0 and final < len(consonants):
                final_char = consonants[final]
                if "final" in ko_braille and final_char in ko_braille["final"]:
                    entry = ko_braille["final"][final_char]
                    if isinstance(entry, list) and len(entry) > 0 and isinstance(entry[0], list):
                        for sub_entry in entry:
                            cells.append(normalize_ko_braille_entry(sub_entry))
                    else:
                        cells.append(normalize_ko_braille_entry(entry))
                elif "initial" in ko_braille and final_char in ko_braille["initial"]:
                    entry = ko_braille["initial"][final_char]
                    if isinstance(entry, list) and len(entry) > 0 and isinstance(entry[0], list):
                        for sub_entry in entry:
                            cells.append(normalize_ko_braille_entry(sub_entry))
                    else:
                        cells.append(normalize_ko_braille_entry(entry))
            continue
        
        # 구두점
        if "punctuation" in ko_braille and char in ko_braille["punctuation"]:
            cells.append(normalize_ko_braille_entry(ko_braille["punctuation"][char]))
        else:
            # 알 수 없는 문자는 빈 셀
            cells.append([0] * 6)
    
    return cells

# JSON 파일 로드
with open('data/ko_braille.json', 'r', encoding='utf-8') as f:
    ko_braille = json.load(f)

# lesson_words.json 확인
print('=== lesson_words.json vs ko_braille.json 비교 ===\n')
with open('data/lesson_words.json', 'r', encoding='utf-8') as f:
    lesson_words = json.load(f)

word_mismatches = []
word_missing_cells = []

for item in lesson_words.get('items', []):
    word = item.get('word')
    lesson_cells = item.get('cells')
    
    if not word:
        continue
    
    if not lesson_cells:
        word_missing_cells.append(word)
        continue
    
    # ko_braille.json으로 변환
    expected_cells = text_to_cells_using_ko_braille(word, ko_braille)
    
    # 비교
    if len(lesson_cells) != len(expected_cells):
        word_mismatches.append({
            'word': word,
            'lesson_count': len(lesson_cells),
            'expected_count': len(expected_cells),
            'lesson_cells': lesson_cells,
            'expected_cells': expected_cells
        })
        continue
    
    # 각 셀 비교
    for i, (lesson_cell, expected_cell) in enumerate(zip(lesson_cells, expected_cells)):
        if lesson_cell != expected_cell:
            word_mismatches.append({
                'word': word,
                'cell_index': i,
                'lesson_cell': lesson_cell,
                'expected_cell': expected_cell
            })
            break

if word_missing_cells:
    print('⚠️  cells가 없는 단어:\n')
    for word in word_missing_cells:
        print(f'  {word}')
    print()

if word_mismatches:
    print('❌ 불일치 항목:\n')
    for m in word_mismatches[:10]:  # 최대 10개만 표시
        if 'cell_index' in m:
            print(f'  {m["word"]} (셀 {m["cell_index"]}):')
            print(f'    lesson: {m["lesson_cell"]}')
            print(f'    expected: {m["expected_cell"]}')
        else:
            print(f'  {m["word"]}:')
            print(f'    lesson 셀 개수: {m["lesson_count"]}')
            print(f'    expected 셀 개수: {m["expected_count"]}')
        print()
    if len(word_mismatches) > 10:
        print(f'  ... 외 {len(word_mismatches) - 10}개 더 있음\n')
else:
    print('✅ 모든 패턴이 일치합니다!\n')

print(f'총 단어: {len(lesson_words.get("items", []))}개')
print(f'불일치: {len(word_mismatches)}개')
print(f'cells 없음: {len(word_missing_cells)}개\n')

# lesson_sentences.json 확인
print('=== lesson_sentences.json vs ko_braille.json 비교 ===\n')
with open('data/lesson_sentences.json', 'r', encoding='utf-8') as f:
    lesson_sentences = json.load(f)

sentence_mismatches = []
sentence_missing_cells = []

for item in lesson_sentences.get('items', []):
    sentence = item.get('sentence')
    lesson_cells = item.get('cells')
    
    if not sentence:
        continue
    
    if not lesson_cells:
        sentence_missing_cells.append(sentence)
        continue
    
    # ko_braille.json으로 변환
    expected_cells = text_to_cells_using_ko_braille(sentence, ko_braille)
    
    # 비교
    if len(lesson_cells) != len(expected_cells):
        sentence_mismatches.append({
            'sentence': sentence,
            'lesson_count': len(lesson_cells),
            'expected_count': len(expected_cells)
        })
        continue
    
    # 각 셀 비교
    for i, (lesson_cell, expected_cell) in enumerate(zip(lesson_cells, expected_cells)):
        if lesson_cell != expected_cell:
            sentence_mismatches.append({
                'sentence': sentence,
                'cell_index': i,
                'lesson_cell': lesson_cell,
                'expected_cell': expected_cell
            })
            break

if sentence_missing_cells:
    print('⚠️  cells가 없는 문장:\n')
    for sentence in sentence_missing_cells:
        print(f'  {sentence}')
    print()

if sentence_mismatches:
    print('❌ 불일치 항목:\n')
    for m in sentence_mismatches[:10]:  # 최대 10개만 표시
        if 'cell_index' in m:
            print(f'  {m["sentence"]} (셀 {m["cell_index"]}):')
            print(f'    lesson: {m["lesson_cell"]}')
            print(f'    expected: {m["expected_cell"]}')
        else:
            print(f'  {m["sentence"]}:')
            print(f'    lesson 셀 개수: {m["lesson_count"]}')
            print(f'    expected 셀 개수: {m["expected_count"]}')
        print()
    if len(sentence_mismatches) > 10:
        print(f'  ... 외 {len(sentence_mismatches) - 10}개 더 있음\n')
else:
    print('✅ 모든 패턴이 일치합니다!\n')

print(f'총 문장: {len(lesson_sentences.get("items", []))}개')
print(f'불일치: {len(sentence_mismatches)}개')
print(f'cells 없음: {len(sentence_missing_cells)}개')

