import { Chip, type ChipTone } from '@components/Chip';
import { useScreenText } from '@config/locales';

import { PUBLISH_STATE, type PublishState } from '../Content.constants';

const STATE_TONES: Readonly<Record<PublishState, ChipTone>> = {
  [PUBLISH_STATE.DRAFT]: 'neutral',
  [PUBLISH_STATE.MODIFIED]: 'warning',
  [PUBLISH_STATE.PUBLISHED]: 'success',
};

/** A document's publish state as text on a tinted chip (edit page header, list column). */
export function PublishStateBadge({ state }: { state: PublishState }) {
  const copy = useScreenText('content').content.publishState;
  const labels: Record<PublishState, string> = {
    [PUBLISH_STATE.DRAFT]: copy.draft,
    [PUBLISH_STATE.MODIFIED]: copy.modified,
    [PUBLISH_STATE.PUBLISHED]: copy.published,
  };
  return <Chip tone={STATE_TONES[state]}>{labels[state]}</Chip>;
}
