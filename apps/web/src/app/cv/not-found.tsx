import { LAST_RESORT_NOT_FOUND_TEXT, NotFoundMessage } from '@/features/not-found';

/** Serves every `notFound()` under `/cv` inside the CV layout; loads no data (web RULES "Not-found pages"). */
export default function CvNotFound() {
  return <NotFoundMessage text={LAST_RESORT_NOT_FOUND_TEXT} />;
}
