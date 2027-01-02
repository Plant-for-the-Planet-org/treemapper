import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateBy,
  ValidateNested,
} from 'class-validator';
import {
  PUBLIC_PAGE_BLOCK_IDS,
  PUBLIC_PAGE_BLOCK_KEY_MAX,
  PUBLIC_PAGE_BLOCK_VARIANT_MAX,
  PUBLIC_PAGE_IMAGE_ALT_MAX,
  PUBLIC_PAGE_IMAGE_CAPTION_MAX,
  PUBLIC_PAGE_IMAGE_FILENAME,
  PUBLIC_PAGE_PHOTO_FOLDERS,
  PUBLIC_PAGE_PHOTO_PICKS_MAX,
  PublicPagePhotoFolder,
  PUBLIC_PAGE_MAX_BLOCKS,
  PUBLIC_PAGE_SURFACES,
  PUBLIC_PAGE_TEXT_BODY_MAX,
  PUBLIC_PAGE_TEXT_HEADING_MAX,
  PUBLIC_PAGE_THEMES,
  PUBLIC_PAGE_ANCHOR,
  PUBLIC_PAGE_CITE_MAX,
  PUBLIC_PAGE_COLUMN_RATIOS,
  PUBLIC_PAGE_EMAIL_MAX,
  PUBLIC_PAGE_HEX_COLOR,
  PUBLIC_PAGE_ITEM_KEY_MAX,
  PUBLIC_PAGE_ITEMS_MAX,
  PUBLIC_PAGE_LABEL_MAX,
  PUBLIC_PAGE_MAX_COLUMNS,
  PUBLIC_PAGE_PHONE_MAX,
  PUBLIC_PAGE_SHORT_MAX,
  PUBLIC_PAGE_STAT_METRICS,
  PUBLIC_PAGE_STAT_VALUE_MAX,
  PUBLIC_PAGE_STYLE_ALIGNS,
  PUBLIC_PAGE_STYLE_HIDE_ON,
  PUBLIC_PAGE_STYLE_LIMITS,
  PUBLIC_PAGE_STYLE_SHADOWS,
  PUBLIC_PAGE_STYLE_WIDTHS,
  PUBLIC_PAGE_URL_MAX,
  PUBLIC_PAGE_VALIGNS,
  PublicPageBlockId,
  PublicPageSurface,
  PublicPageTheme,
  isPublicPagePhotoPick,
} from '../public-page.types';

/**
 * The filename rule depends on the folder (strict for uploads made for the
 * page, looser for field photos), so it is one validator over the whole pick
 * rather than two `@Matches`. `@ValidateIf` cannot do this: when its
 * condition is false it switches off every validator on the property.
 */
function IsPhotoPickImage(): PropertyDecorator {
  return ValidateBy({
    name: 'isPhotoPickImage',
    validator: {
      validate: (value, args) =>
        isPublicPagePhotoPick({ ...(args?.object as object), image: value }),
      defaultMessage: () =>
        'image must be a stored photo filename, and an uploaded image filename for folder "project"',
    },
  });
}

/**
 * One photo chosen for the photos block. The filename shape is checked here;
 * whether the photo really belongs to this project is checked when the page
 * is built, against its published records.
 */
export class PublicPagePhotoPickDto {
  @ApiPropertyOptional({ enum: PUBLIC_PAGE_PHOTO_FOLDERS })
  @IsIn(PUBLIC_PAGE_PHOTO_FOLDERS as unknown as string[])
  folder: PublicPagePhotoFolder;

  @ApiPropertyOptional({ description: 'Stored filename. URLs and paths are refused.' })
  @IsString()
  @IsPhotoPickImage()
  image: string;

  @ApiPropertyOptional({ maxLength: PUBLIC_PAGE_IMAGE_CAPTION_MAX })
  @IsOptional()
  @IsString()
  @MaxLength(PUBLIC_PAGE_IMAGE_CAPTION_MAX)
  caption?: string;
}

/**
 * One entry in a list block: a gallery photo, a question, a partner logo.
 * Links are length-checked here and cleaned by the sanitizer, so a half-typed
 * address is dropped on save instead of refusing the whole layout.
 */
