const storageKey = 'vact-demo-exam-03';
export const totalQuestions = 120;
export const initialSeconds = 87 * 60 + 42;
export const initialAnswers = () =>
  Object.fromEntries(
    Array.from({ length: 73 }, (_, index) => [index + 1, (index + 1) % 4]),
  );

type DemoAttempt = {
  current: number;
  endTime: number;
  submitted: boolean;
  answers: Record<number, number>;
  flags: number[];
};

function validQuestion(value: number) {
  return Number.isInteger(value) && value > 0 && value <= totalQuestions;
}

export function readDemoAttempt(): DemoAttempt | undefined {
  const stored = sessionStorage.getItem(storageKey);
  if (!stored) return undefined;
  const params = new URLSearchParams(stored);
  const current = Number(params.get('current'));
  const endTime = Number(params.get('endTime'));
  if (!validQuestion(current) || !Number.isSafeInteger(endTime) || endTime <= 0)
    return undefined;
  const answers = Object.fromEntries(
    params.getAll('answer').flatMap((entry) => {
      const [question, option] = entry.split(':').map(Number);
      return validQuestion(question) &&
        Number.isInteger(option) &&
        option >= 0 &&
        option <= 3
        ? [[question, option]]
        : [];
    }),
  );
  return {
    current,
    endTime,
    submitted: params.get('submitted') === 'true',
    answers,
    flags: params.getAll('flag').map(Number).filter(validQuestion),
  };
}

export function saveDemoAttempt({
  current,
  endTime,
  submitted,
  answers,
  flags,
}: DemoAttempt) {
  const params = new URLSearchParams({
    current: String(current),
    endTime: String(endTime),
    submitted: String(submitted),
  });
  Object.entries(answers).forEach(([number, option]) =>
    params.append('answer', `${number}:${option}`),
  );
  flags.forEach((number) => params.append('flag', String(number)));
  sessionStorage.setItem(storageKey, params.toString());
}

export function formatTime(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
