// Subject codes are stable reference data (see the curriculum subject migration).
export const subjectCodes = ['vi', 'en', 'math', 'sci'] as const;
export type SubjectCode = (typeof subjectCodes)[number];

export function isSubjectCode(value: string | undefined): value is SubjectCode {
  return (
    value !== undefined && subjectCodes.includes(value as SubjectCode)
  );
}

// Any hex UUID, matching what PostgreSQL's uuid type accepts.
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type TopicRouteParams = { subjectCode: SubjectCode; topicId: string };

/** Parses /learn/:subjectCode/:topicId params; returns null when malformed. */
export function parseTopicRoute(params: {
  subjectCode?: string;
  topicId?: string;
}): TopicRouteParams | null {
  const { subjectCode, topicId } = params;
  if (!subjectCodes.includes(subjectCode as SubjectCode)) return null;
  if (!topicId || !uuidPattern.test(topicId)) return null;
  return {
    subjectCode: subjectCode as SubjectCode,
    topicId: topicId.toLowerCase(),
  };
}

export function topicPath(subjectCode: SubjectCode, topicId: string) {
  return `/learn/${subjectCode}/${topicId}`;
}

export function knowledgeMapPath(subjectCode: SubjectCode) {
  return `/learn/${subjectCode}/map`;
}

export function lessonPath(
  subjectCode: SubjectCode,
  topicId: string,
  lessonId: string,
) {
  return `${topicPath(subjectCode, topicId)}/lessons/${lessonId}`;
}

/** Parses /learn/:subjectCode/:topicId/lessons/:lessonId; null when malformed. */
export function parseLessonRoute(params: {
  subjectCode?: string;
  topicId?: string;
  lessonId?: string;
}): (TopicRouteParams & { lessonId: string }) | null {
  const topic = parseTopicRoute(params);
  const { lessonId } = params;
  if (!topic || !lessonId || !uuidPattern.test(lessonId)) return null;
  return { ...topic, lessonId: lessonId.toLowerCase() };
}
