import type { BlockId } from '../themes'
import { BadgesBlock } from './BadgesBlock'
import {
  ButtonBlock,
  ColumnsBlock,
  DividerBlock,
  HeadingBlock,
  QuoteBlock,
  RichTextBlock,
  SpacerBlock,
} from './ContentBlocks'
import { ContactBlock, FaqBlock, LogosBlock } from './EngageBlocks'
import { CustomStatBlock, StatBlock } from './FigureBlocks'
import { HeroBlock } from './HeroBlock'
import { ImageBlock } from './ImageBlock'
import { MapBlock } from './MapBlock'
import { GalleryBlock, ImageTextBlock, VideoBlock } from './MediaBlocks'
import { AnchorNavBlock, DataBlock, DetailSeamBlock, FooterBlock } from './MiscBlocks'
import { MonitoringBlock } from './MonitoringBlock'
import { NarrativeBlock } from './NarrativeBlock'
import { NumbersBlock } from './NumbersBlock'
import { PeopleBlock } from './PeopleBlock'
import { PhotosBlock } from './PhotosBlock'
import { ShareBlock } from './ShareBlock'
import { SpeciesBlock } from './SpeciesBlock'
import { TextBlock } from './TextBlock'
import { TimelineBlock } from './TimelineBlock'
import { VerificationBlock } from './VerificationBlock'
import { WorkBlock } from './WorkBlock'
import type { BlockComponent } from './types'

/**
 * The block registry.
 *
 * A theme names blocks by id and never imports one, so themes.ts stays a
 * configuration file. Adding a block means an entry here plus an id in
 * `BlockId`; nothing else in the renderer changes.
 */
export const BLOCKS: Record<BlockId, BlockComponent> = {
  hero: HeroBlock,
  anchorNav: AnchorNavBlock,
  numbers: NumbersBlock,
  verification: VerificationBlock,
  narrative: NarrativeBlock,
  map: MapBlock,
  photos: PhotosBlock,
  species: SpeciesBlock,
  monitoring: MonitoringBlock,
  work: WorkBlock,
  timeline: TimelineBlock,
  people: PeopleBlock,
  badges: BadgesBlock,
  text: TextBlock,
  image: ImageBlock,
  detailSeam: DetailSeamBlock,
  data: DataBlock,
  share: ShareBlock,
  footer: FooterBlock,
  columns: ColumnsBlock,
  heading: HeadingBlock,
  richText: RichTextBlock,
  button: ButtonBlock,
  quote: QuoteBlock,
  divider: DividerBlock,
  spacer: SpacerBlock,
  video: VideoBlock,
  gallery: GalleryBlock,
  imageText: ImageTextBlock,
  stat: StatBlock,
  customStat: CustomStatBlock,
  faq: FaqBlock,
  logos: LogosBlock,
  contact: ContactBlock,
}

export type { BlockComponent, BlockProps } from './types'
