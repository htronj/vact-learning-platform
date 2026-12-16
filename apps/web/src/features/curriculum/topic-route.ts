// Subject codes are stable reference data (see the curriculum subject migration).
export const subjectCodes = ['vi', 'en', 'math', 'sci'] as const;
export type SubjectCode = (typeof subjectCodes)[number];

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
