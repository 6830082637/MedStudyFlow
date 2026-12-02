const test = require('node:test');
const assert = require('node:assert/strict');
const QuizGenText = require('../quizgen-text.js');

test('Flashcard import preserves Unicode symbols, Greek letters, and mathematical notation', () => {
  const raw = [
    'Conditional probability\t$P(A|B)=\\frac{P(A\\cap B)}{P(B)}$',
    'Hematology\tα-chain, β₂, μL × 10⁻³ → O₂ ≥ 2 and Na⁺ ≠ K⁺'
  ].join('\n');
  const parsed = QuizGenText.parseStudySetImport(raw, 'auto');

  assert.equal(parsed.cards.length, 2);
  assert.equal(parsed.cards[0].term, 'Conditional probability');
  assert.equal(parsed.cards[0].definition, '$P(A|B)=\\frac{P(A\\cap B)}{P(B)}$');
  assert.equal(parsed.cards[1].definition, 'α-chain, β₂, μL × 10⁻³ → O₂ ≥ 2 and Na⁺ ≠ K⁺');
});

test('Flashcard import does not treat pipes and commas inside mathematical expressions as delimiters', () => {
  const raw = 'Conditional probability\t$P(A|B)=f(x, y)$';
  const parsed = QuizGenText.parseStudySetImport(raw, 'auto');
  assert.equal(parsed.cards.length, 1);
  assert.equal(parsed.cards[0].definition, '$P(A|B)=f(x, y)$');
});

test('Flashcard import preserves multiline display equations as part of the answer', () => {
  const raw = [
    'Dilution equation\t$$',
    '\\begin{aligned}',
    'C_1V_1 &= C_2V_2 \\\\',
    'V_1 &= \\frac{C_2V_2}{C_1}',
    '\\end{aligned}',
    '$$'
  ].join('\n');
  const parsed = QuizGenText.parseStudySetImport(raw, 'auto');
  assert.equal(parsed.cards.length, 1);
  assert.equal(parsed.cards[0].definition, [
    '$$',
    '\\begin{aligned}',
    'C_1V_1 &= C_2V_2 \\\\',
    'V_1 &= \\frac{C_2V_2}{C_1}',
    '\\end{aligned}',
    '$$'
  ].join('\n'));
});

test('Flashcard import supports a structured multiline format for formulas in either field', () => {
  const raw = [
    '[FLASHCARD]',
    'QUESTION: What is the dilution equation?',
    '$$',
    'C_1V_1 = C_2V_2',
    '$$',
    'ANSWER:',
    'The equation is:',
    '$$',
    'V_1 = \\frac{C_2V_2}{C_1}',
    '$$'
  ].join('\n');
  const parsed = QuizGenText.parseStudySetImport(raw, 'auto');
  assert.equal(parsed.cards.length, 1);
  assert.equal(parsed.cards[0].term, 'What is the dilution equation?\n$$\nC_1V_1 = C_2V_2\n$$');
  assert.equal(parsed.cards[0].definition, 'The equation is:\n$$\nV_1 = \\frac{C_2V_2}{C_1}\n$$');
});

test('Explicit comma delimiter ignores commas nested inside parentheses and TeX math', () => {
  const parsed = QuizGenText.parseStudySetImport(
    'Function, $f(x, y)=x+y$',
    'comma'
  );
  assert.equal(parsed.cards.length, 1);
  assert.equal(parsed.cards[0].term, 'Function');
  assert.equal(parsed.cards[0].definition, '$f(x, y)=x+y$');
});

test('Exam import preserves multiline question, option, answer, and explanation content', () => {
  const raw = [
    '[MCQ]',
    'QUESTION: Which expression describes dilution in a β₂ sample?',
    '$$',
    'C_1V_1 = C_2V_2',
    '$$',
    'A: $C_1V_1$',
    'B: $C_2V_2$',
    'C: α-chain × 10⁻³',
    'D: μL ≥ 1',
    'ANSWER: B',
    'EXPLANATION: Rearrange the dilution equation:',
    '$$',
    'V_1 = \\frac{C_2V_2}{C_1}',
    '$$'
  ].join('\n');
  const [question] = QuizGenText.parseExamImport(raw);

  assert.equal(question.question, [
    'Which expression describes dilution in a β₂ sample?',
    '$$',
    'C_1V_1 = C_2V_2',
    '$$'
  ].join('\n'));
  assert.deepEqual(question.options, ['$C_1V_1$', '$C_2V_2$', 'α-chain × 10⁻³', 'μL ≥ 1']);
  assert.equal(question.answer, 1);
  assert.equal(question.explanation, [
    'Rearrange the dilution equation:',
    '$$',
    'V_1 = \\frac{C_2V_2}{C_1}',
    '$$'
  ].join('\n'));
});

test('Exam import preserves Unicode answer text and accepted answers without splitting vertical bars', () => {
  const raw = [
    '[SHORT_ANSWER]',
    'QUESTION: Which immunoglobulin is common in mucosal secretion?',
    'ANSWER: IgA (α-chain)',
    'ACCEPTED_ANSWERS: Immunoglobulin A; IgA | mucosal antibody'
  ].join('\n');
  const [question] = QuizGenText.parseExamImport(raw);
  assert.equal(question.answerText, 'IgA (α-chain)');
  assert.deepEqual(question.acceptedAnswers, ['IgA (α-chain)', 'Immunoglobulin A', 'IgA | mucosal antibody']);
});

test('Exam import still supports matching questions and preserves special characters in pairs', () => {
  const raw = [
    '[MATCHING]',
    'QUESTION: Match the structures to their descriptions: β-chain and μL.',
    'LEFT:',
    'L1: RBC β-chain',
    'L2: Na⁺ concentration',
    'RIGHT:',
    'R1: 10⁻³ μL',
    'R2: Hemoglobin subunit',
    'ANSWER:',
    'L1 = R2',
    'L2 = R1'
  ].join('\n');
  const [question] = QuizGenText.parseExamImport(raw);
  assert.deepEqual(question.left, [
    { id: 'L1', text: 'RBC β-chain' },
    { id: 'L2', text: 'Na⁺ concentration' }
  ]);
  assert.deepEqual(question.right, [
    { id: 'R1', text: '10⁻³ μL' },
    { id: 'R2', text: 'Hemoglobin subunit' }
  ]);
  assert.deepEqual(question.pairs, { L1: 'R2', L2: 'R1' });
});
