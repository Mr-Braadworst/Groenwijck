import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildQuestionFeedbackList,
  formatWrongDigitsSummary,
  getWrongDigitIndices,
  isValidPassword,
  isValidPin,
  parseQuestionsText,
  splitVaultColumns,
  validateAdminPassword,
  validateVaultUpdate,
} from './vaultLogic';
import { DEFAULT_SERVER_VAULTS, toPublicVault } from '../../server/vaultStore';

test('DEFAULT_SERVER_VAULTS has 8 Groenwijck vaults (4 left, 4 right) at max H error correction and toPublicVault strips all secrets', () => {
  assert.equal(DEFAULT_SERVER_VAULTS.length, 8);
  const { left, right } = splitVaultColumns(DEFAULT_SERVER_VAULTS);
  assert.equal(left.length, 4);
  assert.equal(right.length, 4);

  DEFAULT_SERVER_VAULTS.forEach((vault) => {
    assert.equal(vault.qrErrorCorrection, 'H');
    assert.ok(vault.questions.length >= 1);

    const pub = toPublicVault(vault) as unknown as Record<string, unknown>;
    assert.equal('pin' in pub, false);
    assert.equal('password' in pub, false);
    assert.equal('passwordHash' in pub, false);
    assert.equal('qrValue' in pub, false);
  });
});

test('identifies exact wrong digits and maps them accurately to their corresponding questions', () => {
  // Harold (3321, 4 questions -> [0,1,2,3])
  const harold = DEFAULT_SERVER_VAULTS[0];
  const haroldWrong = getWrongDigitIndices(harold.pin, '3524');
  assert.deepEqual(haroldWrong, [1, 3]);
  const haroldFeedback = buildQuestionFeedbackList(harold, haroldWrong, true);
  assert.equal(haroldFeedback[0].status, 'correct');
  assert.equal(haroldFeedback[1].status, 'wrong');
  assert.deepEqual(haroldFeedback[1].wrongDigitNumbers, [2]);
  assert.equal(haroldFeedback[2].status, 'correct');
  assert.equal(haroldFeedback[3].status, 'wrong');
  assert.deepEqual(haroldFeedback[3].wrongDigitNumbers, [4]);

  // Annekoos (5643, 3 questions -> [0,1,1,2])
  const annekoos = DEFAULT_SERVER_VAULTS[6];
  const annekoosWrong = getWrongDigitIndices(annekoos.pin, '5143');
  assert.deepEqual(annekoosWrong, [1]);
  const annekoosFeedback = buildQuestionFeedbackList(
    annekoos,
    annekoosWrong,
    true
  );
  assert.equal(annekoosFeedback[0].status, 'correct');
  assert.equal(annekoosFeedback[1].status, 'wrong');
  assert.deepEqual(annekoosFeedback[1].wrongDigitNumbers, [2]);
  assert.equal(annekoosFeedback[2].status, 'correct');

  // Jan (9191, 2 questions -> [0,0,1,1])
  const jan = DEFAULT_SERVER_VAULTS[7];
  const janWrong = getWrongDigitIndices(jan.pin, '9100');
  assert.deepEqual(janWrong, [2, 3]);
  const janFeedback = buildQuestionFeedbackList(jan, janWrong, true);
  assert.equal(janFeedback[0].status, 'correct');
  assert.equal(janFeedback[1].status, 'wrong');
  assert.deepEqual(janFeedback[1].wrongDigitNumbers, [3, 4]);
});

test('formatWrongDigitsSummary formats natural Dutch messages for 1, 2, 3, and 4 wrong digits', () => {
  assert.match(formatWrongDigitsSummary([2]), /Cijfer 3 is fout/);
  assert.match(formatWrongDigitsSummary([1, 3]), /Cijfer 2 en 4 zijn fout/);
  assert.match(formatWrongDigitsSummary([0, 1, 3]), /Cijfer 1, 2 en 4 zijn fout/);
  assert.match(formatWrongDigitsSummary([0, 1, 2, 3]), /Alle 4 cijfers zijn fout/);
});

test('validators reject invalid PINs, short passwords, and empty fields cleanly', () => {
  assert.equal(isValidPin('3321'), true);
  assert.equal(isValidPin('123'), false);
  assert.equal(isValidPassword('Geheim2026!'), true);
  assert.equal(isValidPassword('abc'), false);
  assert.deepEqual(parseQuestionsText('• A\n- B'), ['A', 'B']);

  const invalidPin = validateVaultUpdate({
    ownerName: '   ',
    role: '',
    location: '',
    color: 'blauw',
    questions: [],
    authType: 'pin',
    pin: '12',
    password: '',
    qrValue: '',
    qrLabel: '',
    qrErrorCorrection: 'H',
  });
  assert.equal(invalidPin.valid, false);
  assert.ok(validateAdminPassword('12345'));
  assert.equal(validateAdminPassword('Beheer123'), null);
});