export class PublicPageContentItemDto {
  @ApiPropertyOptional({ maxLength: PUBLIC_PAGE_ITEM_KEY_MAX })
  @IsString()
  @MaxLength(PUBLIC_PAGE_ITEM_KEY_MAX)
  key: string;

  @ApiPropertyOptional({ maxLength: PUBLIC_PAGE_TEXT_HEADING_MAX })
  @IsOptional()
  @IsString()
  @MaxLength(PUBLIC_PAGE_TEXT_HEADING_MAX)
  title?: string;

  @ApiPropertyOptional({ maxLength: PUBLIC_PAGE_TEXT_BODY_MAX })
  @IsOptional()
  @IsString()
  @MaxLength(PUBLIC_PAGE_TEXT_BODY_MAX)
  body?: string;

  @ApiPropertyOptional({ description: 'Filename from the presign upload (folder "project").' })
  @IsOptional()
  @IsString()
  @Matches(PUBLIC_PAGE_IMAGE_FILENAME, { message: 'image must be an uploaded image filename' })
  image?: string;

  @ApiPropertyOptional({ maxLength: PUBLIC_PAGE_URL_MAX })
  @IsOptional()
  @IsString()
  @MaxLength(PUBLIC_PAGE_URL_MAX)
  url?: string;
}

/** Optional integer within a range, the shape every numeric style field takes. */
function IntRange(min: number, max: number): PropertyDecorator {
  return (target, property) => {
    IsOptional()(target, property);
    IsInt()(target, property);
    Min(min)(target, property);
    Max(max)(target, property);
  };
}

const HEX_MESSAGE = { message: 'colours must be hex, for example #1f5c3a' };

/**
 * Visual overrides on one block. Colours are hex only and numbers are
 * bounded, so nothing here can become free CSS on a public page.
 */
export class PublicPageBlockStyleDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @Matches(PUBLIC_PAGE_HEX_COLOR, HEX_MESSAGE)
  background?: string;

  @ApiPropertyOptional() @IsOptional() @IsString() @Matches(PUBLIC_PAGE_HEX_COLOR, HEX_MESSAGE)
  text?: string;

  @ApiPropertyOptional() @IsOptional() @IsString() @Matches(PUBLIC_PAGE_HEX_COLOR, HEX_MESSAGE)
  accent?: string;

  @ApiPropertyOptional({ description: 'Filename from the presign upload (folder "project").' })
  @IsOptional()
  @IsString()
  @Matches(PUBLIC_PAGE_IMAGE_FILENAME, { message: 'backgroundImage must be an uploaded image filename' })
  backgroundImage?: string;

  @ApiPropertyOptional() @IntRange(0, PUBLIC_PAGE_STYLE_LIMITS.overlay)
  overlay?: number;

  @ApiPropertyOptional() @IsOptional() @IsBoolean()
  boxed?: boolean;

  @ApiPropertyOptional({ enum: PUBLIC_PAGE_STYLE_WIDTHS })
  @IsOptional()
  @IsIn(PUBLIC_PAGE_STYLE_WIDTHS)
  width?: (typeof PUBLIC_PAGE_STYLE_WIDTHS)[number];

  @ApiPropertyOptional({ enum: PUBLIC_PAGE_STYLE_ALIGNS })
  @IsOptional()
  @IsIn(PUBLIC_PAGE_STYLE_ALIGNS)
  align?: (typeof PUBLIC_PAGE_STYLE_ALIGNS)[number];

  @ApiPropertyOptional() @IntRange(0, PUBLIC_PAGE_STYLE_LIMITS.padding)
  paddingTop?: number;

  @ApiPropertyOptional() @IntRange(0, PUBLIC_PAGE_STYLE_LIMITS.padding)
  paddingBottom?: number;

  @ApiPropertyOptional() @IntRange(0, PUBLIC_PAGE_STYLE_LIMITS.padding)
  paddingX?: number;

  @ApiPropertyOptional() @IntRange(0, PUBLIC_PAGE_STYLE_LIMITS.margin)
  marginTop?: number;

  @ApiPropertyOptional() @IntRange(0, PUBLIC_PAGE_STYLE_LIMITS.margin)
  marginBottom?: number;

  @ApiPropertyOptional() @IntRange(0, PUBLIC_PAGE_STYLE_LIMITS.border)
  borderWidth?: number;

  @ApiPropertyOptional() @IsOptional() @IsString() @Matches(PUBLIC_PAGE_HEX_COLOR, HEX_MESSAGE)
  borderColor?: string;

  @ApiPropertyOptional() @IntRange(0, PUBLIC_PAGE_STYLE_LIMITS.radius)
  radius?: number;

  @ApiPropertyOptional({ enum: PUBLIC_PAGE_STYLE_SHADOWS })
  @IsOptional()
  @IsIn(PUBLIC_PAGE_STYLE_SHADOWS)
  shadow?: (typeof PUBLIC_PAGE_STYLE_SHADOWS)[number];

  @ApiPropertyOptional({ description: 'Zoom in percent.' })
  @IntRange(PUBLIC_PAGE_STYLE_LIMITS.scaleMin, PUBLIC_PAGE_STYLE_LIMITS.scaleMax)
  scale?: number;

  @ApiPropertyOptional({ enum: PUBLIC_PAGE_STYLE_HIDE_ON })
  @IsOptional()
  @IsIn(PUBLIC_PAGE_STYLE_HIDE_ON)
  hideOn?: (typeof PUBLIC_PAGE_STYLE_HIDE_ON)[number];

  @ApiPropertyOptional({ description: 'In-page anchor: lower case letters, numbers and dashes.' })
  @IsOptional()
  @IsString()
  @Matches(PUBLIC_PAGE_ANCHOR, { message: 'anchor must use lower case letters, numbers and dashes' })
  anchor?: string;
}

