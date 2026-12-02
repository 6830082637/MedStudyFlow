(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.MedStudyFlowQuizGenText = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function normalizeNewlines(value) {
    return String(value == null ? '' : value).replace(/\r\n?/g, '\n');
  }

  function escapedAt(source, index) {
    let count = 0;
    for (let cursor = index - 1; cursor >= 0 && source[cursor] === '\\'; cursor -= 1) count += 1;
    return count % 2 === 1;
  }

  function delimiterPositions(source, delimiter) {
    if (!delimiter) return [];
    const positions = [];
    const stack = [];
    let quote = false;
    let mathMode = '';

    for (let index = 0; index < source.length; index += 1) {
      if (mathMode === 'display-dollar') {
        if (source.startsWith('$$', index) && !escapedAt(source, index)) {
          mathMode = '';
          index += 1;
        }
        continue;
      }
      if (mathMode === 'inline-dollar') {
        if (source[index] === '$' && !escapedAt(source, index)) mathMode = '';
        continue;
      }
      if (mathMode === 'paren') {
        if (source.startsWith('\\)', index)) {
          mathMode = '';
          index += 1;
        }
        continue;
      }
      if (mathMode === 'bracket') {
        if (source.startsWith('\\]', index)) {
          mathMode = '';
          index += 1;
        }
        continue;
      }

      if (source.startsWith('\\(', index)) {
        mathMode = 'paren';
        index += 1;
        continue;
      }
      if (source.startsWith('\\[', index)) {
        mathMode = 'bracket';
        index += 1;
        continue;
      }
      if (source.startsWith('$$', index) && !escapedAt(source, index)) {
        mathMode = 'display-dollar';
        index += 1;
        continue;
      }
      if (source[index] === '$' && !escapedAt(source, index)) {
        mathMode = 'inline-dollar';
        continue;
      }

      const character = source[index];
      if (character === '\\' && quote) {
        index += 1;
        continue;
      }
      if (character === '"' && !escapedAt(source, index)) {
        quote = !quote;
        continue;
      }
      if (quote) continue;

      if (character === '(' || character === '[' || character === '{') {
        stack.push(character);
        continue;
      }
      if (character === ')' || character === ']' || character === '}') {
        const expected = character === ')' ? '(' : character === ']' ? '[' : '{';
        if (stack[stack.length - 1] === expected) stack.pop();
        continue;
      }
      if (!stack.length && source.startsWith(delimiter, index)) {
        positions.push(index);
        index += delimiter.length - 1;
      }
    }
    return positions;
  }

  function findExplicitDelimiter(line, delimiter) {
    const positions = delimiterPositions(line, delimiter);
    return positions.length ? positions[0] : -1;
  }

  function findAutoDelimiter(line) {
    const candidates = [
      { value: '\t', exact: true },
      { value: ' | ', exact: true },
      { value: ' - ', exact: true },
      { value: ', ', exact: true },
      { value: '|', single: true },
      { value: ',', exact: true },
      { value: '  ', whitespace: true }
    ];
    for (const candidate of candidates) {
      if (candidate.whitespace) {
        const match = line.match(/ {2,}/);
        if (match) {
          const index = line.indexOf(match[0]);
          if (delimiterPositions(line, match[0]).includes(index)) return { delimiter: match[0], index };
        }
        continue;
      }
      const positions = delimiterPositions(line, candidate.value);
      if (!positions.length) continue;
      if (candidate.single && positions.length !== 1) continue;
      return { delimiter: candidate.value, index: positions[0] };
    }
    return null;
  }

  function unwrapQuotedCell(value) {
    const text = String(value == null ? '' : value).trim();
    if (text.length >= 2 && text[0] === '"' && text[text.length - 1] === '"') {
      return text.slice(1, -1).replace(/""/g, '"').trim();
    }
    return text;
  }

  function appendLines(target, value) {
    target.push(String(value == null ? '' : value).replace(/^[\t ]+/, '').replace(/[\t ]+$/, ''));
  }

  function parseStructuredFlashcards(source) {
    const hasQuestion = /^\s*(?:QUESTION|TERM)\s*:/im.test(source);
    const hasAnswer = /^\s*(?:ANSWER|DEFINITION|EXPLANATION)\s*:/im.test(source);
    if (!hasQuestion || !hasAnswer) return null;

    const normalized = source.replace(/^\s*\[FLASHCARD\]\s*$/gim, '\n\n---\n\n');
    const blocks = normalized.split(/^\s*---\s*$/gm).filter((block) => block.trim());
    const cards = [];
    let skipped = 0;

    blocks.forEach((block) => {
      let questionLines = [];
      let answerLines = [];
      let field = '';

      function flush() {
        const term = questionLines.join('\n').trim();
        const definition = answerLines.join('\n').trim();
        if (term && definition) cards.push({ id: '', term, definition });
        else skipped += 1;
      }

      block.split('\n').forEach((rawLine) => {
        const line = rawLine.trim();
        if (!line) {
          if (field === 'question') questionLines.push('');
          else if (field === 'answer') answerLines.push('');
          return;
        }
        const header = line.match(/^(QUESTION|TERM|ANSWER|DEFINITION|EXPLANATION)\s*:\s*(.*)$/i);
        if (!header) {
          if (field === 'question') appendLines(questionLines, rawLine);
          else if (field === 'answer') appendLines(answerLines, rawLine);
          return;
        }
        const key = header[1].toUpperCase();
        if (key === 'QUESTION' || key === 'TERM') {
          if (questionLines.join('').trim() && answerLines.join('').trim()) flush();
          questionLines = [];
          answerLines = [];
          field = 'question';
          appendLines(questionLines, header[2]);
        } else {
          field = 'answer';
          appendLines(answerLines, header[2]);
        }
      });

      if (questionLines.join('').trim() || answerLines.join('').trim()) flush();
    });

    return { cards, skipped, rows: source.split('\n').length };
  }

  function parseStudySetImport(rawText, delimiterMode) {
    const source = normalizeNewlines(rawText);
    const structured = parseStructuredFlashcards(source);
    if (structured) return structured;

    const lines = source.split('\n');
    const cards = [];
    let skipped = 0;
    let current = null;
    let autoDelimiter = null;
    let pendingBlankLines = 0;

    function pushCurrent() {
      if (!current) return;
      if (current.term && current.definition) cards.push(current);
      else skipped += 1;
      current = null;
    }

    lines.forEach((rawLine) => {
      if (!rawLine.trim()) {
        if (current) pendingBlankLines += 1;
        return;
      }

      let splitAt = -1;
      let delimiter = '';
      if (delimiterMode === 'tab') delimiter = '\t';
      else if (delimiterMode === 'comma') delimiter = ',';
      else if (delimiterMode === 'pipe') delimiter = '|';
      else if (delimiterMode === 'dash') delimiter = ' - ';
      else if (autoDelimiter) delimiter = autoDelimiter;

      if (delimiter) splitAt = findExplicitDelimiter(rawLine, delimiter);
      else {
        const detected = findAutoDelimiter(rawLine);
        if (detected) {
          delimiter = detected.delimiter;
          splitAt = detected.index;
          autoDelimiter = delimiter;
        }
      }

      if (splitAt > 0) {
        pushCurrent();
        const term = unwrapQuotedCell(rawLine.slice(0, splitAt));
        const definition = unwrapQuotedCell(rawLine.slice(splitAt + delimiter.length));
        if (!term || !definition) {
          skipped += 1;
        } else {
          current = { id: '', term, definition };
        }
      } else if (current) {
        current.definition += '\n'.repeat(pendingBlankLines + 1) +
          rawLine.replace(/^[\t ]+/, '').replace(/[\t ]+$/, '');
      } else {
        skipped += 1;
      }
      pendingBlankLines = 0;
    });

    pushCurrent();
    return { cards, skipped, rows: lines.filter((line) => line.trim()).length };
  }

  function splitAcceptedAnswers(value) {
    const positions = delimiterPositions(value, ';');
    if (!positions.length) return [value.trim()].filter(Boolean);
    const answers = [];
    let start = 0;
    positions.forEach((position) => {
      const part = value.slice(start, position).trim();
      if (part) answers.push(part);
      start = position + 1;
    });
    const last = value.slice(start).trim();
    if (last) answers.push(last);
    return answers;
  }

  function parseExamImport(rawText) {
    const source = normalizeNewlines(rawText);
    const marker = /^\s*\[(MCQ|TRUE_FALSE|MATCHING|SHORT_ANSWER)\]\s*$/gim;
    const starts = [];
    let match;
    while ((match = marker.exec(source)) !== null) {
      starts.push({ index: match.index, end: marker.lastIndex, type: match[1].toUpperCase() });
    }
    if (!starts.length) {
      throw new Error('ไม่พบแท็กประเภทข้อสอบ กรุณาใช้ [MCQ], [TRUE_FALSE], [MATCHING] หรือ [SHORT_ANSWER]');
    }

    const questions = [];
    const errors = [];
    starts.forEach((start, sectionIndex) => {
      const end = sectionIndex + 1 < starts.length ? starts[sectionIndex + 1].index : source.length;
      const item = {
        type: start.type, question: '', options: [], answer: -1, explanation: '',
        answerText: '', acceptedAnswers: [], left: [], right: [], pairs: {}
      };
      const questionLines = [];
      const explanationLines = [];
      const answerLines = [];
      const acceptedLines = [];
      const optionLines = new Map();
      let currentField = null;
      let currentOptionIndex = -1;
      let listMode = '';
      let answerMode = false;

      function appendContinuation(value) {
        if (!currentField) return false;
        if (currentField === 'question') appendLines(questionLines, value);
        else if (currentField === 'explanation') appendLines(explanationLines, value);
        else if (currentField === 'answer') appendLines(answerLines, value);
        else if (currentField === 'accepted') appendLines(acceptedLines, value);
        else if (currentField === 'option') appendLines(optionLines.get(currentOptionIndex), value);
        else if (currentField === 'left-item') {
          const target = item.left[item.left.length - 1];
          if (target) target.text += '\n' + String(value).replace(/^[\t ]+/, '').replace(/[\t ]+$/, '');
        } else if (currentField === 'right-item') {
          const target = item.right[item.right.length - 1];
          if (target) target.text += '\n' + String(value).replace(/^[\t ]+/, '').replace(/[\t ]+$/, '');
        }
        return true;
      }

      function setField(field, value) {
        currentField = field;
        if (field === 'question') appendLines(questionLines, value);
        else if (field === 'explanation') appendLines(explanationLines, value);
        else if (field === 'answer') appendLines(answerLines, value);
        else if (field === 'accepted') appendLines(acceptedLines, value);
      }

      const sectionLines = source.slice(start.end, end).split('\n');
      sectionLines.forEach((rawLine) => {
        const line = rawLine.trim();
        if (line === '---') {
          currentField = null;
          return;
        }
        if (!line) {
          if (currentField) appendContinuation('');
          return;
        }

        if (/^LEFT\s*:\s*$/i.test(line) && item.type === 'MATCHING') {
          listMode = 'left';
          currentField = null;
          answerMode = false;
          return;
        }
        if (/^RIGHT\s*:\s*$/i.test(line) && item.type === 'MATCHING') {
          listMode = 'right';
          currentField = null;
          answerMode = false;
          return;
        }
        if (/^ANSWER\s*:\s*$/i.test(line) && item.type === 'MATCHING') {
          answerMode = true;
          currentField = null;
          listMode = '';
          return;
        }

        const pairMatch = line.match(/^(L\d+)\s*=\s*(R\d+)$/i);
        if (answerMode && pairMatch) {
          item.pairs[pairMatch[1].toUpperCase()] = pairMatch[2].toUpperCase();
          currentField = null;
          return;
        }

        const common = line.match(/^(QUESTION|ANSWER|EXPLANATION|ACCEPTED_ANSWERS)\s*:\s*(.*)$/i);
        if (common) {
          const key = common[1].toUpperCase();
          const value = common[2];
          if (key === 'QUESTION') {
            setField('question', value);
            listMode = '';
            answerMode = false;
          } else if (key === 'EXPLANATION') {
            setField('explanation', value);
            listMode = '';
            answerMode = false;
          } else if (key === 'ACCEPTED_ANSWERS') {
            setField('accepted', value);
            listMode = '';
            answerMode = false;
          } else if (key === 'ANSWER') {
            setField('answer', value);
            answerMode = false;
            listMode = '';
          }
          return;
        }

        if (item.type === 'MCQ') {
          const letterOption = line.match(/^([A-E])\s*:\s*(.*)$/i);
          const numberOption = line.match(/^([1-5])\s*:\s*(.*)$/);
          const option = letterOption || numberOption;
          if (option) {
            const key = option[1].toUpperCase();
            currentOptionIndex = /^[A-E]$/.test(key) ? key.charCodeAt(0) - 65 : Number(key) - 1;
            if (!optionLines.has(currentOptionIndex)) optionLines.set(currentOptionIndex, []);
            else item.duplicateOptionLabels = true;
            appendLines(optionLines.get(currentOptionIndex), option[2]);
            currentField = 'option';
            answerMode = false;
            return;
          }
        }

        if (item.type === 'MATCHING') {
          const matchingItem = line.match(/^(L\d+|R\d+)\s*:\s*(.*)$/i);
          if (matchingItem) {
            const key = matchingItem[1].toUpperCase();
            const entry = { id: key, text: matchingItem[2] };
            if (key[0] === 'L') {
              item.left.push(entry);
              listMode = 'left';
              currentField = 'left-item';
            } else {
              item.right.push(entry);
              listMode = 'right';
              currentField = 'right-item';
            }
            answerMode = false;
            return;
          }
        }

        const cleaned = rawLine.replace(/^[\t ]+/, '').replace(/[\t ]+$/, '');
        if (!appendContinuation(cleaned) && item.type === 'MATCHING' && listMode === 'left' && item.left.length) {
          item.left[item.left.length - 1].text += '\n' + cleaned;
        } else if (!currentField && item.type === 'MATCHING' && listMode === 'right' && item.right.length) {
          item.right[item.right.length - 1].text += '\n' + cleaned;
        }
      });

      item.question = questionLines.join('\n').trim();
      item.explanation = explanationLines.join('\n').trim();
      item.answerText = answerLines.join('\n').trim();
      if (optionLines.size) {
        item.options = Array.from(optionLines.keys()).sort((a, b) => a - b)
          .map((index) => optionLines.get(index).join('\n').trim());
      }

      const rawAnswer = item.answerText.trim();
      if (item.type === 'MCQ') {
        if (/^[A-E]$/i.test(rawAnswer)) item.answer = rawAnswer.toUpperCase().charCodeAt(0) - 65;
        else if (/^[1-5]$/.test(rawAnswer)) item.answer = Number(rawAnswer) - 1;
        else item.answer = -1;
      } else if (item.type === 'TRUE_FALSE') {
        const normalized = rawAnswer.toUpperCase();
        if (['TRUE', 'T', '1', 'ถูก', 'จริง'].includes(normalized)) item.answer = 1;
        else if (['FALSE', 'F', '0', 'ผิด', 'เท็จ'].includes(normalized)) item.answer = 0;
        else item.answer = -1;
      } else if (item.type === 'SHORT_ANSWER') {
        item.acceptedAnswers = splitAcceptedAnswers(acceptedLines.join('\n').trim());
      }

      const number = sectionIndex + 1;
      if (!item.question) errors.push('ข้อ ' + number + ': ไม่พบ QUESTION');
      if (item.type === 'MCQ') {
        const optionIndexes = [...optionLines.keys()].sort((a, b) => a - b);
        const optionCount = optionIndexes.length ? optionIndexes[optionIndexes.length - 1] + 1 : 0;
        const expectedCount = Array.from({ length: optionCount }, (_, index) => index);
        const optionsAreContiguous = optionIndexes.length === optionCount &&
          optionIndexes.every((index, position) => index === expectedCount[position]);
        if (item.duplicateOptionLabels) errors.push('ข้อ ' + number + ': พบตัวระบุตัวเลือกซ้ำกัน');
        if (optionCount < 4 || optionCount > 5 || !optionsAreContiguous || item.options.some((option) => !option)) {
          errors.push('ข้อ ' + number + ': MCQ ต้องมีตัวเลือกต่อเนื่องอย่างน้อย 4 และไม่เกิน 5 ข้อ เช่น A–D, A–E, 1–4 หรือ 1–5');
        }
        if (new Set(item.options.map((option) => String(option).trim().toLocaleLowerCase())).size !== optionCount) {
          errors.push('ข้อ ' + number + ': ตัวเลือก MCQ ต้องไม่ซ้ำกัน');
        }
        if (item.answer < 0 || item.answer >= optionCount) {
          errors.push('ข้อ ' + number + ': ANSWER ของ MCQ ต้องระบุตัวเลือกที่มีอยู่ เช่น B หรือ 2');
        }
      } else if (item.type === 'TRUE_FALSE') {
        if (![0, 1].includes(item.answer)) errors.push('ข้อ ' + number + ': ANSWER ของ TRUE_FALSE ต้องเป็น TRUE หรือ FALSE');
      } else if (item.type === 'MATCHING') {
        const leftIds = item.left.map((entry) => entry.id);
        const rightIds = item.right.map((entry) => entry.id);
        if (item.left.length < 2 || item.right.length < 2) errors.push('ข้อ ' + number + ': MATCHING ต้องมีรายการ LEFT และ RIGHT อย่างน้อยฝั่งละ 2 รายการ');
        if (new Set(leftIds).size !== leftIds.length || new Set(rightIds).size !== rightIds.length) errors.push('ข้อ ' + number + ': รหัส L/R ซ้ำกัน');
        if (Object.keys(item.pairs).length !== item.left.length ||
            leftIds.some((id) => !item.pairs[id] || !rightIds.includes(item.pairs[id])) ||
            new Set(Object.values(item.pairs)).size !== item.right.length) {
          errors.push('ข้อ ' + number + ': ANSWER ต้องจับคู่ LEFT ทุกข้อกับ RIGHT ที่ไม่ซ้ำกัน เช่น L1 = R2');
        }
      } else if (item.type === 'SHORT_ANSWER') {
        if (!item.answerText) errors.push('ข้อ ' + number + ': SHORT_ANSWER ต้องมี ANSWER');
        item.acceptedAnswers = [...new Set([item.answerText, ...item.acceptedAnswers].filter(Boolean))];
      }

      questions.push(item);
    });

    if (errors.length) throw new Error(errors.join('\n'));
    return questions;
  }

  return { parseStudySetImport, parseExamImport };
});
