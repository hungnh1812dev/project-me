import { selectReadableSubjects, selectSessionKind } from '../session/store/Auth.slice';
import { useAuthSelector } from '../session/store/useAuthSelector';

/** Whether this session is a reviewer's, and the subjects its pass lets it read. */
export function useReviewerSession() {
  const isReviewer = useAuthSelector(selectSessionKind) === 'reviewer';
  const readableSubjects = useAuthSelector(selectReadableSubjects);
  return { isReviewer, readableSubjects };
}