/**
 * What a person supplies for a block. Text is rendered as text nodes (or
 * through the web's `RichText`, which builds nodes, never HTML), so there is
 * no markup to escape and nothing to sanitise beyond length. Links are
 * length-checked here; the sanitizer keeps only safe ones.
 */
export class PublicPageBlockContentDto {
  @ApiPropertyOptional({ maxLength: PUBLIC_PAGE_TEXT_HEADING_MAX })
  @IsOptional()
  @IsString()
  @MaxLength(PUBLIC_PAGE_TEXT_HEADING_MAX)
  heading?: string;

  @ApiPropertyOptional({ maxLength: PUBLIC_PAGE_TEXT_BODY_MAX })
  @IsOptional()
  @IsString()
  @MaxLength(PUBLIC_PAGE_TEXT_BODY_MAX)
  body?: string;

  @ApiPropertyOptional({
    description: 'Filename from the presign upload (folder "project"). URLs are refused.',
  })
  @IsOptional()
  @IsString()
  @Matches(PUBLIC_PAGE_IMAGE_FILENAME, { message: 'image must be an uploaded image filename' })
  image?: string;

  @ApiPropertyOptional({ maxLength: PUBLIC_PAGE_IMAGE_CAPTION_MAX })
  @IsOptional()
  @IsString()
  @MaxLength(PUBLIC_PAGE_IMAGE_CAPTION_MAX)
  caption?: string;

  @ApiPropertyOptional({ maxLength: PUBLIC_PAGE_IMAGE_ALT_MAX })
  @IsOptional()
  @IsString()
  @MaxLength(PUBLIC_PAGE_IMAGE_ALT_MAX)
  alt?: string;

  @ApiPropertyOptional({ type: [PublicPagePhotoPickDto], maxItems: PUBLIC_PAGE_PHOTO_PICKS_MAX })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(PUBLIC_PAGE_PHOTO_PICKS_MAX)
  @ValidateNested({ each: true })
  @Type(() => PublicPagePhotoPickDto)
  photos?: PublicPagePhotoPickDto[];

  @ApiPropertyOptional({ maxLength: PUBLIC_PAGE_LABEL_MAX })
  @IsOptional()
  @IsString()
  @MaxLength(PUBLIC_PAGE_LABEL_MAX)
  label?: string;

  @ApiPropertyOptional({ maxLength: PUBLIC_PAGE_URL_MAX, description: 'Link or video address.' })
  @IsOptional()
  @IsString()
  @MaxLength(PUBLIC_PAGE_URL_MAX)
  url?: string;

  @ApiPropertyOptional({ maxLength: PUBLIC_PAGE_CITE_MAX })
  @IsOptional()
  @IsString()
  @MaxLength(PUBLIC_PAGE_CITE_MAX)
  cite?: string;

  @ApiPropertyOptional({ enum: PUBLIC_PAGE_STAT_METRICS })
  @IsOptional()
  @IsIn(PUBLIC_PAGE_STAT_METRICS)
  metric?: (typeof PUBLIC_PAGE_STAT_METRICS)[number];

  @ApiPropertyOptional({ maxLength: PUBLIC_PAGE_STAT_VALUE_MAX })
  @IsOptional()
  @IsString()
  @MaxLength(PUBLIC_PAGE_STAT_VALUE_MAX)
  value?: string;

  @ApiPropertyOptional({ maxLength: PUBLIC_PAGE_SHORT_MAX })
  @IsOptional()
  @IsString()
  @MaxLength(PUBLIC_PAGE_SHORT_MAX)
  hint?: string;

  @ApiPropertyOptional({ description: 'Heading level, 1 to 3.' }) @IntRange(1, 3)
  level?: number;

  @ApiPropertyOptional({ description: 'Spacer height in px.' }) @IntRange(0, 400)
  size?: number;

  @ApiPropertyOptional({ maxLength: PUBLIC_PAGE_EMAIL_MAX })
  @IsOptional()
  @IsString()
  @MaxLength(PUBLIC_PAGE_EMAIL_MAX)
  email?: string;

  @ApiPropertyOptional({ maxLength: PUBLIC_PAGE_PHONE_MAX })
  @IsOptional()
  @IsString()
  @MaxLength(PUBLIC_PAGE_PHONE_MAX)
  phone?: string;

  @ApiPropertyOptional({ enum: PUBLIC_PAGE_COLUMN_RATIOS })
  @IsOptional()
  @IsIn(PUBLIC_PAGE_COLUMN_RATIOS)
  ratio?: (typeof PUBLIC_PAGE_COLUMN_RATIOS)[number];

  @ApiPropertyOptional({ description: 'Space between columns in px.' }) @IntRange(0, 120)
  gap?: number;

  @ApiPropertyOptional({ enum: PUBLIC_PAGE_VALIGNS })
  @IsOptional()
  @IsIn(PUBLIC_PAGE_VALIGNS)
  valign?: (typeof PUBLIC_PAGE_VALIGNS)[number];

  @ApiPropertyOptional({ type: [PublicPageContentItemDto], maxItems: PUBLIC_PAGE_ITEMS_MAX })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(PUBLIC_PAGE_ITEMS_MAX)
  @ValidateNested({ each: true })
  @Type(() => PublicPageContentItemDto)
  items?: PublicPageContentItemDto[];
}

/**
 * A block inside a column. Same fields as a page-level block except
 * `columns`: columns are one level deep, and `forbidNonWhitelisted` refuses a
 * nested `columns` key outright. Root-only ids (opening, footer, columns) are
 * allowed through here and dropped by the sanitizer.
 */
export class PublicPageColumnBlockDto {
  @ApiPropertyOptional({ enum: PUBLIC_PAGE_BLOCK_IDS })
  @IsIn(PUBLIC_PAGE_BLOCK_IDS as unknown as string[])
  id: PublicPageBlockId;

  @ApiPropertyOptional({ description: 'Stable id for this instance of the block.' })
  @IsString()
  @MaxLength(PUBLIC_PAGE_BLOCK_KEY_MAX)
  key: string;

  @ApiPropertyOptional({ description: 'Layout variant. A block it does not recognise falls back.' })
  @IsOptional()
  @IsString()
  @MaxLength(PUBLIC_PAGE_BLOCK_VARIANT_MAX)
  variant?: string;

  @ApiPropertyOptional({ enum: PUBLIC_PAGE_SURFACES })
  @IsOptional()
  @IsIn(PUBLIC_PAGE_SURFACES as unknown as string[])
  surface?: PublicPageSurface;

  @ApiPropertyOptional({ type: PublicPageBlockContentDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => PublicPageBlockContentDto)
  content?: PublicPageBlockContentDto;

  @ApiPropertyOptional({ type: PublicPageBlockStyleDto })
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => PublicPageBlockStyleDto)
  style?: PublicPageBlockStyleDto;
}

/**
 * Checks a columns value: an array of up to `PUBLIC_PAGE_MAX_COLUMNS` arrays.
 * class-validator cannot express "array of arrays" with its built-ins, so the
 * outer shape is checked here and each child is validated by
 * `@ValidateNested` below, which walks nested arrays.
 */
function IsColumnList(): PropertyDecorator {
  return ValidateBy({
    name: 'isColumnList',
    validator: {
      validate: (value) =>
        Array.isArray(value) &&
        value.length <= PUBLIC_PAGE_MAX_COLUMNS &&
        value.every((column) => Array.isArray(column) && column.length <= PUBLIC_PAGE_MAX_BLOCKS),
      defaultMessage: () =>
        `columns must be a list of up to ${PUBLIC_PAGE_MAX_COLUMNS} lists of blocks`,
    },
  });
}

/** A page-level block. Only a `columns` block carries `columns`. */
export class PublicPageBlockDto extends PublicPageColumnBlockDto {
  @ApiPropertyOptional({
    description: 'The columns block only: one list of blocks per column, one level deep.',
    type: 'array',
    items: { type: 'array', items: { $ref: '#/components/schemas/PublicPageColumnBlockDto' } },
  })
  @IsOptional()
  @IsColumnList()
  @ValidateNested({ each: true })
  @Type(() => PublicPageColumnBlockDto)
  columns?: PublicPageColumnBlockDto[][];
}

/**
 * One saved arrangement per theme.
 *
 * A theme left out keeps what is stored. A theme sent as `null` is reset to
 * the theme's own default list, which is why these are nullable rather than
 * only optional: there is no other way to say "stop overriding this".
 */
export class PublicPageLayoutsDto {
  @ApiPropertyOptional({ type: [PublicPageBlockDto], nullable: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(PUBLIC_PAGE_MAX_BLOCKS)
  @ValidateNested({ each: true })
  @Type(() => PublicPageBlockDto)
  report?: PublicPageBlockDto[] | null;

  @ApiPropertyOptional({ type: [PublicPageBlockDto], nullable: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(PUBLIC_PAGE_MAX_BLOCKS)
  @ValidateNested({ each: true })
  @Type(() => PublicPageBlockDto)
  story?: PublicPageBlockDto[] | null;

  @ApiPropertyOptional({ type: [PublicPageBlockDto], nullable: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(PUBLIC_PAGE_MAX_BLOCKS)
  @ValidateNested({ each: true })
  @Type(() => PublicPageBlockDto)
  full?: PublicPageBlockDto[] | null;

  @ApiPropertyOptional({ type: [PublicPageBlockDto], nullable: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(PUBLIC_PAGE_MAX_BLOCKS)
  @ValidateNested({ each: true })
  @Type(() => PublicPageBlockDto)
  academy?: PublicPageBlockDto[] | null;
}

/**
 * A partial update. Anything left out keeps its stored value, so turning the
 * page on does not silently reset the theme someone chose last week.
 */
export class PublicPageSettingsDto {
  @ApiPropertyOptional({
    description: 'Whether the Impact Page is live. Off by default on every project.',
  })
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @ApiPropertyOptional({ enum: PUBLIC_PAGE_THEMES })
  @IsOptional()
  @IsIn(PUBLIC_PAGE_THEMES as unknown as string[])
  theme?: PublicPageTheme;

  @ApiPropertyOptional({
    description:
      'Name contributors on the page. Off by default, and then only their number is published, no initials: joining a project is not consent to appear on a public URL.',
  })
  @IsOptional()
  @IsBoolean()
  showContributorNames?: boolean;

  @ApiPropertyOptional({
    nullable: true,
    description:
      'Cover image for the Impact Page: a filename from the presign upload (folder "project"). Send null to go back to the automatic cover.',
  })
  @IsOptional()
  @IsString()
  @Matches(PUBLIC_PAGE_IMAGE_FILENAME, { message: 'coverImage must be an uploaded image filename' })
  coverImage?: string | null;

  @ApiPropertyOptional({
    type: PublicPageLayoutsDto,
    description:
      'Block arrangements, one per theme. Send a theme as null to go back to that theme default.',
  })
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => PublicPageLayoutsDto)
  layouts?: PublicPageLayoutsDto;
}
